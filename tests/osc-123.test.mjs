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

test('clean AEO FAQ exits 0', () => {
  assert.equal(run('scripts/gen-aeo.mjs').status, 0);
  const check = run('scripts/check-aeo.mjs');
  assert.equal(check.status, 0, check.stderr || check.stdout);
  const faq = JSON.parse(readFileSync(path.join(root, 'documents/faq.json'), 'utf8'));
  assert.ok(faq.length >= 35);
  assert.ok(readFileSync(path.join(root, 'README.md'), 'utf8').split(/\r?\n/).length < 120);
});

test('planted-bad long answer, hype or unknown number exits 1', () => {
  assert.equal(run('scripts/check-aeo.mjs', ['--planted-bad']).status, 1);
  assert.equal(run('scripts/check-aeo.mjs', ['--planted-bad', '--hype']).status, 1);
  assert.equal(run('scripts/check-aeo.mjs', ['--planted-bad', '--number']).status, 1);
});
