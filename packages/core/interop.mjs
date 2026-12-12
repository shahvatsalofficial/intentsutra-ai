// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Offline import/export for Doorstop YAML, StrictDoc SDoc, OpenFastTrace tags, ReqIF and a Markdown matrix.
// This is a documented subset, not a full implementation of those specifications.
import fs from 'node:fs';
import path from 'node:path';
import {IntentError} from './errors.mjs';
import {mdCell} from './common.mjs';

export const IMPORT_FORMATS = ['doorstop', 'strictdoc', 'oft', 'reqif'];
export const EXPORT_FORMATS = ['reqif', 'markdown'];

const xml = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unxml = s => s.replace(/&quot;/g, '"').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');

export function toIntentId(raw) {
  let s = String(raw ?? '').trim().toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!s) throw new IntentError('Imported item has no id', 'INVALID_ID');
  if (!s.startsWith('REQ-')) s = `REQ-${s}`;
  if (s.length > 44) s = s.slice(0, 44).replace(/-$/, '');
  if (!/^REQ-[A-Z0-9-]{3,40}$/.test(s)) throw new IntentError(`Cannot map "${raw}" to a REQ- id`, 'INVALID_ID');
  return s;
}

export function detectFormat(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.sdoc') return 'strictdoc';
  if (ext === '.oft' || ext === '.tags') return 'oft';
  if (ext === '.reqif' || ext === '.xml') return 'reqif';
  if (ext === '.yml' || ext === '.yaml') return 'doorstop';
  throw new IntentError(`Cannot tell the format of ${path.basename(file)}. Pass --format doorstop|strictdoc|oft|reqif`, 'INVALID_INPUT');
}

