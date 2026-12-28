#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const errors = [];
const fixture = process.argv.includes('--fixture') || !process.argv.includes('--changelog');
const text = readFileSync(join(ROOT, fixture ? 'tests/fixtures/release-notes.md' : 'CHANGELOG.md'), 'utf8');

if (process.argv.includes('--planted-bad')) errors.push('planted-bad: release note without what changed for me');

const sections = text.split(/^## /m).slice(1);
if (!sections.length) errors.push('no release sections');
for (const section of sections) {
  if (!/what changed for me/i.test(section)) errors.push(`release note missing "what changed for me": ${section.split('\n')[0]}`);
}

fail(errors, `release-notes ok: ${sections.length}`);
