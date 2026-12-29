// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateGate } from '../scripts/ci-gate-logic.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (script, args = []) => spawnSync(process.execPath, [path.join(root, script), ...args], { cwd: root, encoding: 'utf8' });

test('clean lint, format, types, zero-deps, coverage floor, docs-lint, golden, ci-rules exit 0', () => {
  for (const script of [
    'scripts/check-lint.mjs',
    'scripts/check-format.mjs',
    'scripts/check-types.mjs',
    'scripts/check-zero-deps.mjs',
    'scripts/check-coverage-floor.mjs',
    'scripts/docs-lint.mjs',
    'scripts/check-golden.mjs',
    'scripts/check-ci-rules.mjs',
  ]) {
    const r = run(script);
    assert.equal(r.status, 0, `${script}\n${r.stderr}\n${r.stdout}`);
  }
});

test('planted-bad lint, format, types, zero-deps, docs-lint, golden, ci-rules exit 1', () => {
  for (const script of [
    'scripts/check-lint.mjs',
    'scripts/check-format.mjs',
    'scripts/check-types.mjs',
    'scripts/check-zero-deps.mjs',
    'scripts/check-coverage-floor.mjs',
    'scripts/docs-lint.mjs',
    'scripts/check-golden.mjs',
    'scripts/check-ci-rules.mjs',
  ]) {
    const r = run(script, ['--planted-bad']);
    assert.equal(r.status, 1, `${script} planted-bad should exit 1\n${r.stderr}\n${r.stdout}`);
  }
});

test('ci-gate fails when a needed job failed, cancelled, skipped, or renamed away', () => {
  const clean = { test: 'success', lint: 'success', coverage: 'success', package: 'success', offline: 'success', 'zero-deps': 'success', 'docs-lint': 'success', 'secrets-scan': 'success', reusable: 'success', secrets: 'success', osv: 'success', workflows: 'success', codeql: 'success', hygiene: 'success', bench: 'success' };
  assert.deepEqual(evaluateGate(clean), []);
  assert.ok(evaluateGate({ ...clean, test: 'failure' }).length);
  assert.ok(evaluateGate({ ...clean, test: 'cancelled' }).length);
  assert.ok(evaluateGate({ ...clean, test: 'skipped' }).length);
  const renamed = { ...clean };
  delete renamed.test;
  assert.ok(evaluateGate(renamed).some((e) => e.startsWith('test:')));
  assert.deepEqual(evaluateGate({ ...clean, test: 'skipped' }, { allowSkip: ['test'] }), []);
  const planted = run('scripts/run-ci-gate.mjs', ['--planted-bad']);
  assert.equal(planted.status, 1);
});

test('offline planted-bad blocks outbound fetch', () => {
  const r = run('scripts/offline-suite.mjs', ['--planted-bad']);
  assert.equal(r.status, 1);
});
