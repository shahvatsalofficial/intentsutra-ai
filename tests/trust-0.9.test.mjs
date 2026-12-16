// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {temp, fixture, withReq, req} from './helpers.mjs';
import {generateSigningKey, runAudit} from '../packages/core/assurance.mjs';
import {signBundle, storeBundle} from '../packages/core/intel/bundle.mjs';
import {approve, ingest, init, link} from '../packages/core/registry.mjs';
import {validate} from '../packages/core/schema.mjs';
import {parse} from '../packages/index.mjs';
import {zipStored} from '../packages/core/compliance.mjs';
import {createServer} from '../packages/server/server.mjs';
import {
  asOfBaseline, capabilityDocument, checkUpdate, createBaseline, decryptExport, diffBaselines, encryptExport,
  expectCheckpoint, exportIntel, gitTagCheckpoint, importIntel, interactiveAllowed, lintNetworkImports, nextCommand,
  nodeSupport, packBaseline, piiFalsePositiveRate, present, readCheckpoints, reasonsFor, redactNote, restoreSnapshot, scanPii, shareSafe,
  snapshotRegistry, statusReport, structuralProfiles, tightenStateDir, timeWarnings, uiDocument, undoLast,
  unzipStored, verifyInstall, verifyIsp, warningsFrom, whyNotReady, writeCheckpoint, writeDemo, writeSums
} from '../packages/core/trustkit.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(root, 'packages/cli/index.mjs');
const cli = (args, cwd, env = {}) => spawnSync(process.execPath, [CLI, ...args], {cwd, encoding: 'utf8', env: {...process.env, ...env}});
const boom = fn => { try { fn(); } catch (e) { return e; } throw new Error('expected throw'); };
const token = 'test-strong-bearer-token-value-12345';

test('node support is 22 and 24 only', () => {
  assert.equal(nodeSupport('22.11.0').ok, true);
  assert.equal(nodeSupport('v24.15.0').ok, true);
  assert.equal(nodeSupport('20.0.0').ok, false);
  assert.match(nodeSupport('23.1.0').message, /22 or 24/);
  assert.equal(nodeSupport('25.0.0').ok, false);
});

test('interactive init is refused in CI and without a terminal', () => {
  assert.equal(interactiveAllowed({ci: true, tty: true}).ok, false);
  assert.equal(interactiveAllowed({ci: false, tty: false}).ok, false);
  assert.equal(interactiveAllowed({ci: false, tty: true}).ok, true);
});

test('network lint fails a planted fetch and ignores server plus an allow comment', () => {
  assert.equal(lintNetworkImports(root).clean, true, lintNetworkImports(root).hits.join('\n'));
  const t = temp();
  try {
    fs.mkdirSync(path.join(t.path, 'packages', 'core'), {recursive: true});
    fs.mkdirSync(path.join(t.path, 'packages', 'server'), {recursive: true});
    fs.mkdirSync(path.join(t.path, 'packages', 'node_modules'), {recursive: true});
    fs.writeFileSync(path.join(t.path, 'packages', 'core', 'bad.mjs'), 'export const x = fetch("https://evil.example");\n');
    fs.writeFileSync(path.join(t.path, 'packages', 'server', 'loop.mjs'), 'export const x = fetch("https://127.0.0.1");\n');
    fs.writeFileSync(path.join(t.path, 'packages', 'node_modules', 'skip.mjs'), 'fetch("https://skip.example");\n');
    fs.writeFileSync(path.join(t.path, 'packages', 'core', 'note.txt'), 'fetch("https://not-code");\n');
    const bad = lintNetworkImports(t.path);
    assert.equal(bad.clean, false);
    assert.match(bad.hits[0], /bad\.mjs:1/);
    fs.writeFileSync(path.join(t.path, 'packages', 'core', 'bad.mjs'), 'export const x = fetch("https://evil.example"); // intentsutra-allow-network\n');
    assert.equal(lintNetworkImports(t.path).clean, true);
    fs.rmSync(path.join(t.path, 'packages'), {recursive: true});
    assert.equal(lintNetworkImports(t.path).clean, true);
  } finally { t.clean(); }
});

