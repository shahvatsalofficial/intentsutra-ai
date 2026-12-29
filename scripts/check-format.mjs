#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Format check: no trailing whitespace in first-party scripts and tests.
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const ROOTS = ['packages', 'scripts', 'tests'];
const SKIP = new Set(['node_modules', '.git']);
const EXT = new Set(['.mjs', '.js', '.json']);

function walk(dir, files = []) {
  let entries;
  try { entries = readdirSync(dir); } catch { return files; }
  for (const name of entries) {
    if (SKIP.has(name)) continue;
    const full = join(dir, name);
    let st;
    try { st = statSync(full); } catch { continue; }
    if (st.isDirectory()) walk(full, files);
    else if (EXT.has(extname(name))) files.push(full);
  }
  return files;
}

function check(file, text, errors) {
  text.split(/\r?\n/).forEach((line, i) => {
    if (/[ \t]+$/.test(line)) errors.push(`${file}:${i + 1}: trailing whitespace`);
  });
}

const errors = [];
if (process.argv.includes('--planted-bad')) {
  const dir = mkdtempSync(join(tmpdir(), 'is-fmt-'));
  const planted = join(dir, 'bad.mjs');
  writeFileSync(planted, 'const x = 1;  \n');
  check(planted, readFileSync(planted, 'utf8'), errors);
  rmSync(dir, { recursive: true, force: true });
  fail(errors.length ? errors : ['planted-bad format did not fail'], 'format planted-bad unexpectedly passed');
}

for (const root of ROOTS) {
  for (const file of walk(join(ROOT, root))) check(file, readFileSync(file, 'utf8'), errors);
}
fail(errors, 'format ok');
