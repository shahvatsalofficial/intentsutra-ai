# CI

Plain-language list of the blocking jobs. `ci-gate` is the one required check name. It fails when any needed job failed, was cancelled, or was skipped by mistake.

| Job | What it proves |
|---|---|
| test | Unit tests on Windows and Linux, Node 22 and 24. macOS is not in the matrix. |
| Lint, format and types | First-party lint, trailing-whitespace check, public API types. No extra packages, so blocking checks stay offline. |
| Coverage floor | Lines 90, branches 80, functions 90. Floor file is `coverage-floor.json`. |
| Package smoke and contents lock | Tarball install, `--version`, `init`, `audit`, `offline-check`. Pack file list matches `package-files.snapshot.json`. |
| Offline suite | Tests run with outbound network denied. Local 127.0.0.1 stays allowed. Offline lint stays clean. |
| Path filter | Docs-only pull requests skip slow jobs. Docs lint still runs. |
| Zero runtime dependencies | `package.json` has no runtime dependency. |
| Docs lint | Agent count, skill count, command list, FAQ JSON-LD, golden audit keys. |
| secret scan | No committed token patterns. |
| Reusable workflow call | `doctor` through the reusable workflow. |

Report-only nightly work lives in `.github/workflows/report-only.yml`. It never fails a pull request.

macOS check not done as of now (owner uses Windows).