test('verify-install detects a one-byte change and does not use the network', () => {
  const t = temp();
  try {
    assert.equal(writeSums(t.path).files, 0);
    assert.equal(verifyInstall(t.path).ok, true);
    fs.writeFileSync(path.join(t.path, 'a.txt'), 'hello');
    writeSums(t.path);
    assert.equal(verifyInstall(t.path).ok, true);
    assert.equal(verifyInstall(t.path).network, false);
    fs.writeFileSync(path.join(t.path, 'a.txt'), 'hellp');
    assert.deepEqual(verifyInstall(t.path).bad, [{file: 'a.txt', reason: 'hash'}]);
    fs.rmSync(path.join(t.path, 'a.txt'));
    assert.equal(verifyInstall(t.path).bad[0].reason, 'missing');
    fs.writeFileSync(path.join(t.path, 'SHA256SUMS'), 'not-a-sum\n');
    assert.equal(boom(() => verifyInstall(t.path)).code, 'INVALID_INPUT');
    fs.rmSync(path.join(t.path, 'SHA256SUMS'));
    assert.equal(boom(() => verifyInstall(t.path)).code, 'NOT_FOUND');
  } finally { t.clean(); }
});

test('check-update prints the registry URL and fetches only after confirm', async () => {
  const refused = await checkUpdate({offline: true}).then(() => null, e => e);
  assert.equal(refused.code, 'OFFLINE_REFUSED');
  const prev = process.env.INTENTSUTRA_OFFLINE;
  process.env.INTENTSUTRA_OFFLINE = '1';
  const fromEnv = await checkUpdate({}).then(() => null, e => e);
  if (prev === undefined) delete process.env.INTENTSUTRA_OFFLINE; else process.env.INTENTSUTRA_OFFLINE = prev;
  assert.equal(fromEnv.code, 'OFFLINE_REFUSED');
  const quiet = await checkUpdate({confirm: false});
  assert.equal(quiet.fetched, false);
  assert.equal(quiet.url, 'https://registry.npmjs.org/intentsutra-ai');
  const missing = await checkUpdate({confirm: true}).then(() => null, e => e);
  assert.equal(missing.code, 'INVALID_INPUT');
  const ok = await checkUpdate({confirm: true, fetchImpl: async () => ({status: 200, ok: true, json: async () => ({'dist-tags': {latest: '9.9.9'}})})});
  assert.equal(ok.latest, '9.9.9');
  const redir = await checkUpdate({confirm: true, fetchImpl: async () => ({status: 302, ok: false})}).then(() => null, e => e);
  assert.equal(redir.code, 'INVALID_INPUT');
  const down = await checkUpdate({confirm: true, fetchImpl: async () => ({status: 500, ok: false})}).then(() => null, e => e);
  assert.match(down.message, /HTTP 500/);
});

test('PII flags an email and does not flag a personal name', () => {
  assert.deepEqual(scanPii('mail owner@example.com'), ['email']);
  assert.deepEqual(scanPii('call 555-010-1234 today'), ['phone']);
  assert.ok(scanPii('id 123-45-6789').includes('id-like'));
  assert.ok(scanPii('card 4111-1111-1111-1111').includes('card-like'));
  assert.deepEqual(scanPii('John Smith wrote this'), []);
  const clean = fs.readFileSync(path.join(root, 'fixtures/trust/pii-clean.txt'), 'utf8');
  assert.equal(piiFalsePositiveRate(clean).rate, 0);
  assert.equal(piiFalsePositiveRate('').rate, 0);
});

