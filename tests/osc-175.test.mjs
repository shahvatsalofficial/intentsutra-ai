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

test('clean dependabot and automerge policy exit 0', () => {
  assert.equal(run('scripts/check-dependabot.mjs').status, 0);
  assert.equal(run('scripts/test-automerge-policy.mjs').status, 0);
  const contributing = readFileSync(path.join(root, 'CONTRIBUTING.md'), 'utf8');
  assert.match(contributing, /gh pr merge/);
  assert.match(contributing, /@dependabot rebase/);
  assert.match(contributing, /AUTOMERGE_ENABLED=false/);
});

test('planted-bad dependabot and major automerge policy exit 1', () => {
  assert.equal(run('scripts/check-dependabot.mjs', ['--planted-bad']).status, 1);
  assert.equal(run('scripts/automerge-policy.mjs', ['--planted-bad']).status, 1);
});
