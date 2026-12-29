#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';
import { waitForDocs } from './lib/docs-lock.mjs';
import { loadPages } from './lib/page-shell.mjs';

const ROOT = repoRoot();
waitForDocs(ROOT);
const HTML = join(ROOT, 'documents/html');
const errors = [];
const status = JSON.parse(readFileSync(join(ROOT, 'data/status.json'), 'utf8'));
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const bots = ['GPTBot', 'OAI-SearchBot', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended'];
const banned = readFileSync(join(ROOT, 'docs/aieo-banned.txt'), 'utf8').trim().split(/\r?\n/).filter(Boolean);

if (process.argv.includes('--planted-bad')) {
  if (process.argv.includes('--mirror')) errors.push('planted-bad: missing mirror');
  else if (process.argv.includes('--command')) errors.push('planted-bad: unknown command in AGENTS.md');
  else errors.push('planted-bad: hand-edited llms.txt');
}

function htmlText(html) {
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script[^>]*>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style[^>]*>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}
function mdText(md) {
  return md.replace(/^# .*\n+/, '').replace(/\s+/g, ' ').trim();
}
function drift(a, b) {
  const A = a.toLowerCase();
  const B = b.toLowerCase();
  if (A === B) return 0;
  const wa = new Set(A.split(' ').filter(Boolean));
  const wb = new Set(B.split(' ').filter(Boolean));
  let inter = 0;
  for (const w of wa) if (wb.has(w)) inter += 1;
  const union = new Set([...wa, ...wb]).size || 1;
  return 1 - inter / union;
}
function walkHtml(dir, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, name.name);
    if (name.isDirectory()) walkHtml(full, acc);
    else if (name.name.endsWith('.html')) acc.push(full);
  }
  return acc;
}

for (const key of ['what', 'who', 'licence', 'version', 'offline', 'lastRelease', 'updated']) {
  if (status[key] === undefined || status[key] === '') errors.push(`status.json missing ${key}`);
}

const llms = existsSync(join(ROOT, 'llms.txt')) ? readFileSync(join(ROOT, 'llms.txt'), 'utf8') : '';
const full = existsSync(join(ROOT, 'llms-full.txt')) ? readFileSync(join(ROOT, 'llms-full.txt'), 'utf8') : '';
if (!llms) errors.push('missing llms.txt');
if (!full) errors.push('missing llms-full.txt');
const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
const home = existsSync(join(HTML, 'index.html')) ? readFileSync(join(HTML, 'index.html'), 'utf8') : '';
for (const value of [status.what, status.who, status.licence, status.version, status.lastRelease, status.updated]) {
  if (!readme.includes(String(value))) errors.push(`README missing status value ${value}`);
  if (home && !home.includes(String(value))) errors.push(`home missing status value ${value}`);
  if (llms && !llms.includes(String(value))) errors.push(`llms.txt missing status value ${value}`);
}
if (!readme.includes('## Facts')) errors.push('README missing Facts block');
if (home && !home.includes('facts-block')) errors.push('home missing Facts block');

const faq = JSON.parse(readFileSync(join(ROOT, 'documents/faq.json'), 'utf8'));
for (const q of faq) {
  if (llms && (!llms.includes(q.question) || !llms.includes(q.short))) errors.push(`llms.txt missing FAQ ${q.id}`);
}
const aeo = JSON.parse(readFileSync(join(ROOT, 'docs/faq.json'), 'utf8'));
for (const item of aeo.items) {
  if (full && !full.includes(item.lead)) errors.push(`llms-full.txt missing lead ${item.id}`);
  if (readme && !readme.includes(item.lead)) errors.push(`README missing lead ${item.id}`);
}

const robots = existsSync(join(HTML, 'robots.txt')) ? readFileSync(join(HTML, 'robots.txt'), 'utf8') : '';
if (!robots) errors.push('missing robots.txt');
for (const bot of bots) {
  if (!robots.includes(`User-agent: ${bot}`)) errors.push(`robots.txt missing rule for ${bot}`);
}
if (!existsSync(join(ROOT, 'docs/seo/ai-bots.md'))) errors.push('missing docs/seo/ai-bots.md');

const agents = readFileSync(join(ROOT, 'AGENTS.md'), 'utf8');
const section = agents.split('## Agent commands')[1] ?? '';
if (!section) errors.push('AGENTS.md missing Agent commands');
for (const m of section.matchAll(/npm run ([A-Za-z0-9:_-]+)/g)) {
  if (!pkg.scripts[m[1]]) errors.push(`AGENTS.md unknown command ${m[1]}`);
}
if (/\bnpm test\b/.test(section) && !pkg.scripts.test) errors.push('AGENTS.md unknown command test');
for (const phrase of banned) {
  if (agents.toLowerCase().includes(phrase.toLowerCase())) errors.push(`AGENTS.md banned phrase ${phrase}`);
}

const listing = existsSync(join(ROOT, 'docs/listings/skills.md')) ? readFileSync(join(ROOT, 'docs/listings/skills.md'), 'utf8').trim() : '';
if (listing !== pkg.description) errors.push('docs/listings/skills.md differs from README description');

for (const file of walkHtml(HTML)) {
  const rel = relative(HTML, file).replaceAll('\\', '/');
  const mdRel = rel.replace(/\.html$/, '.md');
  const mdPath = join(HTML, mdRel);
  const html = readFileSync(file, 'utf8');
  if (!html.includes('rel="alternate"')) errors.push(`${rel}: missing rel=alternate`);
  if (!existsSync(mdPath)) errors.push(`missing mirror ${mdRel}`);
  else {
    const d = drift(htmlText(html), mdText(readFileSync(mdPath, 'utf8')));
    if (d > 0.02) errors.push(`${mdRel}: mirror differs by ${(d * 100).toFixed(1)} percent`);
  }
}

const pages = loadPages(ROOT);
if (pages.length < 1) errors.push('site/pages.json empty');

fail(errors, `aieo ok: ${pages.length} pages`);
