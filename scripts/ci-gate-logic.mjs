#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Evaluate ci-gate needs. skipped is allowed only for jobs listed in ALLOW_SKIP.
export const REQUIRED_JOBS = ['test', 'lint', 'coverage', 'package', 'offline', 'zero-deps', 'docs-lint', 'secrets-scan', 'reusable', 'secrets', 'osv', 'workflows', 'codeql', 'hygiene', 'bench'];

export function evaluateGate(results, { allowSkip = [], required = REQUIRED_JOBS } = {}) {
  const errors = [];
  for (const name of required) {
    if (!Object.prototype.hasOwnProperty.call(results, name) || results[name] === '' || results[name] == null) {
      errors.push(`${name}: missing`);
    }
  }
  for (const [name, result] of Object.entries(results)) {
    if (result === 'success') continue;
    if (result === 'skipped' && allowSkip.includes(name)) continue;
    errors.push(`${name}: ${result || 'missing'}`);
  }
  return errors;
}

if (import.meta.url === new URL(process.argv[1], 'file:').href || process.argv[1]?.endsWith('ci-gate-logic.mjs')) {
  const raw = process.env.CI_GATE_RESULTS;
  if (!raw) {
    console.error('CI_GATE_RESULTS missing');
    process.exit(1);
  }
  const results = JSON.parse(raw);
  const allowSkip = (process.env.CI_GATE_ALLOW_SKIP || '').split(',').filter(Boolean);
  const errors = evaluateGate(results, { allowSkip });
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  console.log('ci-gate ok');
}
