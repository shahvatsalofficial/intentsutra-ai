// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Local evidence capture. The stored record keeps hashes, not the command output.
import {spawnSync} from 'node:child_process'; // intentsutra-allow-network: local command named after --
import {execFileSync} from 'node:child_process'; // intentsutra-allow-network: local git, not a socket
import {sha256} from './common.mjs';
import {IntentError} from './errors.mjs';

export const LADDER = ['unbound', 'local-capture', 'ci-environment', 'attested', 'attested+verified'];

export function ladderRank(level) {
  const i = LADDER.indexOf(level);
  if (i < 0) throw new IntentError(`Unknown attestation level ${level}`, 'INVALID_INPUT');
  return i;
}

export function ladderMeets(have, need) {
  return ladderRank(have) >= ladderRank(need);
}

function gitHead(root) {
  try {
    const out = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000, encoding: 'utf8'}).trim();
    return /^[0-9a-f]{7,64}$/i.test(out) ? out : null;
  } catch { return null; }
}

export function captureCommand(root, {command, args = [], spawnImpl, gitImpl} = {}) {
  if (typeof command !== 'string' || !command.trim()) throw new IntentError('capture needs a command after --', 'MISSING_ARG');
  if (!Array.isArray(args) || args.some(a => typeof a !== 'string')) throw new IntentError('capture arguments must be strings', 'INVALID_INPUT');
  const started = Date.now();
  const run = (spawnImpl ?? ((cmd, argv, cwd) => spawnSync(cmd, argv, {cwd, encoding: 'utf8', timeout: 120000, shell: false})))(command, args, root);
  if (run.error && run.status == null) throw new IntentError(`capture could not start ${command}: ${run.error.message}`, 'INVALID_INPUT');
  const stdout = String(run.stdout ?? '');
  const stderr = String(run.stderr ?? '');
  return {
    schema: 'intentsutra.capture.v1',
    command, args,
    exitCode: Number.isInteger(run.status) ? run.status : 1,
    durationMs: Date.now() - started,
    commit: (gitImpl ?? gitHead)(root),
    outputSha256: sha256(`${stdout}\n${stderr}`),
    node: process.version,
    platform: process.platform,
    level: 'local-capture',
    provenance: 'local-capture-not-independently-verified'
  };
}

export function withCi(record, ci) {
  if (!ci || typeof ci.runId !== 'string' || typeof ci.workflow !== 'string' || typeof ci.commit !== 'string' || typeof ci.runner !== 'string') {
    throw new IntentError('CI ingestion needs runId, workflow, commit and runner', 'INVALID_INPUT');
  }
  if (record.commit && ci.commit !== record.commit) throw new IntentError('CI commit does not match the capture commit', 'INVALID_INPUT');
  return {...record, ci: {runId: ci.runId, workflow: ci.workflow, commit: ci.commit, runner: ci.runner}, level: 'ci-environment'};
}

export function withAttestation(record, doc) {
  const digest = doc && doc.subject && doc.subject[0] && doc.subject[0].digest && doc.subject[0].digest.sha256;
  if (typeof digest !== 'string' || digest !== record.outputSha256) throw new IntentError('Attestation subject digest does not match this capture', 'SIGNATURE_INVALID');
  return {...record, level: 'attested', attestation: {predicateType: String(doc.predicateType || 'local'), matched: true}};
}

const NAME = /^[A-Za-z0-9._-]+$/;

export async function verifyGithubRun({owner, repo, runId, token, confirm, expectedCommit, fetchImpl, log = () => {}}) {
  if (confirm !== true) throw new IntentError('GitHub run verification needs --confirm-network', 'INVALID_INPUT');
  if (typeof token !== 'string' || token.length < 8) throw new IntentError('GitHub run verification needs a token. It is not stored', 'MISSING_ARG');
  if (!NAME.test(owner) || !NAME.test(repo) || !/^[0-9]+$/.test(String(runId))) throw new IntentError('GitHub owner, repo or run id is not accepted', 'INVALID_INPUT');
  const url = `https://api.github.com/repos/${owner}/${repo}/actions/runs/${runId}`;
  log(`capture verify GET ${url}`);
  const res = await (fetchImpl ?? fetch)(url, {headers: {Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json'}, redirect: 'manual'});
  if (res.status >= 300 && res.status < 400) throw new IntentError('GitHub redirected the run lookup. Nothing was trusted', 'INVALID_INPUT');
  if (!res.ok) throw new IntentError(`GitHub run lookup returned HTTP ${res.status}`, 'INVALID_INPUT');
  const body = await res.json();
  if (!body || body.head_sha !== expectedCommit) throw new IntentError('GitHub run commit does not match the capture', 'SIGNATURE_INVALID');
  return {url, verified: true, level: 'attested+verified'};
}

export function staleAgainst(record, currentCommit) {
  if (!record || !record.commit || !currentCommit) return false;
  return record.commit !== currentCommit;
}
