#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Fails if packages/ (except packages/server) gains a network import without an allow comment.
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {lintNetworkImports} from '../packages/core/trustkit.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const result = lintNetworkImports(root);
if (!result.clean) {
  console.error(result.hits.join('\n'));
  process.exit(1);
}
console.log('offline-lint: no new network imports');
