#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';

const ROOT = repoRoot();
const text = process.argv.includes('--planted-bad')
  ? '* @someone\n'
  : readFileSync(join(ROOT, '.github/CODEOWNERS'), 'utf8');
const errors = [];
if (!text.includes('@vatsalshah-ai')) errors.push('CODEOWNERS missing @vatsalshah-ai');
if (!text.includes('@vatsalshah12')) errors.push('CODEOWNERS missing @vatsalshah12');
fail(errors, 'CODEOWNERS ok');
