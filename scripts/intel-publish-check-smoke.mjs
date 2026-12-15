#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Proves publish-check fails closed on a seeded secret file and passes on an empty tree.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'packages/cli/index.mjs');
const run = (cwd) => spawnSync(process.execPath, [cli, 'intel-publish-check', '--workspace', cwd], {cwd, encoding: 'utf8'});
const dirty = fs.mkdtempSync(path.join(os.tmpdir(), 'intel-dirty-'));
const clean = fs.mkdtempSync(path.join(os.tmpdir(), 'intel-clean-'));
try {
  const key = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');
  fs.writeFileSync(path.join(dirty, '.env'), `AWS_KEY=${key}\n`);
  fs.writeFileSync(path.join(clean, 'README.md'), 'clean\n');
  const bad = run(dirty);
  const good = run(clean);
  if (bad.stdout.includes(key) || bad.stderr.includes(key)) {
    console.error('publish-check printed a secret value');
    process.exit(1);
  }
  if (bad.status !== 2) {
    console.error(`seeded .env exited ${bad.status}, expected 2`);
    console.error(bad.stdout);
    console.error(bad.stderr);
    process.exit(1);
  }
  if (good.status !== 0) {
    console.error(`clean tree exited ${good.status}, expected 0`);
    console.error(good.stdout);
    console.error(good.stderr);
    process.exit(1);
  }
  console.log('publish-check smoke: seeded file exit 2, clean tree exit 0, value not printed');
} finally {
  fs.rmSync(dirty, {recursive: true, force: true, maxRetries: 5, retryDelay: 50});
  fs.rmSync(clean, {recursive: true, force: true, maxRetries: 5, retryDelay: 50});
}
