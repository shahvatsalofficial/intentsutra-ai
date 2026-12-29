#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { evaluateGate } from './ci-gate-logic.mjs';

if (process.argv.includes('--planted-bad')) {
  const clean = { test: 'success', lint: 'success', coverage: 'success', package: 'success', offline: 'success', 'zero-deps': 'success', 'docs-lint': 'success', 'secrets-scan': 'success', reusable: 'success', secrets: 'success', osv: 'success', workflows: 'success', codeql: 'success', hygiene: 'success', bench: 'success' };
  const failed = evaluateGate({ ...clean, test: 'failure' });
  const renamed = { ...clean };
  delete renamed.test;
  const renamedErrors = evaluateGate(renamed);
  if (!failed.length || !renamedErrors.length) {
    console.error('planted-bad: ci-gate did not fail');
    process.exit(1);
  }
  console.error('ci-gate planted-bad failed as required');
  process.exit(1);
}
const raw = process.env.CI_GATE_RESULTS;
if (!raw) {
  console.error('CI_GATE_RESULTS missing');
  process.exit(1);
}
const results = JSON.parse(raw);
const allowSkip = (process.env.CI_GATE_ALLOW_SKIP || '').split(',').map((s) => s.trim()).filter(Boolean);
const errors = evaluateGate(results, { allowSkip });
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log('ci-gate ok');
