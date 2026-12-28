<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/shahvatsalofficial/intentsutra-ai/main/assets/brand/logo-horizontal-dark.svg">
    <img src="https://raw.githubusercontent.com/shahvatsalofficial/intentsutra-ai/main/assets/brand/logo-horizontal-light.svg" alt="IntentSutra AI" width="420">
  </picture>
</p>

<h1 align="center">Know exactly what was agreed, who approved it, and what proves it.</h1>

<p align="center">Every requirement, backed by proof. Works offline. No API key. No telemetry.</p>

<p align="center">
  <a href="LICENSE">Apache-2.0</a> ·
  <a href="https://www.npmjs.com/package/intentsutra-ai">npm</a> ·
  <a href="https://shahvatsalofficial.github.io/intentsutra-ai/">Docs</a> ·
  <a href="TRUST.md">Trust</a> ·
  Node.js 22+
</p>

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
    uses: shahvatsalofficial/intentsutra-ai/.github/workflows/reusable-intentsutra.yml@v0.10.1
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
| install size in bytes | 379668 | scripts/bench.mjs | 2026-12-15T00:00:00.000Z |

| Rival | Status | Choose them if |
|---|---|---|
| Doorstop | NOT_RUN | Choose Doorstop if you already store requirements as Markdown items in git and do not need IntentSutra audit seals. |
| StrictDoc | NOT_RUN | Choose StrictDoc if you need its document model and did not run it on this bench set. |
| OpenFastTrace | NOT_RUN | Choose OpenFastTrace if you already tag source comments for tracing and did not run it here. |


## Honest limits

Reviewer names are self-attested unless a signature checks. The tool does not run your tests. An audit PASS is not a certificate. Hindi and Gujarati are not in this release. A three-reader study was not run. Lighthouse and axe were not measured for this release. Three OS binaries, a published container digest and a Marketplace extension were not shipped.

Brand files: `assets/brand/` and `docs/brand/`. [Brand page](https://shahvatsalofficial.github.io/intentsutra-ai/brand.html).

[Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Status](docs/STATUS.md)
