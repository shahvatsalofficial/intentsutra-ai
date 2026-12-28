# IntentSutra AI — Requirement Traceability

Project: `intent-a037969909`
Requirements: 6 · Self-attested approvals: 0 · Human-attested evidence-linked: 0

> This is a traceability and evidence review, not an automatic completion, certification or compliance determination.

| ID | Revision | Approval | Evidence state | Open questions | Stale evidence |
| --- | ---: | --- | --- | ---: | ---: |
| REQ-TEAM-001 | 1 | not-approved | needs-stakeholder-approval | 3 | 0 |
| REQ-TEAM-002 | 1 | not-approved | needs-stakeholder-approval | 2 | 0 |
| REQ-TEAM-003 | 1 | not-approved | needs-stakeholder-approval | 2 | 0 |
| REQ-TEAM-004 | 1 | not-approved | needs-stakeholder-approval | 2 | 0 |
| REQ-TEAM-005 | 1 | not-approved | needs-stakeholder-approval | 2 | 0 |
| REQ-B6F280E981 | 1 | not-approved | needs-stakeholder-approval | 6 | 0 |

## REQ-TEAM-001 — Invite team member by email

Content SHA-256: `1b4b00646b3cedb20ca2bbe077ba7556775e10f300e0b74deea7600ce4539e16`

Current evidence: 1
- test: fixtures/evidence-1.txt — local-file-hash-observed (unknown; integrity hash-match)

Unanswered questions:
- Who can invite whom, assign which roles, revoke invitations, and prevent privilege escalation?
- What happens when an invitation expires, is duplicated, is rejected, or delivery fails?
- What session, lockout and recovery rules apply, and which actors stay signed out?

_Limit: References and imported results do not independently establish implementation, test execution, or release completion._

## REQ-TEAM-002 — Assign role to invited member

Content SHA-256: `7fff4470896660cd4d8a6a99a58075ece9d6fc9f29e4da17a305ba07d5b5f4d7`

Current evidence: 1
- test: fixtures/evidence-2.txt — local-file-hash-observed (unknown; integrity hash-match)

Unanswered questions:
- Who can invite whom, assign which roles, revoke invitations, and prevent privilege escalation?
- What happens when an invitation expires, is duplicated, is rejected, or delivery fails?

_Limit: References and imported results do not independently establish implementation, test execution, or release completion._

## REQ-TEAM-003 — Accept invitation

Content SHA-256: `f9344a66d846229b685542cb96e5e32d0aa7ce503717afd0e182e3a978ea8256`

Current evidence: 1
- test: fixtures/evidence-3.txt — local-file-hash-observed (unknown; integrity hash-match)

Unanswered questions:
- Who can invite whom, assign which roles, revoke invitations, and prevent privilege escalation?
- What happens when an invitation expires, is duplicated, is rejected, or delivery fails?

_Limit: References and imported results do not independently establish implementation, test execution, or release completion._

## REQ-TEAM-004 — Revoke pending invitation

Content SHA-256: `ae00f7efa4e79a179d68120729cbf8451bea012e89c736d2f6f8f22859bd93e2`

Current evidence: 0
- No current-revision evidence

Unanswered questions:
- Who can invite whom, assign which roles, revoke invitations, and prevent privilege escalation?
- What happens when an invitation expires, is duplicated, is rejected, or delivery fails?

_Limit: References and imported results do not independently establish implementation, test execution, or release completion._

## REQ-TEAM-005 — Handle invitation errors

Content SHA-256: `5f9d23504c34059a0d74199084e74bbeb094ba16a9238a75a72645106c5f9ced`

Current evidence: 0
- No current-revision evidence

Unanswered questions:
- Who can invite whom, assign which roles, revoke invitations, and prevent privilege escalation?
- What happens when an invitation expires, is duplicated, is rejected, or delivery fails?

_Limit: References and imported results do not independently establish implementation, test execution, or release completion._

## REQ-B6F280E981 — Add team invitations with roles

Content SHA-256: `41b28cf371246d020a87bcb17c4cc1e5dacae96cb16d0cc38b8c78fcace9fb79`

Current evidence: 0
- No current-revision evidence

Unanswered questions:
- Who is authorized to perform this task, and which personas are excluded?
- What event or user action starts the behavior?
- What limits, failure conditions, permissions and nonfunctional constraints apply?
- Which stakeholder-approved, independently testable acceptance examples define success?
- Who can invite whom, assign which roles, revoke invitations, and prevent privilege escalation?
- What happens when an invitation expires, is duplicated, is rejected, or delivery fails?

_Limit: References and imported results do not independently establish implementation, test execution, or release completion._
