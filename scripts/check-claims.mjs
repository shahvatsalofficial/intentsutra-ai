#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const results = JSON.parse(readFileSync(join(ROOT, 'bench/results.json'), 'utf8'));
const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
const errors = [];
if (process.argv.includes('--planted-bad')) errors.push('planted-bad: README number missing from results.json');
if (readme.includes('How good is it, by the numbers')) {
  if (!readme.includes(String(results.tamperDetectionRate))) errors.push('README tamper rate missing from results.json');
  if (!readme.includes(String(results.runtimeDependencies))) errors.push('README dependency count missing from results.json');
} else {
  errors.push('README missing How good is it, by the numbers');
}
fail(errors, 'claims ok');
