# Changelog

## 0.11.2 — 2026-12-29
What changed for me: Commands stay the same. The launch texts can now be turned into one offline page with copy buttons and sign-up and posting steps.

### Added
- **Social post page.** `scripts/build-social-post.mjs --out=<page.html>` builds an offline page from `docs/launch/` for Hacker News, Reddit, dev.to, LinkedIn, Product Hunt and the other listings.

### Changed
- **Reviewers.** `vatsalshah-ai` and `vatsalshah12` have accepted their repository invitations.

## 0.11.1 — 2026-12-29
What changed for me: Commands stay the same. The repository is protected by live rulesets, safe Dependabot updates merge on their own, and the launch texts are ready to post.

### Fixed
- **Automated pull requests.** Dependabot `deps:` titles pass the title check, and CI checks every automated PR title.
- **Automerge.** Automerge only accepts Dependabot pushes to manifests and workflow files. `postmerge.yml` starts the main workflows after a bot merge.
- **Scheduled refreshes.** Refresh workflows rebuild generated docs and open one pull request through `scripts/refresh-pr.mjs`.
- **CI gate.** `ci-gate` also checks docs drift and `verify-pack`.

### Changed
- **Repository settings.** Live rulesets `protect-main` and `protect-release-tags` are applied. `apply-repo-metadata --live` writes the About text and topics.
- **Action pins.** `github/codeql-action` 4.39.7 and a newer `actions/upload-pages-artifact`.
- **Launch kit.** Drafts are rewritten with a project link. The GitHub Discussions announcement is posted.

### Limits
Rival tools Doorstop, StrictDoc, OpenFastTrace, and ReqIF stay `NOT_RUN`. Lighthouse and axe were not measured. shahvatsal.com was not updated. Gold is not claimed.

## 0.11.0 — 2026-12-28
### Added
- **CI gate.** `ci-gate` is the one required check name. Windows and Linux, Node 22 and 24. macOS is out of the matrix. macOS check not done as of now (owner uses Windows).
- **Security pack.** CodeQL, dependency review, OSV offline snapshot, secret scan, actionlint, zizmor, pinned actions, harden-runner, Scorecard, provenance, and SBOM.
- **Docs and discovery.** Pages site map, architecture page, AEO FAQ, `llms.txt` / `llms-full.txt`, Pages SEO, repo SEO, launch kit, public bench, compare page, and website data pack (`gaps.json`, flows, scenarios).
- **Policy files.** Ruleset and Dependabot automerge live in the repo. Live ruleset apply is an owner step after `ci-gate` is green on `main`.
- **Docs rebuild.** Generated pages keep `rel=alternate`. The search index is written after the last HTML generator. Parallel docs tests take the docs lock.
- **Scan cleanups.** HTML strip regexes, URL checks, unused imports, and checkout `persist-credentials: false` on the new scheduled workflows.

### Limits
Rival tools Doorstop, StrictDoc, OpenFastTrace, and ReqIF stay `NOT_RUN`. Lighthouse and axe were not measured. The weekly example still does not run in this repository. shahvatsal.com was not updated. No container digest, no three-OS binaries, and no Marketplace publish. Gold is not claimed.

## 0.10.1 — 2026-12-17
### Changed
- **Action pins.** `actions/setup-node` is v7.2.0. `ossf/scorecard-action` is v2.6.0. `github/codeql-action` init, analyze, and upload-sarif are v4.39.6, the same commit on every step. `intel-watch` writes that setup-node pin. The copy-paste example uses `@v0.10.1`.

### Limits
Commands are unchanged from 0.10.0. The weekly example still does not run in this repository. shahvatsal.com was not updated. The workflow does not phone home. No container digest, no three-OS binaries, and no Marketplace publish.

## 0.10.0 — 2026-12-17
### Added
- **Reusable workflow.** `.github/workflows/reusable-intentsutra.yml` is `workflow_call` with string inputs `node-version` and `command` (`doctor`, `version`, or `audit`) and a boolean `strict`. Outputs are `result` and `verdict`. The token can read contents only. Third-party actions are pinned to commit SHAs. This repo calls it from CI with `doctor`. That job is not a required check.
- **Weekly example.** `examples/workflows/weekly-audit.yml` is a Monday cron that opens or updates one issue titled `IntentSutra weekly audit`. It is not in `.github/workflows`, so this repository does not run it. Copy the file to turn it on. Audit runs only when `.intentsutra/requirements.json` exists. Otherwise the result is `no-workspace`.

### Limits
The weekly example does not run here. shahvatsal.com is not in this repository, so that page was not updated. The workflow does not phone home. `npm pack` is still not byte-identical. No container digest, no three-OS binaries, and no Marketplace publish.

