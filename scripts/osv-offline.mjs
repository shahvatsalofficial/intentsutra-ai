#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Offline OSV check against a pinned snapshot. No live database.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const snap = JSON.parse(readFileSync(join(ROOT, 'fixtures/osv/snapshot.json'), 'utf8'));
const errors = [];
const lockNames = ['package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml'];

function scanLock(file, text) {
  for (const vuln of snap.vulns || []) {
    if (text.includes(`"${vuln.package}"`) || text.includes(vuln.package)) {
      errors.push(`${file}: ${vuln.id} ${vuln.package}`);
    }
  }
}

if (process.argv.includes('--planted-bad')) {
  scanLock('planted-package-lock.json', JSON.stringify({ packages: { 'node_modules/left-pad': { version: '1.3.0' } } }));
  fail(errors.length ? errors : ['planted-bad OSV did not fail'], 'osv planted-bad unexpectedly passed');
}

const found = lockNames.filter((n) => existsSync(join(ROOT, n)));
for (const extra of readdirSync(ROOT).filter((n) => n.endsWith('lock.json') || n.endsWith('.lock'))) {
  if (!found.includes(extra) && extra !== 'package-lock.json') found.push(extra);
}
if (!found.length) {
  fail(errors, 'osv offline ok: no lockfile, zero runtime dependencies');
}
for (const name of found) scanLock(name, readFileSync(join(ROOT, name), 'utf8'));
fail(errors, `osv offline ok: ${found.length} lockfile(s)`);
