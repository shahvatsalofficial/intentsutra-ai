#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { repoRoot } from './lib/osc-root.mjs';
import { acquireDocsLock, releaseDocsLock } from './lib/docs-lock.mjs';
import { loadPages } from './lib/page-shell.mjs';

const ROOT = repoRoot();
const ownedLock = acquireDocsLock(ROOT);
process.on('exit', () => releaseDocsLock(ROOT, ownedLock));
const HTML = join(ROOT, 'documents/html');
const SITE = 'https://shahvatsalofficial.github.io/intentsutra-ai';
const status = JSON.parse(readFileSync(join(ROOT, 'data/status.json'), 'utf8'));
const faq = JSON.parse(readFileSync(join(ROOT, 'documents/faq.json'), 'utf8'));
const aeo = JSON.parse(readFileSync(join(ROOT, 'docs/faq.json'), 'utf8'));
const compare = JSON.parse(readFileSync(join(ROOT, 'data/compare.json'), 'utf8'));
const pages = loadPages(ROOT);
const offline = status.offline ? 'yes' : 'no';
const facts = `What: ${status.what} Who: ${status.who} Licence: ${status.licence}. Version: ${status.version}. Offline: ${offline}. Last release: ${status.lastRelease}. Updated ${status.updated}.`;

function htmlText(html) {
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script[^>]*>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style[^>]*>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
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

const llms = [
  '# IntentSutra AI',
  '',
  `> ${facts}`,
  '',
  `Author: Vatsal Shah (https://github.com/shahvatsalofficial)`,
  'Install: `npx intentsutra-ai doctor` or `npm install -g intentsutra-ai`',
  'Repository: https://github.com/shahvatsalofficial/intentsutra-ai',
  `Docs: ${SITE}/`,
  '',
  '## Facts',
  facts,
  '',
  '## Docs',
  ...pages.filter((p) => p.path !== '404.html').map((p) => `- [${p.title}](${SITE}/${p.path === 'index.html' ? '' : p.path})`),
  '',
  '## Compare',
  ...compare.rivals.map((r) => `- ${r.name}: ${r.status}. ${r.chooseIf}`),
  '',
  '## FAQ source',
  `Source file: documents/faq.json. Count: ${faq.length}.`,
  ...faq.map((q) => `- ${q.question} ${q.short} (${q.status})`),
  '',
  '## Answer-first FAQ',
  ...aeo.items.map((item) => `- ${item.q} ${item.lead}`),
  '',
].join('\n');

const full = [
  '# IntentSutra AI',
  '',
  facts,
  '',
  `Updated ${aeo.updated}.`,
  '',
  ...aeo.items.flatMap((item) => [`## ${item.q}`, '', item.lead, '', item.detail, '']),
  '## Compare',
  '',
  ...compare.rivals.map((r) => `${r.name}: ${r.status}. ${r.chooseIf}`),
  '',
  '## FAQ source',
  '',
  ...faq.flatMap((q) => [`### ${q.question}`, '', q.short, '', q.long, '']),
].join('\n');

writeFileSync(join(ROOT, 'llms.txt'), llms);
writeFileSync(join(ROOT, 'llms-full.txt'), full);
writeFileSync(join(HTML, 'llms.txt'), llms);
writeFileSync(join(HTML, 'llms-full.txt'), full);

const robots = [
  'User-agent: *',
  'Allow: /',
  '',
  'User-agent: GPTBot',
  'Allow: /',
  '',
  'User-agent: OAI-SearchBot',
  'Allow: /',
  '',
  'User-agent: ClaudeBot',
  'Allow: /',
  '',
  'User-agent: Claude-SearchBot',
  'Allow: /',
  '',
  'User-agent: PerplexityBot',
  'Allow: /',
  '',
  'User-agent: Google-Extended',
  'Allow: /',
  '',
  `Sitemap: ${SITE}/sitemap.xml`,
  '',
].join('\n');
writeFileSync(join(HTML, 'robots.txt'), robots);

let readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
const factsBlock = `## Facts\n\n${facts}\n`;
if (readme.includes('## Facts')) readme = readme.replace(/## Facts[\s\S]*?(?=\n## )/, `${factsBlock}\n`);
else readme = readme.replace('<h1 align="center">Know exactly what was agreed, who approved it, and what proves it.</h1>', `<h1 align="center">Know exactly what was agreed, who approved it, and what proves it.</h1>\n\n${factsBlock}`);
writeFileSync(join(ROOT, 'README.md'), readme);

const homePath = join(HTML, 'index.html');
let home = '';
try { home = readFileSync(homePath, 'utf8'); } catch { home = ''; }
if (home) {
  const block = `<p class="facts-block">${facts}</p>`;
  if (home.includes('facts-block')) home = home.replace(/<p class="facts-block">[\s\S]*?<\/p>/, block);
  else home = home.replace('<main id="main">', `<main id="main">${block}`);
  writeFileSync(homePath, home);
}

for (const file of walkHtml(HTML)) {
  const rel = relative(HTML, file).replaceAll('\\', '/');
  const mdRel = rel.replace(/\.html$/, '.md');
  const html = readFileSync(file, 'utf8');
  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? rel;
  writeFileSync(join(HTML, mdRel), `# ${title}\n\n${htmlText(html)}\n`);
  let next = html;
  const alt = `<link rel="alternate" type="text/markdown" href="${mdRel.split('/').pop()}">`;
  if (!next.includes('rel="alternate"')) next = next.replace('</head>', `${alt}</head>`);
  writeFileSync(file, next);
}

console.log(`aieo pages: ${pages.length}`);
