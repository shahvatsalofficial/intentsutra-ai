// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Match a resolved package version to the signed bundle.
// "not-in-bundle" is not "no known issue". An unparsed version is "unknown-version", never clean.

function parts(v) {
  const m = String(v ?? '').trim().match(/^v?(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?$/);
  if (!m) return null;
  return {n: [Number(m[1]), Number(m[2]), Number(m[3])], pre: Boolean(m[4])};
}
function cmp(a, b) {
  for (let i = 0; i < 3; i++) if (a.n[i] !== b.n[i]) return a.n[i] - b.n[i];
  if (a.pre !== b.pre) return a.pre ? -1 : 1;
  return 0;
}
function inRange(version, range) {
  const have = parts(version);
  const intro = parts(range.introduced || '0.0.0');
  if (!have || !intro) return null;
  if (cmp(have, intro) < 0) return false;
  if (range.fixed) {
    const fixed = parts(range.fixed);
    if (!fixed) return null;
    return cmp(have, fixed) < 0;
  }
  return true;
}

export function matchPackage(dep, bundle) {
  const name = String(dep.name || '').toLowerCase();
  const ecosystem = String(dep.ecosystem || '').toLowerCase();
  const rows = (bundle.advisories ?? []).filter(a => String(a.ecosystem).toLowerCase() === ecosystem && String(a.name).toLowerCase() === name);
  if (!rows.length) return {state: 'not-in-bundle', name: dep.name, ecosystem: dep.ecosystem, version: dep.version ?? null, advisories: []};
  if (!dep.version) return {state: 'unknown-version', name: dep.name, ecosystem: dep.ecosystem, version: null, reason: 'no resolved version', advisories: rows.map(a => a.id)};
  let affected = null;
  let unknown = null;
  for (const adv of rows) {
    if (adv.malicious === true) { affected = adv; break; }
    const ranges = Array.isArray(adv.ranges) ? adv.ranges : [];
    if (!ranges.length) { unknown = adv; continue; }
    let decided = false;
    for (const range of ranges) {
      const hit = inRange(dep.version, range);
      if (hit === null) { unknown = adv; decided = true; break; }
      if (hit) { affected = adv; decided = true; break; }
      decided = true;
    }
    if (affected) break;
    if (!decided) unknown = adv;
  }
  if (affected) {
    return {
      state: 'affected', name: dep.name, ecosystem: dep.ecosystem, version: dep.version,
      severity: affected.severity ?? (affected.malicious ? 'critical' : 'high'),
      malicious: affected.malicious === true, kev: affected.kev === true, epss: affected.epss ?? null,
      advisory: affected.id, summary: affected.summary, advisories: [affected.id]
    };
  }
  if (unknown) return {state: 'unknown-version', name: dep.name, ecosystem: dep.ecosystem, version: dep.version, reason: 'advisory has no comparable range', advisories: [unknown.id]};
  return {state: 'no-known-issue', name: dep.name, ecosystem: dep.ecosystem, version: dep.version, advisories: rows.map(a => a.id)};
}

export function distance(a, b) {
  const d = Array.from({length: a.length + 1}, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

const GIT_URL = /^(?:git\+|git:|github:|file:|https?:\/\/).+/i;

export function packageHints(dep, popularNames) {
  const hints = [];
  const requested = String(dep.requested ?? '');
  const version = String(dep.version ?? '');
  if (GIT_URL.test(requested) || GIT_URL.test(version)) hints.push({id: 'git-url', severity: 'high', message: 'Dependency is a git, file or http URL, not a registry version'});
  if (requested === '*' || requested === 'latest' || /^(?:main|master|HEAD)$/i.test(requested)) hints.push({id: 'unpinned', severity: 'high', message: 'Dependency is not pinned to a version'});
  if (Array.isArray(dep.installScripts) && dep.installScripts.length) hints.push({id: 'install-script', severity: 'high', message: `package.json runs ${dep.installScripts.join(', ')}`});
  if (dep.missingLock) hints.push({id: 'missing-lock', severity: 'high', message: 'Dependency is declared but no lockfile pins it'});
  const popular = (popularNames ?? []).map(n => String(n).toLowerCase());
  const name = String(dep.name || '').toLowerCase();
  if (name.length >= 4 && !popular.includes(name)) {
    let best = null;
    for (const p of popular) {
      const n = distance(name, p);
      if (best === null || n < best) best = n;
    }
    if (best === 1) hints.push({id: 'typosquat', severity: 'high', message: 'Package name is one edit from a popular name'});
  }
  return hints;
}
