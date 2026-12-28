#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const errors = [];
const meta = JSON.parse(readFileSync(join(ROOT, 'docs/seo/repo-metadata.json'), 'utf8'));
const keywords = readFileSync(join(ROOT, 'docs/seo/keywords.md'), 'utf8');

if (process.argv.includes('--planted-bad')) {
  if (process.argv.includes('--topics')) errors.push('planted-bad: missing topic list');
  else errors.push('planted-bad: About text of 400 characters');
}

if (!meta.about) errors.push('missing About text');
if ((meta.about ?? '').length > 350) errors.push(`About text ${meta.about.length} over 350`);
if (!(meta.about ?? '').includes('requirements traceability')) errors.push('About text missing main phrase');
if (!(meta.about ?? '').toLowerCase().includes('offline')) errors.push('About text missing offline');
if (meta.homepage !== 'https://shahvatsalofficial.github.io/intentsutra-ai/') errors.push('homepage is not the Pages address');
if (!Array.isArray(meta.topics) || meta.topics.length < 10 || meta.topics.length > 20) {
  errors.push(`topic count ${meta.topics?.length ?? 0} not in 10-20`);
}
if (!keywords.includes('requirements traceability')) errors.push('keywords.md missing main phrase');

fail(errors, 'repo-metadata ok');
