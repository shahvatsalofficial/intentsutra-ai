// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Minimal DER encoder and decoder for the certificate, CMS and RFC 3161 paths. No runtime dependencies.
import {IntentError} from './errors.mjs';

const bad = m => new IntentError(m, 'INVALID_INPUT');

export function derLen(n) {
  if (n < 0x80) return Buffer.from([n]);
  const b = [];
  let x = n;
  while (x > 0) { b.push(x & 0xff); x = Math.floor(x / 256); }
  b.reverse();
  return Buffer.from([0x80 | b.length, ...b]);
}

export function tlv(tag, content) {
  const c = Buffer.isBuffer(content) ? content : Buffer.from(content);
  return Buffer.concat([Buffer.from([tag]), derLen(c.length), c]);
}

export function oidBytes(oid) {
  const parts = String(oid).split('.').map(n => Number(n));
  if (parts.length < 2 || parts.some(n => !Number.isInteger(n) || n < 0)) throw bad(`Bad OID ${oid}`);
  const out = [parts[0] * 40 + parts[1]];
  for (let i = 2; i < parts.length; i++) {
    let n = parts[i];
    const chunk = [n & 0x7f];
    n = Math.floor(n / 128);
    while (n > 0) { chunk.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); }
    while (chunk.length) out.push(chunk.pop());
  }
  return Buffer.from(out);
}

export const derOid = oid => tlv(0x06, oidBytes(oid));
export const derNull = () => Buffer.from([0x05, 0x00]);
export function derInt(n) {
  let x = typeof n === 'bigint' ? n : BigInt(n);
  if (x < 0n) throw bad('DER integer must be non-negative');
  const bytes = [];
  if (x === 0n) bytes.push(0);
  while (x > 0n) { bytes.push(Number(x & 0xffn)); x >>= 8n; }
  bytes.reverse();
  if (bytes[0] & 0x80) bytes.unshift(0);
  return tlv(0x02, Buffer.from(bytes));
}
export const derOctet = b => tlv(0x04, b);
export const derBit = b => tlv(0x03, Buffer.concat([Buffer.from([0x00]), b]));
export const derUtf8 = s => tlv(0x0c, Buffer.from(String(s), 'utf8'));
export const derPrintable = s => tlv(0x13, Buffer.from(String(s), 'ascii'));
export const derIa5 = s => tlv(0x16, Buffer.from(String(s), 'ascii'));
export const seq = parts => tlv(0x30, Buffer.concat(parts));
export const setOf = parts => tlv(0x31, Buffer.concat([...parts].sort(Buffer.compare)));

export function utcTime(date) {
  const p = n => String(n).padStart(2, '0');
  const s = `${p(date.getUTCFullYear() % 100)}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}${p(date.getUTCHours())}${p(date.getUTCMinutes())}${p(date.getUTCSeconds())}Z`;
  return tlv(0x17, s);
}

export function genTime(date) {
  const p = n => String(n).padStart(2, '0');
  const s = `${date.getUTCFullYear()}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}${p(date.getUTCHours())}${p(date.getUTCMinutes())}${p(date.getUTCSeconds())}Z`;
  return tlv(0x18, s);
}

export function readDer(buf, offset = 0) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  if (offset < 0 || offset >= b.length) throw bad('DER truncated');
  const tag = b[offset];
  let i = offset + 1;
  if (i >= b.length) throw bad('DER truncated');
  let len = b[i++];
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n === 0 || n > 4 || i + n > b.length) throw bad('DER length');
    len = 0;
    for (let k = 0; k < n; k++) len = len * 256 + b[i++];
  }
  const end = i + len;
  if (end > b.length) throw bad('DER truncated');
  const value = b.subarray(i, end);
  const constructed = (tag & 0x20) === 0x20;
  const children = [];
  if (constructed) {
    let p = 0;
    while (p < value.length) {
      const child = readDer(value, p);
      children.push(child);
      p = child.end;
    }
    if (p !== value.length) throw bad('DER leftover');
  }
  return {tag, constructed, value, children, end, raw: b.subarray(offset, end)};
}

export function readBigInt(buf) {
  let n = 0n;
  for (const byte of buf) n = (n << 8n) | BigInt(byte);
  return n;
}

export function pemEncode(label, der) {
  const body = Buffer.from(der).toString('base64').match(/.{1,64}/g)?.join('\n') ?? '';
  return `-----BEGIN ${label}-----\n${body}\n-----END ${label}-----\n`;
}

export function pemDecode(pem) {
  const m = String(pem).match(/-----BEGIN [^-]+-----([A-Za-z0-9+/=\s]+)-----END [^-]+-----/);
  if (!m) throw bad('Not a PEM block');
  return Buffer.from(m[1].replace(/\s/g, ''), 'base64');
}
