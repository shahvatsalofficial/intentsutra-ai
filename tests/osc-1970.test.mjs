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

test('clean pages list and generated changelog exit 0', () => {
  const built = run('scripts/gen-site-pages.mjs');
  assert.equal(built.status, 0, built.stderr || built.stdout);
  const pages = run('scripts/check-pages.mjs', ['--skip-build']);
  assert.equal(pages.status, 0, pages.stderr || pages.stdout);
  const fixture = run('scripts/gen-site-pages.mjs', ['--fixture']);
  assert.equal(fixture.status, 0, fixture.stderr || fixture.stdout);
  const html = readFileSync(path.join(root, 'documents/html/changelog.html'), 'utf8');
  assert.match(html, /Fixture changelog for the generator test/);
  assert.equal(run('scripts/gen-site-pages.mjs').status, 0);
});

test('planted-bad missing compare or duplicate title exits 1', () => {
  assert.equal(run('scripts/check-pages.mjs', ['--skip-build', '--planted-bad']).status, 1);
  assert.equal(run('scripts/check-pages.mjs', ['--skip-build', '--planted-bad', '--duplicate-title']).status, 1);
});
