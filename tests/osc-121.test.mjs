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

test('clean launch set exits 0', () => {
  const check = run('scripts/check-launch.mjs');
  assert.equal(check.status, 0, check.stderr || check.stdout);
  const badge = readFileSync(path.join(root, 'assets/brand/checked-with-intentsutra.svg'), 'utf8');
  assert.match(badge, /<svg/);
  const hosts = [...badge.matchAll(/https?:\/\/[^\s"'<>]+/gi)].map((m) => {
    try { return new URL(m[0]).hostname.toLowerCase(); } catch { return 'invalid'; }
  });
  assert.equal(hosts.every((host) => host === 'www.w3.org'), true);
});

test('planted-bad hype, unknown number or banned phrase exits 1', () => {
  assert.equal(run('scripts/check-launch.mjs', ['--planted-bad']).status, 1);
  assert.equal(run('scripts/check-launch.mjs', ['--planted-bad', '--number']).status, 1);
  assert.equal(run('scripts/check-launch.mjs', ['--planted-bad', '--banned']).status, 1);
});

test('first success path runs offline', () => {
  const demo = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'demo'], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
  assert.equal(demo.status, 0, demo.stderr || demo.stdout);
  const doctor = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'doctor'], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
  assert.equal(doctor.status, 0, doctor.stderr || doctor.stdout);
});
