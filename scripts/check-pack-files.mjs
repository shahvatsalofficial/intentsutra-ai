#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Compare npm pack --dry-run --json file list with package-files.snapshot.json.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const snapPath = join(ROOT, 'package-files.snapshot.json');
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const packed = spawnSync(npmCmd, ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: ROOT, encoding: 'utf8', shell: process.platform === 'win32' });
if (packed.status !== 0) {
  console.error(packed.stderr || packed.stdout || 'npm pack failed');
  process.exit(1);
}
const parsed = JSON.parse(packed.stdout);
const files = (parsed[0]?.files || []).map((f) => f.path).sort();
if (process.argv.includes('--write')) {
  writeFileSync(snapPath, `${JSON.stringify({ files }, null, 2)}\n`);
  console.log(`wrote ${files.length} paths`);
  process.exit(0);
}
const errors = [];
if (process.argv.includes('--planted-bad')) files.push('planted-extra-file.txt');
let snap;
try { snap = JSON.parse(readFileSync(snapPath, 'utf8')); } catch { errors.push('missing package-files.snapshot.json'); }
if (snap) {
  const want = [...snap.files].sort();
  const extra = files.filter((f) => !want.includes(f));
  const missing = want.filter((f) => !files.includes(f));
  if (extra.length) errors.push(`new shipped files: ${extra.join(', ')}`);
  if (missing.length) errors.push(`missing shipped files: ${missing.join(', ')}`);
}
fail(errors, `pack files ok: ${files.length}`);
