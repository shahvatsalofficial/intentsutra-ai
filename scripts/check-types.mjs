#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Public API names in packages/index.d.ts must exist on the runtime module.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const errors = [];
const dtsPath = join(ROOT, 'packages/index.d.ts');
let dts = readFileSync(dtsPath, 'utf8');
if (process.argv.includes('--planted-bad')) dts += '\nexport function plantedMissingExport(): void;\n';
const names = [...dts.matchAll(/export (?:function|const) ([A-Za-z0-9_]+)/g)].map((m) => m[1]);
if (!names.length) errors.push('packages/index.d.ts lists no exports');
const api = await import(pathToFileURL(join(ROOT, 'packages/index.mjs')).href);
for (const name of names) {
  if (api[name] === undefined) errors.push(`types missing runtime export: ${name}`);
}
fail(errors, `types ok: ${names.length} exports`);
