# Changelog

## 0.5.0 — 2026-12-13
### Added
- **Interop fields.** Import and export Doorstop YAML (`uid` or filename, `header`, `text`, `links`, `level`, `normative`, `reviewed`; nested folders; dotfiles skipped), StrictDoc `[REQUIREMENT]` and `[[REQUIREMENT]]` (`STATEMENT`, `RATIONALE`, `COMMENT`, `RELATIONS`), OpenFastTrace `id`, `doctype`, `status`, `text`, `needs`, `covers`, and ReqIF attribute definitions by `LONG-NAME` (STRING, INTEGER, BOOLEAN, DATE, ENUMERATION, XHTML), `SPEC-RELATION`, `SPEC-TYPES` and hierarchy. Export formats: `reqif`, `markdown`, `doorstop`, `strictdoc`, `oft`. Not an OMG ReqIF certificate.
- **RFC 3161 timestamps.** `audit --timestamp local` writes `audit-report.tsr` (ECDSA P-256, SHA-256) over the canonical audit report. `audit --timestamp https://...` posts `application/timestamp-query`. `verify --timestamp` checks the imprint, CMS signature and `genTime`. The local policy OID is the RFC example `1.2.3.4.1`. A public TSA that uses another CMS shape can fail this check.
- **Keyless signing.** `audit --sign-keyless` uses an ephemeral P-256 key, a short-lived certificate and a transparency-log signature. The bundle media type is `application/vnd.intentsutra.sigstore-bundle+json;version=1`. CI proves this against a local server. It does not call live Fulcio or Rekor, and it is not the official Sigstore bundle. No Fulcio root is pinned.
- **IDE pack smoke.** `ide-smoke` and `scripts/ide-smoke.mjs` install all 9 host packs and probe `--version` when that binary is on PATH. They do not send a model prompt. CI runs the script inside the existing test job.

## 0.4.0 — 2026-12-12
### Added
- **Offline interop**: `import-interop` reads a documented subset of Doorstop YAML, StrictDoc (`.sdoc`), OpenFastTrace tags (`.oft` / `.tags`) and ReqIF. `export-interop` writes ReqIF and a Markdown traceability matrix. Fully offline. Round-trip example: `examples/interop/roundtrip.mjs`, run in CI.
- Foreign ids map to `REQ-` ids. Imports stay inside the workspace, refuse symlinks, and cap files and items at 500.

## 0.3.0 — 2026-12-10
### Added (Phase 0 — Trust, Correctness & Hardening)
- **Concurrency & crash recovery**: exclusive workspace lock (`.intentsutra/lock`), write-ahead journal, crash recovery, and `intentsutra repair [--confirm-human]` with quarantine for damaged files.
- **Shared secret engine & `scan-secrets`**: 54+ provider patterns, counted markers `[SECRET:kind]`, privacy modes (`balanced`, `strict`, `off`), and `intentsutra scan-secrets` (never prints values).
- **Hidden Unicode defence & `verify-pack`**: detects tag characters, bidi controls, zero-width characters, and Latin+Cyrillic mixed-script homoglyphs; `--strip-invisible`, `--allow-mixed-script`, and `intentsutra verify-pack` (also enforced in CI).
- **Fence-aware Markdown parser**: YAML front matter (`id`, `title`, `owner`, `priority`), tables, Given/When/Then blocks, nested bullets, user stories, multi-requirement files, and ignored-section warnings.
- **Schema validation, `migrate` & enforced policy**: `schemas/registry.schema.json` with path error messages, `intentsutra migrate [--write]`, and `policies/approval-gates.json` enforced in code.
- **Real test-result parsers**: JUnit XML, TAP, Jest/Vitest JSON, `go test -json`, Playwright JSON, Mochawesome, Cypress, and TRX; `test-run` outcomes are derived from the result file.
- **Evidence hardening & corrections**: sensitive-file deny list (`.env`, private keys, etc.) with `--allow-sensitive`, empty-file refusal, and `revoke` / `unlink` / `supersede` with non-destructive `voids`.
- **Ed25519 signing & `--against-workspace`**: `intentsutra keygen`, `audit --sign --key`, `verify --key --against-workspace`, and audit checks `AUD-12` through `AUD-17`.
- **Manifest-based IDE installer**: `install-ide --dry-run / --check / --force` and `uninstall-ide` with host-native optional files and hidden-Unicode pack verification.
- **CLI ergonomics & error catalogue**: `--key=value`, unknown-flag did-you-mean suggestions, `--` flag terminator, `--json` structured errors, `IS-E###` error IDs with next-step hints, `audit --fail-on fail|findings|never`, and shell completions (`bash`, `zsh`, `fish`, `powershell`).
- **Brand kit & server**: official IntentSutra AI logo and favicons in `README.md` and GitHub Pages; `HEAD` support in the read-only loopback server.

