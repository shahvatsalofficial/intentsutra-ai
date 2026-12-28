#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Offline ruleset check against the committed files and recorded fixture.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const errors = [];
let main = JSON.parse(readFileSync(join(ROOT, '.github/rulesets/main.json'), 'utf8'));
const tags = JSON.parse(readFileSync(join(ROOT, '.github/rulesets/tags.json'), 'utf8'));
const fixture = JSON.parse(readFileSync(join(ROOT, 'fixtures/repo-settings.json'), 'utf8'));

if (process.argv.includes('--planted-bad')) {
  main = JSON.parse(JSON.stringify(main));
  const checks = main.rules.find((r) => r.type === 'required_status_checks');
  if (checks) checks.parameters.required_status_checks = [{ context: 'test' }];
  main.rules = main.rules.filter((r) => r.type !== 'non_fast_forward');
}

const types = (main.rules || []).map((r) => r.type);
for (const t of ['deletion', 'non_fast_forward', 'required_linear_history', 'pull_request', 'required_status_checks']) {
  if (!types.includes(t)) errors.push(`main ruleset missing ${t}`);
}
const pr = (main.rules || []).find((r) => r.type === 'pull_request');
if ((pr?.parameters?.required_approving_review_count ?? -1) !== fixture.approvals) errors.push('required approvals must be 0');
if (pr?.parameters?.require_code_owner_review !== false) errors.push('code owner review must not be required');
const status = (main.rules || []).find((r) => r.type === 'required_status_checks');
const contexts = (status?.parameters?.required_status_checks || []).map((c) => c.context);
if (contexts.length !== 1 || contexts[0] !== fixture.requiredCheck) errors.push('required check must be only ci-gate');
if (status?.parameters?.strict_required_status_checks_policy !== true) errors.push('branch must be up to date');
if (!(main.conditions?.ref_name?.include || []).includes('refs/heads/main')) errors.push('main ruleset must target main');
if (!(tags.conditions?.ref_name?.include || []).includes(fixture.tagTarget)) errors.push('tag ruleset must target v*');
const tagTypes = (tags.rules || []).map((r) => r.type);
for (const t of ['deletion', 'non_fast_forward', 'update']) {
  if (!tagTypes.includes(t)) errors.push(`tag ruleset missing ${t}`);
}
fail(errors, 'ruleset ok');
