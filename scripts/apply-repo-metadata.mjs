#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const meta = JSON.parse(readFileSync(join(ROOT, 'docs/seo/repo-metadata.json'), 'utf8'));
const live = process.argv.includes('--live');
const fixturePath = join(ROOT, 'fixtures/github-repo.json');
const errors = [];

if (process.argv.includes('--planted-bad')) errors.push('planted-bad: fixture drift');

if (!live) {
  const fixture = JSON.parse(readFileSync(fixturePath, 'utf8'));
  if (fixture.description !== meta.about) errors.push('fixture About differs from repo-metadata.json');
  if (fixture.homepage !== meta.homepage) errors.push('fixture homepage differs from repo-metadata.json');
  if (JSON.stringify(fixture.topics) !== JSON.stringify(meta.topics)) errors.push('fixture topics differ from repo-metadata.json');
  fail(errors, 'repo-metadata fixture ok');
}

if (process.env.GITHUB_ACTIONS === 'true') fail(['live apply runs only from a maintainer machine'], 'live apply not run');
const repo = process.env.GITHUB_REPOSITORY || 'shahvatsalofficial/intentsutra-ai';
if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) fail(['bad GITHUB_REPOSITORY'], 'live apply not run');
const gh = (args, input) => {
  const r = spawnSync('gh', args, { encoding: 'utf8', input });
  if (r.status !== 0) fail([r.stderr || r.stdout || `gh ${args.join(' ')} failed`], 'live apply not run');
  return r.stdout;
};
gh(['api', '--method', 'PATCH', `repos/${repo}`, '--input', '-'], JSON.stringify({ description: meta.about, homepage: meta.homepage }));
gh(['api', '--method', 'PUT', `repos/${repo}/topics`, '--input', '-'], JSON.stringify({ names: meta.topics }));
const now = JSON.parse(gh(['api', `repos/${repo}`]));
if (now.description !== meta.about) errors.push('live About differs from repo-metadata.json');
if (now.homepage !== meta.homepage) errors.push('live homepage differs from repo-metadata.json');
if (JSON.stringify([...(now.topics || [])].sort()) !== JSON.stringify([...meta.topics].sort())) errors.push('live topics differ from repo-metadata.json');
fail(errors, 'repo-metadata applied');
