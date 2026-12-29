#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Fail if a workflow is unpinned, missing timeout/permissions/harden-runner, or uses pull_request_target.
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { repoRoot, fail } from './lib/osc-root.mjs';
import { automationTitleErrors } from './lib/pr-title.mjs';

const ROOT = repoRoot();
const dir = join(ROOT, '.github/workflows');
const SHA = /@[0-9a-f]{40}\b/;

function checkBody(name, body, errors) {
  if (!/permissions:/.test(body)) errors.push(`${name}: missing permissions`);
  if (!/timeout-minutes:/.test(body)) errors.push(`${name}: missing timeout-minutes`);
  if (!/harden-runner@/.test(body) && name !== 'reusable-intentsutra.yml') errors.push(`${name}: missing harden-runner`);
  if (/pull_request_target/.test(body)) errors.push(`${name}: pull_request_target is forbidden`);
  if (/macos-latest/.test(body)) errors.push(`${name}: macOS runner is not allowed`);
  if (!/cancel-in-progress:/.test(body) && !/workflow_call:/.test(body) && name !== 'scorecard.yml') {
    errors.push(`${name}: missing concurrency cancel-in-progress`);
  }
  for (const line of body.split(/\r?\n/)) {
    const m = line.match(/uses:\s*(\S+)/);
    if (!m) continue;
    const spec = m[1];
    if (spec.startsWith('./')) continue;
    if (!SHA.test(spec)) errors.push(`${name}: action not SHA-pinned: ${spec}`);
  }
}

const errors = [];
if (process.argv.includes('--planted-bad')) {
  const planted = mkdtempSync(join(tmpdir(), 'is-wf-'));
  const file = join(planted, 'bad.yml');
  writeFileSync(file, 'name: Bad\non: push\njobs:\n  x:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n');
  checkBody('bad.yml', readFileSync(file, 'utf8'), errors);
  rmSync(planted, { recursive: true, force: true });
  fail(errors.length ? errors : ['planted-bad workflow did not fail'], 'workflow planted-bad unexpectedly passed');
}

const workflows = [];
for (const name of readdirSync(dir).filter((n) => n.endsWith('.yml') || n.endsWith('.yaml'))) {
  const body = readFileSync(join(dir, name), 'utf8');
  workflows.push([name, body]);
  checkBody(name, body, errors);
}
errors.push(...automationTitleErrors(readFileSync(join(ROOT, '.github/dependabot.yml'), 'utf8'), workflows));
fail(errors, 'workflows ok');
