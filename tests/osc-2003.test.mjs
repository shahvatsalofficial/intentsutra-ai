// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { IMAGES, PLATFORMS, buildSocialPost, escapeHtml, parseListings, splitDraft, writeSocialPost } from '../scripts/build-social-post.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('social post page carries every launch draft with sign-up and posting steps', () => {
  const html = buildSocialPost(root);
  for (const platform of PLATFORMS) {
    const draft = readFileSync(path.join(root, 'docs/launch', platform.file), 'utf8');
    for (const f of splitDraft(draft, platform.fields)) assert.ok(html.includes(escapeHtml(f.value)), `${platform.id} ${f.label}`);
    assert.ok(html.includes(`id="${platform.id}"`));
    assert.ok(platform.signup.length > 0 && platform.post.length > 0);
  }
  assert.match(html, /How to sign up/);
  assert.match(html, /How to post/);
  assert.doesNotMatch(html, /<script[^>]+src=/);
});

test('draft splitting keeps the body together and enforces limits', () => {
  assert.deepEqual(splitDraft('Title\r\n\r\nOne\r\n\r\nTwo\r\n', [['T'], ['B']]).map((f) => f.value), ['Title', 'One\n\nTwo']);
  assert.equal(splitDraft('Only body', [['Post', 20]])[0].value, 'Only body');
  assert.throws(() => splitDraft('Title', [['T'], ['B']]), /needs 2/);
  assert.throws(() => splitDraft('   ', [['Post']]), /needs 1/);
  assert.throws(() => splitDraft('Too long', [['Post', 3]]), /over 3/);
  assert.equal(escapeHtml(`<a href="x">&'</a>`), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
});

test('only ready known listings are shown', () => {
  const rows = parseListings('| Listing | Status | Ready text |\n| AlternativeTo | ready | Text |\n| StackShare | posted | Text |\n| toString | ready | Text |');
  assert.deepEqual(rows.map((r) => r.name), ['AlternativeTo']);
});

test('writing the page copies images and refuses bad output paths', () => {
  assert.throws(() => writeSocialPost(root, undefined), /usage/);
  assert.throws(() => writeSocialPost(root, 'page.txt'), /usage/);
  assert.throws(() => writeSocialPost(root, `${'a'.repeat(1100)}.html`), /usage/);
  const dir = mkdtempSync(path.join(tmpdir(), 'is-social-'));
  try {
    const out = path.join(dir, 'nested', 'page.html');
    const run = spawnSync(process.execPath, [path.join(root, 'scripts/build-social-post.mjs'), `--out=${out}`], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    assert.ok(existsSync(out));
    for (const img of IMAGES) assert.ok(existsSync(path.join(dir, 'nested', 'images', img.name)));
    const bad = spawnSync(process.execPath, [path.join(root, 'scripts/build-social-post.mjs')], { encoding: 'utf8' });
    assert.equal(bad.status, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
