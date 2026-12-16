# ADR: merged audit logs are re-chained

Status: accepted for IntentSutra AI 0.7.0.

## Decision

Two branches cannot concatenate `audit.jsonl`. Each line stores the previous hash. `rechain` drops the old hashes and rebuilds them from `GENESIS` with `buildEvent` rules (canonical JSON, SHA-256).

The new chain verifies. It is not byte-identical to either parent log. A merge of requirement files unions approvals only when `contentHash` matches.

## Consequences

Reviewers can merge approvals without hand-editing JSON. Anyone who pinned an old audit hash must re-verify the new chain.
