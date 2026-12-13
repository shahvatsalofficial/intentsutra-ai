// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// RFC 3161 TimeStampReq / TimeStampResp for an audit payload.
// The local issuer and the verifier share one CMS SignedData profile (ECDSA P-256, SHA-256).
// A public TSA is contacted only when a URL is passed.
import crypto from 'node:crypto';
import {derInt, derNull, derOctet, derOid, genTime, pemEncode, readBigInt, readDer, seq, setOf, tlv, utcTime} from './der.mjs';
import {distinguishedName, issueCert} from './x509.mjs';
import {IntentError} from './errors.mjs';

const SHA256 = '2.16.840.1.101.3.4.2.1';
const SIGNED_DATA = '1.2.840.113549.1.7.2';
const TST_INFO = '1.2.840.113549.1.9.16.1.4';
const POLICY = '1.2.3.4.1';
const ATTR_TYPE = '1.2.840.113549.1.9.3';
const ATTR_DIGEST = '1.2.840.113549.1.9.4';
const ATTR_TIME = '1.2.840.113549.1.9.5';
const ECDSA_SHA256 = seq([derOid('1.2.840.10045.4.3.2')]);
const SHA256_AI = seq([derOid(SHA256), derNull()]);

const bad = m => new IntentError(m, 'SIGNATURE_INVALID');

export function encodeTimeStampReq(digest, {nonce, certReq = true} = {}) {
  if (!Buffer.isBuffer(digest) || digest.length !== 32) throw new IntentError('Timestamp digest must be 32 bytes', 'INVALID_INPUT');
  const imprint = seq([SHA256_AI, derOctet(digest)]);
  const parts = [derInt(1), imprint];
  if (nonce !== undefined) parts.push(derInt(nonce));
  parts.push(tlv(0x01, Buffer.from([certReq ? 0xff : 0x00])));
  return seq(parts);
}

function attribute(oid, value) {
  return seq([derOid(oid), tlv(0x31, value)]);
}

function signedAttrs(contentTypeOid, messageDigest, when) {
  return setOf([
    attribute(ATTR_TYPE, derOid(contentTypeOid)),
    attribute(ATTR_DIGEST, derOctet(messageDigest)),
    attribute(ATTR_TIME, utcTime(when))
  ]);
}

export function issueTimeStamp({digest, when = new Date(), serial = crypto.randomBytes(8)}) {
  if (!Buffer.isBuffer(digest) || digest.length !== 32) throw new IntentError('Timestamp digest must be 32 bytes', 'INVALID_INPUT');
  const caKeys = crypto.generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  const leafKeys = crypto.generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  const notBefore = new Date(when.getTime() - 60_000);
  const notAfter = new Date(when.getTime() + 365 * 24 * 3600 * 1000);
  const ca = issueCert({
    subjectCN: 'IntentSutra TSA', publicKey: caKeys.publicKey, issuerKey: caKeys.privateKey,
    isCA: true, notBefore, notAfter
  });
  const leaf = issueCert({
    subjectCN: 'IntentSutra TSA signer', publicKey: leafKeys.publicKey, issuerKey: caKeys.privateKey,
    issuerNameDer: ca.subjectDer, notBefore, notAfter
  });
  const tstInfo = seq([
    derInt(1),
    derOid(POLICY),
    seq([SHA256_AI, derOctet(digest)]),
    derInt(readBigInt(serial[0] & 0x80 ? Buffer.concat([Buffer.from([0x00]), serial]) : serial) || 1n),
    genTime(when)
  ]);
  const attrs = signedAttrs(TST_INFO, crypto.createHash('sha256').update(tstInfo).digest(), when);
  const signature = crypto.sign('sha256', attrs, leafKeys.privateKey);
  const sid = seq([distinguishedName('IntentSutra TSA'), tlv(0x02, leaf.serial)]);
  const signerInfo = seq([
    derInt(1),
    sid,
    SHA256_AI,
    Buffer.concat([Buffer.from([0xa0]), attrs.subarray(1)]),
    ECDSA_SHA256,
    derOctet(signature)
  ]);
  const signedData = seq([
    derInt(3),
    tlv(0x31, SHA256_AI),
    seq([derOid(TST_INFO), tlv(0xa0, derOctet(tstInfo))]),
    tlv(0xa0, Buffer.concat([leaf.der, ca.der])),
    tlv(0x31, signerInfo)
  ]);
  const token = seq([derOid(SIGNED_DATA), tlv(0xa0, signedData)]);
  const resp = seq([seq([derInt(0)]), token]);
  return {der: resp, pem: pemEncode('TIMESTAMP-RESPONSE', resp), caPem: ca.pem, leafPem: leaf.pem, genTime: when.toISOString()};
}

