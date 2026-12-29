# Benchmark method

`npm run bench` runs offline. Date is `2026-12-15T00:00:00.000Z`. Seed is `20261122`.

The corpus uses the shipped team-invitations fixture. Tamper cases edit, delete, reorder, and roll back `audit.jsonl`. A look-alike change to an unrelated text file must not be flagged as audit tamper.

Doorstop, StrictDoc, OpenFastTrace, and ReqIF tools are recorded as `NOT_RUN` when those CLIs are not installed. A `NOT_RUN` row is never a win or a loss.

Limits: this is a small open set, not a 50,000-requirement run. Speed and memory are recorded and are report-only. Rival wins stay in the table when a rival actually ran.
