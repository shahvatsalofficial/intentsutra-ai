#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './lib/osc-root.mjs';
import { acquireDocsLock, releaseDocsLock } from './lib/docs-lock.mjs';
import { loadPages, pageShell } from './lib/page-shell.mjs';

const ROOT = repoRoot();
const ownedLock = acquireDocsLock(ROOT);
process.on('exit', () => releaseDocsLock(ROOT, ownedLock));
const faq = JSON.parse(readFileSync(join(ROOT, 'docs/faq.json'), 'utf8'));
const pages = loadPages(ROOT);
const compare = JSON.parse(readFileSync(join(ROOT, 'data/compare.json'), 'utf8'));
const bench = JSON.parse(readFileSync(join(ROOT, 'bench/results.json'), 'utf8'));

for (const item of faq.items) {
  const table = `<table><thead><tr><th>Fact</th><th>Value</th></tr></thead><tbody><tr><td>tamperDetectionRate</td><td>${bench.tamperDetectionRate}</td></tr><tr><td>runtimeDependencies</td><td>${bench.runtimeDependencies}</td></tr></tbody></table>`;
  const rivals = compare.rivals.map((r) => `<p>${r.name}: ${r.status}. ${r.chooseIf}</p>`).join('');
  const body = `<h1>${item.q}</h1><p>${item.lead}</p><p>${item.detail}</p>${table}${item.id.includes('rival') ? rivals : ''}<p>Updated ${item.date}. Source: docs/faq.json.</p><p><a href="faq.html">FAQ</a> · <a href="compare.html">Compare</a> · <a href="benchmarks.html">Benchmarks</a></p>`;
  const path = `faq-${item.id}.html`;
  const ld = JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: [{ '@type': 'Question', name: item.q, acceptedAnswer: { '@type': 'Answer', text: item.lead } }] });
  let html = pageShell({ title: `${item.q} · IntentSutra`, desc: item.lead.slice(0, 155), path, body, pages });
  html = html.replace('</head>', `<script type="application/ld+json">${ld}</script></head>`);
  writeFileSync(join(ROOT, 'documents/html', path), html);
}

const full = [`# IntentSutra AI`, '', `Updated ${faq.updated}.`, '', ...faq.items.flatMap((item) => [`## ${item.q}`, '', item.lead, '', item.detail, ''])].join('\n');
writeFileSync(join(ROOT, 'llms-full.txt'), full);
writeFileSync(join(ROOT, 'documents/html/llms-full.txt'), full);

let readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
const block = `## Answers for install questions\n\n${faq.items.map((item) => item.lead).join(' ')}\n`;
if (readme.includes('## Answers for install questions')) {
  readme = readme.replace(/## Answers for install questions[\s\S]*?(?=\n## )/, `${block}\n`);
} else {
  readme = readme.replace('## Honest limits', `${block}\n## Honest limits`);
}
writeFileSync(join(ROOT, 'README.md'), readme);
console.log(`aeo pages: ${faq.items.length}`);
