// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { automatedTitles, automationTitleErrors, isConventionalTitle } from '../scripts/lib/pr-title.mjs';
import { allowAutomerge } from '../scripts/automerge-policy.mjs';
import { creationBlocked, openRefreshPr, refreshConfig } from '../scripts/refresh-pr.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const workflows = readdirSync(path.join(root, '.github/workflows')).map((n) => [n, read(`.github/workflows/${n}`)]);

test('Dependabot and scheduled PR titles pass the title check', () => {
  assert.equal(isConventionalTitle('deps: bump the actions group with 4 updates'), true);
  assert.equal(isConventionalTitle('feat(cli)!: drop flag'), true);
  assert.equal(isConventionalTitle('bench: refresh weekly results'), false);
  assert.equal(isConventionalTitle('fix: '), false);
  assert.equal(isConventionalTitle(`fix: ${'a'.repeat(300)}`), false);
  assert.equal(isConventionalTitle(undefined), false);
  const dependabot = read('.github/dependabot.yml');
  assert.equal(automatedTitles(dependabot, workflows).length, 6);
  assert.deepEqual(automationTitleErrors(dependabot, workflows), []);
  const bad = automationTitleErrors('package-ecosystem: npm\npackage-ecosystem: npm\n  prefix: nope\n', [['x.yml', 'gh pr create --title "bench: x"']]);
  assert.equal(bad.length, 3);
  const r = spawnSync(process.execPath, [path.join(root, 'scripts/check-pr-title.mjs'), '--title=deps: bump x'], { encoding: 'utf8', env: { ...process.env, PR_TITLE: '' } });
  assert.equal(r.status, 0, r.stderr);
});

test('automerge accepts only Dependabot pushes to manifests and workflows', () => {
  const base = { actor: 'dependabot[bot]', sender: 'dependabot[bot]', updateType: 'version-update:semver-patch', depType: 'direct:production', files: ['.github/workflows/ci.yml', 'package.json'], checksGreen: true, automergeEnabled: true };
  assert.equal(allowAutomerge(base), true);
  assert.equal(allowAutomerge({ ...base, sender: 'someone' }), false);
  assert.equal(allowAutomerge({ ...base, files: ['.github/CODEOWNERS'] }), false);
  assert.equal(allowAutomerge({ ...base, files: undefined }), false);
  assert.equal(allowAutomerge({ ...base, automergeEnabled: false }), false);
  const yml = read('.github/workflows/dependabot-automerge.yml');
  assert.match(yml, /if ! gh pr merge --auto --squash --match-head-commit/);
});

test('ci-gate covers docs drift and verify-pack', () => {
  const ci = read('.github/workflows/ci.yml');
  assert.match(ci, /verify-pack/);
  assert.match(ci, /git status --porcelain documents/);
  const ruleset = JSON.parse(read('.github/rulesets/main.json'));
  assert.deepEqual(ruleset.bypass_actors, []);
});

const env = { REFRESH_NAME: 'bench-weekly', REFRESH_TITLE: 'chore: refresh', REFRESH_BODY: 'body', GITHUB_RUN_ID: '42', GITHUB_REPOSITORY: 'o/r' };

function fake(over = {}) {
  const calls = [];
  const run = (cmd, args) => {
    const key = `${cmd} ${args[0]}${cmd === 'gh' ? ` ${args[1]}` : ''}`;
    calls.push(key);
    if (over[key]) return { stdout: '', stderr: '', ...over[key] };
    if (key === 'git diff') return { status: 1, stdout: '', stderr: '' };
    if (key === 'gh pr list') return { status: 0, stdout: '[]', stderr: '' };
    if (key === 'git write-tree') return { status: 0, stdout: 'tree1\n', stderr: '' };
    return { status: 0, stdout: '', stderr: '' };
  };
  return { run, calls };
}

test('refresh config rejects bad input', () => {
  assert.deepEqual(refreshConfig(env).errors, []);
  assert.equal(refreshConfig(env).branch, 'chore/bench-weekly-42');
  assert.equal(refreshConfig({}).errors.length, 5);
  assert.equal(creationBlocked(undefined), false);
  const r = spawnSync(process.execPath, [path.join(root, 'scripts/refresh-pr.mjs')], { encoding: 'utf8', env: { ...process.env, REFRESH_NAME: '' } });
  assert.equal(r.status, 1);
});

test('refresh opens one PR and starts CI', () => {
  const config = refreshConfig(env);
  const lines = [];
  const summary = (l) => lines.push(l);
  const ok = fake({ 'gh pr create': { status: 0, stdout: 'https://example.invalid/1\n' } });
  assert.equal(openRefreshPr(config, ok.run, summary), 'opened');
  assert.ok(ok.calls.includes('gh workflow run'));
  assert.equal(openRefreshPr(config, fake({ 'git diff': { status: 0 } }).run, summary), 'unchanged');
  assert.equal(openRefreshPr(config, fake({ 'gh pr list': { status: 0, stdout: '[{"headRefName":"chore/bench-weekly-1","number":7}]' } }).run, summary), 'pending');
  const same = fake({ 'git ls-remote': { status: 0, stdout: 'abc\trefs/heads/chore/bench-weekly-1\n' }, 'gh api repos/o/r/git/commits/abc': { status: 0, stdout: 'tree1\n' } });
  assert.equal(openRefreshPr(config, same.run, summary), 'pending');
  const blocked = fake({ 'gh pr create': { status: 1, stderr: 'GitHub Actions is not permitted to create or approve pull requests' } });
  assert.equal(openRefreshPr(config, blocked.run, summary), 'manual');
  assert.match(lines.at(-1), /compare\/main\.\.\.chore\/bench-weekly-42/);
  assert.throws(() => openRefreshPr(config, fake({ 'gh pr create': { status: 1, stderr: 'boom' } }).run, summary), /boom/);
  assert.throws(() => openRefreshPr(config, fake({ 'git push': { status: 1 } }).run, summary), /git push failed/);
});
