// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Find secret-shaped text and name the kind. Never return the matched text.
import {execFileSync} from 'node:child_process'; // intentsutra-allow-network: local git log, not a socket
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {findSecrets} from '../secrets.mjs';
import {IntentError} from '../errors.mjs';
import {sha256} from '../common.mjs';

const GUIDES = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'guides.json'), 'utf8'));
const SENSITIVE_NAME = /(?:^|\/)(?:\.env(?:\.[^/]+)?|id_rsa|id_ed25519|[^/]+\.(?:pem|p12|key|map))$/i;

export function guideFor(kind) {
  return GUIDES[kind] ?? {revoke: null, steps: ['Rotate the credential at its issuer', 'Remove it from the file and from git history']};
}

export function scanExposure(files) {
  const findings = [];
  for (const {file, text} of files) {
    if (SENSITIVE_NAME.test(file)) findings.push({file, line: 1, kind: 'sensitive-filename', guide: guideFor('private-key-block')});
    let hits = [];
    try { hits = findSecrets(text, {privacy: 'balanced'}); } catch { hits = []; }
    const kinds = new Set(hits.map(h => h.kind));
    for (const kind of kinds) {
      const at = text.split('\n').findIndex(line => {
        try { return findSecrets(line, {privacy: 'balanced'}).some(h => h.kind === kind); } catch { return false; }
      });
      findings.push({file, line: at === -1 ? 1 : at + 1, kind, guide: guideFor(kind)});
    }
  }
  return findings;
}

export function publishCheck(files) {
  return scanExposure(files);
}

export function preCommitHook() {
  return '#!/bin/sh\n# IntentSutra intel hook. It does not change git config.\n# To use it: git config core.hooksPath .intentsutra/intel\nintentsutra intel-publish-check --path .\nstatus=$?\nif [ "$status" -eq 2 ]; then exit 1; fi\nexit "$status"\n';
}

export function scanGitHistory(root, {maxCommits = 50} = {}) {
  const git = (args) => execFileSync('git', args, {cwd: root, encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'pipe']});
  try { git(['rev-parse', '--is-inside-work-tree']); } catch { return {skipped: 'not a git repository', findings: []}; }
  let log = '';
  try { log = git(['log', `-n`, String(maxCommits), '--pretty=format:%H', '--name-only']); } catch { return {skipped: 'git log failed', findings: []}; }
  const findings = [];
  let commit = null;
  for (const line of log.split('\n')) {
    if (/^[0-9a-f]{40,64}$/.test(line)) { commit = line; continue; }
    if (!line || !commit) continue;
    if (line.includes('..') || line.startsWith('/') || line.includes('\\')) continue;
    let text = '';
    try { text = git(['show', `${commit}:${line}`]); } catch { continue; }
    if (text.length > 200000) continue;
    const kinds = [...new Set(findSecrets(text, {privacy: 'balanced'}).map(h => h.kind))];
    for (const kind of kinds) findings.push({commit, file: line, kind, guide: guideFor(kind)});
  }
  return {skipped: null, findings};
}

export async function watchOrg(org, token, {fetchImpl = globalThis.fetch, log = () => {}, confirm = false} = {}) {
  if (!confirm) throw new IntentError('--watch-org sends a token to GitHub. Pass --confirm-network. Nothing was sent.', 'INVALID_INPUT');
  if (!token) throw new IntentError('--watch-org needs --token. Nothing was sent.', 'MISSING_ARG');
  if (!/^[A-Za-z0-9-]{1,80}$/.test(org)) throw new IntentError('--watch-org must be a GitHub org login', 'INVALID_INPUT');
  const url = `https://api.github.com/orgs/${encodeURIComponent(org)}/code-scanning/alerts?per_page=20`;
  log(`intel exposure GET ${url}`);
  const res = await fetchImpl(url, {headers: {Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'intentsutra-ai'}, redirect: 'manual'});
  if (res.status >= 300 && res.status < 400) throw new IntentError('GitHub redirected the org watch. Nothing was stored.', 'INVALID_INPUT');
  if (!res.ok) throw new IntentError(`GitHub org watch returned HTTP ${res.status}`, 'INVALID_INPUT');
  const body = await res.json();
  const alerts = Array.isArray(body) ? body.slice(0, 20).map(a => ({number: a.number, state: a.state, rule: a.rule && a.rule.id})) : [];
  return {url, alerts};
}

export async function liveValidate(url, material, {fetchImpl = globalThis.fetch, log = () => {}, confirm = false} = {}) {
  if (!confirm) throw new IntentError('--live-url contacts a server. Pass --confirm-network. Nothing was sent.', 'INVALID_INPUT');
  if (!/^https:\/\//.test(url)) throw new IntentError('--live-url must be https', 'INVALID_INPUT');
  const digest = sha256(String(material ?? ''));
  log(`intel exposure POST ${url} (sha256 only, secret value not sent)`);
  const res = await fetchImpl(url, {method: 'POST', redirect: 'manual', headers: {'content-type': 'application/json'}, body: JSON.stringify({sha256: digest})});
  if (res.status >= 300 && res.status < 400) throw new IntentError('The validation URL redirected. Nothing else was sent.', 'INVALID_INPUT');
  if (!res.ok) throw new IntentError(`Live validation returned HTTP ${res.status}`, 'INVALID_INPUT');
  return {url, sent: 'sha256', sha256: digest};
}
