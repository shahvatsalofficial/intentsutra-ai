// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Offline Ed25519 approval signatures. SSH and GPG are checked by the local tool when it is on PATH.
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process'; // intentsutra-allow-network: local ssh or gpg, not a socket
import fs from 'node:fs';
import path from 'node:path';
import {canonical, sha256} from './common.mjs';
import {IntentError} from './errors.mjs';

function ed25519(pem, pub) {
  try {
    const key = pub ? crypto.createPublicKey(pem) : crypto.createPrivateKey(pem);
    if (key.asymmetricKeyType !== 'ed25519') throw new Error('type');
    return key;
  } catch { throw new IntentError('Signing key must be an Ed25519 PEM', 'INVALID_KEY'); }
}

export function approvalPayload(entry) {
  return canonical({revision: entry.revision, reviewer: entry.reviewer, note: entry.note, time: entry.time, kind: entry.kind});
}

export function signApproval(entry, privatePem) {
  const key = ed25519(privatePem, false);
  const publicKey = crypto.createPublicKey(key).export({type: 'spki', format: 'pem'});
  const signature = crypto.sign(null, Buffer.from(approvalPayload(entry)), key).toString('base64');
  return {alg: 'ed25519', keyId: sha256(publicKey).slice(0, 16), publicKey, signature};
}

export function verifyApproval(entry) {
  const sig = entry && entry.signature;
  if (!sig || sig.alg !== 'ed25519' || typeof sig.signature !== 'string' || typeof sig.publicKey !== 'string') return false;
  try {
    const key = ed25519(sig.publicKey, true);
    return crypto.verify(null, Buffer.from(approvalPayload(entry)), key, Buffer.from(sig.signature, 'base64'));
  } catch { return false; }
}

export function approvalIdentityOk(entry) {
  if (!entry || entry.identityVerified === false) return !entry.signature;
  if (entry.identityVerified === true) return verifyApproval(entry);
  return false;
}

export function loadTrust(workspace) {
  const file = path.join(workspace, '.intentsutra', 'trust.json');
  if (!fs.existsSync(file)) return null;
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw new IntentError('trust.json is not valid JSON', 'INVALID_INPUT'); }
  if (!data || !Array.isArray(data.approvers)) throw new IntentError('trust.json needs an approvers array', 'INVALID_INPUT');
  return data;
}

export function approverAllowed(trust, name) {
  if (!trust) return {evaluated: false, allowed: true};
  const allowed = trust.approvers.some(a => a && a.name === name);
  return {evaluated: true, allowed};
}

export function externalSignature({tool, args, execImpl}) {
  if (tool !== 'ssh-keygen' && tool !== 'gpg') throw new IntentError('External signature tool must be ssh-keygen or gpg', 'INVALID_INPUT');
  try {
    const out = (execImpl ?? execFileSync)(tool, args, {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 10000});
    return {tool, ok: true, output: String(out).slice(0, 200)};
  } catch (e) {
    throw new IntentError(`${tool} did not accept the signature (${e.code || 'exit'}). Nothing was marked verified`, 'SIGNATURE_INVALID');
  }
}
