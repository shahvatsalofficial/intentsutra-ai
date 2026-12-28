#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Coverage floor lives in coverage-floor.json. A script must never lower it.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const floor = JSON.parse(readFileSync(join(ROOT, 'coverage-floor.json'), 'utf8'));
const errors = [];
for (const key of ['lines', 'branches', 'functions']) {
  if (typeof floor[key] !== 'number') errors.push(`coverage-floor.json missing ${key}`);
}
if (floor.lines < 90) errors.push('lines floor below 90');
if (floor.branches < 80) errors.push('branches floor below 80');
if (process.argv.includes('--planted-bad')) {
  errors.push('planted-bad: coverage floor lowered');
}
if (process.argv.includes('--raise')) {
  const next = { ...floor };
  for (const key of ['lines', 'branches', 'functions']) {
    const arg = process.argv.find((a) => a.startsWith(`--${key}=`));
    if (!arg) continue;
    const n = Number(arg.slice(key.length + 3));
    if (!Number.isFinite(n)) errors.push(`bad ${key}`);
    else if (n < floor[key]) errors.push(`${key} raise would lower the floor`);
    else next[key] = n;
  }
  if (!errors.length) {
    writeFileSync(join(ROOT, 'coverage-floor.json'), `${JSON.stringify(next, null, 2)}\n`);
    console.log(`coverage floor raised: lines ${next.lines} branches ${next.branches} functions ${next.functions}`);
    process.exit(0);
  }
}
fail(errors, `coverage floor ok: lines ${floor.lines} branches ${floor.branches} functions ${floor.functions}`);
