#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const data = JSON.parse(readFileSync(join(ROOT, 'data/compare.json'), 'utf8'));
const errors = [];
if (process.argv.includes('--planted-bad')) {
  data.facts.push({ id: 'planted', claim: 'invented claim', value: 1 });
}
for (const fact of data.facts || []) {
  if (!fact.source) errors.push(`fact ${fact.id || '?'} missing source`);
  if (!fact.checkedAt) errors.push(`fact ${fact.id || '?'} missing checkedAt`);
  if (!fact.claim) errors.push(`fact ${fact.id || '?'} missing claim`);
}
for (const rival of data.rivals || []) {
  if (!rival.source || !rival.checkedAt || !rival.chooseIf) errors.push(`rival ${rival.name} missing source, date, or chooseIf`);
}
fail(errors, 'compare facts ok');
