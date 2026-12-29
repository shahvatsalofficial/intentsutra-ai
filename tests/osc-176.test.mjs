// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (script, args = []) => spawnSync(process.execPath, [path.join(root, script), ...args], { cwd: root, encoding: 'utf8' });

test('clean ruleset and repo settings exit 0', () => {
  assert.equal(run('scripts/check-ruleset.mjs').status, 0);
  assert.equal(run('scripts/check-repo-settings.mjs').status, 0);
  assert.equal(run('scripts/apply-ruleset.mjs', ['--dry-run']).status, 0);
});

test('planted-bad ruleset without ci-gate or with force push exits 1', () => {
  assert.equal(run('scripts/check-ruleset.mjs', ['--planted-bad']).status, 1);
  assert.equal(run('scripts/check-repo-settings.mjs', ['--planted-bad']).status, 1);
});
