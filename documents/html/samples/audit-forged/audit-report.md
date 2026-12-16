# IntentSutra AI — Independent Audit Report

**Verdict: FAIL** · Project `intent-847544591e` · Generated 2026-12-15T20:59:35.545Z

Seal (SHA-256): `28f47fe2f9b5c58776d72673249df9cee930e7725fb90b062c3ffb3466e7d279`

Requirements 5 · Checks 20 · Passed 18 · Failed 2 · Audit events 8 · Human-attested 0

> This is an evidence-integrity review. It is not a certification, a compliance opinion or proof that any requirement is implemented.

## Checks

| ID | Check | Severity | Result | Detail |
| --- | --- | --- | --- | --- |
| AUD-01 | Audit hash chain is intact | critical | PASS | 8 event(s) chain-verified from GENESIS |
| AUD-02 | Requirement content hashes match their recorded fields | high | PASS | 5 requirement(s) re-hashed |
| AUD-03 | Current-revision evidence files still match their recorded SHA-256 | high | PASS | No evidence drift detected |
| AUD-04 | No false completion: every attested requirement has current approval, code, passed test-run and release evidence | critical | PASS | 0 attested requirement(s) re-derived |
| AUD-05 | Approvals and attestations are bound to a valid revision | high | PASS | All approvals/attestations reference existing revisions |
| AUD-06 | Imported test and release claims keep their "not independently verified" label | high | PASS | No imported claim has been upgraded |
| AUD-07 | A verified identity is accepted only when the approval signature checks | high | PASS | Unsigned approvals stay identityVerified=false. identityVerified=true has a signature that verifies |
| AUD-08 | Registry state is explained by the audit log (no silent edits) | critical | FAIL | 1 violation(s) |
| AUD-09 | Source files are classified untrusted and hash-pinned | medium | PASS | All sources carry untrusted-input label and SHA-256 |
| AUD-10 | Stale evidence is visible, not silently reused | info | PASS | 3 stale link(s) preserved as history across 1 requirement(s) |
| AUD-11 | Evidence gaps and proof-by-proxy risks | medium | FAIL | 1 violation(s) |
| AUD-12 | No hidden Unicode (tag characters, bidi controls, zero-width) in stored text | high | PASS | 5 requirement(s) scanned |
| AUD-13 | Passed test runs re-parse from their files (no empty, zero-test or all-skipped passes) | high | PASS | Every parsed test-run still yields its recorded outcome |
| AUD-14 | Revoked items never count toward approval or attestation | high | PASS | All revocations are consistent and none is counted |
| AUD-15 | Shipped approval policy keeps its safety invariants | critical | PASS | approval-gates.json requires human approval and never infers completion |
| AUD-16 | No secret-like values stored in requirements or approvals | high | PASS | No secret patterns found in stored text |
| AUD-17 | Test outcomes were parsed, not typed by hand | medium | PASS | No hand-typed test outcomes |
| AUD-18 | End-of-life in scanned files is evaluated when an intel bundle is installed | high | PASS | Not evaluated: no intel bundle is installed |
| AUD-19 | Imported test results are not paired with a result-hiding pipeline | high | PASS | No imported test-run evidence |
| AUD-20 | Approvals are by someone on the approver list when trust.json exists | high | PASS | Not evaluated: no trust.json is installed |

## Findings

### AUD-08 — Registry state is explained by the audit log (no silent edits) (critical)

- REQ-TEAM-001: registry has 2 approvals but audit log records 1

### AUD-11 — Evidence gaps and proof-by-proxy risks (medium)

- REQ-TEAM-001: approved with 2 unanswered question(s)

## Requirements

| ID | Rev | State | Stale links | Open questions |
| --- | ---: | --- | ---: | ---: |
| REQ-TEAM-001 | 2 | approved-unverified | 3 | 2 |
| REQ-TEAM-002 | 1 | needs-stakeholder-approval | 0 | 2 |
| REQ-TEAM-003 | 1 | needs-stakeholder-approval | 0 | 2 |
| REQ-TEAM-004 | 1 | needs-stakeholder-approval | 0 | 2 |
| REQ-TEAM-005 | 1 | needs-stakeholder-approval | 0 | 2 |

## Limitations

- Local reviewer identity is self-attested; there is no SSO. The seal is a plain hash: it detects accidental edits, not forgery. Only a signature (audit --sign) checked with the signer's public key, or verify --against-workspace, can show who made a report or that it matches the workspace.
- Imported test-run and release outcomes are user-supplied claims; this tool never executes tests.
- The audit chain is tamper-evident for edits, not tamper-proof against a full rewrite.
- Secret redaction is heuristic. A PASS verdict is not a certification, legal opinion or proof that software is correct.
- AUD-18 and AUD-19 do not fail a workspace that has no intel bundle or no pipeline file. The note says not evaluated. intel-scan fails closed when the bundle is missing.
- AUD-20 does not fail a workspace that has no trust.json. The note says not evaluated.

### Per-check limits

- AUD-01: A local hash chain detects edits and mid-file deletion, not truncation of the newest events or a full rewrite by someone with write access.
- AUD-03: A hash match proves the file is unchanged since linking; it does not prove the file demonstrates the requirement.
- AUD-08: Consistency is checked by counts per requirement, not by cryptographic binding of each registry field.
- AUD-12: Look-alike letters from other scripts are refused on import but are not re-scanned here.
- AUD-16: Pattern matching is heuristic; a clean result does not prove no secret is present.
- AUD-17: Evidence linked before version 0.3.0 may carry a typed outcome.
- AUD-18: A missing bundle is not a clean end-of-life result. Run intel-sync, then audit again.
- AUD-19: Pipeline integrity is checked only when a test-run is linked.
- AUD-20: Without trust.json this check does not fail the audit.
