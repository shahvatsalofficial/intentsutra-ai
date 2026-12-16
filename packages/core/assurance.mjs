// Independent audit: re-derives every claim from raw state and reports findings.
// It never trusts registry-derived labels; it recomputes hashes, states and registry/audit consistency.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process'; // intentsutra-allow-network: local git, not a socket
import {load, activeSet} from './registry.mjs';
import {verifyAudit} from './audit.mjs';
import {traceRequirement} from './trace.mjs';
import {hashObject, sha256, canonical, escapeHtml, mdCell as md, writeTextAtomic, now, readFileBounded, readJson, isPlainObject, workspaceState, inside} from './common.mjs';
import {IntentError} from './errors.mjs';
import {CONTENT_KEYS} from './requirements.mjs';
import {scanHidden, describeHidden} from './unicode.mjs';
import {findSecrets} from './secrets.mjs';
import {parseTestResult} from './testresults.mjs';
import {loadPolicy, policyViolations} from './policy.mjs';
import {withLock} from './store.mjs';
import {auditEol, auditPipelines} from './intel/audit-hooks.mjs';
import {approvalIdentityOk, approverAllowed, loadTrust} from './identity.mjs';

export const AUDIT_SCHEMA_VERSION = '1.0';
const SEVERITY_ORDER = ['critical', 'high', 'medium', 'low', 'info'];
const TOOL_VERSION = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
function gitCommit(root) {
  try {
    const out = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000, encoding: 'utf8'}).trim();
    return /^[0-9a-f]{40,64}$/.test(out) ? out : null;
  } catch { return null; }
}
function readEvents(file) {
  if (!fs.existsSync(file)) return [];
  return readFileBounded(file, 50 * 1024 * 1024).split('\n').filter(l => l.trim()).map(l => JSON.parse(l));
}

