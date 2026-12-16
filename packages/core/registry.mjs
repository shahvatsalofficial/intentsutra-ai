// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import fs from 'node:fs';
import path from 'node:path';
import {workspaceState, readJson, parseJson, isPlainObject, readFileBounded, inside, writeJsonAtomic, hashObject, sha256, now, safeText} from './common.mjs';
import {IntentError} from './errors.mjs';
import {normalizeWithReport, parseMarkdownDocument, buildRequirement, unanswered, draftAcceptance, validateRegistry, CONTENT_KEYS} from './requirements.mjs';
import {appendAudit} from './audit.mjs';
import {withLock, transaction, commitRegistry} from './store.mjs';
import {checkEvidenceFile, evaluateTestRun} from './evidence.mjs';
import {loadPolicy} from './policy.mjs';
import {assertNoHidden} from './unicode.mjs';
import {signApproval, verifyApproval} from './identity.mjs';

export const LINK_KINDS = ['code', 'test', 'test-run', 'release', 'ticket', 'pr'];
const FILE_KINDS = ['code', 'test', 'test-run', 'release'];
const TEXT_EXT = ['.md', '.txt', '.feature'];
const posix = p => p.split(path.sep).join('/');

// ---------- small helpers ----------
export const activeSet = (r, target) => new Set((r.voids ?? []).filter(v => v.target === target).map(v => v.index));
export const reviewerName = v => String(v ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
const reviewerKey = v => reviewerName(v).toLocaleLowerCase('en');

function findReq(reg, id) {
  const r = reg.requirements.find(x => x.id === id);
  if (!r) throw new IntentError('Requirement not found', 'NOT_FOUND');
  return r;
}

function checkReviewer(s, raw, label = 'reviewer') {
  const name = reviewerName(raw);
  if (!name) throw new IntentError(`Missing ${label}`, 'APPROVAL_REQUIRED');
  assertNoHidden(name, label);
  if (fs.existsSync(s.reviewers)) {
    const data = readJson(s.reviewers);
    const allowed = Array.isArray(data?.reviewers) ? data.reviewers.filter(x => typeof x === 'string').map(reviewerKey) : null;
    if (!allowed) throw new IntentError('.intentsutra/reviewers.json must look like {"reviewers": ["Name"]}', 'INVALID_JSON');
    if (!allowed.includes(reviewerKey(name))) throw new IntentError(`"${name}" is not on the reviewer allow-list (.intentsutra/reviewers.json)`, 'REVIEWER_NOT_ALLOWED');
  }
  return name;
}

function cleanNote(raw, max, label, privacy) {
  const t = String(raw ?? '').trim();
  assertNoHidden(t, label);
  return safeText(t, max, {privacy});
}

// ---------- lifecycle ----------
export function init(workspace) {
  const s = workspaceState(workspace);
  fs.mkdirSync(s.dir, {recursive: true, mode: 0o700});
  return withLock(s, () => {
    if (fs.existsSync(s.registry)) throw new IntentError('Already initialized', 'ALREADY_INITIALIZED');
    const reg = {schemaVersion: '1.0', projectId: 'intent-' + sha256(s.root).slice(0, 10), createdAt: now(), requirements: []};
    writeJsonAtomic(s.registry, reg);
    appendAudit(s.audit, 'registry.initialized', {projectId: reg.projectId});
    return reg;
  });
}

export function load(workspace) {
  const s = workspaceState(workspace);
  if (!fs.existsSync(s.registry)) throw new IntentError('Run init first', 'NOT_INITIALIZED');
  const reg = readJson(s.registry);
  validateRegistry(reg);
  return {s, reg};
}

const tx = (workspace, fn, opts) => transaction(workspace, s => {
  const reg = readJson(s.registry);
  validateRegistry(reg);
  return fn(s, reg);
}, opts);

// ---------- ingest / review / revise ----------
export function ingest(workspace, file, opts = {}) {
  return tx(workspace, (s, reg) => {
    const full = inside(s.root, file);
    const content = readFileBounded(full);
    const ext = path.extname(full).toLowerCase();
    const warnings = [];
    let items;
    if (ext === '.json') {
      const parsed = parseJson(content);
      items = Array.isArray(parsed) ? parsed : isPlainObject(parsed) ? (parsed.requirements ?? [parsed]) : null;
      if (!Array.isArray(items) || items.length > 500) throw new IntentError('JSON must be a requirement object or an array of at most 500', 'INVALID_INPUT');
    } else if (TEXT_EXT.includes(ext)) {
      const doc = parseMarkdownDocument(content);
      items = doc.items; warnings.push(...doc.warnings);
      if (items.length > 500) throw new IntentError('At most 500 requirements per file', 'INVALID_INPUT');
    } else throw new IntentError('Only .json/.md/.txt/.feature inputs supported', 'UNSUPPORTED_INPUT');

    const added = [], skipped = [], incoming = new Set(), masked = [];
    const source = {kind: ext === '.json' ? 'json-import' : 'markdown-import', path: posix(path.relative(s.root, full)), sha256: sha256(content), importedAt: now(), trust: 'untrusted-input'};
    for (const item of items) {
      const {rec, stripped, warnings: w} = buildRequirement(item, isPlainObject(item) ? item.id : undefined, opts);
      if (incoming.has(rec.id)) throw new IntentError('Duplicate ID in import', 'DUPLICATE_ID');
      incoming.add(rec.id);
      for (const x of stripped) warnings.push(`${rec.id}: removed ${x.count} hidden character(s) from "${x.field}"`);
      warnings.push(...w.map(m => `${rec.id}: ${m}`));
      const existing = reg.requirements.find(r => r.id === rec.id);
      if (existing) {
        if (existing.contentHash !== rec.contentHash) throw new IntentError(`ID ${rec.id} already exists with different content; use revise`, 'ID_CONFLICT');
        skipped.push(rec.id);
        continue;
      }
      rec.source = {...source};
      reg.requirements.push(rec);
      added.push(rec.id);
      for (const r of rec.redactions ?? []) masked.push({id: rec.id, ...r});
    }
    if (added.length) commitRegistry(s, reg, 'requirements.ingested', {added, sourceHash: source.sha256, ...(masked.length ? {masked: masked.length} : {})});
    return {added, skipped, total: reg.requirements.length, ...(warnings.length ? {warnings} : {}), ...(masked.length ? {masked} : {})};
  });
}

export function getRequirement(workspace, id) {
  return findReq(load(workspace).reg, id);
}

export function review(workspace, id) {
  const r = getRequirement(workspace, id);
  return {id: r.id, revision: r.revision, questions: r.questions, draftAcceptance: r.draftAcceptance, maskedFields: r.redactions ?? [], approval: 'not automatically approved'};
}

export function revise(workspace, id, file, opts = {}) {
  return tx(workspace, (s, reg) => {
    const req = findReq(reg, id);
    if (opts.expectedRevision !== undefined && Number(opts.expectedRevision) !== req.revision) throw new IntentError('Expected revision mismatch', 'STALE_REVISION');
    const full = inside(s.root, file), content = readFileBounded(full);
    const warnings = [];
    let data;
    if (path.extname(full).toLowerCase() === '.json') data = parseJson(content);
    else {
      const doc = parseMarkdownDocument(content);
      warnings.push(...doc.warnings);
      data = doc.items;
    }
    if (Array.isArray(data)) {
      if (data.length !== 1) throw new IntentError('Revision file must contain exactly one requirement', 'INVALID_REVISION');
      data = data[0];
    }
    const {item, redactions, stripped} = normalizeWithReport(data, opts);
    for (const x of stripped) warnings.push(`removed ${x.count} hidden character(s) from "${x.field}"`);
    const nextHash = hashObject(item);
    if (nextHash === req.contentHash) return {id, revision: req.revision, changed: false, ...(warnings.length ? {warnings} : {})};
    req.history.push({revision: req.revision, contentHash: req.contentHash, changedAt: now(), snapshot: Object.fromEntries(CONTENT_KEYS.filter(k => req[k] !== undefined).map(k => [k, req[k]]))});
    delete req.owner; delete req.priority; delete req.redactions;
    Object.assign(req, item);
    if (redactions.length) req.redactions = redactions;
    req.revision++;
    req.contentHash = nextHash;
    req.questions = unanswered(item);
    req.draftAcceptance = draftAcceptance(item);
    req.source = {kind: 'revision-import', path: posix(path.relative(s.root, full)), sha256: sha256(content), importedAt: now(), trust: 'untrusted-input'};
    commitRegistry(s, reg, 'requirement.revised', {id, revision: req.revision, previousHash: req.history.at(-1).contentHash, newHash: nextHash});
    return {id, revision: req.revision, changed: true, staleLinks: req.links.filter(l => l.revision !== req.revision).length, ...(warnings.length ? {warnings} : {})};
  });
}

// ---------- approvals ----------
function humanGate(r, {reviewer, note, revision, confirmHuman}, code, what) {
  if (!confirmHuman || !reviewer || !note || Number(revision) !== r.revision) throw new IntentError(`Explicit human confirmation, reviewer, note and exact revision required for ${what}`, code);
}

export function approve(workspace, id, input) {
  return tx(workspace, (s, reg) => {
    const r = findReq(reg, id);
    humanGate(r, input, 'APPROVAL_REQUIRED', 'approval');
    const reviewer = checkReviewer(s, input.reviewer);
    const note = cleanNote(input.note, 600, 'note', input.privacy);
    const voided = activeSet(r, 'approval');
    if (r.approvals.some((a, i) => !voided.has(i) && a.revision === r.revision && reviewerKey(a.reviewer) === reviewerKey(reviewer))) throw new IntentError(`${reviewer} already approved revision ${r.revision}. If that was a mistake, run revoke first`, 'DUPLICATE_APPROVAL');
    const entry = {revision: r.revision, reviewer: safeText(reviewer, 120), note, time: now(), kind: input.privateKeyPem ? 'local-signed-approval' : 'local-self-attested-approval', identityVerified: false};
    if (typeof input.privateKeyPem === 'string') {
      entry.signature = signApproval(entry, input.privateKeyPem);
      entry.identityVerified = true;
      if (!verifyApproval(entry)) throw new IntentError('Approval signature did not verify', 'SIGNATURE_INVALID');
    }
    r.approvals.push(entry);
    commitRegistry(s, reg, 'requirement.approval-self-attested', {id, revision: r.revision, reviewer: entry.reviewer});
    return {...entry, n: r.approvals.length};
  });
}

// ---------- evidence ----------
function buildLink(s, r, {kind, ref, outcome, allowSensitive, privacy}) {
  if (!LINK_KINDS.includes(kind)) throw new IntentError('Unsupported link kind', 'INVALID_KIND');
  if (typeof ref !== 'string' || ref.length > 400 || !ref.trim()) throw new IntentError('Invalid reference', 'INVALID_REF');
  assertNoHidden(ref, 'ref');
  if (outcome !== undefined && !['test-run', 'release'].includes(kind)) throw new IntentError(`--outcome does not apply to ${kind} evidence`, 'INVALID_OUTCOME');
  const e = {kind, ref: safeText(ref, 400, {privacy}), revision: r.revision, time: now(), provenance: 'unverified-reference', outcome: 'unknown'};
  if (!FILE_KINDS.includes(kind)) return e;
  const full = inside(s.root, ref);
  const content = readFileBounded(full, kind === 'test-run' ? 20 * 1024 * 1024 : undefined);
  e.ref = posix(path.relative(s.root, full));
  const check = checkEvidenceFile(e.ref, content, {kind, allowSensitive});
  if (check.sensitiveOverride) e.sensitiveOverride = true;
  e.sha256 = sha256(content);
  e.provenance = 'local-file-hash-observed';
  if (kind === 'test-run') {
    const {summary, outcome: computed} = evaluateTestRun(content, outcome);
    e.outcome = computed;
    if (summary) { e.testSummary = summary; e.provenance = 'parsed-test-result-file-not-independently-verified'; }
    else e.provenance = 'unparsed-test-file-hash-only-not-independently-verified';
  }
  if (kind === 'release') {
    if (!['released', 'blocked', 'unknown'].includes(outcome)) throw new IntentError('release needs released|blocked|unknown outcome', 'INVALID_OUTCOME');
    e.outcome = outcome;
    e.provenance = 'user-imported-release-claim-not-independently-verified';
  }
  return e;
}

export function link(workspace, id, input) {
  return tx(workspace, (s, reg) => {
    const r = findReq(reg, id);
    if (Number(input.revision) !== r.revision) throw new IntentError('Revision mismatch; evidence must be revision-bound', 'STALE_REVISION');
    const e = buildLink(s, r, input);
    r.links.push(e);
    commitRegistry(s, reg, 'evidence.linked', {id, kind: e.kind, revision: r.revision, sha256: e.sha256 ?? null, provenance: e.provenance, ...(e.sensitiveOverride ? {sensitiveOverride: true} : {}), ...(e.testSummary ? {outcome: e.outcome, total: e.testSummary.total} : {})});
    return {...e, n: r.links.length};
  });
}

// ---------- attestation ----------
export function currentEvidence(s, r) {
  const voided = activeSet(r, 'link');
  return r.links.filter((l, i) => {
    if (voided.has(i) || l.revision !== r.revision) return false;
    if (!l.sha256) return true;
    try { return sha256(readFileBounded(inside(s.root, l.ref), l.kind === 'test-run' ? 20 * 1024 * 1024 : undefined)) === l.sha256; } catch { return false; }
  });
}

export function attest(workspace, id, input) {
  return tx(workspace, (s, reg) => {
    const r = findReq(reg, id);
    humanGate(r, input, 'ATTESTATION_REQUIRED', 'attestation');
    const reviewer = checkReviewer(s, input.reviewer);
    const note = cleanNote(input.note, 600, 'note', input.privacy);
    const policy = loadPolicy();
    const cur = currentEvidence(s, r);
    const voidedApprovals = activeSet(r, 'approval');
    const approved = r.approvals.some((a, i) => !voidedApprovals.has(i) && a.revision === r.revision);
    const missing = [];
    if (policy.attestationRequires.approvalForCurrentRevision && !approved) missing.push('a current approval');
    for (const need of policy.attestationRequires.evidence) if (!cur.some(l => l.kind === need.kind && (need.outcome === null || l.outcome === need.outcome))) missing.push(need.outcome ? `${need.kind} evidence with outcome ${need.outcome}` : `${need.kind} evidence`);
    if (missing.length) throw new IntentError(`Need current approval, code, imported passed test-run and imported release evidence; missing: ${missing.join(', ')}`, 'INSUFFICIENT_EVIDENCE');
    const voidedAtt = activeSet(r, 'attestation');
    if (r.attestations.some((a, i) => !voidedAtt.has(i) && a.revision === r.revision && reviewerKey(a.reviewer) === reviewerKey(reviewer))) throw new IntentError(`${reviewer} already attested revision ${r.revision}. If that was a mistake, run revoke first`, 'DUPLICATE_APPROVAL');
    const entry = {revision: r.revision, reviewer: safeText(reviewer, 120), note, time: now(), kind: 'local-self-attested-review', identityVerified: false};
    r.attestations.push(entry);
    commitRegistry(s, reg, 'requirement.human-attested', {id, revision: r.revision, reviewer: entry.reviewer});
    return {...entry, n: r.attestations.length};
  });
}

// ---------- corrections: revoke / unlink / supersede ----------
const VOID_TARGETS = {approval: 'approvals', attestation: 'attestations', link: 'links'};

function makeVoid(s, r, {target, n, reason, reviewer, privacy}) {
  const list = r[VOID_TARGETS[target]];
  const index = Number(n) - 1;
  if (!Number.isInteger(index) || index < 0 || index >= list.length) throw new IntentError(`There is no ${target} number ${n}. Run \`intentsutra trace\` to see the numbers`, 'INVALID_VOID');
  if (activeSet(r, target).has(index)) throw new IntentError(`${target} number ${n} is already revoked`, 'INVALID_VOID');
  const why = cleanNote(reason, 600, 'reason', privacy);
  if (!why) throw new IntentError('A reason is required', 'INVALID_VOID');
  return {target, index, revision: r.revision, reason: why, reviewer: checkReviewer(s, reviewer), time: now(), kind: 'local-self-attested-void', identityVerified: false};
}

export function revoke(workspace, id, input) {
  return tx(workspace, (s, reg) => {
    const r = findReq(reg, id);
    if (!input.confirmHuman || !input.reviewer || !input.reason) throw new IntentError('Explicit human confirmation, reviewer and reason required to revoke', 'APPROVAL_REQUIRED');
    if (!VOID_TARGETS[input.target]) throw new IntentError('Choose --approval N, --attestation N or --link N', 'INVALID_VOID');
    const v = makeVoid(s, r, input);
    (r.voids ??= []).push(v);
    commitRegistry(s, reg, 'requirement.entry-voided', {id, target: v.target, index: v.index, revision: r.revision, reviewer: v.reviewer});
    return {...v, n: v.index + 1, note: 'The original entry stays in the registry and audit log; it no longer counts.'};
  });
}

export function supersede(workspace, id, input) {
  return tx(workspace, (s, reg) => {
    const r = findReq(reg, id);
    if (!input.confirmHuman || !input.reviewer || !input.reason) throw new IntentError('Explicit human confirmation, reviewer and reason required to supersede', 'APPROVAL_REQUIRED');
    if (Number(input.revision) !== r.revision) throw new IntentError('Revision mismatch; evidence must be revision-bound', 'STALE_REVISION');
    const old = r.links[Number(input.n) - 1];
    const v = makeVoid(s, r, {...input, target: 'link'});
    const e = buildLink(s, r, {kind: old.kind, ref: input.ref, outcome: input.outcome, allowSensitive: input.allowSensitive, privacy: input.privacy});
    r.links.push(e);
    v.replacedByLink = r.links.length - 1;
    (r.voids ??= []).push(v);
    commitRegistry(s, reg, 'evidence.superseded', {id, kind: e.kind, revision: r.revision, voided: v.index, sha256: e.sha256 ?? null, reviewer: v.reviewer, ...(e.sensitiveOverride ? {sensitiveOverride: true} : {})});
    return {replaced: v.index + 1, new: {...e, n: r.links.length}};
  });
}

// ---------- migrate ----------
const LISTS = ['approvals', 'attestations', 'links', 'history'];
export const MIGRATIONS = [
  {id: 'schema-version-string', run(reg, log) { if (reg.schemaVersion === 1 || reg.schemaVersion === '1') { log('schemaVersion', 'set to "1.0"'); reg.schemaVersion = '1.0'; } }},
  {id: 'add-missing-lists', run(reg, log) {
    for (const [i, r] of (Array.isArray(reg.requirements) ? reg.requirements : []).entries()) {
      if (!isPlainObject(r)) continue;
      for (const k of LISTS) if (r[k] === undefined) { r[k] = []; log(`requirements[${i}].${k}`, 'added empty list'); }
    }
  }},
  {id: 'rebuild-derived-fields', run(reg, log) {
    for (const [i, r] of (Array.isArray(reg.requirements) ? reg.requirements : []).entries()) {
      if (!isPlainObject(r) || typeof r.title !== 'string') continue;
      const item = Object.fromEntries(CONTENT_KEYS.filter(k => r[k] !== undefined).map(k => [k, r[k]]));
      if (r.questions === undefined) { r.questions = unanswered({actor: '', trigger: '', behavior: '', constraints: [], acceptance: [], ...item}); log(`requirements[${i}].questions`, 'rebuilt from content'); }
      if (r.draftAcceptance === undefined) { r.draftAcceptance = draftAcceptance({actor: '', trigger: '', behavior: '', constraints: [], acceptance: [], ...item}); log(`requirements[${i}].draftAcceptance`, 'rebuilt from content'); }
    }
  }},
  {id: 'link-outcome-default', run(reg, log) {
    for (const [i, r] of (Array.isArray(reg.requirements) ? reg.requirements : []).entries()) for (const [j, l] of (Array.isArray(r?.links) ? r.links : []).entries()) if (isPlainObject(l) && l.outcome === undefined) { l.outcome = 'unknown'; log(`requirements[${i}].links[${j}].outcome`, 'set to "unknown"'); }
  }}
];

/** Shows (and with write: true applies) the fixes that bring an older or hand-edited registry to the current shape. */
export function migrate(workspace, {write = false} = {}) {
  const s = workspaceState(workspace);
  if (!fs.existsSync(s.registry)) throw new IntentError('Run init first', 'NOT_INITIALIZED');
  const run = () => {
    const reg = readJson(s.registry);
    const changes = [];
    for (const m of MIGRATIONS) m.run(reg, (at, what) => changes.push({migration: m.id, at, change: what}));
    let errors = [];
    try { validateRegistry(reg); } catch (e) { errors = e.details ?? [e.message]; }
    if (errors.length) throw new IntentError(`The registry still does not match the schema after the automatic fixes: ${errors.slice(0, 3).join('; ')}. Fix those fields by hand`, 'MIGRATION_UNSAFE', {errors, changes});
    if (!changes.length) return {changed: false, changes, message: 'Registry already matches the current schema.'};
    if (!write) return {changed: false, wouldChange: changes.length, changes, next: 'Run again with --write to apply (the change is recorded in the audit log).'};
    commitRegistry(s, reg, 'registry.migrated', {changes: changes.length, migrations: [...new Set(changes.map(c => c.migration))]});
    return {changed: true, changes};
  };
  return write ? transaction(workspace, () => run()) : run();
}