test('redact keeps the audit chain and a share-safe copy drops the seeded name and path', () => {
  const t = withReq(req);
  try {
    const keys = generateSigningKey();
    approve(t.path, t.id, {reviewer: 'Ada Lovelace', note: 'see C:\\secret\\notes', revision: 1, confirmHuman: true, privateKeyPem: keys.privatePem});
    const red = redactNote(t.path, {id: t.id, event: 1, reason: 'pii'});
    assert.match(red.commitment, /^[0-9a-f]{64}$/);
    const saved = JSON.parse(fs.readFileSync(path.join(t.path, '.intentsutra', 'requirements.json'), 'utf8'));
    assert.match(saved.requirements[0].approvals[0].note, /^redacted:/);
    assert.equal(saved.requirements[0].approvals[0].identityVerified, false);
    assert.equal(runAudit(t.path).verdict === 'FAIL', false);
    assert.equal(boom(() => redactNote(t.path, {id: t.id, event: 0, reason: 'x'})).code, 'INVALID_INPUT');
    assert.equal(boom(() => redactNote(t.path, {id: 'REQ-NOPE', event: 1, reason: 'x'})).code, 'NOT_FOUND');
    const safe = shareSafe({note: 'secret', reviewer: 'Ada Lovelace', path: 'C:\\secret\\proj', host: 'build.internal', nested: [{note: 'again'}], shareSafe: false});
    const text = JSON.stringify(safe);
    assert.equal(text.includes('Ada Lovelace'), false);
    assert.equal(text.includes('C:\\\\secret') || text.includes('C:\\secret'), false);
    assert.equal(text.includes('build.internal'), false);
    assert.equal(safe.shareSafe, true);
    assert.equal(shareSafe(['leave'])[0], 'leave');
    const profiles = structuralProfiles({verdict: 'PASS', requirements: [{id: 'REQ-TEST-001'}]});
    for (const key of ['oscal', 'vex', 'sarif']) assert.match(profiles[key].profile, /not-official/);
    assert.match(structuralProfiles({}).csv, /^id,verdict\n$/);
  } finally { t.clean(); }
});

test('checkpoint catches a rolled-back log, a clock warning and a duplicate head', () => {
  const bare = temp();
  try {
    assert.equal(expectCheckpoint(bare.path, 'GENESIS').pinned, 'GENESIS');
    assert.equal(boom(() => expectCheckpoint(bare.path, 'abcd')).code, 'INVALID_INPUT');
  } finally { bare.clean(); }
  const t = withReq(req);
  try {
    const first = writeCheckpoint(t.path);
    assert.equal(first.head.length, 64);
    assert.equal(expectCheckpoint(t.path, first.head).ok, true);
    assert.equal(boom(() => expectCheckpoint(t.path, 'GENESIS')).code, 'CHECKPOINT_MISMATCH');
    const audit = path.join(t.path, '.intentsutra', 'audit.jsonl');
    const lines = fs.readFileSync(audit, 'utf8').trim().split('\n');
    fs.writeFileSync(audit, lines[0] + '\n');
    assert.equal(boom(() => expectCheckpoint(t.path, first.head)).code, 'CHECKPOINT_MISMATCH');
    fs.writeFileSync(audit, lines[0].slice(0, -4) + 'xxxx\n');
    assert.equal(boom(() => expectCheckpoint(t.path, first.head)).code, 'AUDIT_TAMPER');
    fs.writeFileSync(path.join(t.path, '.intentsutra', 'checkpoints.jsonl'), '{not json}\n');
    assert.equal(boom(() => readCheckpoints(t.path)).code, 'INVALID_JSON');
    assert.deepEqual(warningsFrom([{time: '2026-12-16T00:00:02.000Z'}, {time: '2026-12-16T00:00:01.000Z'}], []), ['event time went backwards']);
    assert.ok(warningsFrom([{time: '2026-01-01T00:00:00.000Z'}], [{time: '2026-12-16T00:00:00.000Z', head: 'aa'}]).includes('newest event is older than the newest checkpoint'));
    assert.ok(warningsFrom([], [{head: 'aa'}, {head: 'aa'}]).includes('duplicate checkpoint head'));
    const calls = [];
    assert.equal(boom(() => gitTagCheckpoint(t.path, first.head, () => { throw new Error('no git'); })).code, 'INVALID_INPUT');
    const tagged = gitTagCheckpoint(t.path, first.head, (cmd, args) => { calls.push([cmd, args]); });
    assert.equal(tagged.pushed, false);
    assert.equal(calls[1][0], 'git');
    assert.match(tagged.tag, /^intentsutra-checkpoint-/);
  } finally { t.clean(); }
});