export function runAudit(workspace) {
  const s = workspaceState(workspace);
  if (!fs.existsSync(s.registry)) throw new IntentError('Run init first', 'NOT_INITIALIZED');
  const reg = readJson(s.registry);
  if (!isPlainObject(reg) || !Array.isArray(reg.requirements)) throw new IntentError('Invalid registry: expected requirements array', 'INVALID_REGISTRY');
  const chain = verifyAudit(s.audit);
  let events = [];
  try { events = chain.valid ? readEvents(s.audit) : []; } catch { /* chain already reported invalid */ }
  const rows = reg.requirements.map(r => ({r, t: traceRequirement(r, s.root)}));
  const checks = [];
  const add = (id, title, severity, failures, passNote, limitation = '') => checks.push({
    id, title, severity, status: failures.length ? 'fail' : 'pass', failures,
    note: failures.length ? `${failures.length} violation(s)` : passNote, limitation
  });

  add('AUD-01', 'Audit hash chain is intact', 'critical', chain.valid ? [] : [chain.error ?? 'chain invalid'],
    `${chain.count} event(s) chain-verified from GENESIS`,
    'A local hash chain detects edits and mid-file deletion, not truncation of the newest events or a full rewrite by someone with write access.');

  add('AUD-02', 'Requirement content hashes match their recorded fields', 'high',
    reg.requirements.filter(r => hashObject(Object.fromEntries(CONTENT_KEYS.map(k => [k, r[k]]))) !== r.contentHash).map(r => `${r.id} rev ${r.revision}: contentHash does not match stored content`),
    `${reg.requirements.length} requirement(s) re-hashed`);

  const driftNeedles = ['hash-mismatch', 'missing-or-unsafe'];
  add('AUD-03', 'Current-revision evidence files still match their recorded SHA-256', 'high',
    rows.flatMap(({r, t}) => t.currentEvidence.filter(e => driftNeedles.includes(e.integrity)).map(e => `${r.id}: ${e.kind} ${e.ref} is ${e.integrity}`)),
    'No evidence drift detected',
    'A hash match proves the file is unchanged since linking; it does not prove the file demonstrates the requirement.');

  const recomputed = ({r, t}) => {
    const cur = t.currentEvidence;
    const ok = l => !l.sha256 || l.integrity === 'hash-match';
    return r.approvals.some(a => a.revision === r.revision) && cur.some(l => l.kind === 'code' && ok(l)) &&
      cur.some(l => l.kind === 'test-run' && l.outcome === 'passed' && ok(l)) && cur.some(l => l.kind === 'release' && l.outcome === 'released' && ok(l));
  };
  add('AUD-04', 'No false completion: every attested requirement has current approval, code, passed test-run and release evidence', 'critical',
    rows.filter(x => x.t.state === 'human-attested-evidence-linked' && !recomputed(x)).map(({r}) => `${r.id} shows attested but evidence is incomplete or drifted`),
    `${rows.filter(x => x.t.state === 'human-attested-evidence-linked').length} attested requirement(s) re-derived`);

  add('AUD-05', 'Approvals and attestations are bound to a valid revision', 'high',
    reg.requirements.flatMap(r => [...r.approvals, ...(r.attestations ?? [])].filter(a => !Number.isInteger(a.revision) || a.revision < 1 || a.revision > r.revision).map(a => `${r.id}: entry for impossible revision ${a.revision}`)),
    'All approvals/attestations reference existing revisions');

  add('AUD-06', 'Imported test and release claims keep their "not independently verified" label', 'high',
    reg.requirements.flatMap(r => r.links.filter(l => ['test-run', 'release'].includes(l.kind) && !/not-independently-verified/.test(l.provenance ?? '')).map(l => `${r.id}: ${l.kind} link lost its unverified label (${l.provenance})`)),
    'No imported claim has been upgraded');

  add('AUD-07', 'A verified identity is accepted only when the approval signature checks', 'high',
    reg.requirements.flatMap(r => [...r.approvals, ...(r.attestations ?? [])].filter(a => !approvalIdentityOk(a)).map(a => `${r.id}: identityVerified=${a.identityVerified} does not match a checking signature`)),
    'Unsigned approvals stay identityVerified=false. identityVerified=true has a signature that verifies');

  // Registry/audit consistency: every mutation must have left an audit event.
  const count = (action, id, pick = d => d.id) => events.filter(e => e.action === action && pick(e.details ?? {}) === id).length;
  const undone = (kind, id) => events.filter(e => e.action === 'mutation.undone' && (e.details ?? {}).id === id && (e.details ?? {}).kind === kind).reduce((n, e) => n + (Number.isInteger(e.details?.n) ? e.details.n : 1), 0);
  const consistency = [];
  if (chain.valid) for (const r of reg.requirements) {
    const exp = {
      approvals: [count('requirement.approval-self-attested', r.id) - undone('approvals', r.id), r.approvals.length],
      links: [count('evidence.linked', r.id) + count('evidence.superseded', r.id) - undone('links', r.id), r.links.length],
      attestations: [count('requirement.human-attested', r.id) - undone('attestations', r.id), (r.attestations ?? []).length],
      revisions: [count('requirement.revised', r.id) - undone('revisions', r.id), r.revision - 1],
      revocations: [count('requirement.entry-voided', r.id) + count('evidence.superseded', r.id) - undone('revocations', r.id), (r.voids ?? []).length]
    };
    for (const [k, [ev, st]] of Object.entries(exp)) if (ev !== st) consistency.push(`${r.id}: registry has ${st} ${k} but audit log records ${ev}`);
    if (!events.some(e => e.action === 'requirements.ingested' && (e.details?.added ?? []).includes(r.id))) consistency.push(`${r.id}: no ingest event in audit log`);
  }
  add('AUD-08', 'Registry state is explained by the audit log (no silent edits)', 'critical', chain.valid ? consistency : ['skipped: audit chain invalid'],
    'Every approval, link, attestation and revision has a matching audit event',
    'Consistency is checked by counts per requirement, not by cryptographic binding of each registry field.');

  add('AUD-09', 'Source files are classified untrusted and hash-pinned', 'medium',
    reg.requirements.filter(r => !r.source || r.source.trust !== 'untrusted-input' || !/^[0-9a-f]{64}$/.test(r.source.sha256 ?? '')).map(r => `${r.id}: source provenance missing or mislabeled`),
    'All sources carry untrusted-input label and SHA-256');

  add('AUD-10', 'Stale evidence is visible, not silently reused', 'info',
    [], `${rows.reduce((a, x) => a + x.t.staleEvidenceCount, 0)} stale link(s) preserved as history across ${rows.filter(x => x.t.staleEvidenceCount).length} requirement(s)`);

  const gaps = [];
  for (const {r, t} of rows) {
    if (t.coverage.testFileObserved && !t.coverage.importedTestPass) gaps.push(`${r.id}: test file referenced but no imported passed test-run (a test file is not a test pass)`);
    if (t.coverage.ticketOrPrReferences && !t.coverage.codeObserved) gaps.push(`${r.id}: ticket/PR reference without observed code (a pointer is not proof)`);
    if (t.approval === 'self-attested' && t.unansweredQuestions.length) gaps.push(`${r.id}: approved with ${t.unansweredQuestions.length} unanswered question(s)`);
  }
  add('AUD-11', 'Evidence gaps and proof-by-proxy risks', 'medium', gaps, 'No proof-by-proxy gaps found');

  const hiddenFailures = [];
  for (const r of reg.requirements) {
    const fields = [['title', r.title], ['actor', r.actor], ['trigger', r.trigger], ['behavior', r.behavior], ['sourceNote', r.sourceNote], ['owner', r.owner], ['priority', r.priority],
      ...(r.constraints ?? []).map((v, i) => [`constraints[${i}]`, v]), ...(r.acceptance ?? []).map((v, i) => [`acceptance[${i}]`, v]),
      ...r.approvals.flatMap((a, i) => [[`approvals[${i}].reviewer`, a.reviewer], [`approvals[${i}].note`, a.note]]),
      ...(r.attestations ?? []).flatMap((a, i) => [[`attestations[${i}].reviewer`, a.reviewer], [`attestations[${i}].note`, a.note]]),
      ...r.links.map((l, i) => [`links[${i}].ref`, l.ref])];
    for (const [name, value] of fields) {
      if (typeof value !== 'string') continue;
      const hidden = scanHidden(value);
      if (hidden.findings.length) hiddenFailures.push(`${r.id}: ${name} has hidden Unicode (${describeHidden(value)})`);
    }
  }
  add('AUD-12', 'No hidden Unicode (tag characters, bidi controls, zero-width) in stored text', 'high', hiddenFailures, `${reg.requirements.length} requirement(s) scanned`,
    'Look-alike letters from other scripts are refused on import but are not re-scanned here.');

  const testFailures = [], testLegacy = [];
  for (const {r, t} of rows) for (const e of t.currentEvidence) {
    if (e.kind !== 'test-run') continue;
    if (!e.testSummary) { if (e.outcome === 'passed' || e.outcome === 'failed') testLegacy.push(`${r.id}: test-run #${e.n} (${e.ref}) has a typed "${e.outcome}" outcome that was never parsed from the file; relink it with the current version`); continue; }
    if (e.integrity !== 'hash-match') continue; // drift is reported by AUD-03
    try {
      const parsed = parseTestResult(readFileBounded(inside(s.root, e.ref), 20 * 1024 * 1024));
      if (parsed.outcome !== e.outcome) testFailures.push(`${r.id}: test-run #${e.n} is recorded as ${e.outcome} but the file now parses as ${parsed.outcome}`);
      if (e.outcome === 'passed' && !(parsed.total > 0 && parsed.passed > 0 && parsed.failed === 0)) testFailures.push(`${r.id}: test-run #${e.n} counts as passed but has ${parsed.passed} passing of ${parsed.total} test(s)`);
    } catch (err) { testFailures.push(`${r.id}: test-run #${e.n} could not be re-read (${err.code ?? 'error'})`); }
  }
  add('AUD-13', 'Passed test runs re-parse from their files (no empty, zero-test or all-skipped passes)', 'high', testFailures, 'Every parsed test-run still yields its recorded outcome');
  add('AUD-17', 'Test outcomes were parsed, not typed by hand', 'medium', testLegacy, 'No hand-typed test outcomes', 'Evidence linked before version 0.3.0 may carry a typed outcome.');

  const voidFailures = [], seenVoid = new Set();
  const plain = x => x ?? [];
  for (const r of reg.requirements) {
    const pools = {approval: plain(r.approvals), attestation: plain(r.attestations), link: plain(r.links)};
    for (const [i, v] of plain(r.voids).entries()) {
      const key = `${r.id}:${v.target}:${v.index}`;
      if (seenVoid.has(key)) voidFailures.push(`${r.id}: ${v.target} #${v.index + 1} is revoked twice`);
      seenVoid.add(key);
      if (!pools[v.target] || v.index >= pools[v.target].length) voidFailures.push(`${r.id}: revocation ${i + 1} points at a missing ${v.target}`);
      if (v.identityVerified !== false) voidFailures.push(`${r.id}: revocation ${i + 1} claims a verified identity`);
    }
    // Independent derivation: attested only if current approval + code + passed run + release survive ignoring every voided item.
    const t = rows.find(x => x.r === r).t;
    const va = activeSet(r, 'approval'), vt = activeSet(r, 'attestation');
    const liveApproval = r.approvals.some((a, i) => !va.has(i) && a.revision === r.revision);
    const liveAttest = plain(r.attestations).some((a, i) => !vt.has(i) && a.revision === r.revision);
    if (t.state === 'human-attested-evidence-linked' && !(liveApproval && liveAttest)) voidFailures.push(`${r.id}: shows attested but its approval or attestation is revoked`);
  }
  add('AUD-14', 'Revoked items never count toward approval or attestation', 'high', voidFailures, 'All revocations are consistent and none is counted');

  const policy = (() => { try { return policyViolations(loadPolicy()); } catch (err) { return [err.message]; } })();
  add('AUD-15', 'Shipped approval policy keeps its safety invariants', 'critical', policy, 'approval-gates.json requires human approval and never infers completion');

  const secretFailures = [];
  for (const r of reg.requirements) {
    const text = JSON.stringify({title: r.title, actor: r.actor, trigger: r.trigger, behavior: r.behavior, constraints: r.constraints, acceptance: r.acceptance, sourceNote: r.sourceNote, links: r.links.map(l => l.ref), approvals: r.approvals.map(a => [a.reviewer, a.note])});
    const kinds = [...new Set(findSecrets(text, {privacy: 'balanced'}).map(h => h.kind))];
    if (kinds.length) secretFailures.push(`${r.id}: stored text matches secret pattern(s): ${kinds.join(', ')} (values not shown)`);
  }
  add('AUD-16', 'No secret-like values stored in requirements or approvals', 'high', secretFailures, 'No secret patterns found in stored text', 'Pattern matching is heuristic; a clean result does not prove no secret is present.');

  const eol = auditEol(workspace);
  add('AUD-18', 'End-of-life in scanned files is evaluated when an intel bundle is installed', 'high', eol.failures, eol.passNote, eol.limitation);
  const pipes = auditPipelines(workspace, rows);
  add('AUD-19', 'Imported test results are not paired with a result-hiding pipeline', 'high', pipes.failures, pipes.passNote, pipes.limitation);

  let trust = null;
  let trustErr = null;
  try { trust = loadTrust(workspace); } catch (err) { trustErr = err.message; }
  const approverFails = trustErr ? [trustErr] : [];
  if (trust) for (const r of reg.requirements) for (const a of r.approvals) {
    if (!approverAllowed(trust, a.reviewer).allowed) approverFails.push(`${r.id}: ${a.reviewer} is not on the approver list`);
  }
  add('AUD-20', 'Approvals are by someone on the approver list when trust.json exists', 'high', approverFails,
    trust ? 'Every approval names an approver in trust.json' : 'Not evaluated: no trust.json is installed',
    'Without trust.json this check does not fail the audit.');

  checks.sort((a, b) => a.id.localeCompare(b.id));
  const failed = checks.filter(c => c.status === 'fail');
  const sev = Object.fromEntries(SEVERITY_ORDER.map(k => [k, failed.filter(c => c.severity === k).length]));
  const verdict = sev.critical || sev.high ? 'FAIL' : sev.medium || sev.low ? 'PASS-WITH-FINDINGS' : 'PASS';
  const report = {
    schemaVersion: AUDIT_SCHEMA_VERSION,
    tool: 'intentsutra-ai',
    toolVersion: TOOL_VERSION,
    generatedAt: now(),
    source: {gitCommit: gitCommit(s.root)},
    projectId: reg.projectId,
    verdict,
    summary: {requirements: rows.length, checks: checks.length, passed: checks.length - failed.length, failed: failed.length, bySeverity: sev,
      attested: rows.filter(x => x.t.state === 'human-attested-evidence-linked').length, auditEvents: chain.count, auditChainHead: chain.lastHash ?? null},
    checks,
    requirements: rows.map(({r, t}) => ({id: r.id, revision: r.revision, state: t.state, contentHash: r.contentHash, staleEvidence: t.staleEvidenceCount, openQuestions: t.unansweredQuestions.length})),
    limitations: [
      'Local reviewer identity is self-attested; there is no SSO. The seal is a plain hash: it detects accidental edits, not forgery. Only a signature (audit --sign) checked with the signer\'s public key, or verify --against-workspace, can show who made a report or that it matches the workspace.',
      'Imported test-run and release outcomes are user-supplied claims; this tool never executes tests.',
      'The audit chain is tamper-evident for edits, not tamper-proof against a full rewrite.',
      'Secret redaction is heuristic. A PASS verdict is not a certification, legal opinion or proof that software is correct.',
      'AUD-18 and AUD-19 do not fail a workspace that has no intel bundle or no pipeline file. The note says not evaluated. intel-scan fails closed when the bundle is missing.',
      'AUD-20 does not fail a workspace that has no trust.json. The note says not evaluated.'
    ]
  };
  report.seal = sha256(canonical({...report, seal: undefined}));
  return report;
}

