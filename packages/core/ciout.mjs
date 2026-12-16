// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import {execFileSync} from 'node:child_process'; // intentsutra-allow-network: local git diff, not a socket
import {escapeHtml} from './common.mjs';
import {IntentError} from './errors.mjs';

export function changedFiles(root, ref, gitImpl) {
  if (!/^[\w./-]{1,80}$/.test(ref) || ref.includes('..')) throw new IntentError('git ref is not accepted', 'INVALID_INPUT');
  try {
    const out = (gitImpl ?? (() => execFileSync('git', ['diff', '--name-only', ref], {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 4000})))();
    return String(out).split('\n').map(s => s.trim()).filter(Boolean);
  } catch { return []; }
}

export function touchedRequirements(requirements, files) {
  const set = new Set(files);
  return requirements.filter(r => (r.links ?? []).some(l => set.has(l.ref))).map(r => r.id);
}

export function ratchet(current, baseline) {
  const old = new Set(baseline);
  const added = current.filter(id => !old.has(id));
  return {added, failed: added.length > 0};
}

export function toJunit(checks) {
  const cases = checks.map(c => c.status === 'fail'
    ? `<testcase name="${escapeHtml(c.id)}"><failure message="${escapeHtml(c.note)}"></failure></testcase>`
    : `<testcase name="${escapeHtml(c.id)}"></testcase>`).join('');
  const fails = checks.filter(c => c.status === 'fail').length;
  return `<?xml version="1.0"?><testsuite name="intentsutra" tests="${checks.length}" failures="${fails}">${cases}</testsuite>\n`;
}

export function auditSarif(checks) {
  return {
    version: '2.1.0',
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    runs: [{tool: {driver: {name: 'intentsutra', rules: checks.map(c => ({id: c.id, shortDescription: {text: c.title}}))}}, results: checks.filter(c => c.status === 'fail').map(c => ({ruleId: c.id, level: 'error', message: {text: c.note}}))}]
  };
}

export function jobSummary(report) {
  const lines = [`## IntentSutra ${report.verdict}`, '', `| Check | Status |`, `|---|---|`];
  for (const c of report.checks ?? []) lines.push(`| ${c.id} | ${c.status} |`);
  return lines.join('\n') + '\n';
}
