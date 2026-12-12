// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {temp, fixture, symlinkSync, run} from './helpers.mjs';
import {init} from '../packages/core/registry.mjs';
import {
  toIntentId, detectFormat, parseDoorstop, parseStrictDoc, parseOft, parseReqif, parseInterop,
  readInterop, toReqif, toMarkdownMatrix, renderExport
} from '../packages/core/interop.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(root, 'packages/cli/index.mjs');
const cli = (args, cwd) => spawnSync(process.execPath, [CLI, ...args], {cwd, encoding: 'utf8'});
const boom = fn => { try { fn(); } catch (e) { return e; } throw new Error('expected throw'); };

test('requirement ids from foreign tools map onto REQ- ids', () => {
  assert.equal(toIntentId('feat~login~1'), 'REQ-FEAT-LOGIN-1');
  assert.equal(toIntentId('REQ-HELLO'), 'REQ-HELLO');
  assert.equal(toIntentId('Z'.repeat(60)).length, 44);
  assert.equal(boom(() => toIntentId('')).code, 'INVALID_ID');
  assert.equal(boom(() => toIntentId('A')).code, 'INVALID_ID');
  assert.equal(boom(() => toIntentId('---')).code, 'INVALID_ID');
});

test('format is detected from the extension', () => {
  assert.equal(detectFormat('a.sdoc'), 'strictdoc');
  assert.equal(detectFormat('a.oft'), 'oft');
  assert.equal(detectFormat('a.tags'), 'oft');
  assert.equal(detectFormat('a.reqif'), 'reqif');
  assert.equal(detectFormat('a.XML'), 'reqif');
  assert.equal(detectFormat('a.yaml'), 'doorstop');
  assert.equal(boom(() => detectFormat('a.txt')).code, 'INVALID_INPUT');
});

test('Doorstop YAML subset keeps header, statement and links', () => {
  const items = parseDoorstop(`# comment\nactive: true\nheader: |\n  User can sign in\n\nlinks:\n\n  - REQ-OTHER\ntext: |\n  The system shall accept a valid password.\n`, 'feat~login~1.yml');
  assert.equal(items[0].id, 'REQ-FEAT-LOGIN-1');
  assert.equal(items[0].title, 'User can sign in');
  assert.equal(items[0].behavior, 'The system shall accept a valid password.');
  assert.match(items[0].sourceNote, /links:REQ-OTHER/);
  const titled = parseDoorstop('title: "Quoted title"\ntext: >\n  folded line\n', 'REQ-QUOTED.yml');
  assert.equal(titled[0].title, 'Quoted title');
  assert.match(titled[0].behavior, /folded line/);
  const fallback = parseDoorstop('header:\ntext: A short statement here.\n!!! ignored\n', 'REQ-FALLBACK.yml');
  assert.equal(fallback[0].title, 'REQ-FALLBACK requirement');
  assert.equal(boom(() => parseDoorstop('header: No body\n', 'REQ-EMPTY.yml')).code, 'INVALID_INPUT');
});

test('StrictDoc and OpenFastTrace parsers reject incomplete blocks', () => {
  const sdoc = parseStrictDoc('See [REQUIREMENT] in the guide.\n\n[REQUIREMENT]\nUID: REQ-SDOC-1\nTITLE: Session expires\nSTATEMENT: >>>\nThe session shall expire.\n<<<\n\n[REQUIREMENT]\nUID: REQ-SDOC-2\nSTATEMENT: One line statement.\n');
  assert.equal(sdoc[0].behavior, 'The session shall expire.');
  assert.equal(sdoc[1].title, 'REQ-SDOC-2 requirement');
  assert.equal(boom(() => parseStrictDoc('no blocks')).code, 'INVALID_INPUT');
  assert.equal(boom(() => parseStrictDoc('[REQUIREMENT]\nTITLE: Missing uid\nSTATEMENT: Has text.\n')).code, 'INVALID_INPUT');
  const oft = parseOft('Mention [specobject] in prose.\n[specobject]\nid: REQ-OFT-1\n[text]\nThe trace shall name the source.\n[/text]\n[/specobject]\n[specobject]\nid: REQ-OFT-2\nstatus: draft\nPlain statement line.\n[/specobject]\n');
  assert.equal(oft[0].behavior, 'The trace shall name the source.');
  assert.match(oft[1].behavior, /Plain statement line/);
  assert.equal(boom(() => parseOft('nothing')).code, 'INVALID_INPUT');
  assert.equal(boom(() => parseOft('[specobject]\n[text]no id[/text]\n[/specobject]')).code, 'INVALID_INPUT');
});

