// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Signed offline intel bundle. Verification is Ed25519 over canonical JSON.
// The public key is pinned on first sync. A different key is a failed verify, not a new trust.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {canonical, isPlainObject, workspaceState, writeJsonAtomic, writeTextAtomic, IntentError} from '../common.mjs';

export const BUNDLE_SCHEMA = 'intentsutra.intel.bundle.v1';
export const MAX_BUNDLE_BYTES = 5_000_000;
export const MAX_ADVISORIES = 20_000;
export const STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

export function intelPaths(workspace) {
  const s = workspaceState(workspace);
  const dir = path.join(s.dir, 'intel');
  return {root: s.root, dir, index: path.join(dir, 'parts.json'), key: path.join(dir, 'trusted-public.pem'), history: path.join(dir, 'history')};
}

export function signBundle(bundle, privatePem) {
  const key = crypto.createPrivateKey(privatePem);
  const publicKey = crypto.createPublicKey(key).export({type: 'spki', format: 'pem'});
  const signature = crypto.sign(null, Buffer.from(canonical(bundle)), key).toString('base64');
  return {schemaVersion: '1.0', alg: 'ed25519', publicKey, signature};
}

function pemNorm(pem) {
  return String(pem ?? '').replace(/\r\n/g, '\n').trim();
}

export function verifySignature(bundle, sig, trustedPem) {
  if (!sig || sig.alg !== 'ed25519' || typeof sig.signature !== 'string' || typeof sig.publicKey !== 'string') {
    throw new IntentError('Intel bundle signature is missing or not Ed25519', 'SIGNATURE_INVALID');
  }
  let signature;
  try { signature = Buffer.from(sig.signature, 'base64'); } catch { throw new IntentError('Intel bundle signature is not base64', 'SIGNATURE_INVALID'); }
  if (!signature.length) throw new IntentError('Intel bundle signature is empty', 'SIGNATURE_INVALID');
  const trusted = pemNorm(trustedPem);
  if (!trusted || trusted !== pemNorm(sig.publicKey)) {
    throw new IntentError('Intel bundle public key does not match the trusted key. Refusing a key change.', 'SIGNATURE_INVALID');
  }
  let ok = false;
  try { ok = crypto.verify(null, Buffer.from(canonical(bundle)), crypto.createPublicKey(trustedPem), signature); } catch { ok = false; }
  if (!ok) throw new IntentError('Intel bundle signature does not match. The file was changed or the key is wrong.', 'SIGNATURE_INVALID');
}

export function assertBundleShape(bundle) {
  if (!isPlainObject(bundle) || bundle.schema !== BUNDLE_SCHEMA) throw new IntentError('Not an IntentSutra intel bundle', 'INVALID_INPUT');
  if (typeof bundle.generatedAt !== 'string' || Number.isNaN(Date.parse(bundle.generatedAt))) throw new IntentError('Intel bundle generatedAt is not a date', 'INVALID_INPUT');
  if (!Number.isInteger(bundle.sequence) || bundle.sequence < 1 || bundle.sequence > 1_000_000) throw new IntentError('Intel bundle sequence must be an integer from 1 to 1000000', 'INVALID_INPUT');
  for (const key of ['advisories', 'eol', 'sources']) if (!Array.isArray(bundle[key])) throw new IntentError(`Intel bundle ${key} must be an array`, 'INVALID_INPUT');
  if (bundle.advisories.length > MAX_ADVISORIES) throw new IntentError('Intel bundle has too many advisories', 'TOO_LARGE');
  if (!bundle.sources.length || !bundle.sources.every(s => isPlainObject(s) && typeof s.id === 'string' && s.id && typeof s.licence === 'string' && s.licence)) {
    throw new IntentError('Each intel source needs an id and a licence', 'INVALID_INPUT');
  }
  for (const a of bundle.advisories) {
    if (!isPlainObject(a) || typeof a.id !== 'string' || typeof a.ecosystem !== 'string' || typeof a.name !== 'string' || typeof a.summary !== 'string') {
      throw new IntentError('An advisory is missing id, ecosystem, name or summary', 'INVALID_INPUT');
    }
  }
  for (const row of bundle.eol) {
    if (!isPlainObject(row) || typeof row.product !== 'string' || typeof row.cycle !== 'string' || typeof row.eol !== 'string') {
      throw new IntentError('An end-of-life row needs product, cycle and eol', 'INVALID_INPUT');
    }
  }
}

export function clockMs() {
  const raw = process.env.INTENTSUTRA_TEST_DATE;
  if (!raw) return Date.now();
  const n = Date.parse(raw);
  return Number.isFinite(n) ? n : Date.now();
}

export function freshness(bundle, nowMs = clockMs()) {
  const at = Date.parse(bundle.generatedAt);
  const ageMs = nowMs - at;
  return {
    generatedAt: bundle.generatedAt,
    sequence: bundle.sequence,
    ageDays: Math.floor(Math.abs(ageMs) / 86400000),
    stale: ageMs > STALE_AFTER_MS,
    future: ageMs < -5 * 60 * 1000
  };
}

