// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Issues and checks short-lived ECDSA P-256 certificates. Node verifies the signature.
import crypto from 'node:crypto';
import {derBit, derIa5, derOid, derPrintable, pemEncode, readDer, seq, tlv, utcTime} from './der.mjs';
import {IntentError} from './errors.mjs';

const ECDSA_SHA256 = seq([derOid('1.2.840.10045.4.3.2')]);
const CN = '2.5.4.3';

export function distinguishedName(cn) {
  const atv = seq([derOid(CN), derPrintable(cn)]);
  return seq([tlv(0x31, atv)]);
}

function extension(oid, valueDer, critical = false) {
  const parts = [derOid(oid)];
  if (critical) parts.push(tlv(0x01, Buffer.from([0xff])));
  parts.push(tlv(0x04, valueDer));
  return seq(parts);
}

function basicConstraints(ca) {
  const body = ca ? seq([tlv(0x01, Buffer.from([0xff]))]) : seq([]);
  return extension('2.5.29.19', body, true);
}

function subjectAltName({email, uri}) {
  const names = [];
  if (email) names.push(tlv(0x81, Buffer.from(email, 'ascii')));
  if (uri) names.push(tlv(0x86, Buffer.from(uri, 'ascii')));
  if (!names.length) return null;
  return extension('2.5.29.17', seq(names), false);
}

export function issueCert({
  subjectCN, publicKey, issuerKey, issuerNameDer, isCA = false, serial, notBefore, notAfter, email, uri
}) {
  const subject = distinguishedName(subjectCN);
  const issuer = issuerNameDer ?? subject;
  const pub = publicKey?.type === 'public' ? publicKey : crypto.createPublicKey(publicKey);
  const spki = pub.export({type: 'spki', format: 'der'});
  const serialBuf = Buffer.isBuffer(serial) ? serial : crypto.randomBytes(8);
  if (serialBuf[0] & 0x80) serialBuf[0] &= 0x7f;
  if (serialBuf[0] === 0) serialBuf[0] = 1;
  const exts = [basicConstraints(isCA)];
  const san = subjectAltName({email, uri});
  if (san) exts.push(san);
  const tbs = seq([
    tlv(0xa0, tlv(0x02, Buffer.from([0x02]))),
    tlv(0x02, serialBuf),
    ECDSA_SHA256,
    issuer,
    seq([utcTime(notBefore), utcTime(notAfter)]),
    subject,
    spki,
    tlv(0xa3, seq(exts))
  ]);
  const signature = crypto.sign('sha256', tbs, issuerKey);
  const der = seq([tbs, ECDSA_SHA256, derBit(signature)]);
  const pem = pemEncode('CERTIFICATE', der);
  const parsed = new crypto.X509Certificate(pem);
  const issuerPub = crypto.createPublicKey(issuerKey);
  if (!parsed.verify(issuerPub)) throw new IntentError('Issued certificate did not verify', 'INVALID_KEY');
  return {der, pem, serial: serialBuf, subjectDer: subject, publicKey: parsed.publicKey, parsed};
}

export function certSan(cert) {
  const text = cert.subjectAltName || '';
  const email = /email:([^,\n]+)/i.exec(text)?.[1]?.trim() ?? '';
  const uri = /URI:([^,\n]+)/i.exec(text)?.[1]?.trim() ?? '';
  return {email, uri, text};
}

export function verifyChain(leafPem, chainPems, trustRootPem, now = new Date()) {
  const certs = [leafPem, ...chainPems].map(p => new crypto.X509Certificate(p));
  const root = new crypto.X509Certificate(trustRootPem);
  const time = now.getTime();
  for (const c of certs) {
    if (time < Date.parse(c.validFrom) || time > Date.parse(c.validTo)) {
      throw new IntentError('Certificate is outside its validity window', 'SIGNATURE_INVALID');
    }
  }
  let current = certs[0];
  const rest = certs.slice(1);
  const anchors = [...rest, root];
  const seen = new Set();
  while (!current.raw.equals?.(root.raw) && current.fingerprint !== root.fingerprint) {
    if (seen.has(current.fingerprint)) throw new IntentError('Certificate chain loops', 'SIGNATURE_INVALID');
    seen.add(current.fingerprint);
    const issuer = anchors.find(a => current.checkIssued(a) && current.verify(a.publicKey));
    if (!issuer) throw new IntentError('Certificate chain does not reach the trust root', 'SIGNATURE_INVALID');
    if (issuer.fingerprint === root.fingerprint) return {leaf: certs[0], root};
    current = issuer;
  }
  return {leaf: certs[0], root};
}

export function publicKeyFromCertPem(pem) {
  return new crypto.X509Certificate(pem).publicKey;
}

export function readName(der) {
  const top = readDer(der);
  return top.children?.[0] ? top : top;
}
