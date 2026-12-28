#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { repoRoot } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const r = spawnSync(process.execPath, [join(ROOT, 'scripts/automerge-policy.mjs'), ...process.argv.slice(2)], { cwd: ROOT, encoding: 'utf8', stdio: 'inherit' });
process.exit(r.status ?? 1);