test('baseline diff matches the fixture, as-of says when the head moved, and a flipped pack names the file', () => {
  const expected = JSON.parse(fs.readFileSync(path.join(root, 'fixtures/trust/diff-expected.json'), 'utf8'));
  const got = diffBaselines(
    {requirements: [{id: 'REQ-A', revision: 1, contentHash: 'a'}, {id: 'REQ-C', revision: 1, contentHash: 'c'}, {id: 'REQ-D', revision: 1, contentHash: 'd'}]},
    {requirements: [{id: 'REQ-A', revision: 2, contentHash: 'b'}, {id: 'REQ-B', revision: 1, contentHash: 'b'}, {id: 'REQ-D', revision: 1, contentHash: 'd'}]}
  );
  assert.deepEqual(got, expected);
  const t = withReq(req);
  try {
    const row = createBaseline(t.path, 'start', 'Ada Lovelace at C:\\secret');
    const same = asOfBaseline(t.path, 'start');
    assert.equal(same.headMoved, false);
    assert.equal(same.replay, 'not-a-full-historical-replay');
    approve(t.path, t.id, {reviewer: 'Ada', note: 'ok', revision: 1, confirmHuman: true});
    assert.equal(asOfBaseline(t.path, 'start').headMoved, true);
    assert.equal(boom(() => asOfBaseline(t.path, 'missing')).code, 'NOT_FOUND');
    assert.equal(boom(() => createBaseline(t.path, '../x')).code, 'INVALID_INPUT');
    const keys = generateSigningKey();
    const packed = packBaseline(t.path, {name: 'start', shareSafePack: true, excludeEvidence: true, privatePem: keys.privatePem});
    const isp = path.join(t.path, 'pack.isp');
    fs.writeFileSync(isp, packed.zip);
    assert.equal(verifyIsp(isp).ok, true);
    const signed = unzipStored(packed.zip).map(f => ({name: f.name, data: Buffer.from(f.data)}));
    const sig = signed.find(f => f.name === 'SIGNATURE.json');
    const parsedSig = JSON.parse(sig.data.toString('utf8'));
    parsedSig.signature = 'aa';
    sig.data = Buffer.from(JSON.stringify(parsedSig));
    fs.writeFileSync(isp, zipStored(signed).zip);
    assert.equal(verifyIsp(isp).file, 'SIGNATURE.json');
    fs.writeFileSync(isp, packed.zip);
    assert.equal(packed.zip.includes('Ada Lovelace'), false);
    assert.match(packed.zip.toString('utf8'), /Evidence file content is not in this pack/);
    const files = unzipStored(packed.zip);
    const readme = files.find(f => f.name === 'README.txt');
    readme.data = Buffer.concat([readme.data, Buffer.from('X')]);
    const flipped = zipStored(files.map(f => ({name: f.name, data: f.data})));
    fs.writeFileSync(isp, flipped.zip);
    assert.equal(verifyIsp(isp).file, 'README.txt');
    const open = packBaseline(t.path, {name: 'start'});
    assert.match(open.zip.toString('utf8'), /Hashes are in the baseline/);
    const broken = unzipStored(open.zip).filter(f => f.name !== 'MANIFEST.json');
    fs.writeFileSync(isp, zipStored(broken).zip);
    assert.equal(verifyIsp(isp).file, 'MANIFEST.json');
    assert.equal(boom(() => unzipStored(Buffer.from('not a zip'))).code, 'INVALID_INPUT');
    assert.equal(row.name, 'start');
  } finally { t.clean(); }
});

