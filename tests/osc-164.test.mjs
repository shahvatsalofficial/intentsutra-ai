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

test('clean compare facts and generated table exit 0', () => {
  assert.equal(run('scripts/check-compare.mjs').status, 0);
  assert.equal(run('scripts/build-compare.mjs').status, 0);
  const readme = readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.match(readme, /How we compare, by the numbers/);
  assert.ok(readme.split(/\r?\n/).length < 120);
});

test('planted-bad compare fact without source exits 1', () => {
  assert.equal(run('scripts/check-compare.mjs', ['--planted-bad']).status, 1);
});
