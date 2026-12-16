// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawn, spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {init, load, ingest, approve, link} from '../packages/core/registry.mjs';
import {verifyAudit} from '../packages/core/audit.mjs';
import {acquire, release, lockStatus, lockContended, repair, recover} from '../packages/core/store.mjs';
import {retryFs, writeJsonAtomic} from '../packages/core/common.mjs';
import {workspaceState} from '../packages/core/common.mjs';
import {temp, fixture, withReq, req} from './helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'packages/cli/index.mjs');

test('lock acquire/release and stale lock break', () => {
  const t = temp();
  try {
    init(t.path);
    const s = workspaceState(t.path);
    const tok = acquire(s);
    assert.ok(lockStatus(s));
    assert.throws(() => acquire(s, {waitMs: 50}), /Workspace is locked/i);
    release(s, tok);
    assert.equal(lockStatus(s), null);

    // Dead PID lock is broken automatically as stale
    fs.writeFileSync(s.lock, JSON.stringify({pid: 999999, host: 'x', token: 'dead', time: Date.now() - 120_000}));
    const tok2 = acquire(s, {waitMs: 500});
    release(s, tok2);
  } finally { t.clean(); }
});

test('crash-point recovery: after-journal, after-registry, after-audit, mid-audit-append', () => {
  for (const point of ['after-journal', 'after-registry', 'after-audit', 'mid-audit-append']) {
    const t = withReq(req);
    try {
      const r = spawnSync(process.execPath, [CLI, 'approve', '--id', t.id, '--revision', '1', '--reviewer', 'Asha', '--note', 'ok', '--confirm-human', '--workspace', t.path], {
        env: {...process.env, INTENTSUTRA_TEST_CRASH_AT: point}, encoding: 'utf8'
      });
      assert.notEqual(r.status, 0, `expected crash at ${point}`);

      repair(t.path);
      assert.equal(verifyAudit(workspaceState(t.path).audit).valid, true, `point=${point}`);
      // Subsequent write succeeds cleanly
      link(t.path, t.id, {kind: 'ticket', ref: 'PROJ-1', revision: 1});
      assert.equal(verifyAudit(workspaceState(t.path).audit).valid, true);
    } finally { t.clean(); }
  }
});

test('repair refuses and quarantines a modified audit event', () => {
  const t = withReq(req);
  try {
    approve(t.path, t.id, {reviewer: 'Asha', note: 'ok', revision: 1, confirmHuman: true});
    const s = workspaceState(t.path);
    const lines = fs.readFileSync(s.audit, 'utf8').trim().split('\n').map(l => JSON.parse(l));
    lines[1].prev = '0'.repeat(64);
    fs.writeFileSync(s.audit, lines.map(l => JSON.stringify(l)).join('\n') + '\n');
    assert.equal(verifyAudit(s.audit).valid, false);

    assert.throws(() => repair(t.path, {confirmHuman: true}), /modified or is unreadable|quarantine/i);
    assert.ok(fs.existsSync(s.quarantine));
  } finally { t.clean(); }
});

test('lock contention treats Windows EPERM as a retry, and a rename retries once', () => {
  assert.equal(lockContended('EEXIST'), true);
  assert.equal(lockContended('EPERM'), true);
  assert.equal(lockContended('EBUSY'), true);
  assert.equal(lockContended('EACCES'), true);
  assert.equal(lockContended('ENOENT'), false);
  for (const code of ['EPERM', 'EBUSY', 'EACCES']) {
    let hit = false;
    assert.equal(retryFs(() => {
      if (!hit) { hit = true; const e = new Error(code); e.code = code; throw e; }
      return code;
    }), code);
  }
  assert.throws(() => retryFs(() => { const e = new Error('missing'); e.code = 'ENOENT'; throw e; }), /missing/);
  assert.throws(() => retryFs(() => { const e = new Error('stuck'); e.code = 'EBUSY'; throw e; }, 2), /stuck/);
  assert.equal(retryFs(() => 7), 7);
  const t = temp();
  try {
    const dest = path.join(t.path, 'out.json');
    const orig = fs.renameSync;
    let n = 0;
    fs.renameSync = (a, b) => {
      n += 1;
      if (n === 1) { const e = new Error('busy'); e.code = 'EPERM'; throw e; }
      return orig.call(fs, a, b);
    };
    try { writeJsonAtomic(dest, {ok: true}); }
    finally { fs.renameSync = orig; }
    assert.equal(JSON.parse(fs.readFileSync(dest, 'utf8')).ok, true);
  } finally { t.clean(); }
});

test('8 parallel CLI processes write without corrupting registry or audit chain', async () => {
  const t = withReq(req);
  try {
    const procs = Array.from({length: 8}, (_, i) => new Promise((resolve, reject) => {
      const p = spawn(process.execPath, [CLI, 'link', '--id', t.id, '--revision', '1', '--kind', 'ticket', '--ref', `TICKET-${i}`, '--workspace', t.path], {stdio: 'pipe'});
      let err = '';
      p.stderr.on('data', d => { err += d; });
      p.on('exit', code => code === 0 ? resolve() : reject(new Error(`exit ${code}: ${err}`)));
    }));
    await Promise.all(procs);
    const {s, reg} = load(t.path);
    assert.equal(reg.requirements[0].links.length, 8);
    assert.equal(verifyAudit(s.audit).valid, true);
    recover(s);
    assert.equal(verifyAudit(s.audit).valid, true);
  } finally { t.clean(); }
});
