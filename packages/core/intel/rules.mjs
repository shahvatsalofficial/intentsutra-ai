// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Data-driven config rules. Maturity stable rules must not hit the known-good set.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {IntentError} from '../errors.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

function compile(row) {
  if (!row || typeof row.pattern !== 'string' || typeof row.id !== 'string') throw new IntentError('Intel rule is missing id or pattern', 'INVALID_INPUT');
  if (/\)\+|\*\)|\}\+/.test(row.pattern)) throw new IntentError(`Intel rule ${row.id} has a nested quantifier`, 'INVALID_INPUT');
  let re;
  try { re = new RegExp(row.pattern, 'i'); } catch { throw new IntentError(`Intel rule ${row.id} is not a valid pattern`, 'INVALID_INPUT'); }
  return {...row, re};
}

export function loadRules() {
  return ['databases.json', 'cloud.json', 'pipelines.json'].flatMap(name => {
    const rows = JSON.parse(fs.readFileSync(path.join(HERE, 'rules', name), 'utf8'));
    if (!Array.isArray(rows)) throw new IntentError(`${name} is not a rule list`, 'INVALID_INPUT');
    return rows.map(compile);
  });
}

export function scanText(rules, text, file) {
  const hits = [];
  const lower = String(file).toLowerCase();
  for (const rule of rules) {
    if (Array.isArray(rule.fileIncludes) && !rule.fileIncludes.some(s => lower.includes(String(s).toLowerCase()))) continue;
    const idx = text.search(rule.re);
    if (idx === -1) continue;
    hits.push({
      id: rule.id, maturity: rule.maturity, severity: rule.severity, family: rule.family,
      engines: rule.engines, file, line: text.slice(0, idx).split('\n').length,
      message: rule.message, safe: rule.safe, citation: rule.citation
    });
  }
  return hits;
}

export function falsePositives(rules, files) {
  const stable = rules.filter(r => r.maturity === 'stable');
  return files.flatMap(f => scanText(stable, f.text, f.file));
}

export function toSarif(hits, version) {
  const rules = [...new Map(hits.map(h => [h.id, {id: h.id, shortDescription: {text: h.message}, help: {text: h.safe ?? ''}}])).values()];
  return {
    version: '2.1.0',
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    runs: [{
      tool: {driver: {name: 'intentsutra-ai', version, rules}},
      results: hits.map(h => ({
        ruleId: h.id,
        level: h.severity === 'high' || h.severity === 'critical' ? 'error' : 'warning',
        message: {text: h.message},
        locations: [{physicalLocation: {artifactLocation: {uri: h.file}, region: {startLine: h.line, snippet: {text: h.safe ?? ''}}}}]
      }))
    }]
  };
}
