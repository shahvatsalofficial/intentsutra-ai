// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// scan-secrets: looks for secret-like values in the registry, audit log, reports and linked evidence. Values are never printed.
import fs from 'node:fs';
import path from 'node:path';
import {load} from './registry.mjs';
import {IntentError} from './errors.mjs';
import {inside, readFileBounded} from './common.mjs';
import {scanText} from './secrets.mjs';
const MAX_FILES = 5000;

function* files(dir, budget) {
  for (const e of fs.readdirSync(dir, {withFileTypes: true})) {
    if (budget.n <= 0) return;
    if (['node_modules', '.git'].includes(e.name) || e.isSymbolicLink()) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* files(full, budget);
    else if (e.isFile()) { budget.n--; yield full; }
  }
}

export function scanWorkspace(workspace, {privacy = 'balanced', paths = []} = {}) {
  const {s, reg} = load(workspace);
  const targets = new Set([s.registry, s.audit]);
  if (fs.existsSync(s.reports)) for (const f of files(s.reports, {n: MAX_FILES})) targets.add(f);
  for (const r of reg.requirements) for (const l of r.links) if (l.sha256) { try { targets.add(inside(s.root, l.ref)); } catch { /* missing evidence is reported by the audit */ } }
  const budget = {n: MAX_FILES};
  for (const p of paths) {
    const full = inside(s.root, p, false);
    if (!fs.existsSync(full)) throw new IntentError(`Path not found: ${p}`, 'NOT_FOUND');
    if (fs.statSync(full).isDirectory()) for (const f of files(full, budget)) targets.add(f); else targets.add(full);
  }
  const findings = [];
  let scanned = 0, skipped = 0;
  for (const file of targets) {
    if (!fs.existsSync(file)) continue;
    let text;
    try { text = readFileBounded(file, 5 * 1024 * 1024); } catch { skipped++; continue; }
    scanned++;
    for (const f of scanText(text, {privacy})) findings.push({file: path.relative(s.root, file).split(path.sep).join('/'), line: f.line, kind: f.kind});
  }
  return {privacy, scanned, skipped, findings, clean: findings.length === 0, note: 'Values are never printed. Pattern matching is heuristic: a clean result is not proof that no secret is present.'};
}
