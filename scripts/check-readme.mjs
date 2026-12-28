#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const errors = [];
const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
const home = existsSync(join(ROOT, 'documents/html/index.html')) ? readFileSync(join(ROOT, 'documents/html/index.html'), 'utf8') : '';

if (process.argv.includes('--planted-bad')) errors.push('planted-bad: README without the install line');

const h1 = [...readme.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>|^# .+$/gm)];
if (h1.length !== 1) errors.push(`README H1 count ${h1.length} not 1`);
if (!/requirements traceability/i.test(readme)) errors.push('README missing main phrase');
if (!/npx intentsutra-ai doctor/.test(readme)) errors.push('README missing install line');
if (!/docs\/brand\/demo\.svg/.test(readme)) errors.push('README missing demo image');
if (!/## Contents/.test(readme)) errors.push('README missing table of contents');
if (!readme.includes('img.shields.io')) errors.push('README missing badges row');
if (!/compare\.html|How we compare/.test(readme)) errors.push('README missing Compare link');
if (!/benchmarks\.html|How good is it/.test(readme)) errors.push('README missing Benchmarks link');
if (!/Product owners, QA, release managers and auditors/.test(readme)) errors.push('README missing who it is for');
if (readme.split(/\r?\n/).length >= 120) errors.push('README is 120 lines or more');

for (const file of ['CITATION.cff', 'LICENSE', 'SECURITY.md', 'CONTRIBUTING.md', '.github/ISSUE_TEMPLATE/bug_report.md', '.github/ISSUE_TEMPLATE/feature_request.md']) {
  if (!existsSync(join(ROOT, file))) errors.push(`missing ${file}`);
}

const preview = join(ROOT, 'docs/brand/github-social-preview-1280x640.png');
if (!existsSync(preview)) errors.push('missing social preview');
else {
  const buf = readFileSync(preview);
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  if (w !== 1280 || h !== 640) errors.push(`social preview ${w}x${h} not 1280x640`);
}
if (home && !home.includes('social-card-1200x630.png') && !home.includes('github-social-preview-1280x640.png') && !home.includes('assets/cards/index.svg')) {
  errors.push('Pages og:image missing');
}

fail(errors, 'readme ok');
