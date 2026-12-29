#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Fail if a diagram names a missing module, a module has no entry, a diagram does not render,
// core imports cycle, or core imports the network.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';
import { renderMermaid } from './render-architecture.mjs';
import { waitForDocs } from './lib/docs-lock.mjs';

const ROOT = repoRoot();
waitForDocs(ROOT);
const errors = [];
const arch = join(ROOT, 'docs/architecture');
const listed = JSON.parse(readFileSync(join(arch, 'modules.json'), 'utf8')).modules;

if (process.argv.includes('--planted-bad')) {
  if (process.argv.includes('--network')) errors.push('planted-bad: core file imports the network');
  else errors.push('planted-bad: diagram names a module that does not exist');
}

for (const name of ['context.mmd', 'parts.mmd', 'data-flow.mmd', 'trust-boundary.mmd']) {
  const file = join(arch, name);
  if (!existsSync(file)) errors.push(`missing ${name}`);
  else {
    try { renderMermaid(readFileSync(file, 'utf8'), name); } catch (err) { errors.push(`${name}: ${err.message}`); }
    const svg = join(arch, name.replace(/\.mmd$/, '.svg'));
    if (!existsSync(svg)) errors.push(`missing rendered ${name}`);
  }
}

const trust = existsSync(join(arch, 'trust-boundary.mmd')) ? readFileSync(join(arch, 'trust-boundary.mmd'), 'utf8') : '';
if (!trust.includes('what leaves the machine: nothing unless the user opts in')) {
  errors.push('trust boundary missing leave-machine sentence');
}

for (const mod of listed) {
  if (!existsSync(join(ROOT, mod))) errors.push(`module missing: ${mod}`);
}

const parts = existsSync(join(arch, 'parts.mmd')) ? readFileSync(join(arch, 'parts.mmd'), 'utf8') : '';
for (const mod of listed) {
  const token = mod.split('/')[1];
  if (!parts.includes(token) && !parts.includes(mod)) errors.push(`module has no diagram entry: ${mod}`);
}

const coreDir = join(ROOT, 'packages/core');
const files = [];
function walk(dir) {
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, name.name);
    if (name.isDirectory()) walk(full);
    else if (name.name.endsWith('.mjs')) files.push(full);
  }
}
walk(coreDir);

const graph = new Map();
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  const rel = file.slice(ROOT.length + 1).replaceAll('\\', '/');
  const imports = [...text.matchAll(/from ['"](\.[^'"]+)['"]/g)].map((m) => m[1]);
  graph.set(rel, imports);
  if (/\bfrom ['"]node:(net|http|https|dgram|tls)['"]/.test(text) || (/\bfetch\s*\(/.test(text) && !text.includes('intentsutra-allow-network'))) {
    if (!rel.includes('/intel/sync.mjs') && !rel.includes('rfc3161') && !rel.includes('sigstore') && !rel.includes('exposure') && !rel.includes('capture')) {
      errors.push(`${rel}: core imports the network`);
    }
  }
}

function cycles(node, seen, stack) {
  if (stack.has(node)) return true;
  if (seen.has(node)) return false;
  seen.add(node);
  stack.add(node);
  for (const spec of graph.get(node) || []) {
    const next = spec.startsWith('.') ? join(node, '..', spec).replaceAll('\\', '/') : spec;
    if (graph.has(next) && cycles(next, seen, stack)) return true;
  }
  stack.delete(node);
  return false;
}
for (const node of graph.keys()) {
  if (cycles(node, new Set(), new Set())) {
    errors.push(`cycle at ${node}`);
    break;
  }
}

for (const adr of ['0001-offline.md', '0002-language.md', '0003-outputs.md', '0004-licence.md', '0005-rule-format.md', 'template.md']) {
  if (!existsSync(join(ROOT, 'docs/adr', adr))) errors.push(`missing docs/adr/${adr}`);
}
if (!existsSync(join(ROOT, 'ARCHITECTURE.md'))) errors.push('missing ARCHITECTURE.md');
if (!existsSync(join(ROOT, 'documents/html/architecture.html'))) errors.push('missing architecture page');

fail(errors, 'architecture ok');
