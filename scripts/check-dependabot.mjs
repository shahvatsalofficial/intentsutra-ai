#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
let text = readFileSync(join(ROOT, '.github/dependabot.yml'), 'utf8');
if (process.argv.includes('--planted-bad')) text = 'version: 2\nupdates: []\n';
const errors = [];
for (const needle of ['package-ecosystem: npm', 'package-ecosystem: github-actions', 'interval: weekly', 'default-days: 7', 'open-pull-requests-limit:', 'labels: [dependencies]', 'prefix: deps', 'groups:']) {
  if (!text.includes(needle)) errors.push(`dependabot.yml missing ${needle}`);
}
fail(errors, 'dependabot.yml ok');