export function applyDelta(current, delta) {
  if (!current) throw new IntentError('A delta bundle needs an installed bundle first', 'INVALID_INPUT');
  assertBundleShape(current);
  assertBundleShape(delta);
  if (delta.delta !== true) throw new IntentError('That file is not a delta bundle', 'INVALID_INPUT');
  if (delta.sequence <= current.sequence) throw new IntentError(`Refusing intel bundle sequence ${delta.sequence}; installed sequence is ${current.sequence}`, 'INVALID_INPUT');
  const byId = new Map(current.advisories.map(a => [a.id, a]));
  for (const a of delta.advisories) {
    if (a.withdrawn === true) byId.delete(a.id);
    else byId.set(a.id, a);
  }
  const eolKey = e => `${e.product}\0${e.cycle}`;
  const eol = new Map(current.eol.map(e => [eolKey(e), e]));
  for (const row of delta.eol) eol.set(eolKey(row), row);
  return {
    schema: BUNDLE_SCHEMA,
    generatedAt: delta.generatedAt,
    sequence: delta.sequence,
    delta: false,
    sources: delta.sources,
    advisories: [...byId.values()],
    eol: [...eol.values()],
    compromisedActions: delta.compromisedActions ?? current.compromisedActions ?? [],
    popularNames: delta.popularNames ?? current.popularNames ?? [],
    bulletins: delta.bulletins ?? current.bulletins ?? []
  };
}

function readPart(dir, name, key) {
  if (!/^part-\d{6}\.json$/.test(name)) throw new IntentError('Intel bundle part name is not safe', 'INVALID_INPUT');
  const file = path.join(dir, name);
  const raw = fs.readFileSync(file);
  if (raw.length > MAX_BUNDLE_BYTES) throw new IntentError('Intel bundle exceeds the 5 MB size budget', 'TOO_LARGE');
  let doc, sig;
  try { doc = JSON.parse(raw.toString('utf8')); sig = JSON.parse(fs.readFileSync(`${file}.sig.json`, 'utf8')); }
  catch { throw new IntentError('Intel bundle part is not JSON', 'INVALID_INPUT'); }
  verifySignature(doc, sig, key);
  assertBundleShape(doc);
  if (freshness(doc).future) throw new IntentError('Intel bundle generatedAt is in the future', 'INVALID_INPUT');
  return doc;
}

export function loadInstalled(workspace) {
  const p = intelPaths(workspace);
  if (!fs.existsSync(p.index)) return null;
  let index;
  try { index = JSON.parse(fs.readFileSync(p.index, 'utf8')); } catch { throw new IntentError('Intel bundle index is not JSON', 'INVALID_INPUT'); }
  if (!index || !Array.isArray(index.parts) || !index.parts.length) throw new IntentError('Intel bundle index is invalid', 'INVALID_INPUT');
  if (!fs.existsSync(p.key)) throw new IntentError('Intel bundle has no trusted public key', 'INVALID_KEY');
  const key = fs.readFileSync(p.key, 'utf8');
  let bundle = null;
  for (const name of index.parts) {
    const doc = readPart(p.dir, name, key);
    if (doc.delta === true) bundle = applyDelta(bundle, doc);
    else if (bundle && doc.sequence <= bundle.sequence) throw new IntentError(`Refusing intel bundle sequence ${doc.sequence}; installed sequence is ${bundle.sequence}`, 'INVALID_INPUT');
    else bundle = doc;
  }
  return {bundle, paths: p};
}

export function storeBundle(workspace, doc, sig, trustedPem) {
  const body = canonical(doc);
  if (Buffer.byteLength(body) > MAX_BUNDLE_BYTES) throw new IntentError('Intel bundle exceeds the 5 MB size budget', 'TOO_LARGE');
  verifySignature(doc, sig, trustedPem);
  assertBundleShape(doc);
  if (freshness(doc).future) throw new IntentError('Intel bundle generatedAt is in the future', 'INVALID_INPUT');
  const p = intelPaths(workspace);
  fs.mkdirSync(p.dir, {recursive: true});
  if (fs.existsSync(p.key)) {
    const prev = pemNorm(fs.readFileSync(p.key, 'utf8'));
    if (prev !== pemNorm(trustedPem)) throw new IntentError('Trusted intel key does not match the key already installed', 'SIGNATURE_INVALID');
  }
  const current = fs.existsSync(p.index) ? loadInstalled(workspace) : null;
  if (current && doc.sequence <= current.bundle.sequence) throw new IntentError(`Refusing intel bundle sequence ${doc.sequence}; installed sequence is ${current.bundle.sequence}`, 'INVALID_INPUT');
  if (doc.delta === true && !current) throw new IntentError('A delta bundle needs an installed bundle first', 'INVALID_INPUT');
  const name = `part-${String(doc.sequence).padStart(6, '0')}.json`;
  const prior = current && doc.delta === true ? JSON.parse(fs.readFileSync(p.index, 'utf8')).parts : [];
  writeJsonAtomic(path.join(p.dir, name), doc);
  writeJsonAtomic(path.join(p.dir, `${name}.sig.json`), sig);
  writeTextAtomic(p.key, pemNorm(trustedPem) + '\n');
  writeJsonAtomic(p.index, {parts: [...prior, name]});
  return loadInstalled(workspace);
}

export function bundleStatus(workspace, nowMs = clockMs()) {
  const installed = loadInstalled(workspace);
  if (!installed) return {installed: false, evaluated: false, message: 'No intel bundle. This is not a clean result. Run intel-sync.'};
  const fresh = freshness(installed.bundle, nowMs);
  return {
    installed: true,
    evaluated: true,
    ...fresh,
    sources: installed.bundle.sources,
    advisoryCount: installed.bundle.advisories.length,
    message: fresh.stale ? `Intel bundle is ${fresh.ageDays} days old. Results are stale.` : fresh.future ? 'Intel bundle generatedAt is in the future.' : 'Intel bundle signature verified.'
  };
}