## 0.9.0 — 2026-12-16
### Added
- **Offline trust.** `offline-check` lists every command that can open a socket. `scripts/offline-lint.mjs` fails if `packages/` (except `packages/server`) adds `fetch(` or a Node network import without `intentsutra-allow-network` on that line. `--offline` and `INTENTSUTRA_OFFLINE=1` refuse those commands. `check-update` prints the registry URL and does not fetch unless `--confirm-network`. There is no automatic update check. `verify-install` hashes files against `SHA256SUMS` and names a one-byte change. `TRUST.md` is linked from the README.
- **Air-gap kit.** `intel-export` and `intel-import` move a signed bundle, print its age, refuse a tampered bundle and refuse an older sequence. `Dockerfile` is distroless and non-root. It is not published, so there is no digest.
- **Threats and privacy.** `THREATMODEL.md` and `PRIVACY.md`. `pii-scan` flags emails, phones and id-like numbers. It does not detect personal names and it does not block the write. `redact --field note` replaces an approval note with a SHA-256 commitment and appends `field.redacted`. The old log line stays. `report --share-safe` strips notes, reviewer names, paths and host-like tokens. `encrypt-export` encrypts a copy. The live registry stays JSON.
- **Local ui.** `intentsutra ui` serves a loopback page with no external URL. Wrong `Host` is refused. The token is refused in the query string. Writes need `--allow-write`, a CSRF header and `x-confirm-human`. `editors/vscode/` is offline source. It is not on the Marketplace.
- **Baselines and packs.** `baseline`, `diff`, `pack` and `verify-isp`. `audit --as-of` says whether the stored head moved. It does not replay the workspace. OSCAL, VEX, SARIF and CSV output are structural profiles, not official schema validation.
- **Checkpoints.** `checkpoint` records the audit head. `audit --expect-checkpoint` fails when that head is gone. `checkpoint --git-tag` makes a local tag only inside a git repo and does not push it. No QR code and no live Rekor.
- **First run and safe writes.** `demo`, `next`, `why` and `status`. `--plain` adds no emoji. `init --interactive` does not ask questions when `CI=true` or when stdin is not a terminal. `--dry-run` on a write command writes nothing. `undo --yes` restores the previous registry and appends `mutation.undone`. The log is not rewritten. The registry copy is taken while the workspace lock is held. A Windows `EPERM` or `EBUSY` while another process releases that lock is retried.
- **Public API.** `package.json` `exports` points at `parse`, `ingest`, `audit`, `verifyReport` and `trace`. `packages/index.d.ts` is hand-written. `intentsutra --capabilities` prints the surface. Node 22 and 24 are supported. Other Node versions get a clear message.

### Limits
`npm pack` is not claimed byte-identical. No Linux, macOS and Windows single-file binaries were built. No container was pushed. Lighthouse and axe were not measured. A five-person timing study was not run. The VS Code extension was not published. Official OSCAL, CycloneDX, SPDX and SARIF schema validation was not run. A checkpoint does not prove the wall clock.

## 0.8.0 — 2026-12-16
### Added
- **Rose brand on the docs site.** Auto, Light, Dark and Mix. Mix keeps a light page with a dark header, hero and code. Buttons use white on Rose. Dark text uses Glow on Deep. Rose text on Deep is not used.
- **One FAQ file.** `documents/faq.json` feeds the README top ten, the FAQ page and `llms.txt`. Answers stay short. Hindi and Gujarati are not in this release. Three people did not read the FAQ for this release.
- **Audit report view.** The HTML report has a sticky verdict, a requirement state ladder, a state count, a local filter and a Content-Security-Policy that blocks network loads. `audit --anonymise` writes `audit-report.share.html` and `audit-report.share.md` with hashed ids and no seal. `report-diff --file a.json --report b.json` lists check results that changed.
- **Docs extras.** FAQ page, brand page, in-browser seal playground (no upload), web manifest, icons at 192 and 512, and a same-origin service worker. Logo files are in `assets/brand/` and `docs/brand/`.

### Limits
Lighthouse and axe were not measured. A terminal recording was not produced. shahvatsal.com is not in this repository. The GitHub repository social-preview setting is not set by the release workflow. The file is `assets/brand/github-social-preview-1280x640.png`.

