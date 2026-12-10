// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Loads policies/approval-gates.json and enforces it. The policy ships with the package and is not user-editable
// at run time; the audit (AUD-15) fails if its safety invariants are weakened.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {IntentError} from './errors.mjs';
import {validate} from './schema.mjs';
import {sha256} from './common.mjs';

const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../policies/approval-gates.json');
export const POLICY_SCHEMA = {
  type: 'object',
  required: ['version', 'neverInferCompletionFrom', 'humanApproval', 'attestationRequires', 'staleRevisionBlocksCurrentEvidence', 'automatedReleaseClaim'],
  properties: {
    version: {const: '1.0'},
    neverInferCompletionFrom: {type: 'array', items: {type: 'string'}},
    humanApproval: {type: 'object', required: ['required', 'identityVerifiedInStarter'], properties: {required: {type: 'boolean'}, identityVerifiedInStarter: {type: 'boolean'}}},
    attestationRequires: {
      type: 'object', required: ['approvalForCurrentRevision', 'evidence'],
      properties: {approvalForCurrentRevision: {type: 'boolean'}, evidence: {type: 'array', minItems: 1, items: {type: 'object', required: ['kind'], properties: {kind: {enum: ['code', 'test', 'test-run', 'release', 'ticket', 'pr']}, outcome: {type: ['string', 'null']}}}}}
    },
    staleRevisionBlocksCurrentEvidence: {type: 'boolean'},
    automatedReleaseClaim: {type: 'boolean'}
  }
};

let cached;
export function loadPolicy(file = FILE) {
  if (cached && file === FILE) return cached;
  let data, raw;
  try { raw = fs.readFileSync(file, 'utf8'); data = JSON.parse(raw); } catch { throw new IntentError('Shipped policy file is missing or not valid JSON', 'INVALID_POLICY'); }
  const errors = validate(POLICY_SCHEMA, data);
  if (errors.length) throw new IntentError(`Shipped policy is invalid: ${errors[0]}`, 'INVALID_POLICY', errors);
  const policy = Object.freeze({...data, sha256: sha256(raw)});
  if (file === FILE) cached = policy;
  return policy;
}

/** Safety invariants the audit re-checks. */
export function policyViolations(policy = loadPolicy()) {
  const v = [];
  if (policy.humanApproval.required !== true) v.push('humanApproval.required must stay true');
  if (policy.humanApproval.identityVerifiedInStarter !== false) v.push('identityVerifiedInStarter must stay false (self-attested only)');
  if (policy.automatedReleaseClaim !== false) v.push('automatedReleaseClaim must stay false');
  if (policy.staleRevisionBlocksCurrentEvidence !== true) v.push('staleRevisionBlocksCurrentEvidence must stay true');
  if (policy.attestationRequires.approvalForCurrentRevision !== true) v.push('attestation must require a current approval');
  const kinds = policy.attestationRequires.evidence.map(e => e.kind);
  for (const need of ['code', 'test-run', 'release']) if (!kinds.includes(need)) v.push(`attestation must require ${need} evidence`);
  for (const bad of ['ticket', 'pr', 'test']) if (kinds.includes(bad)) v.push(`${bad} references must never satisfy attestation`);
  return v;
}
