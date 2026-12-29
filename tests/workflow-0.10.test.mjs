// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('reusable workflow has typed inputs, outputs, read-only token and pinned actions', () => {
  const y = read('.github/workflows/reusable-intentsutra.yml');
  assert.match(y, /workflow_call:/);
  assert.match(y, /node-version:[\s\S]{0,160}type: string/);
  assert.match(y, /command:[\s\S]{0,160}type: string/);
  assert.match(y, /strict:[\s\S]{0,180}type: boolean/);
  assert.match(y, /result:[\s\S]{0,200}value:/);
  assert.match(y, /verdict:[\s\S]{0,200}value:/);
  assert.match(y, /permissions:\n {2}contents: read\n/);
  assert.equal(y.includes('issues: write'), false);
  assert.equal(y.includes('pull_request_target'), false);
  assert.match(y, /persist-credentials: false/);
  let seen = 0;
  for (const [, ref] of y.matchAll(/^\s*(?:- )?uses:\s*(\S+)/gm)) {
    seen += 1;
    assert.match(ref, /@[0-9a-f]{40}$/, ref);
  }
  assert.equal(seen, 3);
  assert.match(y, /step-security\/harden-runner@[0-9a-f]{40}/);
});

test('weekly example stays opt-in, updates one issue, and pins third-party actions', () => {
  const y = read('examples/workflows/weekly-audit.yml');
  assert.match(y, /cron: "17 9 \* \* 1"/);
  assert.match(y, /issues: write/);
  assert.match(y, /IntentSutra weekly audit/);
  assert.match(y, /issues\.update/);
  assert.match(y, /issues\.create/);
  assert.equal(y.includes('pull_request_target'), false);
  assert.equal(fs.existsSync(new URL('../.github/workflows/weekly-audit.yml', import.meta.url)), false);
  const caller = read('.github/workflows/ci.yml');
  assert.match(caller, /uses: \.\/\.github\/workflows\/reusable-intentsutra\.yml/);
  for (const [, ref] of y.matchAll(/^\s*(?:- )?uses:\s*(\S+)/gm)) {
    if (ref.includes('intentsutra-ai/.github/workflows/reusable-intentsutra.yml@')) continue;
    assert.match(ref, /@[0-9a-f]{40}$/, ref);
  }
});
