// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Workspace policy. It cannot drop the shipped human-approval rule. Ticket and PR links never satisfy a tier.
import fs from 'node:fs';
import path from 'node:path';
import {IntentError} from './errors.mjs';

export const PRESETS = {
  startup: {low: {evidence: ['code'], approvals: 1, minLevel: 'unbound'}, standard: {evidence: ['code', 'test-run'], approvals: 1, minLevel: 'local-capture'}, regulated: {evidence: ['code', 'test-run', 'release'], approvals: 2, minLevel: 'attested', sign: true}},
  balanced: {low: {evidence: ['code', 'test-run'], approvals: 1, minLevel: 'local-capture'}, standard: {evidence: ['code', 'test-run', 'release'], approvals: 1, minLevel: 'local-capture'}, regulated: {evidence: ['code', 'test-run', 'release'], approvals: 2, minLevel: 'attested', sign: true}},
  regulated: {low: {evidence: ['code', 'test-run', 'release'], approvals: 2, minLevel: 'attested'}, standard: {evidence: ['code', 'test-run', 'release'], approvals: 2, minLevel: 'attested', sign: true}, regulated: {evidence: ['code', 'test-run', 'release'], approvals: 2, minLevel: 'attested+verified', sign: true}}
};

const KINDS = new Set(['code', 'test', 'test-run', 'release']);

export function presetConfig(name) {
  const tiers = PRESETS[name];
  if (!tiers) throw new IntentError('Preset must be startup, balanced or regulated', 'INVALID_FLAG_VALUE');
  return {schema: 'intentsutra.config.v1', preset: name, tiers, tags: {payment: 'regulated', privacy: 'regulated', safety: 'regulated', security: 'regulated'}, adr: 'docs/adr/workspace-policy.md'};
}

export function loadWorkspaceConfig(workspace) {
  const file = path.join(workspace, '.intentsutra', 'config.json');
  if (!fs.existsSync(file)) return null;
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw new IntentError('config.json is not valid JSON', 'INVALID_INPUT'); }
  if (!data || !data.tiers || !data.tiers.standard) throw new IntentError('config.json needs tiers.standard', 'INVALID_INPUT');
  for (const tier of Object.values(data.tiers)) {
    if (!Array.isArray(tier.evidence) || tier.evidence.some(k => !KINDS.has(k))) throw new IntentError('A tier listed a kind that cannot satisfy a gate', 'INVALID_INPUT');
    if (!Number.isInteger(tier.approvals) || tier.approvals < 1) throw new IntentError('A tier needs at least one human approval', 'INVALID_INPUT');
  }
  return data;
}

export function tierOf(req, config) {
  const tags = new Set([...(req.tags ?? []), ...(req.constraints ?? [])].map(t => String(t).toLowerCase()));
  for (const [tag, tier] of Object.entries(config.tags ?? {})) if (tags.has(String(tag).toLowerCase())) return tier;
  return req.tier && config.tiers[req.tier] ? req.tier : 'standard';
}

export function gateStatus(req, config) {
  const name = tierOf(req, config);
  const tier = config.tiers[name];
  const links = (req.links ?? []).filter(l => l.revision === req.revision);
  const missing = tier.evidence.filter(kind => {
    if (kind === 'test-run') return !links.some(l => l.kind === 'test-run' && l.outcome === 'passed');
    if (kind === 'release') return !links.some(l => l.kind === 'release' && l.outcome === 'released');
    return !links.some(l => l.kind === kind);
  });
  const approvals = (req.approvals ?? []).filter(a => a.revision === req.revision).length;
  return {id: req.id, tier: name, missing, approvalsHave: approvals, approvalsNeed: tier.approvals, minLevel: tier.minLevel, sign: Boolean(tier.sign), open: missing.length > 0 || approvals < tier.approvals, enforcedByAudit: false, note: 'Shipped attest still needs code, a passed test-run and a release. This gate is additional and never treats a ticket or a PR as proof.'};
}
