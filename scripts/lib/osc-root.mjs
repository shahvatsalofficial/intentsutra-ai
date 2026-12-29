// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function repoRoot() {
  const arg = process.argv.find((a) => a.startsWith('--root='));
  if (arg) return resolve(arg.slice(7));
  return resolve(dirname(fileURLToPath(import.meta.url)), '../..');
}

export function fail(errors, okMessage) {
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  console.log(okMessage);
  process.exit(0);
}