function yamlSubset(text) {
  const obj = {};
  let key = null, mode = null, buf = [];
  const flush = () => {
    if (!key) return;
    if (mode === 'block') obj[key] = buf.join('\n').replace(/\s+$/, '');
    else if (mode === 'list') obj[key] = buf;
    key = null; mode = null; buf = [];
  };
  for (const line of String(text).replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (/^\s*#/.test(line)) continue;
    if (mode === 'block') {
      if (line.trim() === '') { buf.push(''); continue; }
      const pad = line.match(/^ */)[0].length;
      if (pad >= 1) { buf.push(line.slice(pad)); continue; }
      flush();
    }
    if (mode === 'list' && /^\s*-\s+/.test(line)) {
      buf.push(line.replace(/^\s*-\s+/, '').replace(/:\s*$/, '').trim());
      continue;
    }
    if (mode === 'list' && line.trim() === '') continue;
    if (mode) flush();
    const m = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const v = m[2].trim();
    if (v === '|' || v === '|-' || v === '>') { key = m[1]; mode = 'block'; buf = []; continue; }
    if (v === '') { key = m[1]; mode = 'list'; buf = []; continue; }
    obj[m[1]] = v.replace(/^["']|["']$/g, '');
  }
  flush();
  return obj;
}

function item(id, title, behavior, format, original, extra = '') {
  const t = String(title || '').trim();
  const b = String(behavior || '').trim();
  const safeTitle = t.length >= 3 ? t.slice(0, 200) : `${original} requirement`.slice(0, 200);
  if (!b) throw new IntentError(`${format} item ${original} has no statement`, 'INVALID_INPUT');
  return {
    id: toIntentId(id),
    title: safeTitle,
    actor: '',
    trigger: '',
    behavior: b.slice(0, 4000),
    constraints: [],
    acceptance: [],
    sourceNote: `interop:${format}:${original}${extra ? ' ' + extra : ''}`.slice(0, 1000)
  };
}

export function parseDoorstop(text, filename = 'REQ.yml') {
  const y = yamlSubset(text);
  const original = path.basename(filename, path.extname(filename));
  const links = Array.isArray(y.links) ? y.links.filter(x => typeof x === 'string' && x) : [];
  const header = typeof y.header === 'string' && y.header ? y.header : (typeof y.title === 'string' ? y.title : '');
  const body = typeof y.text === 'string' ? y.text : '';
  return [item(original, header, body, 'doorstop', original, links.length ? `links:${links.join(',')}` : '')];
}

export function parseStrictDoc(text) {
  const chunks = String(text).split(/\n(?=\[REQUIREMENT\][ \t]*(?:\n|$))/);
  const out = [];
  for (const chunk of chunks) {
    if (!/(?:^|\n)\[REQUIREMENT\][ \t]*(?:\n|$)/.test(chunk)) continue;
    const uid = /(?:^|\n)UID:\s*(.+)/.exec(chunk)?.[1]?.trim();
    const title = /(?:^|\n)TITLE:\s*(.+)/.exec(chunk)?.[1]?.trim();
    const block = /STATEMENT:\s*>>>\s*\n([\s\S]*?)\n<<</.exec(chunk);
    const statement = (block ? block[1] : /(?:^|\n)STATEMENT:\s*(.+)/.exec(chunk)?.[1])?.trim();
    if (!uid) throw new IntentError('StrictDoc requirement is missing UID', 'INVALID_INPUT');
    out.push(item(uid, title, statement, 'strictdoc', uid));
  }
  if (!out.length) throw new IntentError('No [REQUIREMENT] blocks found', 'INVALID_INPUT');
  return out;
}

export function parseOft(text) {
  const parts = String(text).split(/(?:^|\n)[ \t]*\[specobject\][ \t]*(?:\n|$)/i).slice(1);
  const out = [];
  for (const part of parts) {
    const body = part.split(/\[\/specobject\]/i)[0];
    const id = /(?:^|\n)\s*id:\s*(\S+)/i.exec(body)?.[1];
    const tagged = /\[text\]([\s\S]*?)\[\/text\]/i.exec(body);
    const statement = (tagged ? tagged[1] : body.split('\n').filter(l => l.trim() && !/^\s*(id|doctype|status)\s*:/i.test(l) && !/^\s*\[/.test(l)).join('\n')).trim();
    if (!id) throw new IntentError('OpenFastTrace specobject is missing id', 'INVALID_INPUT');
    out.push(item(id, statement.split('\n')[0], statement, 'oft', id));
  }
  if (!out.length) throw new IntentError('No [specobject] blocks found', 'INVALID_INPUT');
  return out;
}

export function parseReqif(text) {
  const blocks = [...String(text).matchAll(/<SPEC-OBJECT\b([^>]*)>([\s\S]*?)<\/SPEC-OBJECT>/gi)];
  const out = [];
  for (const b of blocks) {
    const ident = /IDENTIFIER="([^"]+)"/i.exec(b[1])?.[1];
    const values = [...b[2].matchAll(/\bTHE-VALUE="([^"]*)"/g)].map(m => unxml(m[1]));
    if (!ident) throw new IntentError('ReqIF SPEC-OBJECT is missing IDENTIFIER', 'INVALID_INPUT');
    out.push(item(ident, values[0], values[1] || values[0], 'reqif', ident));
  }
  if (!out.length) throw new IntentError('No SPEC-OBJECT elements found', 'INVALID_INPUT');
  return out;
}

export function parseInterop(text, format, filename = 'input.txt') {
  if (format === 'doorstop') return parseDoorstop(text, filename);
  if (format === 'strictdoc') return parseStrictDoc(text);
  if (format === 'oft') return parseOft(text);
  if (format === 'reqif') return parseReqif(text);
  throw new IntentError(`Unknown import format "${format}". Use ${IMPORT_FORMATS.join(', ')}`, 'INVALID_INPUT');
}

export function readInterop(root, rel, format) {
  const rootReal = fs.realpathSync(root);
  const resolved = path.resolve(rootReal, rel);
  if (resolved !== rootReal && !resolved.startsWith(rootReal + path.sep)) throw new IntentError('Path escapes approved workspace', 'PATH_ESCAPE');
  let listed;
  try { listed = fs.lstatSync(resolved); } catch { throw new IntentError(`Path not found: ${rel}`, 'NOT_FOUND'); }
  if (listed.isSymbolicLink()) throw new IntentError('Refuse symlink', 'UNSAFE_FILE');
  const files = listed.isDirectory()
    ? fs.readdirSync(resolved).filter(n => /\.(ya?ml|sdoc|oft|tags|reqif|xml)$/i.test(n)).sort().map(n => path.join(resolved, n))
    : [resolved];
  if (!files.length) throw new IntentError('No Doorstop, StrictDoc, OpenFastTrace or ReqIF files in that folder', 'INVALID_INPUT');
  if (files.length > 500) throw new IntentError('At most 500 files per import', 'INVALID_INPUT');
  const items = [];
  for (const file of files) {
    const info = fs.lstatSync(file);
    if (info.isSymbolicLink() || !info.isFile()) throw new IntentError('Refuse symlink or non-regular file', 'UNSAFE_FILE');
    if (info.size > 2 * 1024 * 1024) throw new IntentError('Input exceeds size limit', 'TOO_LARGE');
    const fmt = format || detectFormat(file);
    items.push(...parseInterop(fs.readFileSync(file, 'utf8'), fmt, path.basename(file)));
  }
  if (items.length > 500) throw new IntentError('At most 500 requirements per import', 'INVALID_INPUT');
  return items;
}

export function toReqif(requirements) {
  const objects = requirements.map(r => `        <SPEC-OBJECT IDENTIFIER="${xml(r.id)}">
          <VALUES>
            <ATTRIBUTE-VALUE-STRING THE-VALUE="${xml(r.title)}"><DEFINITION><ATTRIBUTE-DEFINITION-STRING-REF>_title</ATTRIBUTE-DEFINITION-STRING-REF></DEFINITION></ATTRIBUTE-VALUE-STRING>
            <ATTRIBUTE-VALUE-STRING THE-VALUE="${xml(r.behavior)}"><DEFINITION><ATTRIBUTE-DEFINITION-STRING-REF>_statement</ATTRIBUTE-DEFINITION-STRING-REF></DEFINITION></ATTRIBUTE-VALUE-STRING>
            <ATTRIBUTE-VALUE-STRING THE-VALUE="${xml(r.sourceNote || '')}"><DEFINITION><ATTRIBUTE-DEFINITION-STRING-REF>_source</ATTRIBUTE-DEFINITION-STRING-REF></DEFINITION></ATTRIBUTE-VALUE-STRING>
          </VALUES>
        </SPEC-OBJECT>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<REQ-IF xmlns="http://www.omg.org/spec/ReqIF/20110401/reqif.xsd">
  <THE-HEADER><REQ-IF-HEADER IDENTIFIER="_header"><REQ-IF-TOOL-ID>intentsutra</REQ-IF-TOOL-ID><REQ-IF-VERSION>1.0</REQ-IF-VERSION><TITLE>IntentSutra export</TITLE></REQ-IF-HEADER></THE-HEADER>
  <CORE-CONTENT><REQ-IF-CONTENT>
    <SPEC-OBJECTS>
${objects}
    </SPEC-OBJECTS>
  </REQ-IF-CONTENT></CORE-CONTENT>
</REQ-IF>
`;
}

export function toMarkdownMatrix(requirements) {
  const lines = ['# Traceability matrix', '', 'Imported and exported by IntentSutra. A row is a requirement record, not proof that the requirement is done.', '', '| ID | Title | Statement | Source |', '| --- | --- | --- | --- |'];
  for (const r of requirements) lines.push(`| ${mdCell(r.id)} | ${mdCell(r.title)} | ${mdCell(r.behavior)} | ${mdCell(r.sourceNote || '')} |`);
  return lines.join('\n') + '\n';
}

export function renderExport(requirements, format) {
  if (format === 'reqif') return toReqif(requirements);
  if (format === 'markdown') return toMarkdownMatrix(requirements);
  throw new IntentError(`Unknown export format "${format}". Use reqif or markdown`, 'INVALID_INPUT');
}