test('undo restores the registry and the audit still passes', () => {
  const t = withReq(req);
  try {
    fs.writeFileSync(path.join(t.path, 'evidence.txt'), 'code');
    const snapDir = path.join(t.path, '.intentsutra', 'snapshots');
    approve(t.path, t.id, {reviewer: 'Ada', note: 'ok', revision: 1, confirmHuman: true});
    link(t.path, t.id, {kind: 'code', ref: 'evidence.txt', revision: 1});
    const names = fs.readdirSync(snapDir).filter(f => /^\d+\.json$/.test(f)).sort((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10));
    fs.unlinkSync(path.join(snapDir, names.at(-1)));
    const undone = undoLast(t.path);
    assert.equal(undone.deltas.length, 2);
    const reg = JSON.parse(fs.readFileSync(path.join(t.path, '.intentsutra', 'requirements.json'), 'utf8'));
    assert.equal(reg.requirements[0].approvals.length, 0);
    assert.equal(reg.requirements[0].links.length, 0);
    assert.equal(runAudit(t.path).verdict === 'FAIL', false);
    for (const f of fs.readdirSync(snapDir)) if (/^\d+\.json$/.test(f)) fs.unlinkSync(path.join(snapDir, f));
    snapshotRegistry(t.path);
    const same = undoLast(t.path);
    assert.equal(same.deltas.length, 0);
    assert.equal(runAudit(t.path).verdict === 'FAIL', false);
    assert.equal(boom(() => undoLast(t.path)).code, 'NOT_FOUND');
    const fresh = temp();
    try {
      assert.equal(snapshotRegistry(fresh.path), null);
      init(fresh.path);
      snapshotRegistry(fresh.path);
      const file = path.join(fresh.path, 'one.json');
      fs.writeFileSync(file, JSON.stringify([req]));
      ingest(fresh.path, 'one.json');
      const restored = undoLast(fresh.path);
      assert.equal(restored.deltas.length, 0);
      snapshotRegistry(fresh.path);
      const again = restoreSnapshot(fresh.path, 'snapshots/1.json');
      assert.equal(again.preview.requirements, 0);
      assert.equal(boom(() => restoreSnapshot(fresh.path, '../requirements.json')).code, 'PATH_ESCAPE');
      assert.equal(boom(() => restoreSnapshot(fresh.path, 'snapshots/9.json')).code, 'NOT_FOUND');
    } finally { fresh.clean(); }
  } finally { t.clean(); }
});

test('encrypt-export round-trips and does not encrypt the live registry', () => {
  const t = withReq(req);
  try {
    const out = path.join(t.path, 'reg.enc');
    const meta = encryptExport(t.path, {passphrase: 'correct-horse', out});
    assert.equal(meta.liveRegistryEncrypted, false);
    assert.match(fs.readFileSync(path.join(t.path, '.intentsutra', 'requirements.json'), 'utf8'), /REQ-TEST-001/);
    assert.match(decryptExport(out, 'correct-horse'), /REQ-TEST-001/);
    assert.equal(boom(() => encryptExport(t.path, {passphrase: 'short', out})).code, 'INVALID_INPUT');
    assert.equal(boom(() => decryptExport(out, 'wrong-password')).code, 'INVALID_INPUT');
    fs.writeFileSync(out, Buffer.from('nope'));
    assert.equal(boom(() => decryptExport(out, 'correct-horse')).code, 'INVALID_INPUT');
  } finally { t.clean(); }
});

