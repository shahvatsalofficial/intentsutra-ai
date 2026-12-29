#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Generate changelog, roadmap, status, architecture, trust pages, sitemap and search index.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './lib/osc-root.mjs';
import { acquireDocsLock, releaseDocsLock } from './lib/docs-lock.mjs';
import { loadPages, mdToSimpleHtml, menuHtml, pageShell } from './lib/page-shell.mjs';

const ROOT = repoRoot();
const ownedLock = acquireDocsLock(ROOT);
process.on('exit', () => releaseDocsLock(ROOT, ownedLock));
const HTML = join(ROOT, 'documents/html');
const SITE = 'https://shahvatsalofficial.github.io/intentsutra-ai';
const pages = loadPages(ROOT);
const byId = Object.fromEntries(pages.map((p) => [p.id, p]));

function writeSearchIndex() {
  const index = [];
  for (const p of pages) {
    const file = join(HTML, p.path);
    let html = '';
    try { html = readFileSync(file, 'utf8'); } catch { continue; }
    const text = html.replace(/<script\b[^>]*>[\s\S]*?<\/script[^>]*>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 2500);
    index.push({ t: p.title, u: p.path, x: text });
  }
  writeFileSync(join(HTML, 'search-index.json'), `${JSON.stringify(index)}\n`);
}

if (process.argv.includes('--index-only')) {
  writeSearchIndex();
  console.log(`search index: ${pages.length} pages`);
  process.exit(0);
}

function writePage(id, body) {
  const p = byId[id];
  writeFileSync(join(HTML, p.path), pageShell({ title: p.title, desc: p.description, path: p.path, body, pages }));
}

const changelogSrc = process.argv.includes('--fixture')
  ? readFileSync(join(ROOT, 'tests/fixtures/site/CHANGELOG.md'), 'utf8')
  : readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8');
const roadmapSrc = process.argv.includes('--fixture')
  ? readFileSync(join(ROOT, 'tests/fixtures/site/ROADMAP.md'), 'utf8')
  : readFileSync(join(ROOT, 'ROADMAP.md'), 'utf8');
const statusSrc = process.argv.includes('--fixture')
  ? readFileSync(join(ROOT, 'tests/fixtures/site/STATUS.md'), 'utf8')
  : readFileSync(join(ROOT, 'docs/STATUS.md'), 'utf8');

writePage('changelog', `<p class="eyebrow">Project</p>${mdToSimpleHtml(changelogSrc)}`);
writePage('roadmap', `<p class="eyebrow">Project</p>${mdToSimpleHtml(roadmapSrc)}`);
writePage('status', `<p class="eyebrow">Project</p>${mdToSimpleHtml(statusSrc)}`);
const archDir = join(ROOT, 'docs/architecture');
const diagrams = ['context', 'parts', 'data-flow', 'trust-boundary'].map((name) => {
  const svgPath = join(archDir, `${name}.svg`);
  const svg = existsSync(svgPath) ? readFileSync(svgPath, 'utf8') : '';
  return `<figure class="dia zoomable"><div class="dia-scroll">${svg}</div><figcaption>${name}</figcaption></figure>`;
}).join('');
writePage('architecture', `<p class="eyebrow">Design</p><h1>How IntentSutra works</h1><p>The CLI reads files in the workspace and writes <code>.intentsutra/</code> plus report folders you choose. Daily commands stay offline. <code>intel-sync</code> is the download and prints every URL. What leaves the machine: nothing unless the user opts in.</p>${diagrams}<p><a href="03-architecture.html">Architecture notes</a> · <a href="https://github.com/shahvatsalofficial/intentsutra-ai/tree/main/docs/adr">Decision records</a> · <a href="15-offline-trust.html">Offline trust</a></p>`);
writePage('trust', '<p class="eyebrow">Trust</p><h1>Trust and security</h1><p>IntentSutra stays on your computer. There is no telemetry. An audit PASS is not a certificate.</p><p><a href="15-offline-trust.html">Offline trust</a> · <a href="06-security-and-privacy.html">Security and privacy</a> · <a href="https://github.com/shahvatsalofficial/intentsutra-ai/blob/main/TRUST.md">TRUST.md</a></p>');

const sitemapPages = pages.filter((p) => p.path !== '404.html');
writeFileSync(join(HTML, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${sitemapPages.map((p) => `<url><loc>${p.path === 'index.html' ? `${SITE}/` : `${SITE}/${p.path}`}</loc></url>`).join('')}</urlset>\n`);
writeFileSync(join(HTML, 'robots.txt'), `User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nAllow: /\n\nUser-agent: OAI-SearchBot\nAllow: /\n\nUser-agent: ClaudeBot\nAllow: /\n\nUser-agent: Claude-SearchBot\nAllow: /\n\nUser-agent: PerplexityBot\nAllow: /\n\nUser-agent: Google-Extended\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);

writeSearchIndex();

function walkHtml(dir, acc = []) {
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, name.name);
    if (name.isDirectory()) walkHtml(full, acc);
    else if (name.name.endsWith('.html')) acc.push(full);
  }
  return acc;
}

for (const file of walkHtml(HTML)) {
  const rel = file.slice(HTML.length + 1).replaceAll('\\', '/');
  if (rel.startsWith('samples/')) continue;
  let html = readFileSync(file, 'utf8');
  if (!html.includes('sitemap-menu')) {
    html = html.replace(/<body([^>]*)>/, `<body$1>${menuHtml(pages, rel)}`);
  }
  writeFileSync(file, html);
}

const notFound = join(HTML, '404.html');
let notFoundHtml = '';
try { notFoundHtml = readFileSync(notFound, 'utf8'); } catch { notFoundHtml = ''; }
if (notFoundHtml) {
  if (!notFoundHtml.includes('benchmarks.html')) {
    notFoundHtml = notFoundHtml.replace('Back to the home page</a></p>', 'Back to the home page</a></p><p class="cta center"><a href="/intentsutra-ai/benchmarks.html">Benchmarks</a> · <a href="/intentsutra-ai/compare.html">Compare</a> · <a href="/intentsutra-ai/architecture.html">Architecture</a> · <a href="/intentsutra-ai/faq.html">FAQ</a> · <a href="/intentsutra-ai/trust.html">Trust</a></p>');
  }
  writeFileSync(notFound, notFoundHtml);
}

console.log(`generated site pages: ${pages.length}`);
