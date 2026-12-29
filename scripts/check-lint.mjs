#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// First-party lint. Zero extra packages. --planted-bad writes a temp file that must fail.
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const ROOTS = ['packages', 'scripts', 'tests'];
const SKIP = new Set(['node_modules', 'html', 'md-rendered', '.git']);
const SKIP_FILE = new Set(['check-lint.mjs']);
const EXT = new Set(['.mjs', '.js']);
const RULES = [
  { id: 'no-eval', re: /\beval\s*\(/, message: 'eval is forbidden' },
  { id: 'no-function-constructor', re: /\bnew\s+Function\s*\(/, message: 'Function constructor is forbidden' },
  { id: 'no-debugger', re: /\bdebugger\b/, message: 'debugger statement is forbidden' },
  { id: 'no-var', re: /(^|[^.\w])var\s+[A-Za-z_$]/, message: 'var is forbidden; use const or let' },
];

function walk(dir, files = []) {
  let entries;
  try { entries = readdirSync(dir); } catch { return files; }
  for (const name of entries) {
    if (SKIP.has(name)) continue;
    const full = join(dir, name);
    let st;
    try { st = statSync(full); } catch { continue; }
    if (st.isDirectory()) walk(full, files);
    else if (EXT.has(extname(name)) && !SKIP_FILE.has(name)) files.push(full);
  }
  return files;
}

function lintFile(file, text, errors) {
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    const trimmed = line.replace(/\/\/.*$/, '');
    for (const rule of RULES) {
      if (rule.re.test(trimmed)) errors.push(`${file}:${i + 1}: ${rule.message}`);
    }
  });
}

const errors = [];
if (process.argv.includes('--planted-bad')) {
  const dir = mkdtempSync(join(tmpdir(), 'is-lint-'));
  const planted = join(dir, 'bad.mjs');
  writeFileSync(planted, 'eval("1");\n');
  lintFile(planted, readFileSync(planted, 'utf8'), errors);
  rmSync(dir, { recursive: true, force: true });
  fail(errors.length ? errors : ['planted-bad lint did not fail'], 'lint planted-bad unexpectedly passed');
}

for (const root of ROOTS) {
  for (const file of walk(join(ROOT, root))) lintFile(file, readFileSync(file, 'utf8'), errors);
}
fail(errors, 'lint ok');
