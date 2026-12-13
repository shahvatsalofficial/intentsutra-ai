// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Offline import/export for Doorstop YAML, StrictDoc, OpenFastTrace tags and ReqIF.
// Reads and writes the interchange fields listed in docs/STATUS.md.
// Not an OMG ReqIF certificate and not every vendor extension.
import fs from 'node:fs';
import path from 'node:path';
import {IntentError} from './errors.mjs';
import {mdCell} from './common.mjs';

export const IMPORT_FORMATS = ['doorstop', 'strictdoc', 'oft', 'reqif'];
export const EXPORT_FORMATS = ['reqif', 'markdown', 'doorstop', 'strictdoc', 'oft'];
const EXT = /\.(ya?ml|sdoc|oft|tags|reqif|xml)$/i;

const xml = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unxml = s => s.replace(/&quot;/g, '"').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
const TITLE_NAMES = new Set(['title', 'reqif.chaptername', 'name', 'header']);
const BODY_NAMES = new Set(['statement', 'description', 'text', 'reqif.text']);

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

function noteList(note, key) {
  const m = new RegExp(`(?:^|\\s)${key}:([^\\s]+)`).exec(note || '');
  return m ? m[1].split(',').filter(Boolean) : [];
}

export function parseDoorstop(text, filename = 'REQ.yml') {
  const y = yamlSubset(text);
  const stem = path.basename(filename, path.extname(filename));
  const original = (typeof y.uid === 'string' && y.uid.trim()) || (typeof y.id === 'string' && y.id.trim()) || stem;
  const links = Array.isArray(y.links) ? y.links.filter(x => typeof x === 'string' && x) : [];
  const header = typeof y.header === 'string' && y.header ? y.header : (typeof y.title === 'string' ? y.title : '');
  const body = typeof y.text === 'string' ? y.text : '';
  const extra = [
    links.length ? `links:${links.join(',')}` : '',
    typeof y.level === 'string' && y.level ? `level:${y.level}` : '',
    typeof y.normative === 'string' && y.normative ? `normative:${y.normative}` : '',
    typeof y.reviewed === 'string' && y.reviewed ? `reviewed:${y.reviewed}` : ''
  ].filter(Boolean).join(' ');
  return [item(original, header, body, 'doorstop', original, extra)];
}

export function parseStrictDoc(text) {
  const chunks = String(text).split(/\n(?=\[{1,2}REQUIREMENT\]{1,2}[ \t]*(?:\n|$))/);
  const out = [];
  for (const chunk of chunks) {
    if (!/(?:^|\n)\[{1,2}REQUIREMENT\]{1,2}[ \t]*(?:\n|$)/.test(chunk)) continue;
    const uid = /(?:^|\n)UID:\s*(.+)/.exec(chunk)?.[1]?.trim();
    const title = /(?:^|\n)TITLE:\s*(.+)/.exec(chunk)?.[1]?.trim();
    const block = /STATEMENT:\s*>>>\s*\n([\s\S]*?)\n<<</.exec(chunk);
    const statement = (block ? block[1] : /(?:^|\n)STATEMENT:\s*(.+)/.exec(chunk)?.[1])?.trim();
    if (!uid) throw new IntentError('StrictDoc requirement is missing UID', 'INVALID_INPUT');
    const rationale = /(?:^|\n)RATIONALE:\s*(.+)/.exec(chunk)?.[1]?.trim();
    const comment = /(?:^|\n)COMMENT:\s*(.+)/.exec(chunk)?.[1]?.trim();
    const relBlock = /(?:^|\n)RELATIONS:\s*\n([\s\S]*?)(?=\n[A-Z][A-Z0-9_-]*:|\n\[|$)/.exec(chunk);
    const rels = [];
    if (relBlock) {
      for (const line of relBlock[1].split(/\n/)) {
        const value = /(?:^|\s)VALUE:\s*(\S+)/.exec(line)?.[1];
        const bare = /^\s*-\s+(\S+)\s*$/.exec(line)?.[1];
        if (value) rels.push(value);
        else if (bare && !bare.endsWith(':')) rels.push(bare);
      }
    }
    const extra = [
      rationale ? `rationale:${rationale.replace(/\s+/g, ' ')}` : '',
      comment ? `comment:${comment.replace(/\s+/g, ' ')}` : '',
      rels.length ? `relations:${rels.join(',')}` : ''
    ].filter(Boolean).join(' ');
    out.push(item(uid, title, statement, 'strictdoc', uid, extra));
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
    const statement = (tagged ? tagged[1] : body.split('\n').filter(l => l.trim() && !/^\s*(id|doctype|status|needs|covers)\s*:/i.test(l) && !/^\s*\[/.test(l)).join('\n')).trim();
    if (!id) throw new IntentError('OpenFastTrace specobject is missing id', 'INVALID_INPUT');
    const needs = [...body.matchAll(/(?:^|\n)\s*needs:\s*(\S+)/gi)].map(m => m[1]);
    const covers = [...body.matchAll(/(?:^|\n)\s*covers:\s*(\S+)/gi)].map(m => m[1]);
    const needBlock = /\[needs\]([\s\S]*?)\[\/needs\]/i.exec(body);
    const coverBlock = /\[covers\]([\s\S]*?)\[\/covers\]/i.exec(body);
    if (needBlock) needs.push(...needBlock[1].split(/\s+/).filter(Boolean));
    if (coverBlock) covers.push(...coverBlock[1].split(/\s+/).filter(Boolean));
    const extra = [needs.length ? `needs:${needs.join(',')}` : '', covers.length ? `covers:${covers.join(',')}` : ''].filter(Boolean).join(' ');
    out.push(item(id, statement.split('\n')[0], statement, 'oft', id, extra));
  }
  if (!out.length) throw new IntentError('No [specobject] blocks found', 'INVALID_INPUT');
  return out;
}

function reqifValue(open, inner) {
  const attr = /\bTHE-VALUE="([^"]*)"/.exec(open)?.[1];
  if (attr !== undefined) return unxml(attr);
  const xhtml = /<THE-VALUE>([\s\S]*?)<\/THE-VALUE>/i.exec(inner);
  if (xhtml) return unxml(xhtml[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  const embedded = /\bVALUE="([^"]*)"/i.exec(inner)?.[1];
  if (embedded !== undefined) return unxml(embedded);
  return undefined;
}

