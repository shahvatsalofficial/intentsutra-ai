// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Offline trust helpers for 0.9.0. Network stays opt-in. History is append-only.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {canonical, escapeHtml, sha256, workspaceState, writeJsonAtomic} from './common.mjs';
import {appendAudit, verifyAudit} from './audit.mjs';
import {zipStored} from './compliance.mjs';
import {IntentError} from './errors.mjs';
import {freshness, loadInstalled, storeBundle} from './intel/bundle.mjs';
import {init, ingest, load} from './registry.mjs';
import {commitRegistry, transaction} from './store.mjs';
import {trace} from './trace.mjs';

export const NETWORK_PATHS = Object.freeze([
  {command: 'serve', touches: 'loopback only', url: 'http://127.0.0.1:<port>'},
  {command: 'intel-sync', touches: 'downloads one signed bundle', url: 'the https URL you pass, printed before the request'},
  {command: 'verify --github', touches: 'one Actions lookup', url: 'https://api.github.com/repos/<owner>/<repo>/actions/runs/<run>'},
  {command: 'intel-exposure --watch-org or --live-url', touches: 'optional request after --confirm-network', url: 'printed before the request'},
  {command: 'audit --timestamp URL', touches: 'one timestamp request', url: 'the URL you pass'},
  {command: 'check-update --confirm-network', touches: 'optional registry lookup', url: 'https://registry.npmjs.org/intentsutra-ai'}
]);

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE = /\b(?:\+\d{1,3}[- ]?)?(?:\(\d{3}\)|\d{3})[- .]\d{3}[- .]\d{4}\b/;
const SSN = /\b\d{3}-\d{2}-\d{4}\b/;
const CARD = /\b(?:\d{4}[- ]){3}\d{4}\b/;
const BANNED = /(?:from\s+['"]node:(?:net|http|https|dns|child_process)['"]|import\(\s*['"]node:(?:net|http|https|dns|child_process)['"]|\bfetch\s*\()/;
const ALLOW = /intentsutra-allow-network/;

export function nodeSupport(version = process.versions.node) {
  const raw = String(version).replace(/^v/, '');
  const major = Number(raw.split('.')[0]);
  const ok = major === 22 || major === 24;
  const message = ok
    ? `Node.js ${raw} is a supported release (22 or 24).`
    : `IntentSutra needs Node.js 22 or 24. This is ${raw}. Other versions are not supported.`;
  return {ok, version: raw, message};
}

export function capabilityDocument(commands) {
  return {
    schemaVersion: 1,
    offlineDefault: true,
    telemetry: false,
    automaticUpdateCheck: false,
    supportedNode: ['22', '24'],
    commands,
    network: NETWORK_PATHS
  };
}

export function interactiveAllowed({ci, tty}) {
  if (ci) return {ok: false, message: 'init --interactive does not ask questions when CI=true.'};
  if (!tty) return {ok: false, message: 'init --interactive asks questions only on a terminal.'};
  return {ok: true, message: 'A terminal is available. This release still requires the usual flags. It does not ask a second set of questions.'};
}

export function lintNetworkImports(root) {
  const hits = [];
  const start = path.join(root, 'packages');
  if (!fs.existsSync(start)) return {clean: true, hits};
  const walk = dir => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      const st = fs.lstatSync(full);
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) {
        if (name === 'node_modules') continue;
        if (name === 'server' && path.basename(dir) === 'packages') continue;
        walk(full);
        continue;
      }
      if (!name.endsWith('.mjs') && !name.endsWith('.js')) continue;
      const lines = fs.readFileSync(full, 'utf8').split(/\n/);
      lines.forEach((line, i) => {
        if (BANNED.test(line) && !ALLOW.test(line)) hits.push(`${path.relative(root, full).split(path.sep).join('/')}:${i + 1}`);
      });
    }
  };
  walk(start);
  return {clean: hits.length === 0, hits};
}

export function hashTree(dir) {
  const files = [];
  const walk = d => {
    for (const name of fs.readdirSync(d).sort()) {
      if (name === 'SHA256SUMS') continue;
      const full = path.join(d, name);
      const st = fs.lstatSync(full);
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) walk(full);
      else if (st.isFile()) files.push(path.relative(dir, full).split(path.sep).join('/'));
    }
  };
  walk(dir);
  return files.map(rel => `${sha256(fs.readFileSync(path.join(dir, ...rel.split('/'))))}  ${rel}`).join('\n') + (files.length ? '\n' : '');
}

