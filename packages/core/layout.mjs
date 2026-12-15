// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Per-requirement files and a rebuilt audit chain. Old hashes are not kept.
import {sha256, canonical} from './common.mjs';
import {IntentError} from './errors.mjs';

export function requirementFiles(requirements) {
  const files = {};
  for (const r of requirements) {
    if (!/^REQ-[A-Z0-9-]{3,40}$/.test(r.id)) throw new IntentError('Requirement id is not safe as a file name', 'INVALID_INPUT');
    files[`.intentsutra/reqs/${r.id}.json`] = r;
  }
  return files;
}

export function mergeRequirement(ours, theirs) {
  if (!ours || !theirs || ours.id !== theirs.id) throw new IntentError('Cannot merge different requirements', 'INVALID_INPUT');
  if (ours.contentHash !== theirs.contentHash) throw new IntentError('Requirement text differs. Resolve it before merging approvals', 'INVALID_INPUT');
  const key = a => `${a.reviewer}\0${a.revision}\0${a.note}`;
  const approvals = [];
  const seen = new Set();
  for (const a of [...(ours.approvals ?? []), ...(theirs.approvals ?? [])]) {
    const k = key(a);
    if (seen.has(k)) continue;
    seen.add(k);
    approvals.push(a);
  }
  return {...ours, approvals};
}

export function rechainEvents(rawEvents) {
  let prev = 'GENESIS';
  const out = [];
  for (const e of rawEvents) {
    const base = {version: 1, time: e.time || new Date().toISOString(), action: e.action, details: JSON.parse(JSON.stringify(e.details ?? {})), prevHash: prev};
    const next = {...base, hash: sha256(canonical(base))};
    out.push(next);
    prev = next.hash;
  }
  return out;
}

export async function sqliteAvailable() {
  try {
    await import('node:sqlite');
    return true;
  } catch {
    return false;
  }
}

export async function indexRequirements(dbPath, requirements) {
  let sqlite;
  try { sqlite = await import('node:sqlite'); } catch { return {available: false, indexed: 0}; }
  if (typeof sqlite.DatabaseSync !== 'function') return {available: false, indexed: 0};
  const db = new sqlite.DatabaseSync(dbPath);
  try {
    db.exec('CREATE TABLE IF NOT EXISTS reqs (id TEXT PRIMARY KEY, revision INTEGER NOT NULL)');
    const insert = db.prepare('INSERT INTO reqs (id, revision) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET revision = excluded.revision');
    for (const r of requirements) insert.run(String(r.id), Number(r.revision) || 1);
    return {available: true, indexed: requirements.length, primary: false};
  } finally { db.close(); }
}
