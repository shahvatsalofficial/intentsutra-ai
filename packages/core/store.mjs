// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Workspace lock, write-ahead journal, crash recovery and `repair`.
// A change is: take the lock -> write journal (new registry + audit event) -> write registry -> append event -> drop journal.
// A crash at any step is rolled forward or cleaned up by the next command that takes the lock.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {workspaceState, writeJsonAtomic, writeTextAtomic, sha256, canonical, now, retryFs} from './common.mjs';
import {IntentError} from './errors.mjs';
import {verifyAudit, appendAudit, appendEventLine, diagnoseAudit, buildEvent, crashPoint} from './audit.mjs';

export const LOCK_STALE_MS = 60_000;
export const LOCK_WAIT_MS = 20_000;

const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.max(1, Math.floor(ms)));
const pidAlive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const readLock = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };

export function lockStatus(s) {
  if (!fs.existsSync(s.lock)) return null;
  const info = readLock(s.lock);
  let mtime = 0;
  try { mtime = fs.statSync(s.lock).mtimeMs; } catch { return null; }
  const age = Date.now() - (info?.time ?? mtime);
  const sameHost = info?.host === os.hostname();
  const holderDead = Boolean(info && sameHost && Number.isInteger(info.pid) && !pidAlive(info.pid));
  return {info, age, stale: holderDead || age > LOCK_STALE_MS, holderDead};
}

export function acquire(s, {waitMs = LOCK_WAIT_MS} = {}) {
  fs.mkdirSync(s.dir, {recursive: true, mode: 0o700});
  const token = crypto.randomBytes(8).toString('hex');
  const body = JSON.stringify({pid: process.pid, host: os.hostname(), token, time: Date.now()});
  const deadline = Date.now() + waitMs;
  let delay = 4;
  for (;;) {
    try {
      const fd = fs.openSync(s.lock, 'wx', 0o600);
      try { fs.writeSync(fd, body); } finally { fs.closeSync(fd); }
      return token;
    } catch (e) { if (!lockContended(e.code)) throw e; }
    const st = lockStatus(s);
    if (st?.stale) {
      // Break a dead or expired lock. Re-read first so a lock that was just renewed by someone else is left alone.
      const again = readLock(s.lock);
      if ((again?.token ?? null) === (st.info?.token ?? null)) {
        try { fs.renameSync(s.lock, `${s.lock}.stale-${crypto.randomBytes(4).toString('hex')}`); } catch { /* someone else broke it first */ }
        for (const f of fs.readdirSync(s.dir)) if (/^lock\.stale-/.test(f)) try { fs.unlinkSync(path.join(s.dir, f)); } catch { /* ignore */ }
      }
      continue;
    }
    if (Date.now() > deadline) throw new IntentError(`Workspace is locked by process ${st?.info?.pid ?? 'unknown'} (running ${Math.round((st?.age ?? 0) / 1000)}s). Wait for it to finish; if it crashed, run \`intentsutra repair\``, 'WORKSPACE_LOCKED');
    sleep(delay + Math.random() * delay);
    delay = Math.min(delay * 2, 120);
  }
}

export function lockContended(code) {
  return code === 'EEXIST' || code === 'EPERM' || code === 'EBUSY' || code === 'EACCES';
}

export function release(s, token) {
  const info = readLock(s.lock);
  if (info?.token === token) try { fs.unlinkSync(s.lock); } catch { /* already gone */ }
}

export function withLock(s, fn, opts) {
  const token = acquire(s, opts);
  try { return fn(); } finally { release(s, token); }
}

// ---------- recovery ----------
export function quarantineFile(s, name, content) {
  fs.mkdirSync(s.quarantine, {recursive: true, mode: 0o700});
  const file = path.join(s.quarantine, `${now().replace(/[:.]/g, '-')}-${name}`);
  writeTextAtomic(file, content);
  return path.relative(s.dir, file).split(path.sep).join('/');
}