function findTag(node, tag) {
  return node.children?.find(c => c.tag === tag);
}

function parseTst(tst) {
  const imprint = tst.children.find(c => c.tag === 0x30);
  const hashed = imprint?.children?.find(c => c.tag === 0x04);
  const time = tst.children.find(c => c.tag === 0x18);
  if (!hashed || hashed.value.length !== 32 || !time) throw bad('Time-stamp token is missing the message imprint or genTime');
  return {digest: Buffer.from(hashed.value), genTime: time.value.toString('ascii')};
}

export function verifyTimeStamp(token, digest, {now = new Date()} = {}) {
  if (!Buffer.isBuffer(digest) || digest.length !== 32) throw new IntentError('Timestamp digest must be 32 bytes', 'INVALID_INPUT');
  const resp = readDer(token);
  const status = resp.children?.[0];
  const statusCode = status?.children?.[0];
  if (!statusCode || readBigInt(statusCode.value) !== 0n) throw bad('Time-stamp response status is not granted');
  const info = resp.children[1];
  const signed = findTag(info, 0xa0)?.children?.[0];
  if (!signed) throw bad('Time-stamp token is missing SignedData');
  const encap = signed.children.find(c => c.tag === 0x30 && c.children?.[0]?.tag === 0x06);
  const content = findTag(encap, 0xa0)?.children?.find(c => c.tag === 0x04);
  if (!content) throw bad('Time-stamp token is missing TSTInfo');
  const tst = readDer(content.value);
  const parsed = parseTst(tst);
  if (!parsed.digest.equals(digest)) throw bad('Time-stamp imprint does not match this payload');
  const certWrap = signed.children.find(c => c.tag === 0xa0);
  const certs = (certWrap?.children ?? []).filter(c => c.tag === 0x30).map(c => c.raw);
  if (!certs.length) throw bad('Time-stamp token has no certificate');
  const signerWrap = signed.children.filter(c => c.tag === 0x31).pop();
  const signer = signerWrap?.children?.[0];
  if (!signer) throw bad('Time-stamp token has no signer');
  const attrs = signer.children.find(c => c.tag === 0xa0);
  const sig = signer.children.find(c => c.tag === 0x04);
  if (!attrs || !sig) throw bad('Time-stamp signer is missing signed attributes');
  const setBytes = Buffer.concat([Buffer.from([0x31]), attrs.raw.subarray(1)]);
  const leafPem = pemEncode('CERTIFICATE', certs[0]);
  const leaf = new crypto.X509Certificate(leafPem);
  const ok = crypto.verify('sha256', setBytes, leaf.publicKey, sig.value);
  if (!ok) throw bad('Time-stamp signature does not verify');
  if (certs[1]) {
    const ca = new crypto.X509Certificate(pemEncode('CERTIFICATE', certs[1]));
    if (!leaf.verify(ca.publicKey)) throw bad('Time-stamp certificate was not issued by the token CA');
  }
  const at = Date.parse(parsed.genTime.replace(/(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z/, '$1-$2-$3T$4:$5:$6Z'));
  if (Number.isNaN(at)) throw bad('Time-stamp genTime is not a GeneralizedTime');
  if (at > now.getTime() + 5 * 60 * 1000) throw bad('Time-stamp genTime is in the future');
  return {ok: true, genTime: new Date(at).toISOString(), imprint: parsed.digest.toString('hex')};
}

export async function requestTimestamp(url, digest, fetchImpl = globalThis.fetch) {
  const body = encodeTimeStampReq(digest);
  let res;
  try {
    res = await fetchImpl(url, {method: 'POST', headers: {'content-type': 'application/timestamp-query'}, body});
  } catch (e) {
    throw new IntentError(`Time-stamp server could not be reached (${e.message})`, 'INVALID_INPUT');
  }
  if (!res.ok) throw new IntentError(`Time-stamp server returned HTTP ${res.status}`, 'INVALID_INPUT');
  const buf = Buffer.from(await res.arrayBuffer());
  verifyTimeStamp(buf, digest);
  return buf;
}
