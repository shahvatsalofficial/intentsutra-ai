#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Offline by default. --live talks to GitHub and is report-only.
import { spawnSync } from 'node:child_process';
import { repoRoot, fail } from './lib/osc-root.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = repoRoot();
const live = process.argv.includes('--live');
const planted = process.argv.includes('--planted-bad');
const errors = [];
const fixture = JSON.parse(readFileSync(join(ROOT, 'fixtures/repo-settings.json'), 'utf8'));
if (planted) errors.push('planted-bad: live settings drift');

if (!live) {
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts/check-ruleset.mjs'), ...(planted ? ['--planted-bad'] : [])], { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) errors.push(r.stderr || r.stdout || 'ruleset check failed');
  fail(errors, 'repo settings files ok');
  process.exit(0);
}

const repo = process.env.GITHUB_REPOSITORY || 'shahvatsalofficial/intentsutra-ai';
const listed = spawnSync('gh', ['api', `repos/${repo}/rulesets`], { encoding: 'utf8' });
if (listed.status !== 0) errors.push(listed.stderr || 'gh api rulesets failed');
else {
  const rulesets = JSON.parse(listed.stdout || '[]');
  if (!rulesets.some((x) => x.name === 'protect-main')) errors.push('live ruleset protect-main missing');
  if (!rulesets.some((x) => x.name === 'protect-release-tags')) errors.push('live ruleset protect-release-tags missing');
}
if (fixture.requiredCheck !== 'ci-gate') errors.push('fixture required check drift');
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(0);
}
console.log('repo settings live check finished');
