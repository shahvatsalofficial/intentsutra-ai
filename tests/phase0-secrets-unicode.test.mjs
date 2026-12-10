// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {findSecrets, maskSecrets, scanText, PATTERN_COUNT} from '../packages/core/secrets.mjs';
import {scanHidden, hasHidden, stripHidden, showHidden, assertNoHidden} from '../packages/core/unicode.mjs';
import {verifyPack} from '../packages/core/pack.mjs';
import {scanWorkspace} from '../packages/core/scan.mjs';
import {init, ingest} from '../packages/core/registry.mjs';
import {temp, fixture, withReq, req} from './helpers.mjs';

test('secret engine detects major providers and masks with counted markers', () => {
  assert.ok(PATTERN_COUNT >= 50);
  const samples = [
    ['aws', 'AKIAIOSFODNN7EXAMPLE'],
    ['github', 'ghp_' + 'A'.repeat(36)],
    ['stripe', 'sk_live_' + 'a1B2c3D4'.repeat(3)],
    ['slack', ['xoxb', '1234567890', '1234567890', 'a'.repeat(24)].join('-')],
    ['jwt', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'],
    ['private-key', '-----BEGIN OPENSSH PRIVATE KEY-----\nabc\n-----END OPENSSH PRIVATE KEY-----'],
    ['db-url', 'postgres://admin:S3cr3tPass99@db.example.com:5432/prod'],
    ['assign', 'api_key=AbCdEf1234567890XyZ']
  ];
  for (const [label, s] of samples) {
    const r = maskSecrets(s);
    assert.ok(r.findings.length >= 1, `should detect ${label}`);
    assert.match(r.text, /\[SECRET:/, `should mask ${label}`);
  }
});

test('secret engine ignores prose and placeholders in balanced mode', () => {
  const safe = [
    'token: expires after 24 hours',
    'password: required for login',
    'api_key=YOUR_API_KEY_HERE',
    'secret=placeholder',
    'token: 3600'
  ];
  for (const s of safe) assert.equal(findSecrets(s, {privacy: 'balanced'}).length, 0, `false positive on: ${s}`);
  assert.equal(findSecrets('ghp_' + 'A'.repeat(36), {privacy: 'off'}).length, 0);
  assert.ok(findSecrets('contact alice@example.com', {privacy: 'strict'}).length >= 1);
  assert.equal(scanText('line1\nghp_' + 'B'.repeat(36))[0].line, 2);
});

test('hidden Unicode detection, stripping, display and mixed-script guard', () => {
  const bidi = 'hello \u202Eworld';
  const zw = 'inv\u200Bisible';
  const tag = 'tag\u{E0041}end';
  const mixed = 'p\u0430ypal'; // Cyrillic a
  const emoji = 'family \u{1F468}\u200D\u{1F469}\u200D\u{1F467}';

  assert.equal(hasHidden(bidi), true);
  assert.equal(hasHidden(zw), true);
  assert.equal(hasHidden(tag), true);
  assert.ok(scanHidden(mixed).mixedScript.length > 0);
  assert.equal(hasHidden(emoji), false);
  assert.equal(stripHidden(zw), 'invisible');
  assert.match(showHidden(bidi), /<U\+202E>/);
  assert.throws(() => assertNoHidden(bidi, 'title'), /HIDDEN_UNICODE|hidden/i);
});

test('verifyPack passes on repo and flags hidden Unicode in temp pack', () => {
  const r = verifyPack();
  assert.equal(r.clean, true);
  assert.ok(r.scanned > 20);

  const t = temp();
  try {
    fs.mkdirSync(path.join(t.path, 'skills'), {recursive: true});
    fs.writeFileSync(path.join(t.path, 'skills', 'bad.md'), 'Normal \u202E text');
    const bad = verifyPack(t.path);
    assert.equal(bad.clean, false);
    assert.equal(bad.findings.length, 1);
  } finally { t.clean(); }
});

test('scanWorkspace finds secrets without printing values', () => {
  const t = withReq(req);
  try {
    fixture(t.path, 'leak.txt', 'token=ghp_' + 'Z'.repeat(36));
    const res = scanWorkspace(t.path, {paths: ['leak.txt']});
    assert.equal(res.clean, false);
    assert.equal(res.findings[0].file, 'leak.txt');
    assert.ok(!JSON.stringify(res).includes('ZZZZZZ'));
  } finally { t.clean(); }
});

test('ingest refuses hidden Unicode unless --strip-invisible is set', () => {
  const t = temp();
  try {
    init(t.path);
    fixture(t.path, 'h.md', '# Clean\u200B Title\n\n## Behavior\nWorks');
    assert.throws(() => ingest(t.path, 'h.md'), /hidden|invisible/i);
    const ok = ingest(t.path, 'h.md', {stripInvisible: true});
    assert.equal(ok.added.length, 1);
    assert.ok(ok.warnings?.length >= 1);
  } finally { t.clean(); }
});
