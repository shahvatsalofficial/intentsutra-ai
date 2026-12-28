// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SITE = 'https://shahvatsalofficial.github.io/intentsutra-ai';

export function loadPages(root) {
  return JSON.parse(readFileSync(join(root, 'site/pages.json'), 'utf8')).pages;
}

export function menuHtml(pages, current) {
  const items = pages.filter((p) => p.menu).map((p) => {
    const href = p.path;
    const cur = href === current ? ' aria-current="page"' : '';
    return `<a href="${href}"${cur}>${p.id}</a>`;
  }).join('');
  return `<nav class="sitemap-menu topnav" aria-label="Site map">${items}</nav>`;
}

export function tabbarHtml(current) {
  const tabs = [
    ['index.html', 'Home'],
    ['benchmarks.html', 'Bench'],
    ['compare.html', 'Compare'],
    ['faq.html', 'FAQ'],
  ];
  return `<nav class="tabbar" aria-label="Sections">${tabs.map(([href, label]) => `<a href="${href}"${href === current ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>`;
}

export function pageShell({ title, desc, path, body, pages }) {
  const canon = path === 'index.html' ? `${SITE}/` : `${SITE}/${path}`;
  const mdHref = `${path.split('/').pop().replace(/\.html$/, '.md')}`;
  return `<!DOCTYPE html><html lang="en" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><meta name="description" content="${desc}"><link rel="canonical" href="${canon}"><link rel="alternate" type="text/markdown" href="${mdHref}"><meta property="og:title" content="${title}"><meta property="og:description" content="${desc}"><meta property="og:type" content="website"><meta property="og:url" content="${canon}"><meta property="og:image" content="${SITE}/assets/brand/social-card-1200x630.png"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${SITE}/assets/brand/social-card-1200x630.png"><link rel="icon" type="image/svg+xml" href="assets/brand/favicon.svg"><link rel="icon" href="assets/brand/favicon.ico" sizes="any"><link rel="apple-touch-icon" href="assets/brand/apple-touch-icon-180.png"><link rel="stylesheet" href="assets/site.css"><script>try{let c=localStorage.getItem('intentsutra-theme')||'auto';let t=c;if(c==='auto'){t=matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light';}if(t!=='light'&&t!=='dark'&&t!=='mix'){t='light';}document.documentElement.setAttribute('data-theme',t);}catch(e){document.documentElement.setAttribute('data-theme','light');}</script></head><body><a class="skip" href="#content">Skip to content</a>${menuHtml(pages, path)}<div class="theme-switch" role="group" aria-label="Theme"><button class="theme-choice" type="button" data-choice="auto">Auto</button><button class="theme-choice" type="button" data-choice="light">Light</button><button class="theme-choice" type="button" data-choice="dark">Dark</button><button class="theme-choice" type="button" data-choice="mix">Mix</button></div><button class="icon-btn theme-btn" type="button" aria-pressed="false" aria-label="Change theme">Theme</button><main class="content wrap" id="content">${body}</main>${tabbarHtml(path)}<script src="assets/site.js" defer></script></body></html>\n`;
}

export function mdToSimpleHtml(md) {
  return md.split(/\r?\n/).map((line) => {
    if (/^# /.test(line)) return `<h1>${line.slice(2)}</h1>`;
    if (/^## /.test(line)) return `<h2>${line.slice(3)}</h2>`;
    if (/^### /.test(line)) return `<h3>${line.slice(4)}</h3>`;
    if (/^\|/.test(line)) return `<p>${line.replace(/\|/g, ' ').trim()}</p>`;
    if (/^[-*] /.test(line)) return `<p>${line.slice(2)}</p>`;
    if (!line.trim()) return '';
    return `<p>${line}</p>`;
  }).join('');
}
