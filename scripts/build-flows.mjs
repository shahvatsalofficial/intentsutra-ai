#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';
import { renderMermaid } from './render-architecture.mjs';

const ROOT = repoRoot();
const dir = join(ROOT, 'flows');
const out = join(ROOT, 'documents/html/flows');
mkdirSync(out, { recursive: true });
const errors = [];
const names = ['how-it-works', 'architecture', 'setup', 'ci-use', 'results'];

if (process.argv.includes('--planted-bad')) errors.push('planted-bad: missing flow');

for (const name of names) {
  const srcPath = join(dir, `${name}.mmd`);
  try {
    const src = readFileSync(srcPath, 'utf8');
    const svg = renderMermaid(src, name).replace('viewBox="0 0 380', 'viewBox="0 0 360');
    if (/<script/i.test(svg) || /https?:\/\//.test(svg.replace('http://www.w3.org/2000/svg', ''))) {
      errors.push(`${name}: script or external link`);
    }
    writeFileSync(join(dir, `${name}.svg`), svg);
    writeFileSync(join(out, `${name}.svg`), svg);
    const nodes = [...src.matchAll(/\[([^\]]+)\]/g)].map((m, i) => `${i + 1}. ${m[1]}`);
    writeFileSync(join(dir, `${name}.txt`), `${nodes.join('\n')}\n`);
  } catch (err) {
    errors.push(`${name}: ${err.message}`);
  }
}

fail(errors, `flows ok: ${names.length}`);
