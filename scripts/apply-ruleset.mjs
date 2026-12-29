#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Applies committed rulesets with gh. Maintainer action. Not a pull-request gate.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const repo = process.env.GITHUB_REPOSITORY || 'shahvatsalofficial/intentsutra-ai';

function gh(args, input) {
  const r = spawnSync('gh', args, { encoding: 'utf8', input });
  if (r.status !== 0) throw new Error(r.stderr || r.stdout || `gh ${args.join(' ')} failed`);
  return r.stdout;
}

if (process.argv.includes('--dry-run')) {
  for (const file of ['main.json', 'tags.json']) JSON.parse(readFileSync(join(ROOT, '.github/rulesets', file), 'utf8'));
  console.log('apply-ruleset dry-run ok');
  process.exit(0);
}

const listed = JSON.parse(gh(['api', `repos/${repo}/rulesets`]) || '[]');
for (const file of ['main.json', 'tags.json']) {
  const body = readFileSync(join(ROOT, '.github/rulesets', file), 'utf8');
  const want = JSON.parse(body);
  const hit = listed.find((r) => r.name === want.name);
  if (hit) gh(['api', '--method', 'PUT', `repos/${repo}/rulesets/${hit.id}`, '--input', '-'], body);
  else gh(['api', '--method', 'POST', `repos/${repo}/rulesets`, '--input', '-'], body);
  console.log(`applied ruleset ${want.name}`);
}

if (process.argv.includes('--replace-classic')) {
  const rules = JSON.parse(gh(['api', `repos/${repo}/rules/branches/main`]) || '[]');
  const gated = rules.some((r) => r.type === 'required_status_checks'
    && (r.parameters?.required_status_checks || []).some((c) => c.context === 'ci-gate'));
  if (!gated) throw new Error('ci-gate is not live on main; classic protection kept');
  const classic = spawnSync('gh', ['api', `repos/${repo}/branches/main/protection`], { encoding: 'utf8' });
  if (classic.status === 0) {
    gh(['api', '--method', 'DELETE', `repos/${repo}/branches/main/protection`]);
    console.log('removed classic branch protection on main');
  } else if (/404/.test(classic.stderr || '')) {
    console.log('no classic branch protection on main');
  } else {
    throw new Error(classic.stderr || 'could not read classic branch protection');
  }
}