export function parseReqif(text) {
  const defs = new Map();
  for (const m of String(text).matchAll(/<ATTRIBUTE-DEFINITION-[A-Z0-9-]+\b([^>]*)\/?>/gi)) {
    const id = /IDENTIFIER="([^"]+)"/i.exec(m[1])?.[1];
    const name = /LONG-NAME="([^"]+)"/i.exec(m[1])?.[1];
    if (id && name) defs.set(id, name.toLowerCase());
  }
  const relBySource = new Map();
  for (const m of String(text).matchAll(/<SPEC-RELATION(?=[\s>])[^>]*>([\s\S]*?)<\/SPEC-RELATION(?=[\s>])/gi)) {
    const source = /<SOURCE>[\s\S]*?<SPEC-OBJECT-REF>([^<]+)<\/SPEC-OBJECT-REF>/i.exec(m[1])?.[1];
    const target = /<TARGET>[\s\S]*?<SPEC-OBJECT-REF>([^<]+)<\/SPEC-OBJECT-REF>/i.exec(m[1])?.[1];
    if (!source || !target) continue;
    const list = relBySource.get(source) ?? [];
    list.push(target);
    relBySource.set(source, list);
  }
  const blocks = [...String(text).matchAll(/<SPEC-OBJECT(?=[\s>])([^>]*)>([\s\S]*?)<\/SPEC-OBJECT(?=[\s>])/gi)];
  const out = [];
  for (const b of blocks) {
    const ident = /IDENTIFIER="([^"]+)"/i.exec(b[1])?.[1];
    if (!ident) throw new IntentError('ReqIF SPEC-OBJECT is missing IDENTIFIER', 'INVALID_INPUT');
    const named = {};
    const positional = [];
    for (const a of b[2].matchAll(/<ATTRIBUTE-VALUE-([A-Z0-9-]+)\b([^>]*)>([\s\S]*?)<\/ATTRIBUTE-VALUE-\1>/gi)) {
      const val = reqifValue(a[2], a[3]);
      if (val === undefined) continue;
      positional.push(val);
      const ref = /<ATTRIBUTE-DEFINITION-[A-Z0-9-]+-REF>([^<]+)<\/ATTRIBUTE-DEFINITION-[A-Z0-9-]+-REF>/i.exec(a[3])?.[1];
      const long = (ref && defs.get(ref)) || /LONG-NAME="([^"]+)"/i.exec(a[3])?.[1]?.toLowerCase();
      if (long) named[long] = val;
    }
    const title = [...TITLE_NAMES].map(n => named[n]).find(v => v) || positional[0];
    const behavior = [...BODY_NAMES].map(n => named[n]).find(v => v) || positional[1] || positional[0];
    const rels = relBySource.get(ident) ?? [];
    out.push(item(ident, title, behavior, 'reqif', ident, rels.length ? `rel:${rels.join(',')}` : ''));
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