function dropTornTail(s) {
  const content = fs.readFileSync(s.audit, 'utf8');
  const cut = content.lastIndexOf('\n') + 1;
  const where = quarantineFile(s, 'audit-torn-tail.txt', content.slice(cut));
  writeTextAtomic(s.audit, content.slice(0, cut));
  return where;
}

/** Call while holding the lock. Returns the list of things it fixed. */
export function recover(s) {
  const actions = [];
  if (!fs.existsSync(s.journal)) return actions;
  let journal;
  try { journal = JSON.parse(fs.readFileSync(s.journal, 'utf8')); } catch { /* handled below */ }
  if (!journal?.event?.hash || !journal.registry) {
    const where = quarantineFile(s, 'journal-unreadable.json', fs.readFileSync(s.journal, 'utf8'));
    fs.unlinkSync(s.journal);
    throw new IntentError(`An unreadable write journal was moved to .intentsutra/${where}. Run \`intentsutra repair\` and check the registry`, 'REPAIR_FAILED');
  }
  let chain = verifyAudit(s.audit);
  if (!chain.valid && chain.tornTail) { actions.push(`removed a half-written audit line (kept in .intentsutra/${dropTornTail(s)})`); chain = verifyAudit(s.audit); }
  if (!chain.valid) throw new IntentError('Audit chain invalid while recovering an interrupted write; run `intentsutra repair`', 'AUDIT_TAMPER');
  if (chain.lastHash === journal.event.hash) actions.push('finished an interrupted write (audit event was already saved)');
  else if (chain.lastHash === journal.event.prevHash) { appendEventLine(s.audit, journal.event); actions.push(`finished an interrupted write (replayed "${journal.event.action}")`); }
  else {
    const where = quarantineFile(s, 'journal-conflict.json', JSON.stringify(journal, null, 2));
    fs.unlinkSync(s.journal);
    throw new IntentError(`The write journal no longer matches the audit chain; it was moved to .intentsutra/${where}`, 'REPAIR_FAILED');
  }
  writeJsonAtomic(s.registry, journal.registry);
  fs.unlinkSync(s.journal);
  return actions;
}

/** The one write path for registry changes. Call while holding the lock. */
export function commitRegistry(s, reg, action, details) {
  const chain = verifyAudit(s.audit);
  if (!chain.valid) throw new IntentError('Audit chain invalid; refusing mutation. Run `intentsutra repair` to see what is wrong', 'AUDIT_TAMPER');
  const event = buildEvent(chain.lastHash, action, details);
  writeJsonAtomic(s.journal, {registry: reg, event});
  crashPoint('after-journal');
  writeJsonAtomic(s.registry, reg);
  crashPoint('after-registry');
  appendEventLine(s.audit, event);
  crashPoint('after-audit');
  fs.unlinkSync(s.journal);
  return reg;
}

function snapshotLocked(s) {
  const dir = path.join(s.dir, 'snapshots');
  fs.mkdirSync(dir, {recursive: true});
  const n = fs.readdirSync(dir).filter(f => /^\d+\.json$/.test(f)).length + 1;
  retryFs(() => fs.copyFileSync(s.registry, path.join(dir, `${n}.json`)));
}

export function transaction(workspace, fn, opts) {
  const s = workspaceState(workspace);
  if (!fs.existsSync(s.registry)) throw new IntentError('Run init first', 'NOT_INITIALIZED');
  return withLock(s, () => {
    recover(s);
    if (opts?.snapshot !== false) snapshotLocked(s);
    return fn(s);
  }, opts);
}

// ---------- repair ----------
function relink(events) {
  let prev = 'GENESIS';
  return events.map(({event}) => {
    const {hash: _old, ...base} = event;
    const next = {...base, prevHash: prev};
    const hash = sha256(canonical(next));
    prev = hash;
    return {...next, hash};
  });
}