const SEAL_NOTE = 'sealIntact only means the file was not edited by accident. Anyone can recompute a seal, so it does not prove who made the report or that it matches a real workspace. Use --key (signature) and --against-workspace for that.';

/** Checks the seal. Optionally checks an Ed25519 signature against a trusted public key and the live workspace. */
export function verifyAuditReport(report, {signature, publicKey, workspace} = {}) {
  if (!report || report.schemaVersion !== AUDIT_SCHEMA_VERSION || typeof report.seal !== 'string') return {sealIntact: false, trusted: false, error: 'Not an IntentSutra audit report'};
  const {seal, ...rest} = report;
  const sealIntact = sha256(canonical({...rest, seal: undefined})) === seal;
  const out = {sealIntact, verdict: report.verdict, note: SEAL_NOTE};
  if (!sealIntact) { out.error = 'Seal mismatch: report was modified after generation'; out.trusted = false; return out; }
  let trusted = false;
  if (publicKey !== undefined) {
    out.signature = verifySignature(report, signature, publicKey);
    trusted = out.signature.valid;
  } else out.signature = signature ? {present: true, keyId: signature.keyId, checked: false, note: 'No --key given, so the signer was not checked.'} : {present: false};
  if (workspace !== undefined) {
    out.workspace = verifyAgainstWorkspace(report, workspace);
    trusted = (publicKey === undefined || trusted) && out.workspace.matches;
  }
  out.trusted = trusted && (publicKey !== undefined || workspace !== undefined);
  if (!out.trusted) out.trustNote = 'Not trusted: pass --key <public key> and/or --against-workspace to prove origin or match.';
  return out;
}

