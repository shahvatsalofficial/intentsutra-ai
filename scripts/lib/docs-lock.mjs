// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function lockPath(root) {
  return join(root, 'documents/html/.building');
}

export function waitForDocs(root, timeoutMs = 60000) {
  const lock = lockPath(root);
  const start = Date.now();
  while (existsSync(lock) && Date.now() - start < timeoutMs) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  }
  if (existsSync(lock)) {
    console.error('docs lock timeout');
    process.exit(1);
  }
}

export function beginDocsBuild(root, timeoutMs = 60000) {
  mkdirSync(join(root, 'documents/html'), { recursive: true });
  const lock = lockPath(root);
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      writeFileSync(lock, '1', { flag: 'wx' });
      return;
    } catch {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
  console.error('docs lock timeout');
  process.exit(1);
}

export function endDocsBuild(root) {
  rmSync(lockPath(root), { force: true });
}

export function acquireDocsLock(root) {
  if (process.env.INTENTSUTRA_DOCS_BUILD === '1') return false;
  beginDocsBuild(root);
  return true;
}

export function releaseDocsLock(root, owned) {
  if (owned) endDocsBuild(root);
}
