import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('package, plugin manifest, citation and changelog versions agree', () => {
  const v = JSON.parse(read('package.json')).version;
  assert.equal(JSON.parse(read('.claude-plugin/plugin.json')).version, v);
  assert.equal(read('CITATION.cff').match(/^version: (\S+)/m)[1], v);
  assert.equal(read('CHANGELOG.md').match(/^## (\d+\.\d+\.\d+)/m)[1], v);
});

test('every agent entry file points to the shared contract and handoff', () => {
  assert.match(read('AGENTS.md'), /docs\/HANDOFF\.md/);
  for (const f of ['CLAUDE.md', 'GEMINI.md', '.cursor/rules/intentsutra.mdc']) assert.match(read(f), /AGENTS\.md/, f);
});

test('every GitHub Action is pinned to a full commit SHA', () => {
  const dir = new URL('../.github/workflows/', import.meta.url);
  let seen = 0;
  for (const f of fs.readdirSync(dir)) {
    for (const [, ref] of fs.readFileSync(new URL(f, dir), 'utf8').matchAll(/^\s*(?:- )?uses:\s*(\S+)/gm)) {
      if (ref.startsWith('./.github/workflows/')) continue;
      seen++;
      assert.match(ref, /@[0-9a-f]{40}$/, `${f}: ${ref}`);
    }
  }
  assert.ok(seen > 10, `only ${seen} actions found`);
});
