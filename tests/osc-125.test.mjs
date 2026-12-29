// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (script, args = []) => spawnSync(process.execPath, [path.join(root, script), ...args], { cwd: root, encoding: 'utf8' });

test('clean repo SEO exits 0', () => {
  assert.equal(run('scripts/check-repo-metadata.mjs').status, 0);
  assert.equal(run('scripts/apply-repo-metadata.mjs').status, 0);
  const readme = run('scripts/check-readme.mjs');
  assert.equal(readme.status, 0, readme.stderr || readme.stdout);
  assert.equal(run('scripts/check-release-notes.mjs', ['--fixture']).status, 0);
});

test('planted-bad About, topics or README install exits 1', () => {
  assert.equal(run('scripts/check-repo-metadata.mjs', ['--planted-bad']).status, 1);
  assert.equal(run('scripts/check-repo-metadata.mjs', ['--planted-bad', '--topics']).status, 1);
  assert.equal(run('scripts/check-readme.mjs', ['--planted-bad']).status, 1);
  assert.equal(run('scripts/check-release-notes.mjs', ['--planted-bad']).status, 1);
});
