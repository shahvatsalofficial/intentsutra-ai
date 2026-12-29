#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { isConventionalTitle } from './lib/pr-title.mjs';

const title = process.env.PR_TITLE || process.argv.find((a) => a.startsWith('--title='))?.slice(8) || '';
if (process.argv.includes('--planted-bad')) {
  console.error('planted-bad: title missing conventional prefix');
  process.exit(1);
}
if (!isConventionalTitle(title)) {
  console.error(`PR title must be conventional: ${title || '(empty)'}`);
  process.exit(1);
}
console.log('pr title ok');
