// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function lockPath(root) {
  return join(root, 'documents/html/.building');
}

export function waitForDocs(root, timeoutMs = 20000) {
  const lock = lockPath(root);
  const start = Date.now();
  while (existsSync(lock) && Date.now() - start < timeoutMs) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  }
}

export function beginDocsBuild(root) {
  waitForDocs(root);
  mkdirSync(join(root, 'documents/html'), { recursive: true });
  writeFileSync(lockPath(root), '1');
}

export function endDocsBuild(root) {
  rmSync(lockPath(root), { force: true });
}