// ---------- signing (Ed25519, zero dependencies) ----------
export const keyId = publicKeyPem => sha256(crypto.createPublicKey(publicKeyPem).export({type: 'spki', format: 'der'})).slice(0, 16);

export function generateSigningKey() {
  const {publicKey, privateKey} = crypto.generateKeyPairSync('ed25519');
  return {publicPem: publicKey.export({type: 'spki', format: 'pem'}), privatePem: privateKey.export({type: 'pkcs8', format: 'pem'})};
}

export function signReport(report, privatePem) {
  let key;
  try { key = crypto.createPrivateKey(privatePem); if (key.asymmetricKeyType !== 'ed25519') throw new Error('not ed25519'); } catch { throw new IntentError('Signing key must be an Ed25519 private key in PEM form', 'INVALID_KEY'); }
  const pub = crypto.createPublicKey(key).export({type: 'spki', format: 'pem'});
  const signature = crypto.sign(null, Buffer.from(canonical(report)), key).toString('base64');
  return {schemaVersion: '1.0', alg: 'ed25519', keyId: keyId(pub), signedAt: now(), covers: 'canonical JSON of the whole report including its seal', publicKey: pub, signature};
}

export function verifySignature(report, sig, publicPem) {
  let key;
  try { key = crypto.createPublicKey(publicPem); if (key.asymmetricKeyType !== 'ed25519') throw new Error('not ed25519'); } catch { throw new IntentError('--key must be an Ed25519 public key in PEM form', 'INVALID_KEY'); }
  if (!sig || sig.alg !== 'ed25519' || typeof sig.signature !== 'string') return {valid: false, present: false, error: 'No signature file next to the report (audit-report.sig.json)'};
  let ok = false;
  try { ok = crypto.verify(null, Buffer.from(canonical(report)), key, Buffer.from(sig.signature, 'base64')); } catch { ok = false; }
  const id = keyId(publicPem);
  return ok ? {valid: true, present: true, keyId: id} : {valid: false, present: true, keyId: id, error: 'Signature does not match this report and this key. Do not trust the report.'};
}

