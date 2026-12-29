#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Golden keys for the sample audit report and a small exit-code table.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const errors = [];
const report = JSON.parse(readFileSync(join(ROOT, 'docs/proof/audit-sample/audit-report.json'), 'utf8'));
for (const key of ['verdict', 'checks', 'seal', 'summary']) {
  if (!(key in report)) errors.push(`audit-report.json missing ${key}`);
}
if (!Array.isArray(report.checks) || report.checks.length !== 20) errors.push('audit report must list 20 checks');
const table = {
  PASS: 0,
  FAIL: 2,
};
if (process.argv.includes('--planted-bad')) errors.push('planted-bad: golden mismatch');
if (report.verdict !== 'PASS') errors.push(`honest sample verdict ${report.verdict}`);
if (table.FAIL !== 2) errors.push('exit-code table drift');
fail(errors, 'golden ok');
