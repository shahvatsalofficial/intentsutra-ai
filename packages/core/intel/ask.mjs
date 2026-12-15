// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Keyword router. No model call. Bundle text is returned inside quotes.
import {load} from '../registry.mjs';
import {traceRequirement} from '../trace.mjs';
import {workspaceState} from '../common.mjs';
import {loadInstalled} from './bundle.mjs';
import {matchPackage} from './match.mjs';
import {matchEol} from './inventory.mjs';
import {loadRules} from './rules.mjs';

export function quoteUntrusted(text, max = 400) {
  const clean = String(text ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max);
  return `"${clean.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export function ask(workspace, question) {
  const q = String(question ?? '').slice(0, 500);
  const installed = loadInstalled(workspace);
  if (!installed) return {evaluated: false, model: false, answer: 'No intel bundle. This is not a clean answer. Run intel-sync.'};
  const cve = q.match(/\bCVE-\d{4}-\d{4,7}\b/i);
  if (cve) {
    const id = cve[0].toLowerCase();
    const hit = installed.bundle.advisories.find(a => a.id.toLowerCase() === id || (a.aliases ?? []).some(alias => String(alias).toLowerCase() === id));
    if (!hit) return {evaluated: true, model: false, answer: `${cve[0]} is not in this bundle. That is not a statement that no issue exists.`};
    return {evaluated: true, model: false, quoted: true, answer: `${hit.id} ${quoteUntrusted(hit.summary)}`};
  }
  const eol = q.match(/\b(?:eol|end of life)\s+([a-z0-9.+-]+)\s+([0-9][0-9.]*)/i);
  if (eol) {
    const row = matchEol(eol[1].toLowerCase(), eol[2], installed.bundle.eol);
    return {evaluated: true, model: false, answer: `${eol[1]} ${eol[2]} is ${row.state} in this bundle.`};
  }
  const pkg = q.match(/\b(?:package|dep|library)\s+([A-Za-z0-9_./:@-]{1,100})/i);
  if (pkg) {
    const match = matchPackage({ecosystem: 'npm', name: pkg[1], version: null}, installed.bundle);
    return {evaluated: true, model: false, answer: `${pkg[1]} is ${match.state} in this bundle.`};
  }
  const req = q.match(/\bREQ-[A-Z0-9-]{1,40}\b/);
  if (req) {
    try {
      const found = load(workspace).reg.requirements.find(row => row.id === req[0]);
      if (!found) return {evaluated: true, model: false, answer: `${req[0]} is not in this registry.`};
      const traced = traceRequirement(found, workspaceState(workspace).root);
      return {evaluated: true, model: false, answer: `${found.id} state ${traced.state}.`};
    } catch (err) {
      if (err.code === 'NOT_INITIALIZED') return {evaluated: false, model: false, answer: 'No registry. Run init first.'};
      throw err;
    }
  }
  return {evaluated: true, model: false, answer: 'Ask about a CVE id, a package name, an end-of-life product, or a requirement id. No model was called.'};
}

export function explainFinding(id) {
  const rule = loadRules().find(row => row.id === id);
  if (!rule) return {evaluated: true, model: false, answer: `${id} is not a shipped rule.`};
  return {evaluated: true, model: false, quoted: true, answer: `${rule.id} ${quoteUntrusted(rule.message)} Safe form: ${quoteUntrusted(rule.safe)}`};
}
