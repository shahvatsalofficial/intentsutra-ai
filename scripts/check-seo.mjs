#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';
import { waitForDocs } from './lib/docs-lock.mjs';
import { loadPages } from './lib/page-shell.mjs';

const ROOT = repoRoot();
waitForDocs(ROOT);
const HTML = join(ROOT, 'documents/html');
const SITE = 'https://shahvatsalofficial.github.io/intentsutra-ai';
const errors = [];
const pages = loadPages(ROOT);
const family = JSON.parse(readFileSync(join(ROOT, 'data/sutra-family.json'), 'utf8'));
const indexnow = JSON.parse(readFileSync(join(ROOT, 'data/indexnow.json'), 'utf8'));

if (process.argv.includes('--planted-bad')) {
  if (process.argv.includes('--canonical')) errors.push('planted-bad: missing canonical');
  else if (process.argv.includes('--sitemap')) errors.push('planted-bad: page missing from sitemap.xml');
  else errors.push('planted-bad: duplicate title');
}

function walk(dir, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, name.name);
    if (name.isDirectory()) walk(p, acc);
    else if (name.name.endsWith('.html')) acc.push(p);
  }
  return acc;
}
function ids(html) {
  return [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
}

const sitemap = existsSync(join(HTML, 'sitemap.xml')) ? readFileSync(join(HTML, 'sitemap.xml'), 'utf8') : '';
if (!sitemap) errors.push('missing sitemap.xml');
if (!existsSync(join(HTML, 'robots.txt'))) errors.push('missing robots.txt');
if (!existsSync(join(HTML, '404.html'))) errors.push('missing 404.html');
if (!existsSync(join(HTML, `${indexnow.key}.txt`))) errors.push('missing IndexNow key file');

const titles = new Map();
const descs = new Map();
for (const file of walk(HTML)) {
  const rel = relative(HTML, file).replaceAll('\\', '/');
  const html = readFileSync(file, 'utf8');
  const sample = rel.startsWith('samples/');
  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '';
  const desc = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? '';
  if (!title) errors.push(`${rel}: missing title`);
  if (title.length > 60) errors.push(`${rel}: title ${title.length} over 60`);
  if (!sample && titles.has(title)) errors.push(`${rel}: duplicate title ${title}`);
  if (!sample) titles.set(title, rel);
  if (!desc && !sample) errors.push(`${rel}: missing description`);
  if (desc.length > 155) errors.push(`${rel}: description ${desc.length} over 155`);
  if (!sample && desc && descs.has(desc)) errors.push(`${rel}: duplicate description`);
  if (!sample && desc) descs.set(desc, rel);
  if (!html.includes('rel="canonical"') && !sample) errors.push(`${rel}: missing canonical`);
  const canon = /<link rel="canonical" href="([^"]+)"/.exec(html)?.[1] ?? '';
  if (canon && !canon.startsWith(SITE)) errors.push(`${rel}: canonical host mismatch`);
  const h1 = html.match(/<h1[\s>]/g) ?? [];
  if (h1.length !== 1 && !sample) errors.push(`${rel}: need one h1`);
  if (/<img\b(?![^>]*\balt=)/i.test(html)) errors.push(`${rel}: image missing alt`);
  if (rel !== '404.html' && /noindex/i.test(html)) errors.push(`${rel}: noindex on a real page`);
  if (rel !== '404.html' && sitemap && !sitemap.includes(rel === 'index.html' ? 'intentsutra-ai/</loc>' : rel)) {
    errors.push(`${rel}: missing from sitemap`);
  }
  if (!html.includes('og:image') && !sample) errors.push(`${rel}: missing Open Graph card`);
  if (!html.includes('twitter:card') && !sample) errors.push(`${rel}: missing Twitter card`);
  const card = /assets\/cards\/[^"]+\.svg/.exec(html)?.[0];
  if (!sample && !card) errors.push(`${rel}: missing per-page card`);
  else if (card) {
    const cardPath = join(HTML, card);
    if (!existsSync(cardPath)) errors.push(`${rel}: card file missing ${card}`);
    else {
      const svg = readFileSync(cardPath, 'utf8');
      if (!/width="1200"/.test(svg) || !/height="630"/.test(svg)) errors.push(`${rel}: card size not 1200x630`);
    }
  }
  if (!html.includes('"@type":"SoftwareApplication"') && !html.includes('"@type": "SoftwareApplication"')) errors.push(`${rel}: missing SoftwareApplication JSON-LD`);
  if (!html.includes('BreadcrumbList')) errors.push(`${rel}: missing BreadcrumbList JSON-LD`);
  if (!html.includes('IntentSutra AI')) errors.push(`${rel}: JSON-LD name not visible`);
  if ((rel === 'faq.html' || rel.startsWith('faq-')) && !html.includes('FAQPage')) errors.push(`${rel}: missing FAQPage JSON-LD`);
  if (statSync(file).size > 300 * 1024) errors.push(`${rel}: page weight over 300KB`);
  if (!html.includes('lang="en"')) errors.push(`${rel}: html missing lang`);
  const seen = new Set();
  for (const id of ids(html)) {
    if (seen.has(id)) errors.push(`${rel}: duplicate id ${id}`);
    seen.add(id);
  }
  for (const m of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)) {
    const attrs = m[1];
    let text = m[2];
    let prev = '';
    while (text !== prev) {
      prev = text;
      text = text.replace(/<[^>]+>/g, '');
    }
    text = text.trim();
    if (!text && !/aria-label=/.test(attrs)) errors.push(`${rel}: button missing name`);
  }
  for (const m of html.matchAll(/\shref="([^"]*)"/g)) {
    const href = m[1];
    if (/^(https?:|mailto:|#$|data:)/.test(href) || href === '' || href.startsWith('/intentsutra-ai/')) continue;
    const [targetName, hash] = href.split('#');
    if (!targetName && hash) {
      if (!html.includes(`id="${hash}"`)) errors.push(`${rel}: broken anchor ${href}`);
      continue;
    }
    if (!targetName) continue;
    const target = resolve(dirname(file), targetName);
    if (!existsSync(target)) errors.push(`${rel}: broken internal link ${href}`);
    else if (hash && targetName.endsWith('.html')) {
      const other = readFileSync(target, 'utf8');
      if (!other.includes(`id="${hash}"`)) errors.push(`${rel}: broken anchor ${href}`);
    }
  }
}

const home = existsSync(join(HTML, 'index.html')) ? readFileSync(join(HTML, 'index.html'), 'utf8') : '';
for (const href of ['benchmarks.html', 'compare.html', 'architecture.html', 'faq.html']) {
  if (home && !home.includes(href)) errors.push(`home missing link ${href}`);
}
for (const page of ['benchmarks.html', 'compare.html', 'architecture.html', 'faq.html']) {
  const html = existsSync(join(HTML, page)) ? readFileSync(join(HTML, page), 'utf8') : '';
  if (html && !html.includes('index.html') && !html.includes('href="index.html"')) errors.push(`${page}: missing link back home`);
}
for (const link of family.links) {
  if (home && !home.includes(link.href)) errors.push(`home missing Sutra family link ${link.name}`);
}

fail(errors, `seo ok: ${pages.length}`);