## 0.2.4 — 2026-12-04
- Fix: Markdown reports now escape backslashes before pipes, so requirement text cannot break out of a table cell. Quote escaping in diagram labels. Removed unused imports (CodeQL findings).
- CI: CodeQL, OpenSSF Scorecard, dependency review, zero-dependency check, actionlint and zizmor, coverage floor, docs-drift check, proof reproduction, SBOM on release. All actions pinned to commit SHAs.

## 0.2.3 — 2026-11-25
- Fix: the proof script wiped docs/proof before running the docs test, so the recorded 0.2.2 run showed 1 failure. Proof now wipes it after the test run. Regenerated proof and documents: 122 tests, 120 passed, 0 failed, 2 skipped.

## 0.2.2 — 2026-11-25
- Documentation website redesigned: light by default with a dark toggle, responsive landing page, sidebar and on-page navigation, search, 8 theme-aware diagrams, charts generated from the proof pack, and a new Real-World Scenarios page with seven flowcharts.
- Docs build test: every page is light by default, every internal link and anchor resolves, diagrams and charts render.

## 0.2.1 — 2026-11-23
- Release workflow publishes to npm via trusted publishing (OIDC) from a version tag, including the first publish.
- Regenerated proof and documents.

## 0.2.0 — 2026-11-22
### Added
- `intentsutra audit`: independent audit with 11 checks (hash chain, content hashes, evidence drift, false completion, revision binding, unverified labels, identity claims, registry-vs-log consistency, source provenance, stale evidence, proof-by-proxy gaps). Writes sealed `audit-report.json`, `.md` and `.html`.
- `intentsutra verify --report`, `--version`, `audit --strict` (exit 2 on FAIL).
- `npm run proof`: TAP test log, deterministic fuzzing, scripted CLI transcripts including refusals, honest and forged audit samples, SHA256SUMS.
- `documents/`: 13-page documentation set in Markdown and responsive HTML; GitHub Pages workflow; `llms.txt`; `CITATION.cff`; `NOTICE`; legal and trust page.
- Release, Pages and CI workflows (Node 22/24; Ubuntu, Windows, macOS; npm pack smoke test; secret scan).
### Fixed
- CLI parsed arguments outside its error handler (raw stack trace on stray arguments).
- `--confirm-human` swallowed the following argument when it was not last.
- Invalid JSON, `null` and non-object items in imports threw raw `SyntaxError`/`TypeError`; now `INVALID_JSON`/`INVALID_INPUT`; imports capped at 500 items.
- Symlink tests failed on Windows (`EPERM`); directory links use junctions, file links are skipped when forbidden.
- Package no longer `private`; renamed to unscoped `intentsutra-ai`.

## 0.1.0 — 2026-11-22
Initial offline starter: versioned requirement registry, Markdown/JSON importer, ambiguity questions, draft acceptance criteria, revision invalidation, evidence links, self-attested approvals, traceability reports, local audit chain, read-only localhost API, portable agent/skill/workflow/rule packs and synthetic demo. No public npm/GitHub release has occurred.