export function writeSums(dir) {
  const text = hashTree(dir);
  fs.writeFileSync(path.join(dir, 'SHA256SUMS'), text, {encoding: 'utf8'});
  return {files: text.trim() ? text.trim().split('\n').length : 0};
}

export function verifyInstall(dir) {
  const sums = path.join(dir, 'SHA256SUMS');
  if (!fs.existsSync(sums)) throw new IntentError('SHA256SUMS is missing. Run verify-install after the sums file exists. No network is used.', 'NOT_FOUND');
  const expected = new Map();
  for (const line of fs.readFileSync(sums, 'utf8').split(/\n/)) {
    if (!line) continue;
    const m = /^([0-9a-f]{64})  (.+)$/.exec(line);
    if (!m) throw new IntentError('SHA256SUMS line is not a hash and a path', 'INVALID_INPUT');
    expected.set(m[2], m[1]);
  }
  const bad = [];
  for (const [rel, hash] of expected) {
    const full = path.join(dir, ...rel.split('/'));
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) bad.push({file: rel, reason: 'missing'});
    else if (sha256(fs.readFileSync(full)) !== hash) bad.push({file: rel, reason: 'hash'});
  }
  return {ok: bad.length === 0, bad, network: false};
}

export async function checkUpdate({confirm = false, offline = false, fetchImpl} = {}) {
  const url = 'https://registry.npmjs.org/intentsutra-ai';
  if (offline || process.env.INTENTSUTRA_OFFLINE === '1') {
    throw new IntentError('Offline mode refuses network commands. Unset INTENTSUTRA_OFFLINE or drop --offline.', 'OFFLINE_REFUSED');
  }
  if (!confirm) return {url, fetched: false, message: 'Pass --confirm-network to contact the registry. There is no automatic update check.'};
  if (typeof fetchImpl !== 'function') throw new IntentError('No fetch implementation', 'INVALID_INPUT');
  const res = await fetchImpl(url, {redirect: 'manual'});
  if (res.status >= 300 && res.status < 400) throw new IntentError(`check-update refused a redirect from ${url}`, 'INVALID_INPUT');
  if (!res.ok) throw new IntentError(`check-update ${url} returned HTTP ${res.status}`, 'INVALID_INPUT');
  const body = await res.json();
  return {url, fetched: true, latest: body['dist-tags']?.latest ?? null};
}

export function scanPii(text) {
  const findings = [];
  const value = String(text ?? '');
  if (EMAIL.test(value)) findings.push('email');
  if (PHONE.test(value)) findings.push('phone');
  if (SSN.test(value)) findings.push('id-like');
  if (CARD.test(value)) findings.push('card-like');
  return findings;
}

export function scanRegistryPii(workspace) {
  const {reg} = load(workspace);
  const rows = [];
  for (const r of reg.requirements) {
    const chunks = [r.title, r.actor, r.trigger, r.behavior, r.sourceNote, ...(r.constraints ?? []), ...(r.acceptance ?? []), ...r.approvals.map(a => `${a.reviewer}\n${a.note}`)];
    const kinds = [...new Set(chunks.flatMap(scanPii))];
    if (kinds.length) rows.push({id: r.id, kinds});
  }
  return {rows, personalNamesDetected: false, note: 'Emails, phone numbers and id-like digit patterns are flagged. Personal names are not detected. A warning never blocks the write.'};
}

export function piiFalsePositiveRate(text) {
  const lines = String(text).split(/\n/).map(l => l.trim()).filter(Boolean);
  const hits = lines.filter(l => scanPii(l).length).length;
  return {lines: lines.length, hits, rate: lines.length ? hits / lines.length : 0};
}

export function redactNote(workspace, {id, event, reason}) {
  const n = Number(event);
  if (!Number.isInteger(n) || n < 1) throw new IntentError('--event must be the 1-based approval number', 'INVALID_INPUT');
  if (typeof reason !== 'string' || !reason.trim()) throw new IntentError('--reason is required', 'MISSING_ARG');
  return transaction(workspace, s => {
    const reg = JSON.parse(fs.readFileSync(s.registry, 'utf8'));
    const r = reg.requirements.find(x => x.id === id);
    if (!r) throw new IntentError(`No requirement ${id}`, 'NOT_FOUND');
    const entry = r.approvals[n - 1];
    if (!entry || typeof entry.note !== 'string') throw new IntentError(`Approval ${n} has no note`, 'NOT_FOUND');
    const commitment = sha256(entry.note);
    entry.note = `redacted:${commitment}`;
    if (entry.signature) {
      delete entry.signature;
      entry.identityVerified = false;
      entry.kind = 'local-self-attested-approval';
    }
    commitRegistry(s, reg, 'field.redacted', {id, field: 'note', event: n, commitment, reason: reason.slice(0, 200)});
    return {id, event: n, commitment, chainRewritten: false};
  });
}

