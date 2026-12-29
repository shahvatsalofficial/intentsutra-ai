// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (script, args = []) => spawnSync(process.execPath, [path.join(root, script), ...args], { cwd: root, encoding: 'utf8' });

test('clean bench, gate, and claims exit 0', () => {
  const bench = run('scripts/bench.mjs');
  assert.equal(bench.status, 0, bench.stderr || bench.stdout);
  assert.equal(run('scripts/check-bench.mjs').status, 0);
  assert.equal(run('scripts/check-claims.mjs').status, 0);
  const results = JSON.parse(readFileSync(path.join(root, 'bench/results.json'), 'utf8'));
  assert.equal(results.rivals.every((r) => r.status === 'NOT_RUN' || r.status === 'RAN'), true);
});

test('planted-bad missed tamper and claims exit 1', () => {
  assert.equal(run('scripts/bench.mjs', ['--planted-bad']).status, 1);
  assert.equal(run('scripts/check-bench.mjs', ['--planted-bad']).status, 1);
  assert.equal(run('scripts/check-claims.mjs', ['--planted-bad']).status, 1);
  assert.equal(run('scripts/bench.mjs').status, 0);
});