function listImportFiles(dir) {
  const out = [];
  const walk = current => {
    for (const name of fs.readdirSync(current).sort()) {
      if (name.startsWith('.')) continue;
      const full = path.join(current, name);
      const info = fs.lstatSync(full);
      if (info.isSymbolicLink()) throw new IntentError('Refuse symlink', 'UNSAFE_FILE');
      if (info.isDirectory()) {
        if (EXT.test(name)) throw new IntentError('Refuse symlink or non-regular file', 'UNSAFE_FILE');
        walk(full);
        continue;
      }
      if (!info.isFile()) throw new IntentError('Refuse symlink or non-regular file', 'UNSAFE_FILE');
      if (!EXT.test(name)) continue;
      out.push({full, size: info.size});
      if (out.length > 500) throw new IntentError('At most 500 files per import', 'INVALID_INPUT');
    }
  };
  walk(dir);
  return out;
}

export function readInterop(root, rel, format) {
  const rootReal = fs.realpathSync(root);
  const resolved = path.resolve(rootReal, rel);
  if (resolved !== rootReal && !resolved.startsWith(rootReal + path.sep)) throw new IntentError('Path escapes approved workspace', 'PATH_ESCAPE');
  let listed;
  try { listed = fs.lstatSync(resolved); } catch { throw new IntentError(`Path not found: ${rel}`, 'NOT_FOUND'); }
  if (listed.isSymbolicLink()) throw new IntentError('Refuse symlink', 'UNSAFE_FILE');
  const files = listed.isDirectory() ? listImportFiles(resolved) : [{full: resolved, size: listed.size}];
  if (!files.length) throw new IntentError('No Doorstop, StrictDoc, OpenFastTrace or ReqIF files in that folder', 'INVALID_INPUT');
  if (files.length > 500) throw new IntentError('At most 500 files per import', 'INVALID_INPUT');
  const items = [];
  for (const file of files) {
    const info = fs.lstatSync(file.full);
    if (info.isSymbolicLink() || !info.isFile()) throw new IntentError('Refuse symlink or non-regular file', 'UNSAFE_FILE');
    if (info.size > 2 * 1024 * 1024) throw new IntentError('Input exceeds size limit', 'TOO_LARGE');
    const fmt = format || detectFormat(file.full);
    items.push(...parseInterop(fs.readFileSync(file.full, 'utf8'), fmt, path.basename(file.full)));
  }
  if (items.length > 500) throw new IntentError('At most 500 requirements per import', 'INVALID_INPUT');
  return items;
}

function yamlBlock(key, value) {
  const lines = String(value ?? '').replace(/\r\n/g, '\n').split('\n');
  return `${key}: |\n${lines.map(l => `  ${l}`).join('\n')}\n`;
}

export function toDoorstopFiles(requirements) {
  const files = {};
  for (const r of requirements) {
    const links = noteList(r.sourceNote, 'links');
    let body = 'active: true\nnormative: true\nlevel: 1.0\n';
    body += yamlBlock('header', r.title);
    if (links.length) body += `links:\n${links.map(l => `  - ${l}`).join('\n')}\n`;
    body += yamlBlock('text', r.behavior);
    files[`${r.id}.yml`] = body;
  }
  return {files};
}

export function toStrictDoc(requirements) {
  const blocks = requirements.map(r => {
    const rels = noteList(r.sourceNote, 'relations');
    let s = `[REQUIREMENT]\nUID: ${r.id}\nTITLE: ${String(r.title).replace(/\r?\n/g, ' ')}\nSTATEMENT: >>>\n${r.behavior}\n<<<\n`;
    if (rels.length) s += `RELATIONS:\n${rels.map(id => `  - TYPE: Refinement\n    VALUE: ${id}`).join('\n')}\n`;
    return s;
  });
  return blocks.join('\n') + (blocks.length ? '\n' : '');
}

export function toOft(requirements) {
  return requirements.map(r => {
    const needs = noteList(r.sourceNote, 'needs');
    const covers = noteList(r.sourceNote, 'covers');
    let s = `[specobject]\nid: ${r.id}\ndoctype: requirement\nstatus: draft\n`;
    if (needs.length) s += `${needs.map(n => `needs: ${n}`).join('\n')}\n`;
    if (covers.length) s += `${covers.map(n => `covers: ${n}`).join('\n')}\n`;
    s += `[text]\n${r.behavior}\n[/text]\n[/specobject]\n`;
    return s;
  }).join('\n');
}

