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

test('clean AIEO set exits 0', () => {
  assert.equal(run('scripts/gen-aieo.mjs').status, 0);
  const check = run('scripts/check-aieo.mjs');
  assert.equal(check.status, 0, check.stderr || check.stdout);
  const vis = run('scripts/score-ai-visibility.mjs');
  assert.equal(vis.status, 0, vis.stderr || vis.stdout);
  assert.ok(readFileSync(path.join(root, 'README.md'), 'utf8').split(/\r?\n/).length < 120);
});

test('AEO rewrite keeps rel=alternate on FAQ pages', () => {
  assert.equal(run('scripts/gen-aeo.mjs').status, 0);
  const html = readFileSync(path.join(root, 'documents/html/faq-approve.html'), 'utf8');
  assert.match(html, /rel="alternate"/);
});

test('planted-bad hand-edited llms, missing mirror or unknown command exits 1', () => {
  assert.equal(run('scripts/check-aieo.mjs', ['--planted-bad']).status, 1);
  assert.equal(run('scripts/check-aieo.mjs', ['--planted-bad', '--mirror']).status, 1);
  assert.equal(run('scripts/check-aieo.mjs', ['--planted-bad', '--command']).status, 1);
});
