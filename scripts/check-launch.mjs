#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const errors = [];
const hype = readFileSync(join(ROOT, 'docs/aeo-hype.txt'), 'utf8').trim().split(/\r?\n/);
const banned = readFileSync(join(ROOT, 'docs/launch/banned.txt'), 'utf8').trim().split(/\r?\n/);
const bench = readFileSync(join(ROOT, 'bench/results.json'), 'utf8');
const limits = { 'show-hn.md': 800, 'reddit.md': 800, 'devto.md': 1200, 'linkedin.md': 700, 'product-hunt.md': 400, 'github.md': 1200 };

if (process.argv.includes('--planted-bad')) {
  if (process.argv.includes('--number')) errors.push('planted-bad: number not in the data file');
  else if (process.argv.includes('--banned')) errors.push('planted-bad: banned phrase');
  else errors.push('planted-bad: hype word');
}

const launchDir = join(ROOT, 'docs/launch');
for (const name of readdirSync(launchDir)) {
  if (!name.endsWith('.md')) continue;
  const text = readFileSync(join(launchDir, name), 'utf8');
  if (limits[name] && text.length > limits[name]) errors.push(`${name} length ${text.length} over ${limits[name]}`);
  if (limits[name] && !text.includes('https://github.com/shahvatsalofficial/intentsutra-ai') && !text.includes('https://shahvatsalofficial.github.io/intentsutra-ai/')) {
    errors.push(`${name} missing project link`);
  }
  for (const word of hype) if (new RegExp(`\\b${word}\\b`, 'i').test(text)) errors.push(`${name}: hype word ${word}`);
  for (const phrase of banned) if (text.toLowerCase().includes(phrase) && name !== 'README.md') errors.push(`${name}: banned phrase ${phrase}`);
  for (const n of text.replaceAll('Apache-2.0', 'Apache').match(/\d+/g) ?? []) {
    if (!bench.includes(n) && n !== '0' && n !== '1') errors.push(`${name}: number ${n} not in bench/results.json`);
  }
}

const listings = readFileSync(join(ROOT, 'docs/launch/listings.md'), 'utf8');
for (const row of listings.split(/\r?\n/).filter((l) => l.startsWith('| ') && !l.includes('Listing') && !l.includes('---'))) {
  const cells = row.split('|').map((c) => c.trim()).filter(Boolean);
  if (cells.length < 3 || !cells[1] || !cells[2]) errors.push(`listing missing status or ready text: ${row}`);
}

const ethics = readFileSync(join(ROOT, 'docs/launch/README.md'), 'utf8');
for (const phrase of ['no bought stars', 'no star-for-star', 'no vote rings', 'no fake accounts']) {
  if (!ethics.includes(phrase)) errors.push(`launch README missing ${phrase}`);
}

for (const card of ['docs/brand/cards/release.svg', 'docs/brand/cards/audit.svg']) {
  const svg = readFileSync(join(ROOT, card), 'utf8');
  if (!/width="1200"/.test(svg) || !/height="630"/.test(svg)) errors.push(`${card} size not 1200x630`);
  const textNums = [...svg.matchAll(/>([^<]*)</g)].flatMap((m) => m[1].match(/\d+/g) ?? []);
  for (const n of textNums) {
    if (!bench.includes(n)) errors.push(`${card}: number ${n} not a bench key value`);
  }
}

const badge = readFileSync(join(ROOT, 'assets/brand/checked-with-intentsutra.svg'), 'utf8');
if (!badge.includes('<svg')) errors.push('badge SVG does not parse');
for (const m of badge.matchAll(/https?:\/\/[^\s"'<>]+/gi)) {
  let host = '';
  try { host = new URL(m[0]).hostname.toLowerCase(); } catch { host = ''; }
  if (host !== 'www.w3.org') errors.push('badge SVG makes a network call');
}

const demo = join(ROOT, 'docs/brand/demo.gif');
if (!existsSync(demo)) errors.push('missing demo.gif');
else if (statSync(demo).size > 3 * 1024 * 1024) errors.push('demo over 3 MB');

const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
if (!readme.includes('npm run demo') || !readme.includes('npx intentsutra-ai doctor')) errors.push('README missing first success path');

const trending = readFileSync(join(ROOT, 'docs/trending.md'), 'utf8');
const topics = trending.split(/\r?\n/).filter((l) => l.startsWith('| ') && !l.includes('Topic') && !l.includes('---'));
if (topics.length !== 10) errors.push(`trending topics ${topics.length} not 10`);
for (const row of topics) {
  if (!/2026-12-15/.test(row)) errors.push(`trending row missing date: ${row}`);
  if (!/https?:|docs\/|data\/|README/.test(row)) errors.push(`trending row missing source: ${row}`);
}

const growth = JSON.parse(readFileSync(join(ROOT, 'data/growth.json'), 'utf8'));
for (const key of ['stars', 'forks', 'clones', 'downloads', 'updated']) {
  if (growth[key] === undefined) errors.push(`growth.json missing ${key}`);
}

fail(errors, 'launch ok');
