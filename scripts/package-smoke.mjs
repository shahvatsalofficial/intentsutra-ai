#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Pack, install into a temp folder, run version, init, audit, offline-check.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { repoRoot } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const dir = mkdtempSync(join(tmpdir(), 'is-smoke-'));
const pack = spawnSync(npmCmd, ['pack', '--silent', '--ignore-scripts'], { cwd: ROOT, encoding: 'utf8', shell: process.platform === 'win32' });
if (pack.status !== 0) {
  console.error(pack.stderr || pack.stdout || 'npm pack failed');
  process.exit(1);
}
const tgz = readdirSync(ROOT).find((n) => n.startsWith('intentsutra-ai-') && n.endsWith('.tgz'));
if (!tgz) {
  console.error('tarball missing');
  process.exit(1);
}
const inst = spawnSync(npmCmd, ['install', '--no-audit', '--no-fund', join(ROOT, tgz)], { cwd: dir, encoding: 'utf8', shell: process.platform === 'win32' });
if (inst.status !== 0) {
  console.error(inst.stderr || inst.stdout || 'npm install failed');
  rmSync(dir, { recursive: true, force: true });
  process.exit(1);
}
const cli = join(dir, 'node_modules', 'intentsutra-ai', 'packages', 'cli', 'index.mjs');
function run(args) {
  const r = spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: 'utf8' });
  if (r.status !== 0) {
    console.error(r.stderr || r.stdout || `exit ${r.status}`);
    process.exit(r.status ?? 1);
  }
  return r;
}
run(['--version']);
run(['init']);
cpSync(join(ROOT, 'fixtures', 'team-invitations.json'), join(dir, 'team-invitations.json'));
run(['ingest', '--file', 'team-invitations.json']);
run(['audit', '--out', 'audit-out', '--quiet']);
run(['offline-check']);
rmSync(join(ROOT, tgz), { force: true });
rmSync(dir, { recursive: true, force: true });
if (process.argv.includes('--planted-bad')) {
  console.error('planted-bad: smoke forced fail');
  process.exit(1);
}
console.log('package smoke ok');