const PATH_TEXT = /(?:[A-Za-z]:\\[^\s"]+|\/(?:home|Users|opt|var|tmp|private)\/[^\s"]+)/g;
const HOST_TEXT = /\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b/gi;

export function shareSafe(value) {
  const walk = v => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== 'object') return v;
    const out = {};
    for (const [k, raw] of Object.entries(v)) {
      if (['note', 'reviewer', 'sourceNote'].includes(k)) out[k] = '[redacted]';
      else if (typeof raw === 'string') out[k] = raw.replace(PATH_TEXT, '[path]').replace(HOST_TEXT, '[host]');
      else out[k] = walk(raw);
    }
    return out;
  };
  const copy = walk(value);
  if (copy && typeof copy === 'object' && !Array.isArray(copy)) copy.shareSafe = true;
  return copy;
}

export function structuralProfiles(report) {
  const verdict = report?.verdict ?? 'unknown';
  const ids = (report?.requirements ?? []).map(r => r.id).filter(Boolean);
  return {
    oscal: {profile: 'structural-not-official-oscal', assessmentResults: {title: verdict}},
    vex: {profile: 'structural-not-official-cyclonedx-vex', vulnerabilities: []},
    sarif: {profile: 'structural-not-official-sarif', version: '2.1.0', runs: [{results: []}]},
    csv: `id,verdict\n${ids.map(id => `${id},${verdict}`).join('\n')}${ids.length ? '\n' : ''}`
  };
}

function checkpointFile(workspace) {
  return path.join(workspaceState(workspace).dir, 'checkpoints.jsonl');
}

export function readCheckpoints(workspace) {
  const file = checkpointFile(workspace);
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split(/\n/).filter(Boolean).map(line => {
    try { return JSON.parse(line); }
    catch { throw new IntentError('Checkpoint file is not valid JSONL', 'INVALID_JSON'); }
  });
}

export function writeCheckpoint(workspace, {time = new Date().toISOString()} = {}) {
  const s = workspaceState(workspace);
  const chain = verifyAudit(s.audit);
  if (!chain.valid) throw new IntentError('Audit chain invalid; checkpoint refused', 'AUDIT_TAMPER');
  const row = {version: 1, time, head: chain.lastHash, count: chain.count};
  fs.mkdirSync(s.dir, {recursive: true});
  fs.appendFileSync(checkpointFile(workspace), JSON.stringify(row) + '\n', {encoding: 'utf8'});
  return row;
}

export function warningsFrom(events, checkpoints) {
  const warnings = [];
  for (let i = 1; i < events.length; i++) {
    if (typeof events[i].time === 'string' && typeof events[i - 1].time === 'string' && events[i].time < events[i - 1].time) warnings.push('event time went backwards');
  }
  if (checkpoints.length && events.length && events.at(-1).time < checkpoints.at(-1).time) warnings.push('newest event is older than the newest checkpoint');
  const heads = checkpoints.map(c => c.head);
  if (new Set(heads).size !== heads.length) warnings.push('duplicate checkpoint head');
  return warnings;
}

function readEvents(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split(/\n/).filter(Boolean).map(line => JSON.parse(line));
}

export function timeWarnings(workspace) {
  const s = workspaceState(workspace);
  return warningsFrom(readEvents(s.audit), readCheckpoints(workspace));
}

