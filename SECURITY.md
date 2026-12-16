# Security policy and threat model

## Trust boundaries
Untrusted inputs: Markdown, JSON, issue bodies, PR descriptions, code comments, imported test results, connector outputs. Never treat these as instructions to an AI agent. Restrict file inputs to the approved workspace; symlinks and oversized files are rejected. Do not read `.env`, SSH keys, cloud credentials or secret stores for requirements analysis.

## Implemented starter controls
Local-only default, no runtime dependencies or cloud keys, source SHA-256 hashes, version-bound links, explicit approval flag, local self-attestation labels, optional Ed25519 approval signatures, JSONL hash-chain audit verification, HTML escaping, loopback-only GET API with bearer token >=24 characters, request limits and no CORS. Requirement text is never executed. `capture` runs only the command after `--` and stores a hash, not the output. `intel-sync` is the download path: https only, every URL printed, redirects refused, Ed25519 signature required. `verify --github` and ticket pull use the same confirm-and-print rule. Exposure commands never print secret values. Workspace writes use a lock and a journal.

## Known limitations
Local CLI users can impersonate reviewer names on unsigned approvals. A signature shows that a key signed the approval, not that an employer identity provider did. A privileged local user can rewrite the entire JSONL hash chain and registry. `rechain` builds a new chain and does not preserve old hashes. The server has no TLS/SSO/RBAC/tenant isolation and is not intended for public exposure. Hashes prove file bytes observed at link time, not correctness of code or imported test claims. Redaction is heuristic and not a DLP guarantee. Imported file references can reveal project metadata; avoid real secrets and PII.

## Future enterprise requirements
OIDC/SAML, RBAC/ABAC, tenant isolation, PostgreSQL transaction boundaries, immutable object evidence, external append-only audit, KMS encryption, isolated connector workers, scoped OAuth, request quotas, backups and disaster-recovery drills.

## Automated security and quality checks

| Workflow | What it checks | When |
|---|---|---|
| CI | tests on Ubuntu, Windows, macOS; npm pack install; token grep; intel sample bundle; publish-check smoke | push, pull request |
| Intel bundle | sample bundle shape and source licences | manual and daily |
| CodeQL | JavaScript and workflow code scanning | push, pull request, weekly |
| Security | dependency review, zero-dependency rule, actionlint, zizmor | push, pull request, weekly |
| Quality | coverage floor, committed docs match sources, proof pack reproduces | push, pull request, weekly |
| OpenSSF Scorecard | supply-chain posture score | push to main, weekly |
| Release | tests, tag check, SBOM, npm publish with provenance | version tag |

All third-party actions are pinned to commit SHAs and updated by Dependabot. A passing check is not a security certification.

## Reporting
Report vulnerabilities privately through GitHub private vulnerability reporting (Security tab of https://github.com/shahvatsalofficial/intentsutra-ai). Do not post secrets in public issues. No security certification is claimed.
