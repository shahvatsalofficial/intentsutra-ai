# CI

Plain-language list of the workflows. `ci-gate` is the one required check name. It fails when any needed job failed, was cancelled, or was skipped by mistake.

| Workflow | Name |
|---|---|
| `ai-visibility.yml` | AI visibility |
| `bench-weekly.yml` | Weekly benchmark |
| `brand.yml` | Brand and FAQ |
| `ci.yml` | CI |
| `codeql.yml` | CodeQL |
| `compare-refresh.yml` | Compare refresh |
| `dependabot-automerge.yml` | Dependabot automerge |
| `growth.yml` | Growth report |
| `intel-bundle.yml` | Intel bundle |
| `pages.yml` | Pages |
| `postmerge.yml` | After automerge |
| `pr-title.yml` | PR title |
| `quality.yml` | Quality |
| `release.yml` | Release |
| `repo-metadata.yml` | Repo metadata report |
| `report-only.yml` | Report only |
| `reusable-intentsutra.yml` | IntentSutra reusable |
| `scorecard.yml` | OpenSSF Scorecard |
| `security.yml` | Security |
| `trending.yml` | Trending watchlist |
| `vendor-docs.yml` | Vendor docs |

Blocking jobs live in `ci.yml`. Report-only nightly work lives in `.github/workflows/report-only.yml`. It never fails a pull request.

macOS check not done as of now (owner uses Windows).
