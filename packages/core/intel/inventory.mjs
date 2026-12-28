// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Tech-stack inventory and end-of-life. A product missing from the bundle is "not-in-bundle".
const IMAGES = [
  ['node', 'nodejs'], ['python', 'python'], ['postgres', 'postgresql'], ['postgresql', 'postgresql'],
  ['mysql', 'mysql'], ['mariadb', 'mariadb'], ['mongo', 'mongodb'], ['redis', 'redis'],
  ['golang', 'go'], ['go', 'go'], ['nginx', 'nginx'], ['ubuntu', 'ubuntu'],
  ['eclipse-temurin', 'java'], ['amazoncorretto', 'java']
];

export function matchEol(product, version, rows, nowMs) {
  if (nowMs == null) {
    const raw = process.env.INTENTSUTRA_TEST_DATE;
    const n = raw ? Date.parse(raw) : NaN;
    nowMs = Number.isFinite(n) ? n : Date.now();
  }
  const list = (rows ?? []).filter(r => r.product === product);
  if (!list.length) return {state: 'not-in-bundle', product, version};
  const raw = String(version ?? '');
  const major = raw.split('.')[0];
  const row = list.find(r => r.cycle === raw || r.cycle === major || raw.startsWith(`${r.cycle}.`));
  if (!row) return {state: 'not-in-bundle', product, version};
  const at = Date.parse(row.eol);
  const ended = !Number.isNaN(at) && at < nowMs;
  return {state: ended ? 'end-of-life' : 'supported', product, version, cycle: row.cycle, eol: row.eol, latest: row.latest ?? null};
}

function add(out, row) { if (row.product && row.version) out.push(row); }

export function parseInventory(files, eolRows, nowMs) {
  if (nowMs == null) {
    const raw = process.env.INTENTSUTRA_TEST_DATE;
    const n = raw ? Date.parse(raw) : NaN;
    nowMs = Number.isFinite(n) ? n : Date.now();
  }
  const out = [];
  for (const {file, text} of files) {
    const base = file.split('/').pop();
    if (base === 'Dockerfile' || base.endsWith('.dockerfile')) {
      const re = /^FROM\s+(?:[^\s/]+\/)?([A-Za-z0-9._-]+)(?::([A-Za-z0-9._-]+))?/gm;
      let m;
      while ((m = re.exec(text))) {
        const product = IMAGES.find(([image]) => image === m[1])?.[1];
        const tag = (m[2] || '').split('-')[0];
        if (product && tag && tag !== 'latest') add(out, {product, version: tag, file, source: 'dockerfile'});
      }
    }
    if (base === 'package.json') {
      try {
        const json = JSON.parse(text);
        const node = json.engines && json.engines.node;
        const major = String(node ?? '').match(/(\d+)/);
        if (major) add(out, {product: 'nodejs', version: major[1], file, source: 'package.json'});
      } catch { /* manifest already reported by the lockfile reader */ }
    }
    if (base === 'go.mod') {
      const m = text.match(/^go\s+(\d+\.\d+(?:\.\d+)?)/m);
      if (m) add(out, {product: 'go', version: m[1], file, source: 'go.mod'});
    }
    if (base === '.python-version' || base === 'runtime.txt') {
      const m = text.match(/(\d+\.\d+(?:\.\d+)?)/);
      if (m) add(out, {product: 'python', version: m[1], file, source: base});
    }
    if (/\.(?:tf|ya?ml|json)$/.test(base)) {
      const m = text.match(/python3\.\d+/);
      if (m) add(out, {product: 'lambda-runtime', version: m[0], file, source: 'serverless'});
    }
  }
  return out.map(item => ({...item, eol: item.product === 'lambda-runtime' ? null : matchEol(item.product, item.version, eolRows, nowMs)}));
}

export function matchBulletins(items, bulletins) {
  const hits = [];
  for (const item of items) for (const b of bulletins ?? []) {
    if (item.version && (item.version === b.match || item.product === b.service && String(item.version).includes(b.match))) {
      hits.push({file: item.file, provider: b.provider, summary: b.summary, date: b.date, match: b.match});
    }
  }
  return hits;
}

export function toIcs(items) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//IntentSutra AI//Intel EOL//EN'];
  for (const item of items) {
    if (!item.eol || item.eol.state === 'not-in-bundle' || !item.eol.eol) continue;
    const day = item.eol.eol.replace(/-/g, '');
    if (!/^\d{8}$/.test(day)) continue;
    lines.push('BEGIN:VEVENT', `UID:${item.product}-${item.eol.cycle}@intentsutra`, `DTSTART;VALUE=DATE:${day}`, `SUMMARY:${item.product} ${item.eol.cycle} end of life`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
