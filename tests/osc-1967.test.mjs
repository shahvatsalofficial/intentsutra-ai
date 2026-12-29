// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (script, args = [], env = {}) => spawnSync(process.execPath, [path.join(root, script), ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, ...env } });

test('clean secret, osv, workflow, codeowners checks exit 0', () => {
  for (const script of [
    'scripts/check-secrets.mjs',
    'scripts/osv-offline.mjs',
    'scripts/check-workflows.mjs',
    'scripts/check-codeowners.mjs',
  ]) {
    const r = run(script);
    assert.equal(r.status, 0, `${script}\n${r.stderr}\n${r.stdout}`);
  }
  const title = run('scripts/check-pr-title.mjs', [], { PR_TITLE: 'ci: add security workflow pack' });
  assert.equal(title.status, 0, title.stderr);
  const docs = run('scripts/gen-ci-docs.mjs', ['--check']);
  assert.equal(docs.status, 0, docs.stderr);
});

test('planted-bad secret, osv, workflow, codeowners, pr-title exit 1', () => {
  for (const script of [
    'scripts/check-secrets.mjs',
    'scripts/osv-offline.mjs',
    'scripts/check-workflows.mjs',
    'scripts/check-codeowners.mjs',
    'scripts/check-pr-title.mjs',
  ]) {
    const r = run(script, ['--planted-bad']);
    assert.equal(r.status, 1, `${script} planted-bad should exit 1\n${r.stderr}\n${r.stdout}`);
  }
});
