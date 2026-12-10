// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// verify-pack: agents, skills, rules and workflows are read by AI assistants, so they must not carry hidden text.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {IntentError} from './errors.mjs';
import {scanHidden, describeHidden} from './unicode.mjs';

export const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const TEXT_EXT = new Set(['.md', '.mdc', '.txt', '.json', '.yml', '.yaml', '.toml', '.feature', '.mjs', '.js', '.cmd', '.ps1', '.sh', '.cff', '.html', '.css']);
const SKIP = new Set(['node_modules', '.git', '.intentsutra', 'audit-out']);
const MAX_BYTES = 5 * 1024 * 1024;

/** Directories and files whose text reaches an AI assistant. */
export const PACK_PATHS = ['agents', 'skills', 'rules', 'workflows', 'adapters', 'policies', 'plugins', 'integrations', '.claude', '.claude-plugin', '.cursor', '.agents',
  'AGENTS.md', 'CLAUDE.md', 'GEMINI.md', 'llms.txt', 'IntentSutra_AI_Agent_Roster.md', 'IntentSutra_AI_Claude_Master_Prompt.md', 'IntentSutra_AI_Plugins_Tools_Catalog.md'];

export function isTextFile(file) { return TEXT_EXT.has(path.extname(file).toLowerCase()); }

export function scanTextForHidden(text) {
  const t = String(text).replace(/^\uFEFF/, '');
  const r = scanHidden(t);
  return r.findings.length || r.mixedScript.length ? describeHidden(t) : '';
}

function* walk(dir) {
  let entries;
  try { entries = fs.readdirSync(dir, {withFileTypes: true}); } catch { return; }
  for (const e of entries) {
    if (SKIP.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) yield* walk(full);
    else if (e.isFile()) yield full;
  }
}

/** Scans a folder (default: this package's agent files). Returns {scanned, findings}. */
export function verifyPack(root = PACKAGE_ROOT, {only = null} = {}) {
  const base = path.resolve(root);
  if (!fs.existsSync(base) || !fs.statSync(base).isDirectory()) throw new IntentError('Folder to scan does not exist', 'INVALID_TARGET');
  const targets = only ?? (base === PACKAGE_ROOT ? PACK_PATHS : ['.']);
  const findings = [];
  let scanned = 0;
  for (const t of targets) {
    const full = path.join(base, t);
    if (!fs.existsSync(full)) continue;
    const st = fs.lstatSync(full);
    const files = st.isDirectory() ? [...walk(full)] : st.isFile() ? [full] : [];
    for (const f of files) {
      if (!isTextFile(f)) continue;
      if (fs.statSync(f).size > MAX_BYTES) { findings.push({file: path.relative(base, f).split(path.sep).join('/'), detail: 'file too large to scan'}); continue; }
      scanned++;
      const d = scanTextForHidden(fs.readFileSync(f, 'utf8'));
      if (d) findings.push({file: path.relative(base, f).split(path.sep).join('/'), detail: d});
    }
  }
  return {root: base, scanned, findings, clean: findings.length === 0};
}
