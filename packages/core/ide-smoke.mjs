// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Installs every host pack into a temp project and checks the files that host would read.
// Spawns the host binary for --version only when it is on PATH. Does not send a prompt.
import {spawnSync} from 'node:child_process'; // intentsutra-allow-network: local IDE --version probe, not a socket
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {HOSTS, installIde} from './installer.mjs';

const NATIVE = {
  claude: 'CLAUDE.md',
  cursor: '.cursor/rules/intentsutra.mdc',
  codex: 'AGENTS.md',
  gemini: 'GEMINI.md',
  copilot: '.github/instructions/intentsutra.instructions.md',
  windsurf: '.windsurf/rules/intentsutra.md',
  cline: '.clinerules/intentsutra.md',
  roo: '.roo/rules/intentsutra.md',
  continue: '.continue/rules/intentsutra.md'
};

const BIN = {
  claude: ['claude', ['--version']],
  cursor: ['cursor', ['--version']],
  codex: ['codex', ['--version']],
  gemini: ['gemini', ['--version']],
  copilot: ['gh', ['copilot', '--version']],
  windsurf: ['windsurf', ['--version']],
  cline: ['cline', ['--version']],
  roo: ['roo', ['--version']],
  continue: ['continue', ['--version']]
};

function which(name) {
  const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
  const r = spawnSync(cmd, [name], {encoding: 'utf8', timeout: 5000});
  return r.status === 0;
}

export function probeHost(host, spawn = spawnSync, lookup = which) {
  const [bin, args] = BIN[host];
  if (!lookup(bin)) return {host, present: false};
  const r = spawn(bin, args, {encoding: 'utf8', timeout: 8000});
  const text = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split(/\r?\n/)[0] ?? '';
  return {host, present: true, status: r.status, version: text.slice(0, 200)};
}

export function smokeIdePacks({root = fs.mkdtempSync(path.join(os.tmpdir(), 'intentsutra-ide-')), probe = true, hosts = HOSTS} = {}) {
  const results = [];
  for (const host of hosts) {
    const dir = path.join(root, host);
    fs.mkdirSync(dir, {recursive: true});
    const installed = installIde(dir, host);
    const native = path.join(dir, NATIVE[host]);
    const agents = path.join(dir, 'intentsutra', 'AGENTS.md');
    const nativeText = fs.readFileSync(native, 'utf8');
    const agentText = fs.readFileSync(agents, 'utf8');
    const packOk = installed.wrote > 0
      && nativeText.includes('Never infer')
      && agentText.includes('IntentSutra')
      && fs.existsSync(path.join(dir, '.intentsutra-install.json'));
    const binary = probe ? probeHost(host) : {host, present: false, skipped: true};
    results.push({host, packOk, native: NATIVE[host], files: installed.wrote, binary});
  }
  return {ok: results.every(r => r.packOk), hosts: results.length, root, results};
}