/**
 * Explains and, with confirmHuman, repairs faults. Never deletes history: originals go to .intentsutra/quarantine.
 * Fixes: stale lock, interrupted write (journal), half-written last audit line, events whose links are out of order
 * but whose content is intact (older parallel runs). Refuses when any event's own content hash does not match.
 */
export function repair(workspace, {confirmHuman = false} = {}) {
  const s = workspaceState(workspace);
  if (!fs.existsSync(s.dir)) throw new IntentError('Run init first', 'NOT_INITIALIZED');
  const staleBefore = lockStatus(s);
  return withLock(s, () => {
    const result = {actions: [], findings: [], chain: null, repaired: false};
    if (staleBefore?.stale) result.actions.push(`cleared a ${staleBefore.holderDead ? 'dead' : 'expired'} lock left by process ${staleBefore.info?.pid ?? 'unknown'}`);
    result.actions.push(...recover(s));
    let chain = verifyAudit(s.audit);
    if (!chain.valid && chain.tornTail) { result.actions.push(`removed a half-written audit line (kept in .intentsutra/${dropTornTail(s)})`); chain = verifyAudit(s.audit); }
    if (!chain.valid) {
      const diag = diagnoseAudit(s.audit);
      const damaged = diag.events.filter(e => !e.parsed || !e.selfValid);
      const broken = diag.events.filter(e => e.parsed && e.selfValid && !e.linked);
      if (damaged.length) {
        const where = quarantineFile(s, 'audit-damaged.jsonl', fs.readFileSync(s.audit, 'utf8'));
        result.findings.push(`${damaged.length} audit event(s) do not match their own hash (first: event ${damaged[0].index + 1}). That is content change, not a race. A copy was kept in .intentsutra/${where}`);
        throw new IntentError(`Audit event ${damaged[0].index + 1} was modified or is unreadable. This cannot be repaired safely; restore .intentsutra/audit.jsonl from git or a backup. A copy was kept in .intentsutra/${where}`, 'REPAIR_FAILED', result);
      }
      result.findings.push(`${broken.length} audit event(s) point at the wrong previous event while their own content is intact (typical after two commands ran at the same time on an older version)`);
      if (!confirmHuman) {
        result.wouldRepair = true;
        result.next = 'Run again with --confirm-human to re-link the chain. Originals are kept in .intentsutra/quarantine and recorded in a new audit.repaired event.';
        result.chain = {valid: false, count: chain.count, error: chain.error};
        return result;
      }
      const before = fs.readFileSync(s.audit, 'utf8');
      const where = quarantineFile(s, 'audit-before-relink.jsonl', before);
      const fixed = relink(diag.events);
      writeTextAtomic(s.audit, fixed.map(e => JSON.stringify(e)).join('\n') + '\n');
      result.actions.push(`re-linked ${fixed.length} audit event(s); original kept in .intentsutra/${where}`);
      result.relink = {originalSha256: sha256(before), quarantine: `.intentsutra/${where}`, events: fixed.length};
      chain = verifyAudit(s.audit);
    }
    for (const f of fs.readdirSync(s.dir)) {
      const full = path.join(s.dir, f);
      if (/^\..+\.tmp$/.test(f) && Date.now() - fs.statSync(full).mtimeMs > 60_000) { fs.unlinkSync(full); result.actions.push(`removed leftover temporary file ${f}`); }
    }
    if (result.actions.length && chain.valid) appendAudit(s.audit, 'audit.repaired', {actions: result.actions, ...(result.relink ? {relink: result.relink} : {})});
    const after = verifyAudit(s.audit);
    result.chain = {valid: after.valid, count: after.count, lastHash: after.lastHash};
    result.repaired = result.actions.length > 0;
    if (!result.actions.length && !result.findings.length) result.message = 'Nothing to repair: no stale lock, no interrupted write, and the audit chain verifies.';
    return result;
  }, {waitMs: 5000});
}
