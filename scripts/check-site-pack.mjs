#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const errors = [];
const requiredGap = ['id', 'missing', 'why', 'workaround', 'planned', 'source', 'quote', 'issue'];
const flows = ['how-it-works', 'architecture', 'setup', 'ci-use', 'results'];

if (process.argv.includes('--planted-bad')) {
  if (process.argv.includes('--quote')) errors.push('planted-bad: quoted sentence missing');
  else if (process.argv.includes('--flow')) errors.push('planted-bad: missing flow');
  else errors.push('planted-bad: missing field');
}

const index = JSON.parse(readFileSync(join(ROOT, 'data/site/index.json'), 'utf8'));
for (const [key, rel] of Object.entries(index)) {
  if (!existsSync(join(ROOT, rel))) errors.push(`index.json path missing ${key}: ${rel}`);
}

const gaps = JSON.parse(readFileSync(join(ROOT, 'data/gaps.json'), 'utf8')).gaps ?? [];
const ids = new Set();
for (const gap of gaps) {
  for (const field of requiredGap) if (gap[field] === undefined || gap[field] === '') errors.push(`gap ${gap.id ?? '?'} missing ${field}`);
  if (ids.has(gap.id)) errors.push(`duplicate gap id ${gap.id}`);
  ids.add(gap.id);
  const src = existsSync(join(ROOT, gap.source)) ? readFileSync(join(ROOT, gap.source), 'utf8') : '';
  if (!src.includes(gap.quote)) errors.push(`gap ${gap.id}: quote not in ${gap.source}`);
}

const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
const limits = (readme.split('## Honest limits')[1] ?? '').split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith('#')) ?? '';
for (const sentence of limits.split(/(?<=\.)\s+/).map((s) => s.trim()).filter((s) => s.endsWith('.'))) {
  if (!gaps.some((g) => g.quote === sentence)) errors.push(`limits sentence has no gap: ${sentence}`);
}

const cli = readFileSync(join(ROOT, 'packages/cli/index.mjs'), 'utf8');
for (const name of flows) {
  const mmd = join(ROOT, 'flows', `${name}.mmd`);
  const svgPath = join(ROOT, 'flows', `${name}.svg`);
  if (!existsSync(mmd)) errors.push(`missing flow ${name}`);
  if (!existsSync(svgPath)) errors.push(`missing svg ${name}`);
  else {
    const svg = readFileSync(svgPath, 'utf8');
    if (!svg.includes('<title>') || !svg.includes('<desc>')) errors.push(`${name}: svg missing title or desc`);
    if (/<script/i.test(svg)) errors.push(`${name}: svg has script`);
    if (/href="https?:/.test(svg)) errors.push(`${name}: svg has external link`);
    const fresh = spawnSync(process.execPath, [join(ROOT, 'scripts/build-flows.mjs')], { cwd: ROOT, encoding: 'utf8' });
    if (fresh.status !== 0) errors.push('fresh flow build failed');
    const again = readFileSync(svgPath, 'utf8');
    if (again !== svg) errors.push(`${name}: committed SVG differs from a fresh build`);
  }
}

const scenarios = JSON.parse(readFileSync(join(ROOT, 'data/scenarios.json'), 'utf8')).scenarios ?? [];
if (scenarios.length < 4 || scenarios.length > 6) errors.push(`scenario count ${scenarios.length} not in 4-6`);
for (const s of scenarios) {
  for (const field of ['id', 'who', 'problem', 'command', 'expect']) if (!s[field]) errors.push(`scenario missing ${field}`);
  if (s.command !== 'demo' && !cli.includes(s.command)) errors.push(`scenario command not in CLI: ${s.command}`);
  if (s.command === 'demo' && !existsSync(join(ROOT, 'scripts/demo.mjs'))) errors.push('scenario demo script missing');
}

const doctor = spawnSync(process.execPath, [join(ROOT, 'packages/cli/index.mjs'), 'doctor'], { cwd: ROOT, encoding: 'utf8' });
if (doctor.status !== 0) errors.push('scenario doctor did not exit 0');

const issues = JSON.parse(readFileSync(join(ROOT, 'fixtures/github-issues.json'), 'utf8'));
if (!issues.issues?.length) errors.push('recorded issues file empty');

const page = existsSync(join(ROOT, 'documents/html/gaps.html')) ? readFileSync(join(ROOT, 'documents/html/gaps.html'), 'utf8') : '';
if (!page) errors.push('missing documents/html/gaps.html');
for (const gap of gaps) {
  if (page && !page.includes(gap.quote)) errors.push(`gaps page missing quote ${gap.id}`);
  if (!readme.includes(gap.quote)) errors.push(`README missing quote ${gap.id}`);
}

fail(errors, `site-pack ok: ${gaps.length} gaps`);
