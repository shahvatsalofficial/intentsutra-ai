// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (script, args = []) => spawnSync(process.execPath, [path.join(root, script), ...args], { cwd: root, encoding: 'utf8' });

test('clean website data pack exits 0', () => {
  assert.equal(run('scripts/build-flows.mjs').status, 0);
  assert.equal(run('scripts/gen-gaps-page.mjs').status, 0);
  const check = run('scripts/check-site-pack.mjs');
  assert.equal(check.status, 0, check.stderr || check.stdout);
});

test('planted-bad missing field, quote or flow exits 1', () => {
  assert.equal(run('scripts/check-site-pack.mjs', ['--planted-bad']).status, 1);
  assert.equal(run('scripts/check-site-pack.mjs', ['--planted-bad', '--quote']).status, 1);
  assert.equal(run('scripts/check-site-pack.mjs', ['--planted-bad', '--flow']).status, 1);
  assert.equal(run('scripts/build-flows.mjs', ['--planted-bad']).status, 1);
});