// ---------- compare with the live workspace ----------
export function verifyAgainstWorkspace(report, workspace) {
  const {s} = load(workspace);
  const chain = verifyAudit(s.audit, {collect: true});
  const out = {chainValid: chain.valid, headInChain: false, advancedBy: 0, differences: [], matches: false};
  const head = report.summary?.auditChainHead, count = report.summary?.auditEvents;
  if (!chain.valid) { out.differences.push(`workspace audit chain is broken: ${chain.error}`); return out; }
  if (!Number.isInteger(count) || count < 0 || count > chain.count) { out.differences.push(`report claims ${count} audit event(s) but the workspace has ${chain.count}`); return out; }
  const atCount = count === 0 ? 'GENESIS' : chain.hashes[count - 1];
  out.headInChain = atCount === head;
  if (!out.headInChain) { out.differences.push('the report\'s audit chain head is not in this workspace\'s audit log'); return out; }
  out.advancedBy = chain.count - count;
  if (out.advancedBy) { out.note = `The workspace has ${out.advancedBy} newer audit event(s); the report is for an earlier state, so its verdict was not re-derived.`; out.matches = true; return out; }
  const fresh = runAudit(workspace);
  const cmp = (what, a, b) => { if (canonical(a) !== canonical(b)) out.differences.push(`${what}: report says ${JSON.stringify(a)}, workspace now gives ${JSON.stringify(b)}`); };
  cmp('verdict', report.verdict, fresh.verdict);
  cmp('summary', report.summary, fresh.summary);
  cmp('check results', report.checks?.map(c => [c.id, c.status]), fresh.checks.map(c => [c.id, c.status]));
  cmp('requirements', report.requirements, fresh.requirements);
  out.matches = out.differences.length === 0;
  return out;
}

