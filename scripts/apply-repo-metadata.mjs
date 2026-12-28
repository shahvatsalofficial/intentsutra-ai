#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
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

fail(['live apply is an owner step; use --live only in the weekly report'], 'live apply not run');
