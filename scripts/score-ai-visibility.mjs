#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const questions = JSON.parse(readFileSync(join(ROOT, 'data/buyer-questions.json'), 'utf8'));
const faq = JSON.parse(readFileSync(join(ROOT, 'documents/faq.json'), 'utf8'));
const aeo = JSON.parse(readFileSync(join(ROOT, 'docs/faq.json'), 'utf8'));
const corpus = [...faq.map((q) => `${q.question} ${q.short}`), ...aeo.items.map((i) => `${i.q} ${i.lead}`)].join('\n').toLowerCase();

if (process.argv.includes('--planted-bad')) fail(['planted-bad: buyer question list'], 'visibility planted-bad');

const errors = [];
if (!Array.isArray(questions.questions) || questions.questions.length !== 20) {
  errors.push(`buyer questions ${questions.questions?.length ?? 0} not 20`);
}
const rows = (questions.questions ?? []).map((q) => {
  const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
  const hit = words.filter((w) => corpus.includes(w)).length;
  const score = words.length ? hit / words.length : 0;
  return { q, score: Number(score.toFixed(3)), hit, words: words.length };
});
const out = { updated: questions.updated, source: 'local FAQ scoring only', rows };
if (!process.argv.includes('--check')) writeFileSync(join(ROOT, 'data/ai-visibility.json'), `${JSON.stringify(out, null, 2)}\n`);
fail(errors, `ai-visibility ok: ${rows.length}`);