test('ReqIF export escapes markup and imports back to the same statement', () => {
  const src = [{id: 'REQ-XML-1', title: 'A & B <tag>', behavior: 'say "hi" > 1', sourceNote: 'interop:reqif:REQ-XML-1'}];
  const xml = toReqif(src);
  assert.match(xml, /A &amp; B &lt;tag&gt;/);
  assert.match(xml, /say &quot;hi&quot; &gt; 1/);
  const back = parseReqif(xml);
  assert.equal(back[0].id, 'REQ-XML-1');
  assert.equal(back[0].title, 'A & B <tag>');
  assert.equal(back[0].behavior, 'say "hi" > 1');
  const one = parseReqif('<SPEC-OBJECT IDENTIFIER="REQ-ONLY"><VALUES><ATTRIBUTE-VALUE-STRING THE-VALUE="Only title here"></ATTRIBUTE-VALUE-STRING></VALUES></SPEC-OBJECT>');
  assert.equal(one[0].behavior, 'Only title here');
  assert.equal(boom(() => parseReqif('<REQ-IF></REQ-IF>')).code, 'INVALID_INPUT');
  assert.equal(boom(() => parseReqif('<SPEC-OBJECT><VALUES></VALUES></SPEC-OBJECT>')).code, 'INVALID_INPUT');
  assert.equal(boom(() => parseInterop('x', 'nope')).code, 'INVALID_INPUT');
  assert.equal(parseInterop('text: Hello there.\n', 'doorstop', 'REQ-ABC.yml')[0].id, 'REQ-ABC');
});

test('Markdown matrix escapes pipes and refuses an unknown export', () => {
  const md = toMarkdownMatrix([{id: 'REQ-MD-1', title: 'A | B', behavior: 'line\n2', sourceNote: ''}]);
  assert.match(md, /A \\| B/);
  assert.match(md, /line 2/);
  assert.equal(renderExport([], 'markdown').includes('# Traceability matrix'), true);
  assert.match(renderExport([], 'reqif'), /<SPEC-OBJECTS>/);
  assert.equal(boom(() => renderExport([], 'csv')).code, 'INVALID_INPUT');
});

