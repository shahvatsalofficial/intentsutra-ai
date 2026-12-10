// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import {load, activeSet} from './registry.mjs';
import {verifyAudit} from './audit.mjs';
import {inside, readFileBounded, sha256} from './common.mjs';

export function traceRequirement(r, root) {
  const voidedLinks = activeSet(r, 'link'), voidedApprovals = activeSet(r, 'approval'), voidedAttestations = activeSet(r, 'attestation');
  const numbered = r.links.map((l, i) => ({...l, n: i + 1}));
  const live = numbered.filter((_, i) => !voidedLinks.has(i));
  const rawCurrent = live.filter(l => l.revision === r.revision), stale = live.filter(l => l.revision !== r.revision);
  const current = rawCurrent.map(l => {
    if (!l.sha256 || !root) return {...l, integrity: l.sha256 ? 'not-rechecked' : 'reference-only'};
    try {
      const actual = sha256(readFileBounded(inside(root, l.ref), l.kind === 'test-run' ? 20 * 1024 * 1024 : undefined));
      return {...l, integrity: actual === l.sha256 ? 'hash-match' : 'hash-mismatch'};
    } catch { return {...l, integrity: 'missing-or-unsafe'}; }
  });
  const valid = l => !l.sha256 || l.integrity === 'hash-match';
  const approved = r.approvals.some((a, i) => !voidedApprovals.has(i) && a.revision === r.revision);
  const attested = (r.attestations ?? []).some((a, i) => !voidedAttestations.has(i) && a.revision === r.revision);
  const code = current.some(l => l.kind === 'code' && l.sha256 && valid(l)), testFile = current.some(l => l.kind === 'test' && l.sha256 && valid(l));
  const testRun = current.some(l => l.kind === 'test-run' && l.outcome === 'passed' && valid(l)), release = current.some(l => l.kind === 'release' && l.outcome === 'released' && valid(l));
  const ticketOrPr = current.filter(l => ['ticket', 'pr'].includes(l.kind)).length;
  let state = 'needs-stakeholder-approval';
  if (approved) {
    state = 'approved-unverified';
    if (current.length) state = 'partial-evidence';
    if (code && testRun && release) state = 'human-review-required';
    if (code && testRun && release && attested) state = 'human-attested-evidence-linked';
  }
  return {
    id: r.id, title: r.title, revision: r.revision, contentHash: r.contentHash, approval: approved ? 'self-attested' : 'not-approved', state,
    coverage: {codeObserved: !!code, testFileObserved: !!testFile, importedTestPass: !!testRun, importedReleaseClaim: !!release, humanAttestation: !!attested, ticketOrPrReferences: ticketOrPr},
    currentEvidence: current.map(l => ({n: l.n, kind: l.kind, ref: l.ref, sha256: l.sha256 ?? null, outcome: l.outcome, provenance: l.provenance, integrity: l.integrity, ...(l.testSummary ? {testSummary: l.testSummary} : {})})),
    staleEvidenceCount: stale.length,
    voided: (r.voids ?? []).map(v => ({target: v.target, n: v.index + 1, reason: v.reason, reviewer: v.reviewer, time: v.time, ...(v.replacedByLink !== undefined ? {replacedByLink: v.replacedByLink + 1} : {})})),
    unansweredQuestions: r.questions.map(x => x.question),
    caveat: 'References and imported results do not independently establish implementation, test execution, or release completion.'
  };
}

export function trace(workspace) {
  const {s, reg} = load(workspace);
  const rows = reg.requirements.map(r => traceRequirement(r, s.root));
  const audit = verifyAudit(s.audit);
  return {
    schemaVersion: '1.0', projectId: reg.projectId,
    summary: {total: rows.length, approved: rows.filter(x => x.approval === 'self-attested').length, humanAttested: rows.filter(x => x.state === 'human-attested-evidence-linked').length, unverified: rows.filter(x => x.state !== 'human-attested-evidence-linked').length, unansweredQuestions: rows.reduce((a, r) => a + r.unansweredQuestions.length, 0)},
    audit: {valid: audit.valid, events: audit.count},
    requirements: rows,
    disclaimer: 'This is a traceability and evidence review, not an automatic completion, certification or compliance determination.'
  };
}

export function impact(workspace, id) {
  const {reg} = load(workspace);
  const r = reg.requirements.find(x => x.id === id);
  if (!r) return null;
  const vl = activeSet(r, 'link'), va = activeSet(r, 'approval'), vt = activeSet(r, 'attestation');
  return {
    id, revision: r.revision, history: r.history.map(h => ({revision: h.revision, contentHash: h.contentHash, changedAt: h.changedAt})),
    staleApprovals: r.approvals.filter((a, i) => !va.has(i) && a.revision !== r.revision).length,
    staleEvidence: r.links.map((l, i) => ({...l, n: i + 1, i})).filter(l => !vl.has(l.i) && l.revision !== r.revision).map(l => ({n: l.n, kind: l.kind, ref: l.ref, revision: l.revision})),
    staleAttestations: r.attestations.filter((a, i) => !vt.has(i) && a.revision !== r.revision).length,
    action: 'Re-review and relink evidence for the current revision; never carry forward completion.'
  };
}
