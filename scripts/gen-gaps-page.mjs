#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './lib/osc-root.mjs';
import { acquireDocsLock, releaseDocsLock } from './lib/docs-lock.mjs';
import { loadPages, pageShell } from './lib/page-shell.mjs';

const ROOT = repoRoot();
const ownedLock = acquireDocsLock(ROOT);
process.on('exit', () => releaseDocsLock(ROOT, ownedLock));
const pages = loadPages(ROOT);
const gaps = JSON.parse(readFileSync(join(ROOT, 'data/gaps.json'), 'utf8')).gaps;
const flows = ['how-it-works', 'architecture', 'setup', 'ci-use', 'results'];
const body = `<h1>Gaps and flows</h1>${gaps.map((g) => `<p>${g.quote}</p>`).join('')}${flows.map((name) => readFileSync(join(ROOT, 'flows', `${name}.svg`), 'utf8')).join('')}`;
const listed = pages.find((p) => p.id === 'gaps');
writeFileSync(join(ROOT, 'documents/html/gaps.html'), pageShell({ title: listed.title, desc: listed.description, path: 'gaps.html', body, pages }));
console.log('gaps page written');
