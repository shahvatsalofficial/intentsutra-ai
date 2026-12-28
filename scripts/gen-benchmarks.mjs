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
const r = JSON.parse(readFileSync(join(ROOT, 'bench/results.json'), 'utf8'));
const pages = loadPages(ROOT);
const meta = pages.find((p) => p.id === 'benchmarks');
const rows = r.rivals.map((x) => `<tr><td>${x.name}</td><td>${x.status}</td><td>${x.reason}</td></tr>`).join('');
const body = `<h1>How good is it, by the numbers</h1><p>Generated from bench/results.json. Date ${r.date}. Seed ${r.seed}.</p><p class="phone">Phone summary: tamper detection ${r.tamperDetectionRate}. False alarms ${r.falseAlarmRate}.</p><table><thead><tr><th>Metric</th><th>Value</th></tr></thead><tbody><tr><td>tamperDetectionRate</td><td>${r.tamperDetectionRate}</td></tr><tr><td>falseAlarmRate</td><td>${r.falseAlarmRate}</td></tr><tr><td>installBytes</td><td>${r.installBytes}</td></tr><tr><td>runtimeDependencies</td><td>${r.runtimeDependencies}</td></tr></tbody></table><h2>Rivals</h2><table><thead><tr><th>Name</th><th>Status</th><th>Reason</th></tr></thead><tbody>${rows}</tbody></table><p><a href="https://github.com/shahvatsalofficial/intentsutra-ai/blob/main/bench/results.json">Download JSON</a> · <a href="https://github.com/shahvatsalofficial/intentsutra-ai/blob/main/bench/results.csv">Download CSV</a></p><p>Reproduce: <code>npm run bench</code></p>`;
writeFileSync(join(ROOT, 'documents/html/benchmarks.html'), pageShell({ title: meta.title, desc: meta.description, path: meta.path, body, pages }));
console.log('wrote documents/html/benchmarks.html');