## 0.7.0 — 2026-12-16
### Added
- **Local capture.** `capture -- COMMAND` records the command, exit code, duration, git commit, Node version and the SHA-256 of stdout plus stderr. The output text is not stored. Provenance stays `local-capture-not-independently-verified`. `verify --github --confirm-network` looks up one Actions run, prints the URL, refuses redirects, and does not write the token.
- **Dry-run traceability.** `suggest` prints link commands and writes nothing. `coverage` prints a requirement matrix and orphan files. Precision in `tests/unique.test.mjs` is on five fixture trees, not on five public repositories.
- **Signed approvals.** `approve --sign --key private.pem` stores an Ed25519 signature. `identityVerified: true` passes AUD-07 only when that signature verifies. A forged `true` still fails. AUD-20 checks `.intentsutra/trust.json` when the file exists. With no file, the note says not evaluated.
- **Workspace policy.** `policy-init` and `policy-check` read `.intentsutra/config.json`. Tiers can ask for more evidence. `attest` still requires a current approval, code, a passed test-run and a release. A ticket or a pull request never satisfies a tier. ADR: `docs/adr/workspace-policy.md`.
- **Informational compliance packs.** `compliance` lists ambiguous words and writes a stored zip plus a SHA-256. The packs are not certifications.
- **CI outputs.** `ci-export` writes JUnit, SARIF or a step summary. `--since` names requirements whose linked files changed. `--baseline` fails when a new failing check id appears. `.github/actions/audit` skips an uninitialized tree and is not a required check.
- **Ticket drafts.** `import-tickets` reads CSV or a JSON list from ClickUp, Jira, Linear, GitHub, Notion, OpenSpec or Spec Kit shapes. The draft is untrusted. `export-ticket` prints a pointer comment and does not mark a ticket done. A failed pull leaves the registry unchanged. No token is stored.
- **Branch merge.** `merge-reqs` unions approvals when the content hash matches. `rechain` rebuilds the audit hash chain. The new chain verifies and is not byte-identical to either parent. ADR: `docs/adr/audit-rechain.md`. Optional `node:sqlite` can index ids. The registry stays JSON. A 50,000-requirement / 5-second figure was not measured and is not claimed.
- **Agent score.** `agent-score` checks an instruction file for a requirement id, an unknown, a ban on marking work completed, and read-only wording. It does not send a prompt. Topic questions cover auth, privacy, accessibility, performance, retention, i18n and safety. Recall of `unanswered()` is measured on 100 synthetic requests.
- **Audit check AUD-20.** AUD-15 is still the shipped approval-policy invariants.

### Limits
`verify --github` is not a live Fulcio or Rekor check. The keyless audit bundle is still IntentSutra's own media type. Ticket import was tested on fixture files, not by writing to a live ClickUp, Jira, Linear or Notion workspace. IDE hosts stay `binary-probed` unless a prompt was actually sent. The compliance packs are informational. SQLite is an optional index, not the registry.

## 0.6.0 — 2026-12-15
### Added
- **Signed offline intel bundle.** `intel-sync` is the command that downloads a bundle. It prints every URL before the request, refuses redirects, and writes nothing when the download fails. The bundle is Ed25519 over canonical JSON. The public key is pinned on first sync. A different key, a lower sequence, a future `generatedAt`, or a file over 5 MB is refused. `intel-verify` checks a file offline. `intel-status` exits 2 when the bundle is missing, stale (older than 7 days), or dated in the future. A missing bundle is not a clean result.
- **Dependency and SBOM scan.** `intel-scan` reads npm, Yarn, pnpm, PyPI, Cargo, Go, Maven, Gradle, NuGet, RubyGems, Composer, pub, Hex and Swift lockfiles. `affected`, `no-known-issue`, `unknown-version` and `not-in-bundle` are different states. `intel-sbom` writes CycloneDX 1.6 JSON plus a VEX `not_affected` list, or SPDX 2.3 JSON. This is a structural profile. The official CycloneDX and SPDX schema validators are not run.
- **End of life, databases, cloud and pipelines.** Inventory reads Docker tags, `package.json` engines, `go.mod` and `.python-version`. Database, cloud and CI rules ship as JSON packs with a maturity label. A stable rule must not match `fixtures/intel/known-good`. End-of-life dates can be written as iCalendar. Cloud credentials are not read.
- **Exposed-key response.** `intel-exposure` and `intel-publish-check` report the pattern kind and a revoke URL. They never print the matched text. `intel-exposure --watch-org` and `--live-url` do nothing unless `--confirm-network` is set. Live validation sends a SHA-256, not the secret. `intel-watch` writes a local workflow or timer and does not call a webhook.
- **Brief, ask and read-only MCP.** `intel-brief` stores a local diff. `intel-ask` and `mcp` answer from the local bundle. Advisory text is returned inside quotes. No model is called.
- **Audit checks AUD-18 and AUD-19.** AUD-14 is still "revoked items never count". AUD-18 is end-of-life. AUD-19 is result-hiding pipeline text next to an imported test run. A workspace with no bundle still passes AUD-18 with the note `Not evaluated`. `intel-scan` is the command that fails closed.

### Limits
The shipped `fixtures/intel/bundle.json` is a signed-offline sample of synthetic advisories, not a mirror of OSV, GitHub Advisory, CISA KEV, EPSS or endoflife.date. `.github/workflows/intel-bundle.yml` checks that sample and prints the source licences. It does not download those feeds. Precision and recall of 1.0 are on 55 hand-labeled fixture cases in `tests/intel.test.mjs`, not on 50 upstream repositories, and not a comparison with osv-scanner. The bundle format is documented for other Sutra tools. Those repositories are not changed in this release.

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
