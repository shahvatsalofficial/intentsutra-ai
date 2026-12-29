#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// A merge made by GITHUB_TOKEN starts no push workflows. Start them on main after a Dependabot automerge.
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const POSTMERGE_WORKFLOWS = ['ci.yml', 'quality.yml', 'security.yml', 'codeql.yml', 'brand.yml', 'scorecard.yml'];

export async function dispatchAfterMerge({ repo, headSha, run, sleep, tries = 12 }) {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo || '')) throw new Error('GITHUB_REPOSITORY missing');
  if (!/^[0-9a-f]{40}$/.test(headSha || '')) throw new Error('HEAD_SHA missing');
  const gh = (args) => {
    const r = run('gh', args);
    if (r.status !== 0) throw new Error(`gh ${args[0]} failed: ${r.stderr || r.stdout || r.status}`);
    return r.stdout || '';
  };
  for (let i = 0; i < tries; i++) {
    const pulls = JSON.parse(gh(['api', `repos/${repo}/commits/${headSha}/pulls`]) || '[]');
    const pr = pulls.find((p) => p.head?.sha === headSha && p.user?.login === 'dependabot[bot]');
    if (!pr) return 'no-pr';
    if (pr.merged_at) {
      const detail = JSON.parse(gh(['api', `repos/${repo}/pulls/${pr.number}`]));
      if (detail.merged_by?.login !== 'github-actions[bot]') return 'merged-by-user';
      const files = gh(['api', `repos/${repo}/pulls/${pr.number}/files`, '--paginate', '--jq', '.[].filename']).split('\n');
      const list = [...POSTMERGE_WORKFLOWS];
      if (files.some((f) => f === '.github/workflows/pages.yml' || f.startsWith('documents/'))) list.push('pages.yml');
      for (const wf of list) gh(['workflow', 'run', wf, '--repo', repo, '--ref', 'main']);
      return `dispatched ${list.length}`;
    }
    if (pr.state !== 'open' || !pr.auto_merge) return 'not-automerging';
    await sleep(10000);
  }
  return 'still-waiting';
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await dispatchAfterMerge({
      repo: process.env.GITHUB_REPOSITORY,
      headSha: process.env.HEAD_SHA,
      run: (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8' }),
      sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
    });
    console.log(result);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
