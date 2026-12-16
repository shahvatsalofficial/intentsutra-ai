# Operations and Release

> Backups, failure modes, the release process, CI and supply chain.

## Runtime
A short-lived CLI. There is no daemon, except the optional `serve` command, which you start and stop yourself.

## Backups and recovery
Back up the whole `.intentsutra/` folder together (registry and `audit.jsonl` must stay in step). Commit it to Git if the content is not sensitive. If `audit` reports AUD-08, a registry edit happened outside the tool: restore both files from the same backup rather than deleting log lines.

## Failure modes
| Failure | Behaviour |
|---|---|
| Crash during a write | writes are atomic (temp file, then rename); the registry is never half-written |
| Audit log edited | mutations refuse with `AUDIT_TAMPER`; `audit` reports FAIL |
| Two processes at once | not supported; last writer wins (documented limit) |
| Evidence file removed | reported `missing-or-unsafe`; AUD-03 fails |
| Intel bundle missing, stale, or tampered | `intel-status` and `intel-scan` exit non-zero. AUD-18 stays pass and says not evaluated until a bundle is installed |

## Observability
Exit codes, JSON on stdout, errors on stderr as `CODE: message`. The audit log is the activity record.

## Release process
The full, current steps are in [RELEASING.md](https://github.com/shahvatsalofficial/intentsutra-ai/blob/main/docs/RELEASING.md).

1. Bump the version in `package.json`, `.claude-plugin/plugin.json`, `CITATION.cff` and `CHANGELOG.md`.
2. `npm run proof` (zero failures), `npm run docs:build`, `npm test`.
3. Commit, push, and wait for CI.
4. Tag `vX.Y.Z`; the Release workflow checks the tag and publishes to npm with provenance (trusted publishing, no stored token).
5. Create the GitHub release with notes that state limits.

## Working with several AI tools
Claude Code, Cursor and Antigravity share one instruction contract (`AGENTS.md`) and one handoff file (`docs/HANDOFF.md`). One tool writes to a checkout at a time; parallel work uses its own branch.

{{svg:ci}}

## CI

| Workflow | What it checks | When |
|---|---|---|
| CI | tests on Ubuntu, Windows, macOS; npm pack install; token grep; intel sample bundle; publish-check smoke | push, pull request |
| Intel bundle | sample bundle shape and source licences; publish-check smoke | manual and daily |
| CodeQL | JavaScript and workflow code scanning | push, pull request, weekly |
| Security | dependency review, zero-dependency rule, actionlint, zizmor | push, pull request, weekly |
| Quality | coverage floor, committed docs match sources, proof pack reproduces | push, pull request, weekly |
| OpenSSF Scorecard | supply-chain posture score | push to main, weekly |
| Release | tests, tag check, SBOM, npm publish with provenance | version tag |
| Reusable | `doctor`, `version`, or `audit` on the checkout. Read-only token. No telemetry | called by CI, and by `workflow_call` |

All third-party actions are pinned to commit SHAs and updated by Dependabot. A passing check is not a security certification.

`examples/workflows/weekly-audit.yml` is a Monday cron that opens or updates one issue. It is not enabled in this repository. Copy it into `.github/workflows/` to turn it on. Audit runs only when `.intentsutra/requirements.json` exists.

`pages.yml` publishes `documents/html/`.

## Supply chain
Zero runtime dependencies, so no transitive code. The tarball contains only listed files. `npm publish` uses provenance when run from Actions.

## Service levels
None. This is a local developer tool; no uptime, support or response commitments are made. See `SUPPORT.md`.
