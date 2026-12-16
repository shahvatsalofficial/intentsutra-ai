// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Suggests links. It never writes a link. A human runs link afterwards.
import {execFileSync} from 'node:child_process'; // intentsutra-allow-network: local git log, not a socket
import fs from 'node:fs';
import path from 'node:path';

const REQ = /\b(REQ-[A-Z0-9]+(?:-[A-Z0-9]+)*)\b/g;
const SKIP = new Set(['.git', 'node_modules', '.intentsutra', 'dist', 'coverage', 'documents']);

export function walkSource(root, {maxFiles = 400} = {}) {
  const out = [];
  const walk = dir => {
    if (out.length >= maxFiles) return;
    let entries = [];
    try { entries = fs.readdirSync(dir, {withFileTypes: true}); } catch { return; }
    for (const e of entries) {
      if (out.length >= maxFiles) return;
      if (SKIP.has(e.name)) continue;
      const full = path.join(dir, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) walk(full);
      else if (e.isFile()) {
        let text = '';
        try {
          const st = fs.statSync(full);
          if (st.size === 0 || st.size > 256 * 1024) continue;
          text = fs.readFileSync(full, 'utf8');
          if (text.includes('\u0000')) continue;
        } catch { continue; }
        out.push({file: path.relative(root, full).split(path.sep).join('/'), text});
      }
    }
  };
  walk(root);
  return out;
}

export function tagsIn(text) {
  return [...new Set([...String(text).matchAll(REQ)].map(m => m[1]))];
}

export function gitSubjects(root, gitImpl) {
  try {
    const out = (gitImpl ?? (() => execFileSync('git', ['log', '-n', '50', '--pretty=%s'], {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000})))();
    return String(out).split('\n').filter(Boolean);
  } catch { return []; }
}

export function suggestLinks(knownIds, files, subjects) {
  const known = new Set(knownIds);
  const suggestions = [];
  const seen = new Set();
  const add = (id, file, where) => {
    const key = `${id}\0${file}\0${where}`;
    if (seen.has(key)) return;
    seen.add(key);
    suggestions.push({id, file, where, inRegistry: known.has(id), command: known.has(id) ? `intentsutra link --id ${id} --kind code --ref ${file}` : null});
  };
  for (const f of files) for (const id of tagsIn(f.text)) add(id, f.file, 'file');
  for (const subject of subjects) for (const id of tagsIn(subject)) add(id, '(git log)', 'commit');
  return {dryRun: true, linked: false, suggestions};
}

export function orphans(files, linkedRefs) {
  const linked = new Set(linkedRefs);
  return files.filter(f => !tagsIn(f.text).length && !linked.has(f.file)).map(f => f.file);
}

export function coverageMatrix(requirements) {
  return requirements.map(r => {
    const kinds = new Set((r.links ?? []).filter(l => l.revision === r.revision).map(l => `${l.kind}:${l.outcome ?? ''}`));
    return {
      id: r.id,
      code: [...kinds].some(k => k.startsWith('code:')),
      test: [...kinds].some(k => k.startsWith('test')),
      passedRun: [...kinds].some(k => k.startsWith('test-run:passed')),
      release: [...kinds].some(k => k.startsWith('release:released'))
    };
  });
}

export function featureDrift(acceptance, featureText) {
  const wanted = (acceptance ?? []).map(a => String(a).trim()).filter(Boolean);
  const missing = wanted.filter(a => !featureText.includes(a));
  return {inSync: missing.length === 0, missing, approved: false};
}

export function precision(cases) {
  let tp = 0, fp = 0, fn = 0;
  for (const c of cases) {
    if (c.predicted && c.labeled) tp++;
    else if (c.predicted && !c.labeled) fp++;
    else if (!c.predicted && c.labeled) fn++;
  }
  const prec = tp + fp === 0 ? 1 : tp / (tp + fp);
  const rec = tp + fn === 0 ? 1 : tp / (tp + fn);
  return {tp, fp, fn, precision: prec, recall: rec, cases: cases.length};
}
