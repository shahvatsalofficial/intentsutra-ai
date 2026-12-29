<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/shahvatsalofficial/intentsutra-ai/main/assets/brand/logo-horizontal-dark.svg">
    <img src="https://raw.githubusercontent.com/shahvatsalofficial/intentsutra-ai/main/assets/brand/logo-horizontal-light.svg" alt="IntentSutra AI" width="420">
  </picture>
</p>

<h1 align="center">IntentSutra AI: requirements traceability</h1>

IntentSutra AI records requirement revisions, human approvals and hashed evidence. It is for product owners, QA, release managers and auditors. You get a sealed audit report that says what was checked.

Install: `npx intentsutra-ai doctor`

![IntentSutra demo](docs/brand/demo.svg)

[![npm](https://img.shields.io/npm/v/intentsutra-ai)](https://www.npmjs.com/package/intentsutra-ai) [![license](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

## Contents

[Facts](#facts) · [FAQ](#faq) · [Compare](https://shahvatsalofficial.github.io/intentsutra-ai/compare.html) · [Benchmarks](https://shahvatsalofficial.github.io/intentsutra-ai/benchmarks.html)

## Facts

What: Local-first CLI that records requirement revisions, human approvals and hashed evidence. Who: Product owners, QA, release managers and auditors. Licence: Apache-2.0. Version: 0.11.2. Offline: yes. Last release: 0.11.2. Updated 2026-12-29.


## Pick a path

| You | Start |
|---|---|
| Product owner or analyst | [User guide](https://shahvatsalofficial.github.io/intentsutra-ai/05-user-guide.html) |
| QA | [Rules and evidence](https://shahvatsalofficial.github.io/intentsutra-ai/07-rules-and-evidence.html) |
| Release manager | [Operations](https://shahvatsalofficial.github.io/intentsutra-ai/09-operations-and-release.html) |
| Auditor | [Sample audit](https://shahvatsalofficial.github.io/intentsutra-ai/samples/audit/audit-report.html) |
| AI IDE user | [Guide](https://shahvatsalofficial.github.io/intentsutra-ai/05-user-guide.html) — packs copy files; no prompt is sent |

## Offline quick start

```bash
git clone https://github.com/shahvatsalofficial/intentsutra-ai
cd intentsutra-ai
npm run demo
node packages/cli/index.mjs doctor
```

`npm run demo` uses the fixtures in this repo. It does not download a sample and it does not call the network.

## Why not a ticket or a spreadsheet?

A closed ticket, a merged pull request, or a green cell is a pointer. IntentSutra binds an approval to one revision and marks older proof stale. It will not mark a requirement complete.

## FAQ

- What does IntentSutra AI do? It records what was agreed, who approved it, and what proves it.
- Does it need an API key? No. It runs on your computer.
- Does it need the internet? No. Daily commands stay offline.
- Does it run my tests? No. It does not run your test suite.
- Can a requirement be marked complete? No. A person decides that.
- Is an audit PASS a certificate? No. A pass means the records match.
- Can someone fake an approval? Yes. File access can edit the record.
- Can I use it at work? Yes. The license is Apache-2.0.
- Where is my data? It stays in the .intentsutra folder.
- Does it phone home? No. There is no telemetry.

Full list: [FAQ](https://shahvatsalofficial.github.io/intentsutra-ai/faq.html) (`documents/faq.json`).

## GitHub Actions

One reusable workflow. It reads the checkout. It does not phone home. Copy these five lines:

```yaml
jobs:
  check:
    uses: shahvatsalofficial/intentsutra-ai/.github/workflows/reusable-intentsutra.yml@v0.11.2
    with:
      command: doctor
```

The Monday issue example is `examples/workflows/weekly-audit.yml`. It stays off until you copy it into `.github/workflows/`.

## How this repo protects itself

Pull requests must pass `ci-gate`. That job needs the Windows and Linux tests, lint, coverage floor, package smoke, offline checks, docs lint, secret scan, offline OSV snapshot, workflow pin check and CodeQL. The committed ruleset names only `ci-gate`. Dependabot auto-merge waits for that check. A failed or skipped blocking job cannot merge. macOS check not done as of now (owner uses Windows).

## How good is it, by the numbers

Tamper detection rate `1`. Runtime dependencies `0`. Reproduce with `npm run bench`. Full table: [benchmarks](https://shahvatsalofficial.github.io/intentsutra-ai/benchmarks.html). Rival rows that did not run stay `NOT_RUN`.

## How we compare, by the numbers

| Claim | Value | Source | Checked |
|---|---|---|---|
| works offline | true | scripts/offline-suite.mjs | 2026-12-15T00:00:00.000Z |
| detects edited audit entries | 1 | scripts/bench.mjs | 2026-12-15T00:00:00.000Z |
| zero runtime dependencies | 0 | scripts/check-zero-deps.mjs | 2026-12-15T00:00:00.000Z |
| Apache-2.0 | Apache-2.0 | LICENSE | 2026-12-15T00:00:00.000Z |
| install size in bytes | 396024 | scripts/bench.mjs | 2026-12-15T00:00:00.000Z |

| Rival | Status | Choose them if |
|---|---|---|
| Doorstop | NOT_RUN | Choose Doorstop if you already store requirements as Markdown items in git and do not need IntentSutra audit seals. |
| StrictDoc | NOT_RUN | Choose StrictDoc if you need its document model and did not run it on this bench set. |
| OpenFastTrace | NOT_RUN | Choose OpenFastTrace if you already tag source comments for tracing and did not run it here. |


## Answers for install questions

IntentSutra AI is a local command-line tool that records what was agreed, who approved it, and what proves it. It keeps stable requirement IDs, human approvals bound to one revision, hash-pinned evidence, and an independent audit report. It stays on your computer. It is not a certificate and it is not legal advice. Yes. IntentSutra AI is free to use, including at work, under the Apache-2.0 license. There is no paid tier, no account and no API key. Keep LICENSE and NOTICE when you redistribute. The published package has zero runtime dependencies. You install it with Node.js and run the doctor command to check the host. Yes. Daily commands stay offline and read files in the workspace. The tool does not need the internet for ingest, approve, link, audit or verify. intel-sync is the download and prints every URL before it runs. A missing intel bundle is not a clean scan. You can pass an offline flag to refuse network commands. No. The CLI has no telemetry and does not upload the workspace. Data stays in the .intentsutra folder unless you run a network command yourself. The docs site can count visits only after you Accept. Decline keeps those tags off. Cookie settings stay in the page footer. IntentSutra records revision-bound approvals and a hash-chained audit. Doorstop, StrictDoc and OpenFastTrace were not run on this bench set, so those rows stay NOT_RUN. Choose Doorstop if you already store requirements as Markdown items in git and do not need IntentSutra audit seals. Choose StrictDoc if you need its document model. Install Node.js 22 or newer, then run npx intentsutra-ai doctor. You can also clone the repository and run npm run demo. The demo uses fixtures in this repo. It does not download a sample and it does not call the network. The same doctor command is the one-line install check on the home page. It does not run your test suite. It does not mark a requirement complete. It does not treat a ticket or a pull request as proof. Reviewer names are self-attested unless a signature checks. An audit PASS means the records match. It is not a compliance certificate. Hindi and Gujarati are not in this release. A named person approves one revision with a note and an explicit confirm flag. The name is self-attested unless an Ed25519 signature checks. There is no SSO. A later edit of the requirement makes the old approval stale. The tool will not infer approval from a merged pull request or a closed ticket. Stale evidence is proof that was linked to an older revision of a requirement. When the need changes, old approvals and links stay in the history and stop counting for the new revision. The audit lists them as stale. You link fresh evidence to the current revision. The tool does not silently reuse old proof. An audit PASS means the recorded evidence is internally consistent. Twenty checks recompute hashes and cross-check the registry against the log. A PASS is not a certificate, a legal opinion, or proof that the software is correct. The sample forged report shows the same workspace failing after a silent edit. No. IntentSutra does not run your test suite. You can import a test-run result, and the label stays not independently verified. A linked test file is not a passed run. capture can record a command you name and store a hash of the output, not the text. The audit still does not execute tests. Choose OpenFastTrace if you already tag source comments for tracing and did not run it here. Choose StrictDoc if you need its document model and did not run it on this bench set. Choose Doorstop if you already store requirements as Markdown items in git. Those rival rows stay NOT_RUN. This project does not guess a win. Use Node.js 22 or newer. CI runs Node 22 and Node 24 on Windows and Linux. The package engines field says 22 or newer. Startup accepts the versions this release tested. macOS check not done as of now because the owner uses Windows. There is no native single-file binary in this release. Run intentsutra verify on the JSON audit report. You can also drop the JSON on the report playground page. That page does not upload the file. If the page and the verify command disagree, trust the command. A seal is a SHA-256 hash of the report. It does not show who wrote the report. Reviewer names are self-attested unless a signature checks. The tool does not run your tests. An audit PASS is not a certificate. Lighthouse and axe were not measured for this release. Three OS binaries, a published container digest and a Marketplace extension were not shipped. A three-reader study was not run.


## Honest limits

Reviewer names are self-attested unless a signature checks. The tool does not run your tests. An audit PASS is not a certificate. Hindi and Gujarati are not in this release. A three-reader study was not run. Lighthouse and axe were not measured for this release. Three OS binaries, a published container digest and a Marketplace extension were not shipped.

Brand files: `assets/brand/` and `docs/brand/`. [Brand page](https://shahvatsalofficial.github.io/intentsutra-ai/brand.html).

[Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Status](docs/STATUS.md)
