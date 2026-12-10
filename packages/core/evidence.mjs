// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Evidence checks: sensitive files are refused, empty files prove nothing, test outcomes are computed.
import path from 'node:path';
import {IntentError} from './errors.mjs';
import {findSecrets} from './secrets.mjs';
import {parseTestResult} from './testresults.mjs';

const SENSITIVE_BASENAMES = [
  /^\.env(?:\..+)?$/i, /^id_(?:rsa|dsa|ecdsa|ed25519)(?!.*\.pub$).*$/i, /^\.npmrc$/i, /^\.pypirc$/i, /^\.netrc$/i, /^_netrc$/i,
  /^\.git-credentials$/i, /^\.htpasswd$/i, /^credentials(?:\.json)?$/i, /^kubeconfig$/i, /^terraform\.tfstate(?:\.backup)?$/i,
  /^secrets?\.(?:json|ya?ml|toml|env|txt)$/i, /^service[-_]?account.*\.json$/i, /^\.dockercfg$/i, /^wallet\.dat$/i
];
const SENSITIVE_EXTENSIONS = new Set(['.pem', '.key', '.p12', '.pfx', '.jks', '.keystore', '.kdbx', '.ppk', '.gpg', '.tfvars']);
const SENSITIVE_DIRS = new Set(['.ssh', '.gnupg', '.aws', '.azure', '.kube']);
const SAFE_ENV = /\.(?:example|sample|template|dist)$/i;

/** @returns a reason string when the path looks like a secret store, else null. */
export function sensitiveReason(rel) {
  const parts = rel.split(/[\\/]+/).filter(Boolean);
  const base = parts.at(-1) ?? '';
  if (parts.slice(0, -1).some(p => SENSITIVE_DIRS.has(p.toLowerCase()))) return `inside a credentials folder (${parts.find(p => SENSITIVE_DIRS.has(p.toLowerCase()))})`;
  if (SAFE_ENV.test(base)) return null;
  if (SENSITIVE_BASENAMES.some(re => re.test(base))) return `file name "${base}" is a known secret store`;
  if (SENSITIVE_EXTENSIONS.has(path.extname(base).toLowerCase())) return `extension "${path.extname(base)}" is used for keys and certificates`;
  if (/^\.docker$/i.test(parts.at(-2) ?? '') && /^config\.json$/i.test(base)) return 'Docker credentials file';
  return null;
}

/** Throws unless the file may be linked as evidence. Returns {sensitiveOverride}. */
export function checkEvidenceFile(rel, content, {kind, allowSensitive = false}) {
  let overridden = false;
  const reason = sensitiveReason(rel);
  const key = content.includes('PRIVATE KEY-----') && findSecrets(content, {privacy: 'balanced'}).some(h => h.kind.startsWith('private-key'));
  if (reason || key) {
    if (!allowSensitive) throw new IntentError(`Refusing to link ${rel}: ${reason ?? 'it contains a private key'}. Evidence is copied into reports and hashed; secrets must not be linked. Pass --allow-sensitive only if you are sure (it is recorded in the audit log)`, 'SENSITIVE_FILE');
    overridden = true;
  }
  if (!content.trim()) throw new IntentError(`Refusing to link ${rel}: the file is empty, so it cannot be ${kind === 'test-run' ? 'a test result' : 'evidence'}`, 'EMPTY_EVIDENCE');
  return {sensitiveOverride: overridden};
}

/**
 * Reads a test-run file and returns the computed summary and outcome.
 * `claimed` (from --outcome) may only agree with the file; a mismatch is an error.
 */
export function evaluateTestRun(content, claimed) {
  let summary;
  try { summary = parseTestResult(content); }
  catch (e) {
    if (e.code === 'UNRECOGNIZED_TEST_RESULT' && claimed === 'unknown') return {summary: null, outcome: 'unknown'};
    if (e.code === 'UNRECOGNIZED_TEST_RESULT') throw new IntentError(`${e.message}. A passed or failed outcome must come from a parsed result file. Supported: JUnit XML, TAP, Jest/Vitest JSON, go test -json, Playwright JSON, Mochawesome/Cypress JSON, TRX. Use --outcome unknown to link it without a verdict`, 'UNRECOGNIZED_TEST_RESULT');
    throw e;
  }
  const {outcome, ...rest} = summary;
  if (claimed === 'unknown') return {summary: rest, outcome: 'unknown'}; // a reviewer may always downgrade a verdict
  if (claimed !== undefined && claimed !== outcome) throw new IntentError(`You typed --outcome ${claimed} but the file says ${outcome} (${rest.total} test(s): ${rest.passed} passed, ${rest.failed} failed, ${rest.skipped} skipped). Drop --outcome to use the file's result`, 'OUTCOME_MISMATCH');
  return {summary: rest, outcome};
}