function chainBlock(a) {
  const e = escapeHtml;
  const ladder = (a.requirements || []).map(r => `<li data-find="1"><code>${e(r.id)}</code> rev ${r.revision} · ${e(r.state)}${r.staleEvidence ? ' · stale evidence' : ''}${r.openQuestions ? ` · ${r.openQuestions} open question(s)` : ''}</li>`).join('') || '<li>No requirements.</li>';
  const counts = {};
  for (const r of a.requirements || []) counts[r.state] = (counts[r.state] || 0) + 1;
  const heat = Object.entries(counts).map(([k, n]) => `<li>${e(k)}: ${n}</li>`).join('') || '<li>No states.</li>';
  return `<h2>Requirement state ladder</h2><ol class="ladder">${ladder}</ol><h2>State heat</h2><ul>${heat}</ul><p>This ladder is the sealed summary: id, revision, state, stale evidence and open questions. It does not add an audit check.</p>`;
}

export function shareCopy(report) {
  const seen = new Map();
  const hid = v => {
    const s = String(v ?? '');
    if (!seen.has(s)) seen.set(s, sha256(s).slice(0, 12));
    return seen.get(s);
  };
  const ids = [report.projectId, ...(report.requirements || []).map(r => r.id)].filter(v => typeof v === 'string' && v.length > 0);
  let text = JSON.stringify(report);
  for (const id of ids.sort((a, b) => b.length - a.length)) text = text.split(id).join(hid(id));
  const copy = JSON.parse(text);
  copy.seal = 'omitted-share-copy';
  copy.limitations = [...(copy.limitations || []), 'Share copy: project and requirement ids are SHA-256 prefixes. The seal is omitted. Verify the original audit-report.json.'];
  return copy;
}

export function diffAuditReports(a, b) {
  const ids = [...new Set([...(a.checks || []).map(c => c.id), ...(b.checks || []).map(c => c.id)])];
  const changes = [];
  for (const id of ids) {
    const x = (a.checks || []).find(c => c.id === id);
    const y = (b.checks || []).find(c => c.id === id);
    if (!x) changes.push({id, change: 'only-in-second'});
    else if (!y) changes.push({id, change: 'only-in-first'});
    else if (x.status !== y.status) changes.push({id, from: x.status, to: y.status});
  }
  return {verdict: [a.verdict, b.verdict], changes};
}

