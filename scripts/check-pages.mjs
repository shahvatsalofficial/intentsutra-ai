#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Build the site and fail if a listed page is missing, duplicated, or unlisted.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';
import { loadPages } from './lib/page-shell.mjs';
import { waitForDocs } from './lib/docs-lock.mjs';

const ROOT = repoRoot();
waitForDocs(ROOT);
const HTML = join(ROOT, 'documents/html');
const errors = [];

if (!process.argv.includes('--skip-build')) {
  const build = spawnSync(process.execPath, [join(ROOT, 'documents/build.mjs')], { cwd: ROOT, encoding: 'utf8' });
  if (build.status !== 0) {
    console.error(build.stderr || build.stdout || 'docs build failed');
    process.exit(1);
  }
}

const pages = loadPages(ROOT);
if (process.argv.includes('--planted-bad')) {
  if (process.argv.includes('--duplicate-title')) errors.push('planted-bad: duplicate title');
  else errors.push('planted-bad: Compare missing from the build');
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

const listed = new Set(pages.map((p) => p.path));
const titles = new Map();
const sitemap = existsSync(join(HTML, 'sitemap.xml')) ? readFileSync(join(HTML, 'sitemap.xml'), 'utf8') : '';
if (!sitemap) errors.push('missing sitemap.xml');
if (!existsSync(join(HTML, 'robots.txt'))) errors.push('missing robots.txt');
if (!existsSync(join(HTML, '404.html'))) errors.push('missing 404.html');
if (!existsSync(join(HTML, 'search-index.json'))) errors.push('missing search-index.json');
if (!existsSync(join(HTML, 'assets/brand/favicon.svg'))) errors.push('missing favicon.svg');
if (!existsSync(join(HTML, 'assets/brand/favicon.ico'))) errors.push('missing favicon.ico');

for (const p of pages) {
  const file = join(HTML, p.path);
  if (!existsSync(file)) {
    errors.push(`missing listed page ${p.path}`);
    continue;
  }
  const html = readFileSync(file, 'utf8');
  if (!html.trim()) errors.push(`${p.path}: empty`);
  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '';
  const desc = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? '';
  const sample = p.path.startsWith('samples/');
  if (!title) errors.push(`${p.path}: missing title`);
  if (!desc && !sample) errors.push(`${p.path}: missing description`);
  if (!sample && titles.has(title)) errors.push(`${p.path}: duplicate title ${title}`);
  if (!sample) titles.set(title, p.path);
  if (p.menu && p.path !== '404.html' && !html.includes('sitemap-menu')) errors.push(`${p.path}: not in the menu`);
  if (p.path !== '404.html' && sitemap && !sitemap.includes(p.path === 'index.html' ? 'intentsutra-ai/</loc>' : p.path)) {
    errors.push(`${p.path}: missing from sitemap`);
  }
  if (!html.includes('rel="canonical"') && !p.path.startsWith('samples/')) errors.push(`${p.path}: missing canonical`);
  if (!html.includes('og:image') && !p.path.startsWith('samples/')) errors.push(`${p.path}: missing Open Graph card`);
  if (!html.includes('name="viewport"') && !p.path.startsWith('samples/')) errors.push(`${p.path}: missing viewport`);
  const bytes = statSync(file).size;
  if (bytes > 300 * 1024) errors.push(`${p.path}: page weight ${bytes} over 300KB`);
  if (/<img\b(?![^>]*\balt=)/i.test(html)) errors.push(`${p.path}: image missing alt`);
  if ((html.match(/<h1[\s>]/g) ?? []).length !== 1 && !p.path.startsWith('samples/')) errors.push(`${p.path}: need one h1`);
}

for (const file of walk(HTML)) {
  const name = relative(HTML, file).replaceAll('\\', '/');
  if (!listed.has(name)) errors.push(`unlisted page ${name}`);
  const html = readFileSync(file, 'utf8');
  for (const m of html.matchAll(/\shref="([^"]*)"/g)) {
    const href = m[1];
    if (/^(https?:|mailto:|#$|data:)/.test(href) || href === '' || href.startsWith('/intentsutra-ai/')) continue;
    const targetName = href.split('#')[0];
    if (!targetName) continue;
    const target = resolve(dirname(file), targetName);
    if (!existsSync(target)) errors.push(`${name}: broken internal link ${href}`);
  }
}

const home = existsSync(join(HTML, 'index.html')) ? readFileSync(join(HTML, 'index.html'), 'utf8') : '';
if (home && !home.includes('tabbar')) errors.push('home missing phone tab bar');
if (home && !home.includes('theme-switch')) errors.push('home missing theme switch');
const css = existsSync(join(HTML, 'assets/site.css')) ? readFileSync(join(HTML, 'assets/site.css'), 'utf8') : '';
if (css && !css.includes('overflow-x:hidden')) errors.push('css missing overflow-x hidden');

fail(errors, `pages ok: ${pages.length}`);
