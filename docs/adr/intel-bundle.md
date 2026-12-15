# ADR: one signed offline intel bundle

Status: accepted for IntentSutra AI 0.6.0. This file is the format other Sutra tools can share. Those repositories are not changed in this release.

## Decision

One JSON document, schema `intentsutra.intel.bundle.v1`, signed with Ed25519 over canonical JSON. The public key is pinned at `.intentsutra/intel/trusted-public.pem` on first `intel-sync`. A later file signed by a different key is rejected.

`intel-sync` is the command that downloads. It prints every URL, allows only `https`, refuses redirects, and does not write a file when the download or the signature fails. `intel-status` and `intel-verify` read local files. Scan, SBOM, brief, ask, exposure, publish-check, watch file generation and MCP do not open a network connection.

`intel-exposure --watch-org` and `--live-url` are a separate opt-in. They refuse without `--confirm-network`. Live validation posts a SHA-256 of the file bytes. It does not post the secret value.

## What a bundle may contain

OSV records, GitHub advisories, OpenSSF malicious-package ids, CISA KEV flags, EPSS scores, endoflife.date rows, provider bulletins, secret-pattern ids and known-compromised GitHub Actions. Each source object needs an `id` and a `licence`. The sample in `fixtures/intel/bundle.json` is synthetic. It is not a copy of those feeds. Licences for the upstream feeds are listed in `THIRD_PARTY_NOTICES.md` so an operator who builds a real bundle can attribute them.

## Failure behaviour

| Condition | Result |
|---|---|
| No bundle | `intel-scan` throws. `intel-status` exits 2. The message says this is not a clean result |
| Signature mismatch or key change | `SIGNATURE_INVALID`. Nothing is trusted |
| Sequence lower than the installed bundle | refused (downgrade) |
| `generatedAt` more than 7 days ago | installed, and every scan warns. Exit 2 unless `--allow-stale` |
| `generatedAt` in the future | refused |
| Document over 5 MB | refused |
| Package name absent | `not-in-bundle`. This is not `no-known-issue` |
| Version not a `major.minor.patch` | `unknown-version`. This is not a clean match |

AUD-18 and AUD-19 do not turn a workspace that never installed a bundle into an audit FAIL. The check note says not evaluated. That keeps an evidence audit of a project that has not opted into intel honest, and it keeps `intel-scan` as the fail-closed gate.

## Threats

A poisoned bundle is caught by the pinned key. A downgrade is caught by the sequence. A replay of an older file is the same check. A stale bundle is shown as stale. A tampered part file fails signature verification on load because the loader rebuilds state from signed parts and does not trust a cache.

## Out of scope

Live Fulcio or Rekor for the intel bundle. Official Sigstore bundle bytes. An OSV-sized mirror (it does not fit the 5 MB budget). Official CycloneDX or SPDX schema validation. A claim that results match osv-scanner on upstream repositories. Cloud credential files. Editing sibling Sutra repositories.