test('next, why and status name a real next command', () => {
  const empty = temp();
  try {
    init(empty.path);
    assert.match(nextCommand(empty.path).command, /^intentsutra ingest /);
  } finally { empty.clean(); }
  const t = withReq(req);
  try {
    assert.match(nextCommand(t.path).command, /^intentsutra approve /);
    const why = whyNotReady(t.path, t.id);
    assert.equal(why.ready, false);
    assert.match(why.reasons[0], /approval/);
    assert.equal(present(why, {plain: true}).plain, true);
    assert.equal(present(why, {}).plain, false);
    const prev = process.env.NO_COLOR;
    process.env.NO_COLOR = '1';
    assert.equal(present(why, {noColor: process.env.NO_COLOR !== undefined}).plain, true);
    if (prev === undefined) delete process.env.NO_COLOR; else process.env.NO_COLOR = prev;
    approve(t.path, t.id, {reviewer: 'Ada', note: 'ok', revision: 1, confirmHuman: true});
    assert.match(nextCommand(t.path).command, /^intentsutra link /);
    fs.writeFileSync(path.join(t.path, 'evidence.txt'), 'code');
    link(t.path, t.id, {kind: 'code', ref: 'evidence.txt', revision: 1});
    assert.equal(nextCommand(t.path).command, 'intentsutra trace');
    assert.equal(boom(() => whyNotReady(t.path, 'REQ-MISSING')).code, 'NOT_FOUND');
    const ready = reasonsFor({id: 'REQ-X', state: 'human-attested-evidence-linked', approval: 'self-attested', coverage: {codeObserved: true, importedTestPass: true, importedReleaseClaim: true, humanAttestation: true}});
    assert.equal(ready.ready, true);
    const status = statusReport(t.path);
    assert.equal(status.requirements, 1);
    assert.equal(status.intelInstalled, false);
    const demo = writeDemo(path.join(t.path, 'demo'));
    assert.match(demo.next, /REQ-DEMO-001/);
    assert.equal(demo.offline, true);
  } finally { t.clean(); }
});

test('demo workspace and intel sneakernet import refuse a tampered or older bundle', () => {
  const t = temp();
  try {
    const demo = writeDemo(t.path);
    assert.match(demo.next, /approve/);
    const bundle = JSON.parse(fs.readFileSync(path.join(root, 'fixtures/intel/bundle.json'), 'utf8'));
    const keys = generateSigningKey();
    storeBundle(t.path, bundle, signBundle(bundle, keys.privatePem), keys.publicPem);
    const dest = path.join(t.path, 'bundle-out');
    const manifest = exportIntel(t.path, dest);
    assert.equal(typeof manifest.ageDays, 'number');
    const other = temp();
    try {
      const imported = importIntel(other.path, dest, keys.publicPem);
      assert.equal(imported.sequence, bundle.sequence);
      assert.equal(statusReport(t.path).intelInstalled, true);
      const part = fs.readdirSync(dest).find(n => n.startsWith('part-') && n.endsWith('.json'));
      const original = fs.readFileSync(path.join(dest, part), 'utf8');
      fs.writeFileSync(path.join(dest, part), original.replace('"sequence": 3', '"sequence": 9'));
      const tampered = temp();
      try { assert.equal(boom(() => importIntel(tampered.path, dest, keys.publicPem)).code, 'SIGNATURE_INVALID'); }
      finally { tampered.clean(); }
      fs.writeFileSync(path.join(dest, part), original);
      assert.equal(boom(() => importIntel(other.path, dest, keys.publicPem)).code, 'INVALID_INPUT');
    } finally { other.clean(); }
    const bare = temp();
    try { assert.equal(boom(() => exportIntel(bare.path, path.join(t.path, 'empty-out'))).code, 'NOT_FOUND'); }
    finally { bare.clean(); }
  } finally { t.clean(); }
});

