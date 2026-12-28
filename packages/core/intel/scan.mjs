// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Offline intel scan. A missing bundle throws. It never returns a clean report for an unchecked tree.
import fs from 'node:fs';
import path from 'node:path';
import {IntentError} from '../errors.mjs';
import {load} from '../registry.mjs';
import {writeJsonAtomic} from '../common.mjs';
import {clockMs, freshness, intelPaths, loadInstalled} from './bundle.mjs';
import {matchPackage, packageHints} from './match.mjs';
import {parseDeps, walkFiles} from './lockfiles.mjs';
import {matchBulletins, parseInventory, toIcs} from './inventory.mjs';
import {loadRules, scanText, toSarif} from './rules.mjs';
import {toCycloneDx, toSpdx, toVex} from './sbom.mjs';

const CATS = [
  ['personal-data', /\b(?:personal data|pii|gdpr)\b/i],
  ['payment', /\b(?:payment|cardholder|pci)\b/i],
  ['retention', /\bretention\b/i],
  ['encryption', /\b(?:encrypt|tls)\b/i],
  ['region', /\b(?:data residency|region)\b/i]
];

function related(evidence, finding) {
  const e = String(evidence).replace(/\\/g, '/');
  const f = String(finding).replace(/\\/g, '/');
  if (e === f) return true;
  const dir = p => p.split('/').slice(0, -1).join('/');
  if (dir(e) === dir(f)) return true;
  if (!e.includes('/') || !f.includes('/')) return true;
  return e.startsWith(`${dir(f)}/`) || f.startsWith(`${dir(e)}/`);
}

