#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Installs all nine host packs and probes --version only when that binary is on PATH.
// Does not send a model prompt.
import {smokeIdePacks} from '../packages/core/ide-smoke.mjs';

const result = smokeIdePacks();
for (const row of result.results) {
  const binary = row.binary.present ? (row.binary.version || `status ${row.binary.status}`) : 'absent';
  console.log(`${row.host} pack=${row.packOk} binary=${binary}`);
}
if (!result.ok) {
  console.error('IDE pack smoke failed');
  process.exit(1);
}
console.log(`ide smoke ok: ${result.hosts} hosts`);