test('capabilities validate and the public parse export returns a requirement', () => {
  const doc = capabilityDocument(['help']);
  const schema = JSON.parse(fs.readFileSync(path.join(root, 'schemas/capabilities.schema.json'), 'utf8'));
  assert.deepEqual(validate(schema, doc), []);
  const rec = parse({...req});
  assert.equal(rec.title, req.title);
  const page = uiDocument({requirements: [{id: 'REQ-TEST-001', state: 'needs-stakeholder-approval'}]});
  assert.equal(/https?:\/\//.test(page), false);
  const ext = fs.readFileSync(path.join(root, 'editors/vscode/extension.js'), 'utf8');
  assert.match(ext, /No telemetry/);
  assert.equal(/fetch\(/.test(ext), false);
});

test('state directory guidance does not pretend to edit a Windows ACL', () => {
  const t = temp();
  try {
    const dir = path.join(t.path, 'state');
    fs.mkdirSync(dir);
    assert.equal(tightenStateDir(dir, 'win32').reason, 'windows-acl-not-changed');
  } finally { t.clean(); }
});

test('posix mode is tightened when the directory is group-readable', {skip: process.platform === 'win32'}, () => {
  const t = temp();
  try {
    const dir = path.join(t.path, 'state');
    fs.mkdirSync(dir, {mode: 0o755});
    fs.chmodSync(dir, 0o755);
    assert.equal(tightenStateDir(dir, 'linux').fixed, true);
    assert.equal(tightenStateDir(dir, 'linux').reason, 'already-private');
  } finally { t.clean(); }
});

test('CLI dry-run writes nothing, undo passes audit, and help stays single-purpose', () => {
  const help = cli(['help'], root);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /No cloud, no API key/);
  assert.equal(help.stdout.split('import-interop').length - 1, 1);
  assert.match(help.stdout, /offline-check/);
  const caps = cli(['--capabilities'], root);
  assert.equal(caps.status, 0);
  assert.equal(JSON.parse(caps.stdout).telemetry, false);
  const dry = temp();
  try {
    const ran = cli(['init', '--dry-run', '--workspace', dry.path, '--quiet'], dry.path);
    assert.equal(ran.status, 0);
    assert.equal(fs.existsSync(path.join(dry.path, '.intentsutra')), false);
    assert.equal(JSON.parse(ran.stdout).writes.length, 0);
  } finally { dry.clean(); }
  const t = withReq(req);
  try {
    const before = fs.readFileSync(path.join(t.path, '.intentsutra', 'requirements.json'));
    const again = cli(['ingest', '--file', 'req.json', '--workspace', t.path, '--quiet'], t.path);
    assert.equal(again.status, 0);
    assert.equal(JSON.parse(again.stdout).changed, 0);
    const approved = cli(['approve', '--id', t.id, '--revision', '1', '--reviewer', 'Ada', '--note', 'ok', '--confirm-human', '--workspace', t.path, '--quiet'], t.path);
    assert.equal(approved.status, 0, approved.stderr);
    const refused = cli(['undo', '--workspace', t.path, '--quiet'], t.path);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /--yes/);
    const undone = cli(['undo', '--yes', '--workspace', t.path, '--quiet'], t.path);
    assert.equal(undone.status, 0, undone.stderr);
    const audit = cli(['audit', '--workspace', t.path, '--quiet'], t.path);
    assert.equal(audit.status, 0, audit.stderr);
    assert.equal(before.equals(fs.readFileSync(path.join(t.path, '.intentsutra', 'requirements.json'))), true);
    const plain = cli(['next', '--plain', '--workspace', t.path, '--quiet'], t.path);
    assert.equal(/\p{Extended_Pictographic}/u.test(plain.stdout), false);
    assert.match(JSON.parse(plain.stdout).command, /^intentsutra /);
    const interactive = cli(['init', '--interactive', '--workspace', t.path], t.path, {CI: 'true'});
    assert.equal(interactive.status, 1);
    assert.match(interactive.stderr, /CI=true/);
    const noTty = cli(['init', '--interactive', '--workspace', path.join(t.path, 'missing')], t.path, {CI: 'false'});
    assert.equal(noTty.status, 1);
    const checkpoint = cli(['checkpoint', '--workspace', t.path, '--quiet'], t.path);
    assert.equal(checkpoint.status, 0, checkpoint.stderr);
    const head = JSON.parse(checkpoint.stdout).head;
    const expectOk = cli(['audit', '--expect-checkpoint', head, '--workspace', t.path, '--quiet'], t.path);
    assert.equal(expectOk.status, 0, expectOk.stderr);
    const since = cli(['audit', '--since-checkpoint', '--workspace', t.path, '--quiet'], t.path);
    assert.equal(since.status, 0, since.stderr);
    const git = cli(['checkpoint', '--git-tag', '--workspace', t.path, '--quiet'], t.path);
    assert.equal(git.status, 1);
    assert.match(git.stderr, /git repository/);
    const offline = cli(['check-update', '--offline', '--workspace', t.path, '--quiet'], t.path);
    assert.equal(offline.status, 1);
    assert.match(offline.stderr, /Offline mode/);
    const listed = cli(['check-update', '--workspace', t.path, '--quiet'], t.path);
    assert.equal(listed.status, 0, listed.stderr);
    assert.equal(JSON.parse(listed.stdout).fetched, false);
  } finally { t.clean(); }
});