export function toReqif(requirements) {
  const objects = requirements.map(r => `        <SPEC-OBJECT IDENTIFIER="${xml(r.id)}">
          <VALUES>
            <ATTRIBUTE-VALUE-STRING THE-VALUE="${xml(r.title)}"><DEFINITION><ATTRIBUTE-DEFINITION-STRING-REF>_title</ATTRIBUTE-DEFINITION-STRING-REF></DEFINITION></ATTRIBUTE-VALUE-STRING>
            <ATTRIBUTE-VALUE-STRING THE-VALUE="${xml(r.behavior)}"><DEFINITION><ATTRIBUTE-DEFINITION-STRING-REF>_statement</ATTRIBUTE-DEFINITION-STRING-REF></DEFINITION></ATTRIBUTE-VALUE-STRING>
            <ATTRIBUTE-VALUE-STRING THE-VALUE="${xml(r.sourceNote || '')}"><DEFINITION><ATTRIBUTE-DEFINITION-STRING-REF>_source</ATTRIBUTE-DEFINITION-STRING-REF></DEFINITION></ATTRIBUTE-VALUE-STRING>
          </VALUES>
        </SPEC-OBJECT>`).join('\n');
  const rels = [];
  for (const r of requirements) {
    for (const target of noteList(r.sourceNote, 'links').concat(noteList(r.sourceNote, 'rel'))) {
      rels.push(`        <SPEC-RELATION IDENTIFIER="${xml(`${r.id}-${target}`)}"><SOURCE><SPEC-OBJECT-REF>${xml(r.id)}</SPEC-OBJECT-REF></SOURCE><TARGET><SPEC-OBJECT-REF>${xml(target)}</SPEC-OBJECT-REF></TARGET></SPEC-RELATION>`);
    }
  }
  const hierarchy = requirements.map(r => `          <SPEC-HIERARCHY IDENTIFIER="_h-${xml(r.id)}"><OBJECT><SPEC-OBJECT-REF>${xml(r.id)}</SPEC-OBJECT-REF></OBJECT></SPEC-HIERARCHY>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<REQ-IF xmlns="http://www.omg.org/spec/ReqIF/20110401/reqif.xsd">
  <THE-HEADER><REQ-IF-HEADER IDENTIFIER="_header"><REQ-IF-TOOL-ID>intentsutra</REQ-IF-TOOL-ID><REQ-IF-VERSION>1.0</REQ-IF-VERSION><TITLE>IntentSutra export</TITLE></REQ-IF-HEADER></THE-HEADER>
  <CORE-CONTENT><REQ-IF-CONTENT>
    <SPEC-TYPES>
      <SPEC-OBJECT-TYPE IDENTIFIER="_req" LONG-NAME="Requirement">
        <SPEC-ATTRIBUTES>
          <ATTRIBUTE-DEFINITION-STRING IDENTIFIER="_title" LONG-NAME="Title"/>
          <ATTRIBUTE-DEFINITION-STRING IDENTIFIER="_statement" LONG-NAME="Statement"/>
          <ATTRIBUTE-DEFINITION-STRING IDENTIFIER="_source" LONG-NAME="Source"/>
        </SPEC-ATTRIBUTES>
      </SPEC-OBJECT-TYPE>
      <SPEC-RELATION-TYPE IDENTIFIER="_rel" LONG-NAME="Link"/>
    </SPEC-TYPES>
    <SPEC-OBJECTS>
${objects}
    </SPEC-OBJECTS>
    <SPEC-RELATIONS>
${rels.join('\n')}
    </SPEC-RELATIONS>
    <SPECIFICATIONS>
      <SPECIFICATION IDENTIFIER="_spec" LONG-NAME="IntentSutra">
        <CHILDREN>
${hierarchy}
        </CHILDREN>
      </SPECIFICATION>
    </SPECIFICATIONS>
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
  if (format === 'doorstop') return toDoorstopFiles(requirements);
  if (format === 'strictdoc') return toStrictDoc(requirements);
  if (format === 'oft') return toOft(requirements);
  throw new IntentError(`Unknown export format "${format}". Use ${EXPORT_FORMATS.join(', ')}`, 'INVALID_INPUT');
}
