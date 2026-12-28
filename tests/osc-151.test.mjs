// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (script, args = []) => spawnSync(process.execPath, [path.join(root, script), ...args], { cwd: root, encoding: 'utf8' });

test('clean architecture diagrams and rules exit 0', () => {
  assert.equal(run('scripts/render-architecture.mjs').status, 0);
  const check = run('scripts/check-architecture.mjs');
  assert.equal(check.status, 0, check.stderr || check.stdout);
});

test('planted-bad missing module or network import exits 1', () => {
  assert.equal(run('scripts/check-architecture.mjs', ['--planted-bad']).status, 1);
  assert.equal(run('scripts/check-architecture.mjs', ['--planted-bad', '--network']).status, 1);
  assert.equal(run('scripts/render-architecture.mjs', ['--planted-bad']).status, 1);
});