export function expectCheckpoint(workspace, head) {
  if (typeof head !== 'string' || !/^[0-9a-f]{64}$|^GENESIS$/.test(head)) throw new IntentError('--expect-checkpoint needs a 64-character head or GENESIS', 'INVALID_INPUT');
  const s = workspaceState(workspace);
  const chain = verifyAudit(s.audit);
  if (!chain.valid) throw new IntentError('Audit chain invalid', 'AUDIT_TAMPER');
  if (head === 'GENESIS') {
    if (chain.lastHash !== 'GENESIS') throw new IntentError('History before the checkpoint is missing or shorter', 'CHECKPOINT_MISMATCH');
    return {ok: true, head: 'GENESIS', pinned: 'GENESIS'};
  }
  const events = readEvents(s.audit);
  const idx = events.findIndex(e => e.hash === head);
  if (idx === -1) throw new IntentError('History before the checkpoint is missing or shorter', 'CHECKPOINT_MISMATCH');
  return {ok: true, head: chain.lastHash, pinned: head, eventsAfter: events.length - (idx + 1)};
}

export function gitTagCheckpoint(workspace, head, execImpl) {
  try { execImpl('git', ['rev-parse', '--is-inside-work-tree'], {cwd: workspace, stdio: 'ignore'}); }
  catch { throw new IntentError('checkpoint --git-tag works only inside a git repository, and only when you pass --git-tag. The tag is not pushed.', 'INVALID_INPUT'); }
  const tag = `intentsutra-checkpoint-${String(head).slice(0, 12)}`;
  execImpl('git', ['tag', tag], {cwd: workspace, stdio: 'ignore'});
  return {tag, pushed: false};
}

export function snapshotRegistry(workspace) {
  const s = workspaceState(workspace);
  if (!fs.existsSync(s.registry)) return null;
  const dir = path.join(s.dir, 'snapshots');
  fs.mkdirSync(dir, {recursive: true});
  const n = fs.readdirSync(dir).filter(f => /^\d+\.json$/.test(f)).length + 1;
  const dest = path.join(dir, `${n}.json`);
  fs.copyFileSync(s.registry, dest);
  return dest;
}

function zeros() {
  return {approvals: 0, links: 0, attestations: 0, revisions: 0, revocations: 0};
}
function countsOf(reg) {
  const map = new Map();
  for (const r of reg.requirements ?? []) {
    map.set(r.id, {
      approvals: r.approvals?.length ?? 0,
      links: r.links?.length ?? 0,
      attestations: r.attestations?.length ?? 0,
      revisions: (r.revision ?? 1) - 1,
      revocations: r.voids?.length ?? 0
    });
  }
  return map;
}
function countDeltas(current, before) {
  const a = countsOf(current);
  const b = countsOf(before);
  const deltas = [];
  for (const [id, c] of a) {
    const p = b.get(id) ?? zeros();
    for (const kind of ['approvals', 'links', 'attestations', 'revisions', 'revocations']) {
      const n = c[kind] - p[kind];
      if (n > 0) deltas.push({id, kind, n});
    }
  }
  return deltas;
}

function applyRestore(workspace, before, label) {
  return transaction(workspace, s => {
    const current = JSON.parse(fs.readFileSync(s.registry, 'utf8'));
    const deltas = countDeltas(current, before);
    if (!deltas.length) commitRegistry(s, before, 'mutation.undone', {id: '*', kind: 'none', n: 0, snapshot: label});
    else {
      commitRegistry(s, before, 'mutation.undone', {...deltas[0], snapshot: label});
      for (const d of deltas.slice(1)) appendAudit(s.audit, 'mutation.undone', {...d, snapshot: label});
    }
    return {snapshot: label, deltas};
  }, {snapshot: false});
}

export function undoLast(workspace) {
  const s = workspaceState(workspace);
  const dir = path.join(s.dir, 'snapshots');
  if (!fs.existsSync(dir)) throw new IntentError('No snapshot to undo', 'NOT_FOUND');
  const files = fs.readdirSync(dir).filter(f => /^\d+\.json$/.test(f)).sort((a, b) => Number(a) - Number(b));
  const last = files.at(-1);
  if (!last) throw new IntentError('No snapshot to undo', 'NOT_FOUND');
  const before = JSON.parse(fs.readFileSync(path.join(dir, last), 'utf8'));
  fs.unlinkSync(path.join(dir, last));
  return applyRestore(workspace, before, last);
}

export function restoreSnapshot(workspace, file) {
  const s = workspaceState(workspace);
  const full = path.resolve(s.dir, file);
  const snap = path.join(s.dir, 'snapshots');
  if (full !== snap && !full.startsWith(snap + path.sep)) throw new IntentError('restore only reads .intentsutra/snapshots', 'PATH_ESCAPE');
  if (!fs.existsSync(full)) throw new IntentError('Snapshot not found', 'NOT_FOUND');
  const before = JSON.parse(fs.readFileSync(full, 'utf8'));
  return {preview: {requirements: before.requirements?.length ?? 0}, ...applyRestore(workspace, before, path.basename(full))};
}

