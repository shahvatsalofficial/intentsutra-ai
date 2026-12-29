#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function mapUpdateType(raw) {
  const s = String(raw || '').toLowerCase();
  if (s.includes('major')) return 'major';
  if (s.includes('minor')) return 'minor';
  if (s.includes('patch')) return 'patch';
  if (s.includes('security')) return 'security';
  return s || 'unknown';
}

const MANIFESTS = new Set(['package.json', 'package-lock.json']);
const WORKFLOW_FILE = /^\.github\/workflows\/[A-Za-z0-9._-]+\.ya?ml$/;

export function allowAutomerge({ actor, sender, updateType, depType, files, checksGreen, automergeEnabled, state }) {
  if (state === 'merged' || state === 'closed') return false;
  if (automergeEnabled === false) return false;
  if (actor !== 'dependabot[bot]') return false;
  if (sender !== undefined && sender !== 'dependabot[bot]') return false;
  if (!checksGreen) return false;
  const kind = mapUpdateType(updateType);
  if (kind === 'major' || kind === 'new' || kind === 'unknown') return false;
  const list = files ?? [];
  const allowed = list.length > 0 && list.every((f) => MANIFESTS.has(f) || WORKFLOW_FILE.test(f));
  if (!allowed) return false;
  if (depType === 'runtime' && kind !== 'patch' && kind !== 'security') return false;
  return kind === 'patch' || kind === 'minor' || kind === 'security';
}

const cases = [
  [{ actor: 'dependabot[bot]', updateType: 'patch', depType: 'dev', files: ['.github/workflows/ci.yml'], checksGreen: true, automergeEnabled: true }, true],
  [{ actor: 'dependabot[bot]', updateType: 'version-update:semver-major', depType: 'dev', files: ['.github/workflows/ci.yml'], checksGreen: true, automergeEnabled: true }, false],
  [{ actor: 'dependabot[bot]', updateType: 'patch', depType: 'dev', files: ['.github/workflows/ci.yml'], checksGreen: false, automergeEnabled: true }, false],
  [{ actor: 'human', updateType: 'patch', depType: 'dev', files: ['package.json'], checksGreen: true, automergeEnabled: true }, false],
  [{ actor: 'dependabot[bot]', updateType: 'patch', depType: 'dev', files: ['.github/workflows/ci.yml'], checksGreen: true, automergeEnabled: true, state: 'merged' }, false],
  [{ actor: 'dependabot[bot]', sender: 'human', updateType: 'patch', depType: 'dev', files: ['.github/workflows/ci.yml'], checksGreen: true, automergeEnabled: true }, false],
  [{ actor: 'dependabot[bot]', updateType: 'patch', depType: 'dev', files: ['.github/rulesets/main.json'], checksGreen: true, automergeEnabled: true }, false],
  [{ actor: 'dependabot[bot]', updateType: 'patch', depType: 'dev', files: [], checksGreen: true, automergeEnabled: true }, false],
];

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--planted-bad')) {
    const allowed = allowAutomerge({ actor: 'dependabot[bot]', updateType: 'major', depType: 'dev', files: ['.github/workflows/ci.yml'], checksGreen: true, automergeEnabled: true });
    if (allowed) {
      console.error('planted-bad: major update allowed');
      process.exit(1);
    }
    console.error('planted-bad: policy still denies major');
    process.exit(1);
  }
  if (process.argv.includes('--decide')) {
    const ok = allowAutomerge({
      actor: process.env.PR_ACTOR,
      sender: process.env.PR_SENDER || undefined,
      updateType: process.env.UPDATE_TYPE,
      depType: process.env.DEP_TYPE || 'dev',
      files: (process.env.PR_FILES || '').split('\n').filter(Boolean),
      checksGreen: process.env.CHECKS_GREEN !== 'false',
      automergeEnabled: process.env.AUTOMERGE_ENABLED !== 'false',
      state: process.env.PR_STATE || 'open',
    });
    console.log(ok ? 'allow' : 'deny');
    process.exit(ok ? 0 : 2);
  }
  let bad = 0;
  for (const [input, want] of cases) {
    const got = allowAutomerge(input);
    if (got !== want) {
      console.error(`policy mismatch ${JSON.stringify(input)} got ${got}`);
      bad++;
    }
  }
  if (bad) process.exit(1);
  console.log('automerge policy ok');
}
