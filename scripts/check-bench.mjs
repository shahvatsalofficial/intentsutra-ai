#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const results = JSON.parse(readFileSync(join(ROOT, 'bench/results.json'), 'utf8'));
const baseline = JSON.parse(readFileSync(join(ROOT, 'bench/baseline.json'), 'utf8'));
const errors = [];
const drop = (key) => {
  if (typeof results[key] !== 'number' || typeof baseline[key] !== 'number') errors.push(`missing ${key}`);
  else if (baseline[key] - results[key] > 0.02) errors.push(`${key} dropped more than 2 points`);
};
drop('tamperDetectionRate');
if (results.linkDetection.precision < baseline.linkPrecision - 0.02) errors.push('link precision dropped');
if (results.staleEvidence.recall < baseline.staleRecall - 0.02) errors.push('stale recall dropped');
if (results.installBytes > baseline.installBytesMax) errors.push('install size over budget');
if (results.runtimeDependencies > baseline.runtimeDependenciesMax) errors.push('runtime dependency count over budget');
if (process.argv.includes('--planted-bad')) errors.push('planted-bad: score drop');
fail(errors, 'bench gate ok');
