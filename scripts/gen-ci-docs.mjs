#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Generate docs/ci.md from workflow files so the page cannot drift.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const dir = join(ROOT, '.github/workflows');
const names = readdirSync(dir).filter((n) => n.endsWith('.yml') || n.endsWith('.yaml')).sort();
const rows = names.map((name) => {
  const body = readFileSync(join(dir, name), 'utf8');
  const title = (body.match(/^name:\s*(.+)$/m) || [, name])[1].trim();
  return `| \`${name}\` | ${title} |`;
});
const md = `# CI

Plain-language list of the workflows. \`ci-gate\` is the one required check name. It fails when any needed job failed, was cancelled, or was skipped by mistake.

| Workflow | Name |
|---|---|
${rows.join('\n')}

Blocking jobs live in \`ci.yml\`. Report-only nightly work lives in \`.github/workflows/report-only.yml\`. It never fails a pull request.

macOS check not done as of now (owner uses Windows).
`;

if (process.argv.includes('--check')) {
  const current = readFileSync(join(ROOT, 'docs/ci.md'), 'utf8').replace(/\r\n/g, '\n');
  fail(current === md ? [] : ['docs/ci.md drift: run node scripts/gen-ci-docs.mjs'], 'docs/ci.md matches workflows');
} else {
  writeFileSync(join(ROOT, 'docs/ci.md'), md);
  console.log(`wrote docs/ci.md from ${names.length} workflows`);
}
