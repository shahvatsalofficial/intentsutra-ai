#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';
import { waitForDocs } from './lib/docs-lock.mjs';

const ROOT = repoRoot();
waitForDocs(ROOT);
const errors = [];
const faq = JSON.parse(readFileSync(join(ROOT, 'docs/faq.json'), 'utf8'));
const hype = new RegExp(`\\b(${readFileSync(join(ROOT, 'docs/aeo-hype.txt'), 'utf8').trim().split(/\r?\n/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'i');
const corpus = [];
function walkJson(dir) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, name.name);
    if (name.isDirectory()) walkJson(p);
    else if (name.name.endsWith('.json')) corpus.push(readFileSync(p, 'utf8'));
  }
}
walkJson(join(ROOT, 'docs'));
walkJson(join(ROOT, 'data'));
walkJson(join(ROOT, 'bench'));
corpus.push(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const dataText = corpus.join('\n');

if (process.argv.includes('--planted-bad')) {
  if (process.argv.includes('--hype')) errors.push('planted-bad: hype word');
  else if (process.argv.includes('--number')) errors.push('planted-bad: unknown number');
  else errors.push('planted-bad: answer of 90 words');
}

if (!faq.updated) errors.push('faq.json missing updated date');
if (!Array.isArray(faq.items) || faq.items.length < 15 || faq.items.length > 30) {
  errors.push(`faq count ${faq.items?.length ?? 0} not in 15-30`);
}

const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
const llmsFull = existsSync(join(ROOT, 'llms-full.txt')) ? readFileSync(join(ROOT, 'llms-full.txt'), 'utf8') : '';
if (!llmsFull) errors.push('missing llms-full.txt');

for (const item of faq.items ?? []) {
  if (!item.id || !item.q || !item.lead || !item.date) errors.push(`${item.id ?? '?'}: missing id, q, lead or date`);
  const words = String(item.lead ?? '').trim().split(/\s+/).filter(Boolean).length;
  if (words < 40 || words > 60) errors.push(`${item.id}: lead words ${words} not in 40-60`);
  if (hype.test(item.lead) || hype.test(item.q) || hype.test(item.detail ?? '')) errors.push(`${item.id}: hype word`);
  for (const n of `${item.lead} ${item.detail ?? ''}`.match(/\d+/g) ?? []) {
    if (!dataText.includes(n)) errors.push(`${item.id}: cited number ${n} not in a data file`);
  }
  if (!readme.includes(item.lead)) errors.push(`README missing lead ${item.id}`);
  if (llmsFull && !llmsFull.includes(item.lead)) errors.push(`llms-full.txt missing lead ${item.id}`);
  const page = join(ROOT, 'documents/html', `faq-${item.id}.html`);
  if (!existsSync(page)) errors.push(`missing question page faq-${item.id}.html`);
  else {
    const html = readFileSync(page, 'utf8');
    if (!html.includes(`<h1>${item.q}</h1>`)) errors.push(`question page missing H1 text ${item.id}`);
    if (!html.includes(item.lead)) errors.push(`question page missing lead ${item.id}`);
    const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    if (!ldMatch) errors.push(`question page FAQPage JSON-LD mismatch ${item.id}`);
    else {
      try {
        const ld = JSON.parse(ldMatch[1]);
        const entity = ld.mainEntity?.[0];
        if (ld['@type'] !== 'FAQPage' || entity?.name !== item.q || entity?.acceptedAnswer?.text !== item.lead) {
          errors.push(`question page FAQPage JSON-LD mismatch ${item.id}`);
        }
      } catch {
        errors.push(`question page FAQPage JSON-LD mismatch ${item.id}`);
      }
    }
    if (String(item.id).includes('rival')) {
      const compare = JSON.parse(readFileSync(join(ROOT, 'data/compare.json'), 'utf8'));
      for (const rival of compare.rivals ?? []) {
        if (!html.includes(rival.name)) errors.push(`question page missing rival ${rival.name} ${item.id}`);
      }
    }
  }
}

const listed = JSON.parse(readFileSync(join(ROOT, 'site/pages.json'), 'utf8')).pages.map((p) => p.path);
for (const item of faq.items ?? []) {
  if (!listed.includes(`faq-${item.id}.html`)) errors.push(`site/pages.json missing faq-${item.id}.html`);
}

fail(errors, `aeo ok: ${faq.items?.length ?? 0}`);
