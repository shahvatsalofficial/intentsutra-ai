#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Offline secret scan. Planted-bad writes a temp key file that must fail.
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const SKIP = new Set(['.git', 'node_modules', 'graphify-out']);
const RULES = [
  { id: 'github-pat', re: /ghp_[A-Za-z0-9]{30,}/ },
  { id: 'github-fine', re: /github_pat_[A-Za-z0-9_]{30,}/ },
  { id: 'npm', re: /npm_[A-Za-z0-9]{30,}/ },
  { id: 'aws', re: /AKIA[0-9A-Z]{16}/ },
  { id: 'private-key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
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
    else files.push(full);
  }
  return files;
}

function scanText(file, text, errors) {
  for (const rule of RULES) {
    if (rule.re.test(text)) errors.push(`${file}: ${rule.id}`);
  }
}

const errors = [];
if (process.argv.includes('--planted-bad')) {
  const dir = mkdtempSync(join(tmpdir(), 'is-sec-'));
  const planted = join(dir, 'planted-key.txt');
  writeFileSync(planted, ['-----BEGIN', 'RSA', 'PRIVATE KEY-----'].join(' ') + '\nMIIBOgIBAAJBAK\n' + ['-----END', 'RSA', 'PRIVATE KEY-----'].join(' ') + '\n');
  scanText(planted, readFileSync(planted, 'utf8'), errors);
  rmSync(dir, { recursive: true, force: true });
  fail(errors.length ? errors : ['planted-bad secret did not fail'], 'secret planted-bad unexpectedly passed');
}

for (const file of walk(ROOT)) {
  if (file.endsWith('check-secrets.mjs')) continue;
  if (file.includes(`${join('tests')}`) || file.includes(`${join('fixtures')}`)) continue;
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { continue; }
  if (text.includes('\u0000')) continue;
  scanText(file, text, errors);
}
fail(errors, 'secret scan ok');
