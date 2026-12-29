#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Docs-only pull requests skip slow jobs. docs-lint still runs.
import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { repoRoot } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const event = process.env.GITHUB_EVENT_NAME || '';
const base = process.env.GITHUB_BASE_REF || 'main';
const docsOnlyPath = /^(documents\/|docs\/|assets\/|site\/|data\/|README\.md$|llms\.txt$|llms-full\.txt$|AGENTS\.md$|CHANGELOG\.md$|ROADMAP\.md$|PRIVACY\.md$|TRUST\.md$)/;

function out(docsOnly) {
  const line = `docs_only=${docsOnly ? 'true' : 'false'}`;
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${line}\n`);
  console.log(line);
}

if (process.argv.includes('--planted-bad')) {
  console.error('planted-bad: path filter forced fail');
  process.exit(1);
}

if (event && event !== 'pull_request') {
  out(false);
  process.exit(0);
}

const diff = spawnSync('git', ['diff', '--name-only', `origin/${base}...HEAD`], { cwd: ROOT, encoding: 'utf8' });
if (diff.status !== 0) {
  out(false);
  process.exit(0);
}
const files = diff.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
if (!files.length) {
  out(false);
  process.exit(0);
}
out(files.every((f) => docsOnlyPath.test(f.replace(/\\/g, '/'))));