export function auditMarkdown(a) {
  const L = ['# IntentSutra AI — Independent Audit Report', '',
    `**Verdict: ${a.verdict}** · Project \`${a.projectId}\` · Generated ${a.generatedAt}`, '',
    `Seal (SHA-256): \`${a.seal}\``, '',
    `Requirements ${a.summary.requirements} · Checks ${a.summary.checks} · Passed ${a.summary.passed} · Failed ${a.summary.failed} · Audit events ${a.summary.auditEvents} · Human-attested ${a.summary.attested}`, '',
    '> This is an evidence-integrity review. It is not a certification, a compliance opinion or proof that any requirement is implemented.', '',
    '## Checks', '', '| ID | Check | Severity | Result | Detail |', '| --- | --- | --- | --- | --- |'];
  for (const c of a.checks) L.push(`| ${c.id} | ${md(c.title)} | ${c.severity} | ${c.status.toUpperCase()} | ${md(c.note)} |`);
  const bad = a.checks.filter(c => c.status === 'fail');
  L.push('', '## Findings', '');
  if (!bad.length) L.push('No findings.');
  for (const c of bad) { L.push(`### ${c.id} — ${md(c.title)} (${c.severity})`, ''); for (const f of c.failures) L.push(`- ${md(f)}`); L.push(''); }
  L.push('## Requirements', '', '| ID | Rev | State | Stale links | Open questions |', '| --- | ---: | --- | ---: | ---: |');
  for (const r of a.requirements) L.push(`| ${md(r.id)} | ${r.revision} | ${md(r.state)} | ${r.staleEvidence} | ${r.openQuestions} |`);
  L.push('', '## Limitations', ''); for (const x of a.limitations) L.push(`- ${x}`);
  const lim = a.checks.filter(c => c.limitation); if (lim.length) { L.push('', '### Per-check limits', ''); for (const c of lim) L.push(`- ${c.id}: ${md(c.limitation)}`); }
  return L.join('\n') + '\n';
}