function compromised(files, names) {
  const set = new Set((names ?? []).map(s => String(s).toLowerCase()));
  const hits = [];
  for (const {file, text} of files) {
    const re = /uses:\s*([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)@/g;
    let m;
    while ((m = re.exec(text))) if (set.has(m[1].toLowerCase())) hits.push({file, action: m[1]});
  }
  return hits;
}

function attach(requirements, packages, rules) {
  return requirements.map(r => {
    const text = [r.title, r.behavior, ...(r.acceptance ?? []), ...(r.constraints ?? [])].join('\n');
    const categories = CATS.filter(([, re]) => re.test(text)).map(([name]) => name);
    const refs = (r.links ?? []).filter(l => l.kind === 'code' || l.kind === 'test' || l.kind === 'test-run').map(l => l.ref);
    const packageHits = packages.filter(p => p.state === 'affected' && refs.some(ref => related(ref, p.file)));
    const ruleHits = rules.filter(hit => refs.some(ref => related(ref, hit.file)));
    return {id: r.id, revision: r.revision, categories, atRisk: packageHits.length > 0 || ruleHits.length > 0, packages: packageHits.map(p => p.advisory), rules: ruleHits.map(h => h.id)};
  });
}

export function scanWorkspace(workspace, {nowMs = clockMs(), allowStale = false} = {}) {
  const installed = loadInstalled(workspace);
  if (!installed) throw new IntentError('No intel bundle. This is not a clean scan. Run intel-sync.', 'INVALID_INPUT');
  const fresh = freshness(installed.bundle, nowMs);
  const files = walkFiles(workspace);
  const deps = parseDeps(files);
  const popular = installed.bundle.popularNames ?? [];
  const packages = deps.map(dep => {
    const match = matchPackage(dep, installed.bundle);
    const hints = packageHints(dep, popular);
    return {...match, file: dep.file, requested: dep.requested, hints};
  });
  const hints = packages.flatMap(p => p.hints.map(h => ({...h, name: p.name, file: p.file})));
  const inventory = parseInventory(files, installed.bundle.eol, nowMs);
  const bulletins = matchBulletins(inventory, installed.bundle.bulletins);
  const rules = loadRules();
  const perFile = files.flatMap(f => scanText(rules, f.text, f.file));
  const actions = compromised(files, installed.bundle.compromisedActions);
  let requirements = [];
  try { requirements = attach(load(workspace).reg.requirements, packages, perFile); }
  catch (err) { if (err.code !== 'NOT_INITIALIZED' && err.code !== 'INVALID_REGISTRY') throw err; }
  const blocked = Boolean((fresh.stale && !allowStale)
    || packages.some(p => p.state === 'affected')
    || hints.some(h => h.severity === 'high' || h.severity === 'critical')
    || inventory.some(item => item.eol && item.eol.state === 'end-of-life')
    || perFile.some(rule => rule.maturity === 'stable' && (rule.severity === 'high' || rule.severity === 'critical'))
    || actions.length || bulletins.length);
  return {
    evaluated: true,
    blocked,
    allowStale,
    freshness: fresh,
    sources: installed.bundle.sources,
    packages,
    hints,
    inventory,
    bulletins,
    rules: perFile,
    compromised: actions,
    requirements,
    note: 'not-in-bundle means this bundle has no row for that name. It is not a statement that no issue exists.'
  };
}

export function renderScan(report, format, version) {
  if (format === 'sarif') return toSarif([...report.rules, ...report.compromised.map(c => ({id: 'compromised-action', severity: 'critical', message: `Compromised action ${c.action}`, safe: 'Remove the action', file: c.file, line: 1}))], version);
  if (format === 'ics') return toIcs(report.inventory);
  if (format === 'json' || !format) return report;
  throw new IntentError('--format must be json, sarif or ics', 'INVALID_FLAG_VALUE');
}

export function sbomFor(workspace, format, timestamp) {
  const report = scanWorkspace(workspace, {allowStale: true});
  const deps = report.packages.map(p => ({ecosystem: p.ecosystem, name: p.name, version: p.version}));
  const sbom = format === 'spdx' ? toSpdx(deps, {timestamp}) : format === 'cyclonedx' || !format ? {...toCycloneDx(deps, report.packages, {timestamp}), vex: toVex(report.packages)} : null;
  if (!sbom) throw new IntentError('--format must be cyclonedx or spdx', 'INVALID_FLAG_VALUE');
  return {sbom, freshness: report.freshness, blocked: report.blocked, note: report.note};
}

function recordHistory(workspace, report) {
  const dir = intelPaths(workspace).history;
  fs.mkdirSync(dir, {recursive: true});
  const previousNames = fs.readdirSync(dir).filter(name => /^\d{6}\.json$/.test(name)).sort();
  const previous = previousNames.length ? JSON.parse(fs.readFileSync(path.join(dir, previousNames.at(-1)), 'utf8')) : null;
  const affected = report.packages.filter(p => p.state === 'affected').map(p => p.advisory);
  const current = {sequence: report.freshness.sequence, generatedAt: report.freshness.generatedAt, affected};
  writeJsonAtomic(path.join(dir, `${String(current.sequence).padStart(6, '0')}.json`), current);
  return {
    added: affected.filter(id => !previous || !previous.affected.includes(id)),
    removed: previous ? previous.affected.filter(id => !affected.includes(id)) : []
  };
}

export function buildBrief(workspace, nowMs = clockMs()) {
  const report = scanWorkspace(workspace, {nowMs, allowStale: true});
  const changed = recordHistory(workspace, report);
  return {
    generatedAt: report.freshness.generatedAt,
    ageDays: report.freshness.ageDays,
    stale: report.freshness.stale,
    affected: report.packages.filter(p => p.state === 'affected').length,
    notInBundle: report.packages.filter(p => p.state === 'not-in-bundle').length,
    noKnownIssue: report.packages.filter(p => p.state === 'no-known-issue').length,
    unknownVersion: report.packages.filter(p => p.state === 'unknown-version').length,
    endOfLife: report.inventory.filter(item => item.eol && item.eol.state === 'end-of-life').map(item => `${item.product} ${item.version}`),
    rules: report.rules.length,
    requirementsAtRisk: report.requirements.filter(row => row.atRisk).map(row => row.id),
    changed,
    blocked: report.blocked || report.freshness.stale,
    note: report.note
  };
}

export function whatChanged(workspace) {
  const dir = intelPaths(workspace).history;
  if (!fs.existsSync(dir)) return {evaluated: false, answer: 'No earlier brief. Run intel-brief first.'};
  const names = fs.readdirSync(dir).filter(name => /^\d{6}\.json$/.test(name)).sort();
  if (names.length < 2) return {evaluated: true, answer: 'Only one brief is stored. Nothing to compare yet.'};
  const older = JSON.parse(fs.readFileSync(path.join(dir, names.at(-2)), 'utf8'));
  const newer = JSON.parse(fs.readFileSync(path.join(dir, names.at(-1)), 'utf8'));
  const added = newer.affected.filter(id => !older.affected.includes(id));
  const removed = older.affected.filter(id => !newer.affected.includes(id));
  return {evaluated: true, added, removed, answer: `Added ${added.length}, removed ${removed.length}.`};
}

export function writeInside(workspace, file, text) {
  const root = fs.realpathSync(workspace);
  const dest = path.resolve(root, file);
  if (dest !== root && !dest.startsWith(root + path.sep)) throw new IntentError('Path escapes approved workspace', 'PATH_ESCAPE');
  fs.mkdirSync(path.dirname(dest), {recursive: true});
  fs.writeFileSync(dest, typeof text === 'string' ? text : JSON.stringify(text, null, 2) + '\n');
  return dest;
}
