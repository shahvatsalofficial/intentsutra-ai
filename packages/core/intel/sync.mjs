// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// The only intel command that downloads. Every URL is printed before the request.
import {IntentError} from '../errors.mjs';
import {MAX_BUNDLE_BYTES, freshness, storeBundle} from './bundle.mjs';

function sigUrlOf(url) {
  return url.endsWith('.json') ? url.replace(/\.json$/, '.sig.json') : `${url}.sig.json`;
}

async function get(fetchImpl, url, log) {
  log(`intel sync GET ${url}`);
  let res;
  try { res = await fetchImpl(url, {redirect: 'manual'}); }
  catch (err) { throw new IntentError(`intel-sync could not reach ${url} (${err.message})`, 'INVALID_INPUT'); }
  if (res.status >= 300 && res.status < 400) throw new IntentError(`intel-sync refused a redirect from ${url}`, 'INVALID_INPUT');
  if (!res.ok) throw new IntentError(`intel-sync ${url} returned HTTP ${res.status}`, 'INVALID_INPUT');
  const text = await res.text();
  if (Buffer.byteLength(text) > MAX_BUNDLE_BYTES) throw new IntentError('Intel bundle exceeds the 5 MB size budget', 'TOO_LARGE');
  try { return JSON.parse(text); }
  catch { throw new IntentError(`intel-sync ${url} was not JSON`, 'INVALID_INPUT'); }
}

export async function syncIntel(workspace, {url, keyPem, fetchImpl = globalThis.fetch, log = console.error} = {}) {
  if (typeof url !== 'string' || !/^https:\/\//.test(url)) throw new IntentError('intel-sync --url must be an https URL', 'INVALID_INPUT');
  if (typeof keyPem !== 'string' || !keyPem.includes('PUBLIC KEY')) throw new IntentError('intel-sync --key must be an Ed25519 public key', 'INVALID_KEY');
  const sigUrl = sigUrlOf(url);
  const doc = await get(fetchImpl, url, log);
  const sig = await get(fetchImpl, sigUrl, log);
  const installed = storeBundle(workspace, doc, sig, keyPem);
  const fresh = freshness(installed.bundle);
  return {urls: [url, sigUrl], sequence: installed.bundle.sequence, generatedAt: installed.bundle.generatedAt, stale: fresh.stale, future: fresh.future};
}
