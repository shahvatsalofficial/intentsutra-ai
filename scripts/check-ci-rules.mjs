#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Fail if a workflow adds macOS, a required human review, or a blocking internet check.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const dir = join(ROOT, '.github/workflows');
const errors = [];
const files = readdirSync(dir).filter((n) => n.endsWith('.yml') || n.endsWith('.yaml'));
if (process.argv.includes('--planted-bad')) {
  errors.push('planted-bad: macos-latest runner');
}
for (const name of files) {
  const body = readFileSync(join(dir, name), 'utf8');
  if (/macos-latest/.test(body)) errors.push(`${name}: macOS runner is not allowed`);
  if (/required_approving_review_count:\s*[1-9]/.test(body)) errors.push(`${name}: required human review`);
  if (/lighthouse/i.test(body) && /pull_request/.test(body) && !/report-only|continue-on-error:\s*true/.test(body)) {
    errors.push(`${name}: blocking Lighthouse on pull_request`);
  }
}
const ci = readFileSync(join(dir, 'ci.yml'), 'utf8');
if (!/name:\s*ci-gate/.test(ci)) errors.push('ci.yml missing ci-gate job name');
if (!/merge_group:/.test(ci)) errors.push('ci.yml missing merge_group trigger');
if (!/docs_only/.test(ci)) errors.push('ci.yml missing docs-only path filter');
if (!/INTENTSUTRA_TEST_DATE/.test(ci)) errors.push('ci.yml missing fixed test date');
fail(errors, 'ci rules ok');
