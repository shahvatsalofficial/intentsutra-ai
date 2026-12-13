// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Keyless signing: an ephemeral P-256 key, a short-lived certificate, and a transparency-log signature.
// Fulcio and Rekor are contacted only when signKeyless is called. CI uses a local server that speaks the same JSON.
import crypto from 'node:crypto';
import {pemEncode} from './der.mjs';
import {certSan, issueCert, verifyChain} from './x509.mjs';
import {IntentError} from './errors.mjs';

// Fetched 2026-12-13 from https://rekor.sigstore.dev/api/v1/log/publicKey
export const REKOR_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE2G2Y+2tabdTV5BcGiBIx0a9fAFwr
kBbmLSGtks4L3qX6yYY0zufBnhC8Ur/iy55GhWP/9A/bY2LhC30M9+RYtw==
-----END PUBLIC KEY-----
`;

export const FULCIO_URL = 'https://fulcio.sigstore.dev';
export const REKOR_URL = 'https://rekor.sigstore.dev';
export const BUNDLE_TYPE = 'application/vnd.intentsutra.sigstore-bundle+json;version=1';

const bad = m => new IntentError(m, 'SIGNATURE_INVALID');

export function ephemeralKey() {
  return crypto.generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
}

export function identityFromToken(token) {
  const parts = String(token ?? '').split('.');
  if (parts.length < 2) return '';
  try {
    const json = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return typeof json.email === 'string' ? json.email : (typeof json.sub === 'string' ? json.sub : '');
  } catch { return ''; }
}

function sanFor(identity) {
  if (identity.includes('@') && !identity.includes('://')) return {email: identity};
  return {uri: identity};
}

export function issueBundle({payload, identity, issuerKey, issuerCert, logPrivateKey, now = new Date()}) {
  if (!Buffer.isBuffer(payload) || !payload.length) throw new IntentError('Nothing to sign', 'INVALID_INPUT');
  if (!identity) throw new IntentError('Keyless signing needs a certificate identity', 'MISSING_ARG');
  const keys = ephemeralKey();
  const spki = keys.publicKey.export({type: 'spki', format: 'der'});
  const pop = crypto.sign('sha256', spki, keys.privateKey);
  const cert = issueCert({
    subjectCN: 'intentsutra-keyless',
    publicKey: keys.publicKey,
    issuerKey,
    issuerNameDer: issuerCert.subjectDer,
    notBefore: new Date(now.getTime() - 60_000),
    notAfter: new Date(now.getTime() + 10 * 60_000),
    ...sanFor(identity)
  });
  const signature = crypto.sign('sha256', payload, keys.privateKey);
  const bodyObj = {hash: crypto.createHash('sha256').update(payload).digest('hex'), signature: signature.toString('base64'), cert: cert.pem};
  const body = Buffer.from(JSON.stringify(bodyObj));
  const logSignature = crypto.sign('sha256', body, logPrivateKey);
  const bundle = {
    mediaType: BUNDLE_TYPE,
    payloadHash: bodyObj.hash,
    messageSignature: signature.toString('base64'),
    certificate: cert.pem,
    certificateChain: [issuerCert.pem],
    rekor: {body: body.toString('base64'), integratedTime: now.toISOString(), logSignature: logSignature.toString('base64')}
  };
  return {bundle, pop: pop.toString('base64'), spki: spki.toString('base64'), identity};
}

export function verifyBundle(payload, bundle, {trustRootPem, logPublicKeyPem, identity, now = new Date()} = {}) {
  if (!bundle || bundle.mediaType !== BUNDLE_TYPE) throw bad('Not an IntentSutra keyless bundle');
  if (!Buffer.isBuffer(payload)) throw new IntentError('Nothing to verify', 'INVALID_INPUT');
  const hash = crypto.createHash('sha256').update(payload).digest('hex');
  if (hash !== bundle.payloadHash) throw bad('Bundle hash does not match this payload');
  const root = trustRootPem ?? bundle.certificateChain?.[0];
  if (!root) throw bad('No trust root for the keyless certificate');
  const chain = verifyChain(bundle.certificate, bundle.certificateChain ?? [], root, now);
  const san = certSan(chain.leaf);
  const got = san.email || san.uri;
  if (identity && got !== identity) throw bad(`Certificate identity is ${got || 'missing'}, expected ${identity}`);
  const sigOk = crypto.verify('sha256', payload, chain.leaf.publicKey, Buffer.from(bundle.messageSignature, 'base64'));
  if (!sigOk) throw bad('Keyless signature does not match this payload');
  const body = Buffer.from(bundle.rekor?.body ?? '', 'base64');
  let logged;
  try { logged = JSON.parse(body.toString('utf8')); } catch { throw bad('Transparency log body is not JSON'); }
  if (logged.hash !== hash || logged.signature !== bundle.messageSignature) throw bad('Transparency log body does not match the signature');
  const logKey = logPublicKeyPem ? crypto.createPublicKey(logPublicKeyPem) : null;
  if (!logKey) throw bad('No transparency log public key');
  const logOk = crypto.verify('sha256', body, logKey, Buffer.from(bundle.rekor.logSignature, 'base64'));
  if (!logOk) throw bad('Transparency log signature does not verify');
  return {ok: true, identity: got, integratedTime: bundle.rekor.integratedTime, payloadHash: hash};
}

export function fulcioBody({oidcToken, spki, pop}) {
  return {
    credentials: {oidcIdentityToken: oidcToken},
    publicKeyRequest: {publicKey: {algorithm: 'ECDSA', content: spki.toString('base64')}, proofOfPossession: pop.toString('base64')}
  };
}

export function rekorBody({payloadHash, signature, certPem}) {
  return {
    apiVersion: '0.0.1',
    kind: 'hashedrekord',
    spec: {
      data: {hash: {algorithm: 'sha256', value: payloadHash}},
      signature: {content: signature.toString('base64'), publicKey: {content: Buffer.from(certPem).toString('base64')}}
    }
  };
}

export async function signKeyless(payload, {oidcToken, identity, fulcioUrl = FULCIO_URL, rekorUrl = REKOR_URL, fetchImpl = globalThis.fetch, logPublicKeyPem = REKOR_PUBLIC_KEY_PEM} = {}) {
  if (!oidcToken) throw new IntentError('Keyless signing needs --oidc-token or SIGSTORE_ID_TOKEN. Nothing was sent', 'MISSING_ARG');
  const who = identity || identityFromToken(oidcToken);
  if (!who) throw new IntentError('Could not read an email or sub from the OIDC token. Pass --certificate-identity', 'MISSING_ARG');
  const keys = ephemeralKey();
  const spki = keys.publicKey.export({type: 'spki', format: 'der'});
  const pop = crypto.sign('sha256', spki, keys.privateKey);
  const post = async (url, json) => {
    let res;
    try { res = await fetchImpl(url, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(json)}); }
    catch (e) { throw new IntentError(`Keyless server could not be reached (${e.message})`, 'INVALID_INPUT'); }
    if (!res.ok) throw new IntentError(`Keyless server returned HTTP ${res.status}`, 'INVALID_INPUT');
    return res.json();
  };
  const issued = await post(new URL('/api/v2/signingCert', fulcioUrl), fulcioBody({oidcToken, spki, pop}));
  if (typeof issued.certificate !== 'string' || !Array.isArray(issued.certificateChain) || !issued.certificateChain.length) {
    throw new IntentError('Fulcio response did not include a certificate chain', 'INVALID_INPUT');
  }
  const signature = crypto.sign('sha256', payload, keys.privateKey);
  const hash = crypto.createHash('sha256').update(payload).digest('hex');
  const logged = await post(new URL('/api/v1/log/entries', rekorUrl), rekorBody({payloadHash: hash, signature, certPem: issued.certificate}));
  if (typeof logged.body !== 'string' || typeof logged.logSignature !== 'string') {
    throw new IntentError('Rekor response did not include a verifiable log signature', 'INVALID_INPUT');
  }
  const bundle = {
    mediaType: BUNDLE_TYPE,
    payloadHash: hash,
    messageSignature: signature.toString('base64'),
    certificate: issued.certificate,
    certificateChain: issued.certificateChain,
    rekor: {body: logged.body, integratedTime: logged.integratedTime, logSignature: logged.logSignature}
  };
  verifyBundle(payload, bundle, {trustRootPem: issued.certificateChain[0], logPublicKeyPem, identity: who});
  return bundle;
}

export function bundlePem(label, der) { return pemEncode(label, der); }
