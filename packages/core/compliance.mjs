// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Informational packs. None of these is a certification.
import {sha256} from './common.mjs';

export const AMBIGUOUS = /\b(fast|user-friendly|user friendly|seamless|intuitive|robust|several|asap|tbd|etc)\b/i;

export const PACKS = [
  {id: '29148', title: 'ISO/IEC/IEEE 29148 requirement quality', claim: 'informational word list, not a conformance certificate'},
  {id: 'soc2-change', title: 'SOC 2 change-management evidence map', claim: 'informational, not an attestation'},
  {id: '27001-a', title: 'ISO 27001 Annex A map', claim: 'informational, not a certification'},
  {id: '62304', title: 'IEC 62304 trace pointer', claim: 'informational, not a certification'},
  {id: 'gdpr-record', title: 'GDPR record-keeping pointer', claim: 'informational, not legal advice'}
];

export function ambiguousHits(requirements) {
  const rows = [];
  for (const r of requirements) {
    const text = [r.title, r.behavior, ...(r.constraints ?? []), ...(r.acceptance ?? [])].join('\n');
    const words = [...new Set((text.match(new RegExp(AMBIGUOUS, 'gi')) ?? []).map(w => w.toLowerCase()))];
    if (words.length) rows.push({id: r.id, words});
  }
  return {pack: '29148', certified: false, rows};
}

function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (~c) >>> 0;
}

export function zipStored(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name);
    const data = Buffer.from(f.data);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    parts.push(local, name, data);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(data.length, 20);
    cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(name.length, 28);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, name);
    offset += local.length + name.length + data.length;
  }
  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  const zip = Buffer.concat([...parts, centralBuf, end]);
  return {zip, sha256: sha256(zip), certified: false};
}
