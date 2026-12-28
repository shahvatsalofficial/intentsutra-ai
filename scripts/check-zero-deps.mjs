#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
if (process.argv.includes('--planted-bad')) {
  pkg.dependencies = { ...(pkg.dependencies || {}), 'left-pad': '1.3.0' };
}
const names = Object.keys(pkg.dependencies || {});
const errors = names.length ? [`runtime dependencies present: ${names.join(', ')}`] : [];
fail(errors, 'zero runtime dependencies');
