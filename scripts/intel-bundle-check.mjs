#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Checks the shipped sample bundle shape. It does not download OSV or any other feed.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {assertBundleShape, BUNDLE_SCHEMA, MAX_BUNDLE_BYTES} from '../packages/core/intel/bundle.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'fixtures/intel/bundle.json');
const raw = fs.readFileSync(file);
if (raw.length > MAX_BUNDLE_BYTES) {
  console.error('fixtures/intel/bundle.json exceeds the 5 MB size budget');
  process.exit(1);
}
const bundle = JSON.parse(raw.toString('utf8'));
assertBundleShape(bundle);
if (bundle.schema !== BUNDLE_SCHEMA || bundle.delta === true) {
  console.error('Sample bundle must be a full intentsutra.intel.bundle.v1 document');
  process.exit(1);
}
for (const source of bundle.sources) console.log(`source ${source.id} ${source.licence} ${source.url}`);
console.log(`sample sequence ${bundle.sequence} generatedAt ${bundle.generatedAt} advisories ${bundle.advisories.length}`);
