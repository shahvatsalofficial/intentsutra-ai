// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import fs from 'node:fs';
import {sha256, canonical, now, safeText, retryFs} from './common.mjs';
import {IntentError} from './errors.mjs';

/** Verifies the hash chain. `collect: true` also returns every event hash (used by report verification). */
export function verifyAudit(file, {collect = false} = {}) {
  if (!fs.existsSync(file)) return {valid: true, count: 0, lastHash: 'GENESIS', ...(collect ? {hashes: []} : {})};
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.trim() ? content.trimEnd().split('\n') : [];
  const hashes = [];
  let previous = 'GENESIS';
  for (let i = 0; i < lines.length; i++) {
    let e;
    try { e = JSON.parse(lines[i]); } catch { return {valid: false, count: i, error: 'Invalid JSONL event', tornTail: i === lines.length - 1 && !content.endsWith('\n')}; }
    if (!e || typeof e !== 'object') return {valid: false, count: i, error: 'Invalid JSONL event'};
    const {hash, ...base} = e;
    if (e.prevHash !== previous || hash !== sha256(canonical(base))) return {valid: false, count: i, error: `Broken hash chain at event ${i + 1}`};
    previous = hash;
    hashes.push(hash);
  }
  return {valid: true, count: lines.length, lastHash: previous, ...(collect ? {hashes} : {})};
}

export function buildEvent(prevHash, action, details = {}) {
  const base = {version: 1, time: now(), action: safeText(action, 100), details: JSON.parse(JSON.stringify(details)), prevHash};
  return {...base, hash: sha256(canonical(base))};
}

// Test-only crash points, used by the kill -9 recovery tests. Inert unless the variable is set.
export function crashPoint(name) {
  if (process.env.INTENTSUTRA_TEST_CRASH_AT === name) process.kill(process.pid, 'SIGKILL');
}

export function appendEventLine(file, event) {
  const line = JSON.stringify(event) + '\n';
  if (process.env.INTENTSUTRA_TEST_CRASH_AT === 'mid-audit-append') { fs.appendFileSync(file, line.slice(0, Math.floor(line.length / 2)), {encoding: 'utf8', mode: 0o600}); crashPoint('mid-audit-append'); }
  retryFs(() => fs.appendFileSync(file, line, {encoding: 'utf8', mode: 0o600}));
}

export function appendAudit(file, action, details = {}) {
  const state = verifyAudit(file);
  if (!state.valid) throw new IntentError('Audit chain invalid; refuse to append', 'AUDIT_TAMPER');
  const e = buildEvent(state.lastHash, action, details);
  appendEventLine(file, e);
  return e;
}

/** Reads every line and says whether each event is self-consistent (its own hash) and whether it links to the previous one. */
export function diagnoseAudit(file) {
  if (!fs.existsSync(file)) return {events: [], torn: false};
  const content = fs.readFileSync(file, 'utf8');
  const torn = content.length > 0 && !content.endsWith('\n');
  const raw = content.split('\n');
  if (raw.at(-1) === '') raw.pop();
  const events = [];
  let previous = 'GENESIS';
  for (const [i, line] of raw.entries()) {
    let e = null;
    try { e = JSON.parse(line); } catch { /* handled below */ }
    if (!e || typeof e !== 'object' || typeof e.hash !== 'string') { events.push({index: i, parsed: false, tornTail: torn && i === raw.length - 1}); continue; }
    const {hash, ...base} = e;
    const selfValid = hash === sha256(canonical(base));
    events.push({index: i, parsed: true, selfValid, linked: e.prevHash === previous, event: e});
    previous = hash;
  }
  return {events, torn};
}
