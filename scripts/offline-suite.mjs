#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Run a named check with outbound network denied via NODE_OPTIONS preload.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { repoRoot } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const preload = pathToFileURL(join(ROOT, 'scripts', 'deny-network.mjs')).href;
const env = { ...process.env, NODE_OPTIONS: `--import ${preload}` };
if (process.argv.includes('--planted-bad')) {
  const r = spawnSync(process.execPath, ['-e', 'fetch("https://example.com")'], { cwd: ROOT, encoding: 'utf8', env });
  if (r.status === 0) {
    console.error('planted-bad: outbound call was allowed');
    process.exit(1);
  }
  console.error('offline planted-bad blocked');
  process.exit(1);
}
const target = process.argv.includes('--lint-only')
  ? [join(ROOT, 'scripts', 'offline-lint.mjs')]
  : [join(ROOT, 'scripts', 'run-tests.mjs')];
const r = spawnSync(process.execPath, target, { cwd: ROOT, encoding: 'utf8', env, stdio: 'inherit' });
process.exit(r.status ?? 1);
