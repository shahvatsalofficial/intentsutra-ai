// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../schemas/registry.schema.json');
let cached;
export const readRegistrySchema = () => cached ??= JSON.parse(fs.readFileSync(FILE, 'utf8'));
