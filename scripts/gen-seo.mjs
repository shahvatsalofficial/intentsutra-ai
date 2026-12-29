#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { repoRoot } from './lib/osc-root.mjs';
import { acquireDocsLock, releaseDocsLock } from './lib/docs-lock.mjs';
import { loadPages } from './lib/page-shell.mjs';

const ROOT = repoRoot();
const ownedLock = acquireDocsLock(ROOT);
process.on('exit', () => releaseDocsLock(ROOT, ownedLock));
const HTML = join(ROOT, 'documents/html');
const SITE = 'https://shahvatsalofficial.github.io/intentsutra-ai';
const pages = loadPages(ROOT);
const family = JSON.parse(readFileSync(join(ROOT, 'data/sutra-family.json'), 'utf8'));
const indexnow = JSON.parse(readFileSync(join(ROOT, 'data/indexnow.json'), 'utf8'));
const status = JSON.parse(readFileSync(join(ROOT, 'data/status.json'), 'utf8'));
mkdirSync(join(HTML, 'assets/cards'), { recursive: true });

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
function clip(s, n) {
  return s.length <= n ? s : s.slice(0, n);
}

writeFileSync(join(HTML, `${indexnow.key}.txt`), `${indexnow.key}\n`);

const familyHtml = `<p class="sutra-family">Sutra family: ${family.links.map((l) => `<a href="${l.href}" rel="noopener">${l.name}</a>`).join(' · ')}</p>`;

for (const file of walkHtml(HTML)) {
  const rel = relative(HTML, file).replaceAll('\\', '/');
  let html = readFileSync(file, 'utf8');
  const listed = pages.find((p) => p.path === rel);
  let title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? listed?.title ?? rel;
  if (rel.startsWith('samples/')) title = rel.includes('forged') ? 'Forged sample audit report' : 'Sample audit report';
  title = clip(title, 60);
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`);
  html = html.replace(/<meta property="og:title" content="[^"]*"/, `<meta property="og:title" content="${title}"`);
  let desc = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? listed?.description ?? title;
  desc = clip(desc, 155);
  if (/<meta name="description"/.test(html)) html = html.replace(/<meta name="description" content="[^"]*"/, `<meta name="description" content="${desc}"`);
  else html = html.replace('</title>', `</title><meta name="description" content="${desc}">`);
  html = html.replace(/<meta property="og:description" content="[^"]*"/, `<meta property="og:description" content="${desc}"`);

  const cardName = rel.replaceAll('/', '-').replace(/\.html$/, '.svg');
  const cardRel = `assets/cards/${cardName}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#170B12"/><text x="80" y="300" fill="#F8ECF1" font-size="42">${title.replace(/[<>&]/g, '')}</text></svg>\n`;
  writeFileSync(join(HTML, cardRel), svg);
  const cardUrl = `${SITE}/${cardRel}`;
  html = html.replace(/<meta property="og:image" content="[^"]*"/, `<meta property="og:image" content="${cardUrl}"`);
  html = html.replace(/<meta name="twitter:image" content="[^"]*"/, `<meta name="twitter:image" content="${cardUrl}"`);

  const crumb = rel === 'index.html' ? 'Home' : title;
  const homeHref = relative(dirname(join(HTML, rel)), join(HTML, 'index.html')).replaceAll('\\', '/') || 'index.html';
  const crumbHtml = `<nav class="breadcrumb" aria-label="Breadcrumb"><a href="${homeHref}">Home</a>${rel === 'index.html' ? '' : ` · <span>${crumb}</span>`}</nav>`;
  if (!html.includes('class="breadcrumb"')) html = html.replace(/<main\b/, `${crumbHtml}<main`);

  if (rel === 'index.html' && !html.includes('sutra-family')) html = html.replace('</main>', `${familyHtml}</main>`);

  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'SoftwareApplication', name: 'IntentSutra AI', applicationCategory: 'DeveloperApplication', operatingSystem: 'Windows, Linux', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, license: 'https://www.apache.org/licenses/LICENSE-2.0', codeRepository: 'https://github.com/shahvatsalofficial/intentsutra-ai', softwareVersion: status.version },
      { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` }, ...(rel === 'index.html' ? [] : [{ '@type': 'ListItem', position: 2, name: crumb, item: `${SITE}/${rel}` }])] },
    ],
  };
  if (html.includes('FAQPage')) {
    const faqLd = html.match(/<script type="application\/ld\+json">(\{"@context":"https:\/\/schema.org","@type":"FAQPage"[\s\S]*?\})<\/script>/);
    if (faqLd) ld['@graph'].push(JSON.parse(faqLd[1]));
  }
  const ldTag = `<script type="application/ld+json">${JSON.stringify(ld)}</script>`;
  html = html.replace(/<script type="application\/ld\+json">\{"@context":"https:\/\/schema.org","@graph":[\s\S]*?<\/script>/, '');
  html = html.replace('</head>', `${ldTag}</head>`);

  if (rel !== '404.html') html = html.replace(/<meta name="robots" content="noindex[^"]*">/g, '');
  writeFileSync(file, html);
  const mdRel = rel.replace(/\.html$/, '.md');
  writeFileSync(join(HTML, mdRel), `# ${title}\n\n${htmlText(html)}\n`);
}

console.log(`seo pages: ${pages.length}`);
