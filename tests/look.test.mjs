// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {diffAuditReports, shareCopy, writeAuditReports} from '../packages/core/assurance.mjs';
import {req, withReq} from './helpers.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = (args, cwd) => spawnSync(process.execPath, [path.join(root, 'packages/cli/index.mjs'), ...args], {cwd, encoding: 'utf8'});

function syl(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  const groups = w.match(/[aeiouy]+/g);
  let n = groups ? groups.length : 1;
  if (w.endsWith('e') && n > 1) n -= 1;
  return Math.max(1, n);
}
function grade(text) {
  const sents = text.split(/[.!?]+/).map(s => s.trim()).filter(Boolean);
  const words = text.split(/\s+/).filter(Boolean);
  const sy = words.reduce((n, w) => n + syl(w), 0);
  return 0.39 * (words.length / sents.length) + 11.8 * (sy / words.length) - 15.59;
}
function lin(c) { const x = c / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }
function lum(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}
function ratio(a, b) {
  const x = lum(a); const y = lum(b);
  const hi = Math.max(x, y); const lo = Math.min(x, y);
  return (hi + 0.05) / (lo + 0.05);
}

test('FAQ source stays plain, short, and in the README and llms.txt', () => {
  const faq = JSON.parse(fs.readFileSync(path.join(root, 'documents/faq.json'), 'utf8'));
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const llms = fs.readFileSync(path.join(root, 'llms.txt'), 'utf8');
  assert.ok(faq.length >= 35);
  assert.ok(readme.split(/\r?\n/).length < 120);
  for (const q of faq) {
    assert.ok(['shipped', 'planned', 'experimental'].includes(q.status), q.id);
    assert.match(q.short, /^(Yes|No)\b|^[A-Z]/, q.id);
    assert.ok(q.short.split(/\s+/).length <= 80, q.id);
    assert.ok(grade(q.short) <= 8, q.id + ' short ' + grade(q.short));
    assert.ok(grade(q.long) <= 8, q.id + ' long ' + grade(q.long));
    assert.ok(llms.includes(q.question) && llms.includes(q.short), q.id);
  }
  for (const q of faq.slice(0, 10)) assert.ok(readme.includes(q.question), q.id);
});

test('rose pairs pass and rose on deep is not the dark text color', () => {
  assert.ok(ratio('#FFFFFF', '#9F1A55') >= 7);
  assert.ok(ratio('#FF8FB8', '#170B12') >= 7);
  assert.ok(ratio('#F8ECF1', '#170B12') >= 7);
  assert.ok(ratio('#9F1A55', '#170B12') < 4.5);
  const css = fs.readFileSync(path.join(root, 'documents/site/site.css'), 'utf8');
  const dark = css.slice(css.indexOf('[data-theme=dark]'), css.indexOf('[data-theme=mix]'));
  assert.equal(dark.includes('--fg:#9F1A55'), false);
  assert.equal(dark.includes('--brand:#9F1A55'), false);
  assert.match(css, /#9F1A55/);
  assert.match(css, /#FF8FB8/);
});

test('share copy hides ids and report-diff lists a status change', () => {
  const t = withReq(req);
  try {
    const {report, files} = writeAuditReports(t.path, 'out', {anonymise: true});
    const html = fs.readFileSync(files.shareHtml, 'utf8');
    assert.equal(html.includes(t.id), false);
    assert.match(html, /Content-Security-Policy/);
    assert.match(html, /Requirement state ladder/);
    assert.match(html, /#9F1A55/);
    const hidden = shareCopy(report);
    assert.equal(hidden.seal, 'omitted-share-copy');
    const other = JSON.parse(JSON.stringify(report));
    other.checks[0].status = other.checks[0].status === 'pass' ? 'fail' : 'pass';
    assert.ok(diffAuditReports(report, other).changes.some(c => c.id === other.checks[0].id));
    assert.equal(diffAuditReports({verdict: 'PASS', checks: [{id: 'AUD-01', status: 'pass'}]}, {verdict: 'PASS', checks: []}).changes[0].change, 'only-in-first');
    assert.equal(diffAuditReports({verdict: 'PASS', checks: []}, {verdict: 'FAIL', checks: [{id: 'AUD-02', status: 'fail'}]}).changes[0].change, 'only-in-second');
    const blank = shareCopy({projectId: '', requirements: [{id: ''}], limitations: [], checks: []});
    assert.equal(blank.seal, 'omitted-share-copy');
    fs.writeFileSync(path.join(t.path, 'a.json'), JSON.stringify(report));
    fs.writeFileSync(path.join(t.path, 'b.json'), JSON.stringify(other));
    const diff = cli(['report-diff', '--file', 'a.json', '--report', 'b.json', '--workspace', t.path, '--quiet'], t.path);
    assert.equal(diff.status, 0, diff.stderr);
    assert.match(diff.stdout, new RegExp(other.checks[0].id));
    const help = cli(['help'], t.path);
    assert.match(help.stdout, /--anonymise/);
    assert.match(help.stdout, /report-diff/);
    assert.equal(help.stdout.split('import-interop').length - 1, 1);
  } finally { t.clean(); }
});
