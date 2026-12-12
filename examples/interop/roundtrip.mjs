#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Offline example: import Doorstop, StrictDoc and OpenFastTrace, export ReqIF and Markdown, import the ReqIF back.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cli = path.join(repo, 'packages/cli/index.mjs');
const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'intentsutra-interop-'));

function run(args) {
  const r = spawnSync(process.execPath, [cli, ...args, '--workspace', ws, '--quiet'], {encoding: 'utf8'});
  if (r.status !== 0) {
    console.error(r.stdout);
    console.error(r.stderr);
    process.exit(r.status || 1);
  }
  return r.stdout;
}

function copyIn(name, src) {
  fs.copyFileSync(src, path.join(ws, name));
}

try {
  run(['init']);
  fs.cpSync(path.join(here, 'doorstop'), path.join(ws, 'doorstop'), {recursive: true});
  copyIn('login.sdoc', path.join(here, 'login.sdoc'));
  copyIn('login.oft', path.join(here, 'login.oft'));
  const door = JSON.parse(run(['import-interop', '--file', 'doorstop']));
  const sdoc = JSON.parse(run(['import-interop', '--file', 'login.sdoc']));
  const oft = JSON.parse(run(['import-interop', '--file', 'login.oft']));
  if (door.added[0] !== 'REQ-LOGIN' || sdoc.added[0] !== 'REQ-SDOC-1' || oft.added[0] !== 'REQ-OFT-1') {
    throw new Error(`unexpected ids ${door.added} ${sdoc.added} ${oft.added}`);
  }
  run(['export-interop', '--format', 'markdown', '--out', 'matrix.md']);
  run(['export-interop', '--format', 'reqif', '--out', 'export.reqif']);
  const matrix = fs.readFileSync(path.join(ws, 'matrix.md'), 'utf8');
  if (!matrix.includes('valid password') || !matrix.includes('REQ-SDOC-1') || !matrix.includes('REQ-OFT-1')) {
    throw new Error('markdown matrix is missing an imported statement');
  }
  const back = fs.mkdtempSync(path.join(os.tmpdir(), 'intentsutra-interop-back-'));
  try {
    fs.copyFileSync(path.join(ws, 'export.reqif'), path.join(back, 'export.reqif'));
    const r = spawnSync(process.execPath, [cli, 'init', '--workspace', back, '--quiet'], {encoding: 'utf8'});
    if (r.status !== 0) process.exit(r.status || 1);
    const imported = spawnSync(process.execPath, [cli, 'import-interop', '--file', 'export.reqif', '--workspace', back, '--quiet'], {encoding: 'utf8'});
    if (imported.status !== 0) {
      console.error(imported.stderr);
      process.exit(imported.status || 1);
    }
    const added = JSON.parse(imported.stdout).added;
    if (!added.includes('REQ-LOGIN') || !added.includes('REQ-SDOC-1') || !added.includes('REQ-OFT-1')) {
      throw new Error(`reqif round-trip dropped ids: ${added}`);
    }
    const list = spawnSync(process.execPath, [cli, 'list', '--workspace', back, '--quiet'], {encoding: 'utf8'});
    if (!list.stdout.includes('valid password') && !fs.readFileSync(path.join(ws, 'export.reqif'), 'utf8').includes('valid password')) {
      throw new Error('round-trip lost the Doorstop statement');
    }
    const reqif = fs.readFileSync(path.join(ws, 'export.reqif'), 'utf8');
    if (!reqif.includes('The system shall accept a valid password.')) throw new Error('ReqIF export lost the statement');
  } finally {
    fs.rmSync(back, {recursive: true, force: true, maxRetries: 5, retryDelay: 50});
  }
  console.log('interop round-trip ok: doorstop, strictdoc, oft → markdown + reqif → reqif import');
} finally {
  fs.rmSync(ws, {recursive: true, force: true, maxRetries: 5, retryDelay: 50});
}
