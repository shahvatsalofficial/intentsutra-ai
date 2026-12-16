// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Write a local schedule. This does not call a webhook and does not start a service.
import fs from 'node:fs';
import path from 'node:path';
import {IntentError} from '../errors.mjs';
import {writeTextAtomic} from '../common.mjs';
import {intelPaths} from './bundle.mjs';

const VERSION = JSON.parse(fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')).version;

const CHECKOUT = 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1';
const SETUP = 'actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0';

function github(webhook) {
  const notify = webhook ? `\n      - name: POST digest URL\n        run: curl --fail --silent --show-error -X POST ${JSON.stringify(webhook)} -d @intel.json\n` : '';
  return `name: intentsutra-intel\non:\n  workflow_dispatch:\n  schedule:\n    - cron: '0 6 * * 1'\npermissions:\n  contents: read\njobs:\n  intel:\n    runs-on: ubuntu-latest\n    timeout-minutes: 15\n    steps:\n      - uses: ${CHECKOUT}\n        with:\n          persist-credentials: false\n      - uses: ${SETUP}\n        with:\n          node-version: '24'\n      - run: npx -y intentsutra-ai@${VERSION} intel-scan --format json --out intel.json\n${notify}`;
}

function gitlab() {
  return `intentsutra-intel:\n  image: node:24\n  script:\n    - npx -y intentsutra-ai@${VERSION} intel-scan --format json --out intel.json\n`;
}

function systemd() {
  return `[Unit]\nDescription=IntentSutra intel brief\n[Timer]\nOnCalendar=weekly\nPersistent=true\n[Install]\nWantedBy=timers.target\n`;
}

function windows() {
  return `<?xml version="1.0" encoding="UTF-16"?>\n<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">\n  <Actions><Exec><Command>intentsutra</Command><Arguments>intel-brief</Arguments></Exec></Actions>\n</Task>\n`;
}

const BODIES = {github, gitlab, systemd, windows};
const NAMES = {github: 'intentsutra-intel.yml', gitlab: 'gitlab-ci.yml', systemd: 'intentsutra-intel.timer', windows: 'intentsutra-intel.xml'};

export function writeWatch(workspace, target, {webhook} = {}) {
  if (!Object.hasOwn(BODIES, target)) throw new IntentError('--target must be github, gitlab, systemd or windows', 'INVALID_FLAG_VALUE');
  if (webhook !== undefined && !/^https:\/\//.test(webhook)) throw new IntentError('--webhook must be an https URL. Nothing was called.', 'INVALID_INPUT');
  const dir = path.join(intelPaths(workspace).dir, 'watch');
  const dest = path.join(dir, NAMES[target]);
  const body = BODIES[target](webhook);
  writeTextAtomic(dest, body.endsWith('\n') ? body : `${body}\n`);
  return {wrote: dest, target, webhook: webhook ?? null, called: false};
}