test('import refuses escape, missing paths, symlinks, huge files and over-cap batches', () => {
  const t = temp();
  try {
    init(t.path);
    assert.equal(boom(() => readInterop(t.path, '../outside.yml')).code, 'PATH_ESCAPE');
    assert.equal(boom(() => readInterop(t.path, 'missing.yml')).code, 'NOT_FOUND');
    const empty = path.join(t.path, 'empty');
    fs.mkdirSync(empty);
    fs.writeFileSync(path.join(empty, 'notes.txt'), 'nope');
    assert.equal(boom(() => readInterop(t.path, 'empty')).code, 'INVALID_INPUT');
    const mixed = path.join(t.path, 'mixed');
    fs.mkdirSync(mixed);
    fs.writeFileSync(path.join(mixed, 'weird.yml'), '');
    fs.mkdirSync(path.join(mixed, 'nested.yml'));
    assert.equal(boom(() => readInterop(t.path, 'mixed')).code, 'UNSAFE_FILE');
    const big = path.join(t.path, 'big.yml');
    fs.writeFileSync(big, Buffer.alloc(2 * 1024 * 1024 + 1));
    assert.equal(boom(() => readInterop(t.path, 'big.yml')).code, 'TOO_LARGE');
    const many = path.join(t.path, 'many');
    fs.mkdirSync(many);
    for (let i = 0; i < 501; i++) fs.writeFileSync(path.join(many, `r${i}.yml`), 'text: hello\n');
    assert.equal(boom(() => readInterop(t.path, 'many')).code, 'INVALID_INPUT');
    let oft = '';
    for (let i = 0; i < 501; i++) oft += `[specobject]\nid: REQ-N${String(i).padStart(4, '0')}\n[text]\nStatement ${i} is long enough.\n[/text]\n[/specobject]\n`;
    fs.writeFileSync(path.join(t.path, 'bulk.oft'), oft);
    assert.equal(boom(() => readInterop(t.path, 'bulk.oft')).code, 'INVALID_INPUT');
    fs.writeFileSync(path.join(t.path, 'notes.sdoc'), '[REQUIREMENT]\nUID: REQ-FORCE\nSTATEMENT: Forced as Doorstop and has no YAML text.\n');
    assert.equal(boom(() => readInterop(t.path, 'notes.sdoc', 'doorstop')).code, 'INVALID_INPUT');
  } finally { t.clean(); }
});

run('import refuses a symlink', t => {
  const dir = temp();
  try {
    init(dir.path);
    const real = path.join(dir.path, 'real.yml');
    fs.writeFileSync(real, 'header: Real title\ntext: A real statement.\n');
    symlinkSync(real, path.join(dir.path, 'link.yml'));
    const err = boom(() => readInterop(dir.path, 'link.yml'));
    assert.equal(err.code, 'UNSAFE_FILE');
  } finally { dir.clean(); }
});

test('CLI imports a Doorstop file and exports ReqIF and Markdown inside the workspace', () => {
  const t = temp();
  try {
    init(t.path);
    fixture(t.path, 'REQ-LOGIN.yml', 'header: |\n  User can sign in\ntext: |\n  The system shall accept a valid password.\nlinks:\n  - REQ-OTHER\n');
    const imported = cli(['import-interop', '--file', 'REQ-LOGIN.yml', '--workspace', t.path, '--quiet'], t.path);
    assert.equal(imported.status, 0, imported.stderr);
    assert.deepEqual(JSON.parse(imported.stdout).added, ['REQ-LOGIN']);
    const md = cli(['export-interop', '--format', 'markdown', '--out', 'out/matrix.md', '--workspace', t.path, '--quiet'], t.path);
    assert.equal(md.status, 0, md.stderr);
    assert.match(fs.readFileSync(path.join(t.path, 'out', 'matrix.md'), 'utf8'), /valid password/);
    const reqif = cli(['export-interop', '--format=reqif', '--out', 'export.reqif', '--workspace', t.path, '--quiet'], t.path);
    assert.equal(reqif.status, 0, reqif.stderr);
    const back = parseReqif(fs.readFileSync(path.join(t.path, 'export.reqif'), 'utf8'));
    assert.equal(back[0].behavior, 'The system shall accept a valid password.');
    assert.equal(cli(['import-interop', '--file', 'REQ-LOGIN.yml', '--format', 'csv', '--workspace', t.path], t.path).status, 1);
    assert.equal(cli(['export-interop', '--format', 'csv', '--out', 'x.md', '--workspace', t.path], t.path).status, 1);
    assert.equal(cli(['export-interop', '--format', 'markdown', '--out', '../escape.md', '--workspace', t.path], t.path).status, 1);
    assert.equal(cli(['import-interop', '--workspace', t.path], t.path).status, 1);
    const help = cli(['help'], root);
    assert.equal(help.status, 0);
    assert.equal(help.stdout.split('import-interop').length - 1, 1);
  } finally { t.clean(); }
});