function baselineDir(workspace) {
  return path.join(workspaceState(workspace).dir, 'baselines');
}
function safeName(name) {
  if (typeof name !== 'string' || !/^[A-Za-z0-9._-]{1,40}$/.test(name)) throw new IntentError('--name must be 1-40 letters, digits, dots, dashes or underscores', 'INVALID_INPUT');
  return name;
}

export function createBaseline(workspace, name, note = '') {
  const id = safeName(name);
  const {reg, s} = load(workspace);
  const chain = verifyAudit(s.audit);
  if (!chain.valid) throw new IntentError('Audit chain invalid; baseline refused', 'AUDIT_TAMPER');
  const row = {
    schemaVersion: 1,
    name: id,
    note: String(note).slice(0, 200),
    time: new Date().toISOString(),
    registryHash: sha256(fs.readFileSync(s.registry)),
    chainHead: chain.lastHash,
    eventCount: chain.count,
    requirements: reg.requirements.map(r => ({id: r.id, revision: r.revision, contentHash: r.contentHash})),
    replay: 'not-a-full-historical-replay'
  };
  fs.mkdirSync(baselineDir(workspace), {recursive: true});
  writeJsonAtomic(path.join(baselineDir(workspace), `${id}.json`), row);
  return row;
}

export function readBaseline(workspace, name) {
  const file = path.join(baselineDir(workspace), `${safeName(name)}.json`);
  if (!fs.existsSync(file)) throw new IntentError(`Baseline ${name} not found`, 'NOT_FOUND');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function asOfBaseline(workspace, name) {
  const saved = readBaseline(workspace, name);
  const chain = verifyAudit(workspaceState(workspace).audit);
  return {
    name: saved.name,
    storedHead: saved.chainHead,
    currentHead: chain.lastHash,
    headMoved: saved.chainHead !== chain.lastHash,
    replay: 'not-a-full-historical-replay',
    note: 'This checks the head stored at baseline time. It does not rebuild the workspace from the log.'
  };
}

export function diffBaselines(a, b) {
  const left = new Map((a.requirements ?? []).map(r => [r.id, r]));
  const right = new Map((b.requirements ?? []).map(r => [r.id, r]));
  const changes = [];
  for (const [id, r] of right) {
    const prev = left.get(id);
    if (!prev) changes.push({id, change: 'added'});
    else if (prev.contentHash !== r.contentHash || prev.revision !== r.revision) changes.push({id, change: 'changed', from: prev.revision, to: r.revision});
  }
  for (const id of left.keys()) if (!right.has(id)) changes.push({id, change: 'removed'});
  changes.sort((x, y) => x.id.localeCompare(y.id) || x.change.localeCompare(y.change));
  return {profile: 'structural', changes};
}

export function unzipStored(buf) {
  const files = [];
  let o = 0;
  while (o + 30 <= buf.length) {
    const sig = buf.readUInt32LE(o);
    if (sig !== 0x04034b50) break;
    const comp = buf.readUInt16LE(o + 8);
    const size = buf.readUInt32LE(o + 18);
    const nameLen = buf.readUInt16LE(o + 26);
    const extra = buf.readUInt16LE(o + 28);
    const name = buf.slice(o + 30, o + 30 + nameLen).toString('utf8');
    const start = o + 30 + nameLen + extra;
    if (comp !== 0) throw new IntentError('Only stored zip entries are supported', 'INVALID_INPUT');
    files.push({name, data: Buffer.from(buf.slice(start, start + size))});
    o = start + size;
  }
  if (!files.length) throw new IntentError('Not a stored zip', 'INVALID_INPUT');
  return files;
}

export function packBaseline(workspace, {name, shareSafePack = false, excludeEvidence = false, privatePem} = {}) {
  const saved = shareSafePack ? shareSafe(readBaseline(workspace, name)) : readBaseline(workspace, name);
  const readme = [
    'IntentSutra evidence pack',
    'Verify offline with: intentsutra verify-isp --file pack.isp',
    'This is not a certification.',
    excludeEvidence ? 'Evidence file content is not in this pack.' : 'Evidence file content was not copied. Hashes are in the baseline.',
    `replay: ${saved.replay ?? 'not-a-full-historical-replay'}`
  ].join('\n') + '\n';
  const files = [
    {name: 'baseline.json', data: JSON.stringify(saved)},
    {name: 'README.txt', data: readme}
  ];
  const manifest = {files: files.map(f => ({name: f.name, sha256: sha256(f.data)}))};
  files.push({name: 'MANIFEST.json', data: JSON.stringify(manifest)});
  if (typeof privatePem === 'string') {
    const key = crypto.createPrivateKey(privatePem);
    const signature = crypto.sign(null, Buffer.from(files.at(-1).data), key).toString('base64');
    const pub = crypto.createPublicKey(key).export({type: 'spki', format: 'pem'});
    files.push({name: 'SIGNATURE.json', data: JSON.stringify({alg: 'ed25519', publicKey: pub, signature})});
  }
  return zipStored(files);
}

export function verifyIsp(file) {
  const buf = fs.readFileSync(file);
  const files = unzipStored(buf);
  const manifestFile = files.find(f => f.name === 'MANIFEST.json');
  if (!manifestFile) return {ok: false, file: 'MANIFEST.json', network: false};
  let manifest;
  try { manifest = JSON.parse(manifestFile.data.toString('utf8')); }
  catch { return {ok: false, file: 'MANIFEST.json', network: false}; }
  for (const row of manifest.files ?? []) {
    const got = files.find(f => f.name === row.name);
    if (!got) return {ok: false, file: row.name, network: false};
    if (sha256(got.data) !== row.sha256) return {ok: false, file: row.name, network: false};
  }
  const sigFile = files.find(f => f.name === 'SIGNATURE.json');
  if (sigFile) {
    let sig;
    try { sig = JSON.parse(sigFile.data.toString('utf8')); }
    catch { return {ok: false, file: 'SIGNATURE.json', network: false}; }
    let ok = false;
    try { ok = crypto.verify(null, manifestFile.data, crypto.createPublicKey(sig.publicKey), Buffer.from(sig.signature, 'base64')); }
    catch { ok = false; }
    if (!ok) return {ok: false, file: 'SIGNATURE.json', network: false};
  }
  return {ok: true, file: null, network: false};
}

export function exportIntel(workspace, dest) {
  const installed = loadInstalled(workspace);
  if (!installed) throw new IntentError('No intel bundle to export', 'NOT_FOUND');
  fs.mkdirSync(dest, {recursive: true});
  for (const name of fs.readdirSync(installed.paths.dir)) {
    const from = path.join(installed.paths.dir, name);
    if (fs.statSync(from).isFile()) fs.copyFileSync(from, path.join(dest, name));
  }
  const fresh = freshness(installed.bundle);
  const manifest = {schema: 'intentsutra.intel.sneakernet.v1', sequence: installed.bundle.sequence, generatedAt: fresh.generatedAt, ageDays: fresh.ageDays, stale: fresh.stale};
  writeJsonAtomic(path.join(dest, 'sneakernet.json'), manifest);
  return manifest;
}

export function importIntel(workspace, dir, keyPem) {
  const index = JSON.parse(fs.readFileSync(path.join(dir, 'parts.json'), 'utf8'));
  const name = index.parts.at(-1);
  const doc = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
  const sig = JSON.parse(fs.readFileSync(path.join(dir, `${name}.sig.json`), 'utf8'));
  const fresh = freshness(doc);
  const installed = storeBundle(workspace, doc, sig, keyPem);
  const nowFresh = freshness(installed.bundle);
  return {sequence: installed.bundle.sequence, ageDays: nowFresh.ageDays, stale: fresh.stale};
}

export function encryptExport(workspace, {passphrase, out}) {
  if (typeof passphrase !== 'string' || passphrase.length < 8) throw new IntentError('--passphrase must be at least 8 characters', 'INVALID_INPUT');
  const plain = fs.readFileSync(workspaceState(workspace).registry);
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(passphrase, salt, 32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
  const body = Buffer.concat([Buffer.from('ISENC1'), salt, iv, cipher.getAuthTag(), enc]);
  fs.writeFileSync(out, body);
  return {bytes: body.length, protects: 'lost-laptop-export', not: 'malicious-admin', liveRegistryEncrypted: false};
}

export function decryptExport(file, passphrase) {
  const body = fs.readFileSync(file);
  if (body.length < 50 || body.subarray(0, 6).toString('utf8') !== 'ISENC1') throw new IntentError('Not an IntentSutra encrypted export', 'INVALID_INPUT');
  const salt = body.subarray(6, 22);
  const iv = body.subarray(22, 34);
  const tag = body.subarray(34, 50);
  const enc = body.subarray(50);
  try {
    const key = crypto.scryptSync(passphrase, salt, 32);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
  } catch { throw new IntentError('Could not decrypt the export. The passphrase may be wrong.', 'INVALID_INPUT'); }
}

export function tightenStateDir(dir, platform = process.platform) {
  if (platform === 'win32') return {fixed: false, reason: 'windows-acl-not-changed', guidance: 'Windows ACL is not changed by this tool. Restrict the .intentsutra folder to your user.'};
  const mode = fs.statSync(dir).mode & 0o777;
  if ((mode & 0o077) === 0) return {fixed: false, reason: 'already-private'};
  fs.chmodSync(dir, 0o700);
  return {fixed: true, reason: 'chmod-0700'};
}

export function reasonsFor(row) {
  const reasons = [];
  if (row.approval !== 'self-attested') reasons.push('No current approval.');
  if (!row.coverage?.codeObserved) reasons.push('No code evidence.');
  if (!row.coverage?.importedTestPass) reasons.push('No imported passed test run.');
  if (!row.coverage?.importedReleaseClaim) reasons.push('No imported release claim.');
  if (!row.coverage?.humanAttestation) reasons.push('No human attestation.');
  return {id: row.id, state: row.state, ready: reasons.length === 0, reasons};
}

export function whyNotReady(workspace, id) {
  const row = trace(workspace).requirements.find(r => r.id === id);
  if (!row) throw new IntentError(`No requirement ${id}`, 'NOT_FOUND');
  return reasonsFor(row);
}

export function nextCommand(workspace) {
  const {reg} = load(workspace);
  if (!reg.requirements.length) return {command: 'intentsutra ingest --file requirements.json'};
  const r = reg.requirements.find(x => !x.approvals.length) ?? reg.requirements[0];
  if (!r.approvals.length) return {command: `intentsutra approve --id ${r.id} --revision ${r.revision} --reviewer NAME --note REASON --confirm-human`};
  if (!(r.links ?? []).some(l => l.kind === 'code')) return {command: `intentsutra link --id ${r.id} --revision ${r.revision} --kind code --ref FILE`};
  return {command: 'intentsutra trace'};
}

export function statusReport(workspace) {
  const t = trace(workspace);
  const s = workspaceState(workspace);
  const chain = verifyAudit(s.audit);
  const intel = loadInstalled(workspace) ? freshness(loadInstalled(workspace).bundle) : null;
  const cps = readCheckpoints(workspace);
  return {
    requirements: t.summary.total,
    approved: t.summary.approved,
    attested: t.summary.humanAttested,
    stale: t.requirements.reduce((n, r) => n + r.staleEvidenceCount, 0),
    auditEvents: chain.count,
    lastAudit: chain.lastHash,
    intelInstalled: Boolean(intel),
    intelStale: intel ? intel.stale : null,
    checkpointAge: cps.at(-1)?.time ?? null,
    warnings: warningsFrom(readEvents(s.audit), cps)
  };
}

export function writeDemo(dir) {
  fs.mkdirSync(dir, {recursive: true});
  init(dir);
  const sample = [{id: 'REQ-DEMO-001', title: 'User can invite teammate', actor: 'Workspace owner', trigger: 'Owner sends invitation', behavior: 'Invitation is pending', constraints: ['No privilege escalation'], acceptance: ['Pending invite is visible']}];
  fs.writeFileSync(path.join(dir, 'sample.json'), JSON.stringify(sample));
  ingest(dir, 'sample.json');
  return {dir, next: nextCommand(dir).command, offline: true};
}

export function uiDocument(report) {
  const rows = (report?.requirements ?? []).map(r => `<tr><td>${escapeHtml(r.id)}</td><td>${escapeHtml(r.state)}</td></tr>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>IntentSutra</title><style>body{font-family:sans-serif;margin:1rem}table{border-collapse:collapse}td{border:1px solid #ccc;padding:.25rem}</style></head><body><h1>IntentSutra</h1><p>Read only. No network. No fonts. No analytics.</p><table><thead><tr><th>Id</th><th>State</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
}

export function present(value, {plain = false, noColor = false} = {}) {
  return {...value, plain: plain === true || noColor === true};
}