test('loopback ui refuses a wrong Host and stays read-only unless write is asked', async () => {
  const t = withReq(req);
  const server = createServer({workspace: t.path, token});
  await new Promise(resolve => server.on('listening', resolve));
  const port = server.address().port;
  const request = (pathname, {method = 'GET', headers = {}, auth = true} = {}) => new Promise((resolve, reject) => {
    const q = http.request({host: '127.0.0.1', port, path: pathname, method, headers: {...(auth ? {Authorization: 'Bearer ' + token} : {}), ...headers}, timeout: 2000}, r => {
      let b = '';
      r.on('data', c => b += c);
      r.on('end', () => resolve({status: r.statusCode, body: b, headers: r.headers}));
    });
    q.on('error', reject);
    q.end();
  });
  try {
    const page = await request('/ui');
    assert.equal(page.status, 200);
    assert.equal(/https?:/.test(page.body), false);
    assert.equal(page.headers['content-security-policy'].includes("default-src 'none'"), true);
    const evil = await request('/ui', {headers: {Host: 'evil.example'}});
    assert.equal(evil.status, 403);
    const query = await request('/health?token=' + token);
    assert.equal(query.status, 401);
    const post = await request('/ui/note', {method: 'POST'});
    assert.equal(post.status, 405);
    assert.equal(fs.existsSync(path.join(t.path, '.intentsutra', 'ui-note.json')), false);
  } finally {
    await new Promise(resolve => server.close(resolve));
    t.clean();
  }
  const w = withReq(req);
  const writer = createServer({workspace: w.path, token, allowWrite: true});
  await new Promise(resolve => writer.on('listening', resolve));
  const port2 = writer.address().port;
  const request2 = (pathname, headers, method = 'GET') => new Promise((resolve, reject) => {
    const q = http.request({host: '127.0.0.1', port: port2, path: pathname, method, headers: {Authorization: 'Bearer ' + token, ...headers}, timeout: 2000}, r => {
      const chunks = [];
      r.on('data', c => chunks.push(c));
      r.on('end', () => resolve({status: r.statusCode, body: Buffer.concat(chunks).toString('utf8'), headers: r.headers}));
    });
    q.on('error', reject);
    q.end();
  });
  try {
    const health = await request2('/health');
    assert.equal(JSON.parse(health.body).readOnly, false);
    const page = await request2('/ui');
    const csrf = page.headers['x-csrf-token'];
    const denied = await request2('/ui/note', {}, 'POST');
    assert.equal(denied.status, 403);
    const wrote = await request2('/ui/note', {'x-csrf-token': csrf, 'x-confirm-human': 'true'}, 'POST');
    assert.equal(wrote.status, 200);
    assert.equal(fs.existsSync(path.join(w.path, '.intentsutra', 'ui-note.json')), true);
  } finally {
    await new Promise(resolve => writer.close(resolve));
    w.clean();
  }
});