export function auditHtml(a) {
  const e = escapeHtml, cls = v => v === 'FAIL' ? 'bad' : v === 'PASS' ? 'ok' : 'warn';
  const rows = a.checks.map(c => `<tr data-find="1"><th scope="row"><code>${e(c.id)}</code></th><td>${e(c.title)}</td><td>${e(c.severity)}</td><td class="${c.status === 'pass' ? 'ok' : 'bad'}">${c.status === 'pass' ? '✔ PASS' : '✖ FAIL'}</td><td>${e(c.note)}</td></tr>`).join('');
  const bad = a.checks.filter(c => c.status === 'fail').map(c => `<section><h3>${e(c.id)} · ${e(c.title)} <small>(${e(c.severity)})</small></h3><ul>${c.failures.map(f => `<li>${e(f)}</li>`).join('')}</ul></section>`).join('') || '<p>No findings.</p>';
  const reqs = a.requirements.map(r => `<tr data-find="1"><td><code>${e(r.id)}</code></td><td>${r.revision}</td><td>${e(r.state)}</td><td>${r.staleEvidence}</td><td>${r.openQuestions}</td></tr>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>IntentSutra AI — Audit Report</title><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'unsafe-inline'; base-uri 'none'"><style>:root{color-scheme:light dark;--bg:#FDF8FA;--fg:#1F1218;--card:#fff;--line:#EBD5DF;--ok:#0a6b3a;--bad:#b3261e;--warn:#8a5a00;--accent:#9F1A55}@media(prefers-color-scheme:dark){:root{--bg:#170B12;--fg:#F8ECF1;--card:#22111A;--line:#3A2230;--ok:#4cd08a;--bad:#ff8a80;--warn:#f2c14e;--accent:#FF8FB8}}body{font:16px/1.55 system-ui,Segoe UI,Arial,sans-serif;background:var(--bg);color:var(--fg);max-width:1100px;margin:auto;padding:1.5rem}header,main{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:1.4rem;margin-bottom:1.2rem}h1{margin:.2rem 0}.verdict{display:inline-block;font-weight:700;padding:.3rem .9rem;border-radius:999px;border:2px solid currentColor}.ok{color:var(--ok)}.bad{color:var(--bad)}.warn{color:var(--warn)}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid var(--line);padding:.55rem;text-align:left;vertical-align:top}.wrap{overflow-x:auto}code{overflow-wrap:anywhere}.note{border-left:4px solid var(--warn);padding:.6rem 1rem;background:color-mix(in srgb,var(--warn) 12%,transparent)}:focus-visible{outline:3px solid #2a7de1;outline-offset:2px}.sticky{position:sticky;top:0;background:var(--card);padding:.35rem 0}@media(max-width:700px){body{padding:1rem}}@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}@media print{body{background:#fff;color:#000}header,main{box-shadow:none}}</style></head><body><header><svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="15" fill="#9F1A55"/><path d="M18 14V50" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"/><path d="M29 34L37 42L51 23" fill="none" stroke="#FFC7DC" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg><p>IntentSutra AI · by Vatsal Shah</p><h1>Independent Audit Report</h1><p><span class="verdict ${cls(a.verdict)}">${e(a.verdict)}</span></p><p>Project <code>${e(a.projectId)}</code> · ${e(a.generatedAt)}</p><p>Seal SHA-256: <code>${e(a.seal)}</code></p><p>${a.summary.requirements} requirements · ${a.summary.passed}/${a.summary.checks} checks passed · ${a.summary.auditEvents} audit events · ${a.summary.attested} human-attested</p></header><main><p class="note">Evidence-integrity review only — not a certification, compliance opinion, or proof that any requirement is implemented.</p><p class="sticky">${e(a.verdict)} · ${a.summary.passed}/${a.summary.checks} checks</p><label>Filter <input id="find" type="search" aria-label="Filter checks and requirements"></label><h2>Checks</h2><div class="wrap" role="region" aria-label="Audit checks" tabindex="0"><table><thead><tr><th scope="col">ID</th><th scope="col">Check</th><th scope="col">Severity</th><th scope="col">Result</th><th scope="col">Detail</th></tr></thead><tbody>${rows}</tbody></table></div><h2>Findings</h2>${bad}<h2>Requirements</h2><div class="wrap" role="region" aria-label="Requirements" tabindex="0"><table><thead><tr><th scope="col">ID</th><th scope="col">Rev</th><th scope="col">State</th><th scope="col">Stale links</th><th scope="col">Open questions</th></tr></thead><tbody>${reqs}</tbody></table></div>${chainBlock(a)}<h2>Limitations</h2><ul>${a.limitations.map(x => `<li>${e(x)}</li>`).join('')}</ul></main><script>var box=document.getElementById('find');if(box)box.addEventListener('input',function(){var q=this.value.toLowerCase();document.querySelectorAll('[data-find]').forEach(function(el){el.hidden=q.length>0&&el.textContent.toLowerCase().indexOf(q)<0;});});</script></body></html>`;
}

export function writeAuditReports(workspace, outDir, {signingKeyPem, anonymise = false} = {}) {
  const {s} = load(workspace);
  const target = path.resolve(s.root, outDir ?? path.join('.intentsutra', 'reports'));
  if (target !== s.root && !target.startsWith(s.root + path.sep)) throw new IntentError('Report path outside workspace', 'PATH_ESCAPE');
  for (let p = target; p !== s.root && p.startsWith(s.root + path.sep); p = path.dirname(p)) {
    if (fs.existsSync(p) && fs.lstatSync(p).isSymbolicLink()) throw new IntentError('Symlink report directory refused', 'UNSAFE_OUTPUT');
  }
  fs.mkdirSync(target, {recursive: true});
  // The lock keeps the registry and the audit log in step while they are read.
  const report = withLock(s, () => runAudit(workspace));
  const files = {json: path.join(target, 'audit-report.json'), markdown: path.join(target, 'audit-report.md'), html: path.join(target, 'audit-report.html')};
  writeTextAtomic(files.json, JSON.stringify(report, null, 2) + '\n');
  writeTextAtomic(files.markdown, auditMarkdown(report));
  writeTextAtomic(files.html, auditHtml(report));
  if (anonymise) {
    const share = shareCopy(report);
    files.shareMarkdown = path.join(target, 'audit-report.share.md');
    files.shareHtml = path.join(target, 'audit-report.share.html');
    writeTextAtomic(files.shareMarkdown, auditMarkdown(share));
    writeTextAtomic(files.shareHtml, auditHtml(share));
  }
  if (signingKeyPem !== undefined) {
    files.signature = path.join(target, 'audit-report.sig.json');
    writeTextAtomic(files.signature, JSON.stringify(signReport(report, signingKeyPem), null, 2) + '\n');
  }
  return {report, files};
}
