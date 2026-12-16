# Audit reports (Markdown, HTML, JSON)

`intentsutra audit [--out DIR] [--strict]` writes three files with identical content:

| File | Audience |
|---|---|
| `audit-report.html` | people: one responsive file, rose light/dark, print stylesheet, local filter script, no network |
| `audit-report.md` | pull requests, wikis, diffs |
| `audit-report.json` | machines and CI; contains the SHA-256 `seal` |

`intentsutra verify --report audit-report.json` recomputes the seal and exits 1 if the report was modified. `verify --key public.pem` checks an optional Ed25519 signature from `audit --sign`. The seal itself is a hash, not a signature.

## Checks
AUD-01 chain intact (critical) · AUD-02 content hashes (high) · AUD-03 evidence drift (high) · AUD-04 no false completion (critical) · AUD-05 revision binding (high) · AUD-06 unverified labels kept (high) · AUD-07 no verified-identity claim (high) · AUD-08 registry explained by audit log (critical) · AUD-09 sources untrusted and hash-pinned (medium) · AUD-10 stale evidence visible (info) · AUD-11 proof-by-proxy gaps (medium) · AUD-12 no hidden Unicode (high) · AUD-13 passed test runs re-parse (high) · AUD-14 revoked items do not count (high) · AUD-15 approval policy invariants (critical) · AUD-16 no stored secret-like values (high) · AUD-17 test outcomes were parsed (medium) · AUD-18 end-of-life in scanned files when an intel bundle is installed (high; a missing bundle is not a failure, the note says not evaluated) · AUD-19 imported test results are not paired with a result-hiding pipeline (high; a missing pipeline file is not a failure) · AUD-20 approvals are by someone on the approver list when `trust.json` exists (high; a missing file is not a failure, the note says not evaluated).

## Verdict
`PASS` no failures · `PASS-WITH-FINDINGS` medium/low only · `FAIL` any critical/high. With `--strict`, FAIL exits 2.

## Samples
docs/proof/audit-sample/ (honest workspace) and docs/proof/audit-sample-forged/ (same workspace after a silent registry edit, verdict FAIL).

## Share copy and diff
`intentsutra audit --anonymise` also writes `audit-report.share.html` and `audit-report.share.md`. Those files hash the project id and requirement ids and omit the seal. They are not the report you verify. `intentsutra report-diff --file a.json --report b.json` lists check results whose status changed. It does not write a new seal.

## Limits
The seal detects edits to a report; it is not a signature. The audit cannot detect a complete rewrite of registry and log, or truncation of the newest log events. Keep the workspace in Git.
