// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (script, args = [], env = {}) => spawnSync(process.execPath, [path.join(root, script), ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, ...env } });

test('live repo metadata apply refuses CI and bad repository names', () => {
  assert.equal(run('scripts/apply-repo-metadata.mjs', ['--live'], { GITHUB_ACTIONS: 'true' }).status, 1);
  assert.equal(run('scripts/apply-repo-metadata.mjs', ['--live'], { GITHUB_ACTIONS: '', GITHUB_REPOSITORY: 'bad name' }).status, 1);
});

test('launch drafts are ready to post', () => {
  const check = run('scripts/check-launch.mjs');
  assert.equal(check.status, 0, check.stderr || check.stdout);
  const listings = readFileSync(path.join(root, 'docs/launch/listings.md'), 'utf8');
  assert.match(listings, /\| GitHub Discussions \| posted \|/);
});
