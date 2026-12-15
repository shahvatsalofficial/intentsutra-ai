// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Audit stays evidence-integrity. These checks are visible and do not invent a silent pass.
import {loadInstalled} from './bundle.mjs';
import {parseInventory} from './inventory.mjs';
import {walkFiles} from './lockfiles.mjs';
import {loadRules, scanText} from './rules.mjs';

export function auditEol(workspace) {
  let installed;
  try { installed = loadInstalled(workspace); }
  catch (err) { return {failures: [`Intel bundle could not be verified: ${err.message}`], passNote: '', limitation: 'A bundle that fails verification is not a clean end-of-life result.'}; }
  if (!installed) return {failures: [], passNote: 'Not evaluated: no intel bundle is installed', limitation: 'A missing bundle is not a clean end-of-life result. Run intel-sync, then audit again.'};
  const files = walkFiles(workspace);
  const inventory = parseInventory(files, installed.bundle.eol);
  const failures = inventory.filter(item => item.eol && item.eol.state === 'end-of-life').map(item => `${item.file}: ${item.product} ${item.version} is past end of life (${item.eol.eol})`);
  return {failures, passNote: failures.length ? '' : 'No end-of-life runtime found in the files this audit can see', limitation: 'End-of-life data comes from the signed bundle. It is not a live query of endoflife.date.'};
}

export function auditPipelines(workspace, rows) {
  const hasTestRun = rows.some(({t}) => t.currentEvidence.some(e => e.kind === 'test-run'));
  if (!hasTestRun) return {failures: [], passNote: 'No imported test-run evidence', limitation: 'Pipeline integrity is checked only when a test-run is linked.'};
  const files = walkFiles(workspace).filter(f => /\.(?:ya?ml)$/i.test(f.file) || /(Dockerfile|Jenkinsfile|compose)/i.test(f.file));
  if (!files.length) return {failures: [], passNote: 'No pipeline file was found', limitation: 'Imported test results were not checked against a pipeline file. This is not a clean pipeline result.'};
  const rules = loadRules().filter(rule => rule.family === 'pipeline' && rule.maturity === 'stable' && (rule.severity === 'high' || rule.severity === 'critical'));
  const hits = files.flatMap(f => scanText(rules, f.text, f.file));
  return {failures: hits.map(hit => `${hit.file}:${hit.line} ${hit.id} ${hit.message}`), passNote: 'Pipeline files next to imported test results have no stable high result-hiding rule', limitation: 'This is a pattern check. It does not run the pipeline.'};
}
