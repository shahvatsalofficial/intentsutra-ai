#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const data = JSON.parse(readFileSync(join(ROOT, 'data/compare.json'), 'utf8'));
const bench = JSON.parse(readFileSync(join(ROOT, 'bench/results.json'), 'utf8'));
const valueOf = (fact) => {
  if (fact.valueFrom === 'bench/results.json#tamperDetectionRate') return bench.tamperDetectionRate;
  if (fact.valueFrom === 'bench/results.json#runtimeDependencies') return bench.runtimeDependencies;
  if (fact.valueFrom === 'bench/results.json#installBytes') return bench.installBytes;
  return fact.value;
};
const rows = data.facts.map((f) => `| ${f.claim} | ${valueOf(f)} | ${f.source} | ${f.checkedAt} |`).join('\n');
const rivals = data.rivals.map((r) => `| ${r.name} | ${r.status} | ${r.chooseIf} |`).join('\n');
const table = `## How we compare, by the numbers\n\n| Claim | Value | Source | Checked |\n|---|---|---|---|\n${rows}\n\n| Rival | Status | Choose them if |\n|---|---|---|\n${rivals}\n`;
let readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
if (readme.includes('## How we compare, by the numbers')) {
  readme = readme.replace(/## How we compare, by the numbers[\s\S]*?(?=\n## )/, `${table}\n`);
} else {
  readme = readme.replace('## Honest limits', `${table}\n## Honest limits`);
}
writeFileSync(join(ROOT, 'README.md'), readme);
const htmlRows = data.facts.map((f) => `<tr><td>${f.claim}</td><td>${valueOf(f)}</td><td>${f.source}</td></tr>`).join('');
const htmlRivals = data.rivals.map((r) => `<tr><td>${r.name}</td><td>${r.status}</td><td>${r.chooseIf}</td></tr>`).join('');
const html = `<!DOCTYPE html><html lang="en" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>IntentSutra compare</title><meta name="description" content="IntentSutra comparison facts generated from data/compare.json."><link rel="canonical" href="https://shahvatsalofficial.github.io/intentsutra-ai/compare.html"></head><body><main><h1>How we compare, by the numbers</h1><p class="phone">Phone summary: tamper detection ${bench.tamperDetectionRate}. Runtime dependencies ${bench.runtimeDependencies}.</p><table><thead><tr><th>Claim</th><th>Value</th><th>Source</th></tr></thead><tbody>${htmlRows}</tbody></table><h2>Rivals</h2><table><thead><tr><th>Name</th><th>Status</th><th>Choose them if</th></tr></thead><tbody>${htmlRivals}</tbody></table><p><a href="https://github.com/shahvatsalofficial/intentsutra-ai/blob/main/data/compare.json">Download JSON</a></p><p>Reproduce: <code>npm run bench</code></p></main></body></html>\n`;
writeFileSync(join(ROOT, 'documents/html/compare.html'), html);
writeFileSync(join(ROOT, 'data/compare.csv'), ['claim,value,source', ...data.facts.map((f) => `${f.claim},${valueOf(f)},${f.source}`)].join('\n') + '\n');
console.log('compare page and README table generated');
