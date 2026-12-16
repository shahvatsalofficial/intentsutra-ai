# Shared context for Claude Code, Cursor and Antigravity

This file is the shared memory of the repository. Tool-private memory is not visible to the other tools, so anything the next session needs goes here.

## Now (update at the end of every session)

| Item | State on 2026-12-16 |
|---|---|
| Version in this tree | `0.9.0` (offline trust, checkpoints, baselines, dry-run writes, public `exports`). Confirm what npm and GitHub show with `npm view intentsutra-ai dist-tags.latest` and `gh release list` before saying it is published |
| Docs site | live at https://shahvatsalofficial.github.io/intentsutra-ai/ |
| `main` protection | on. Required checks, strict, admins included, force-push off, deletion off, conversation resolution on. Required check names: `Tests with a coverage floor`, `Committed docs site matches its sources`, `Verify shipped pack (no hidden Unicode)`, `Zero runtime dependencies`, `test (ubuntu-latest, node 24)`, `test (windows-latest, node 24)`. The macOS CI job still runs. It is not a required check |
| Release rule | one ClickUp plan, one version. Do not ship a second epic in the same tag |
| Interop | Doorstop, StrictDoc, OpenFastTrace and ReqIF fields listed in `docs/STATUS.md`. Not an OMG certificate. Example: `examples/interop/roundtrip.mjs` |
| Trust extras | `TRUST.md`, `offline-check`, `checkpoint`, `audit --expect-checkpoint`, `verify-install`, `check-update` (fetch only with `--confirm-network`). `audit --timestamp local\|URL` and `audit --sign-keyless` remain. No Fulcio root pinned. No live Rekor. `npm pack` is not claimed byte-identical |
| Intel | `intel-sync` downloads and prints every URL. Other intel commands are offline. Sample bundle is synthetic. ADR: `docs/adr/intel-bundle.md`. AUD-18 stays pass with "not evaluated" when no bundle is installed. `intel-scan` fails closed |

Open decisions for the owner:
- The owner has Windows only. macOS still runs in CI and is not a required check. Do not make it required, and do not delete the job, without an explicit yes.
- Still not in this repo: live Fulcio/Rekor, official Sigstore bundle bytes, OMG ReqIF certification, a live OSV mirror, official CycloneDX/SPDX schema validation, IDE prompt execution, shahvatsal.com. Sibling Sutra repositories do not yet import the intel bundle format.

## What the product is
Local-first requirements-to-evidence traceability CLI. Node.js 22+, zero runtime dependencies. It never marks a requirement completed. See `README.md` and `docs/STATUS.md`.

## Where things live
| Path | Content |
|---|---|
| `packages/core/` | registry, requirements, trace, reports, `assurance.mjs` (AUD-01..20), `interop.mjs`, installer |
| `packages/cli/`, `packages/server/` | CLI and loopback read-only API |
| `tests/` | run with `npm test` |
| `scripts/proof.mjs` | regenerates `docs/proof/` (never hand-edit that folder) |
| `documents/md/`, `documents/site/` | website sources |
| `documents/html/`, `documents/md-rendered/` | **generated** by `documents/build.mjs`; never hand-edit |
| `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.cursor/rules/` | agent instructions; `AGENTS.md` is the source |
| `docs/RELEASING.md` | release process |

## Working together
1. Start: `git status`, then `git pull --ff-only`. If the tree is dirty, someone else may be mid-task: do not discard or commit their changes.
2. One tool writes at a time in one checkout. For parallel work use a separate branch or worktree, named `claude/<task>`, `cursor/<task>` or `antigravity/<task>`.
3. Never force-push, rewrite tags or reuse a version number.
4. Commit, push, tag and publish only when the owner asks. `main` is protected: open a pull request, wait until required checks are green, then merge. Do not push straight to `main`.
5. One ClickUp epic per release. Do not mix a second epic into the same version.
6. End: run `npm test`, update the **Now** table, and say what was not verified.

## Known traps
- `npm test` rebuilds `documents/html/` (the docs test runs the builder), so generated files can show as changed.
- `npm test` count and `docs/proof/environment.json` differ until the proof is regenerated.
- On Windows two file-symlink tests are skipped without Developer Mode. That is expected.
- On Windows `python3` may be a Store alias that hangs. Use Node scripts.
- `install-ide` copies `AGENTS.md`, `CLAUDE.md` and `GEMINI.md` into user projects. Keep repository-only notes in this file, not in those three.
- npm may show a new version many minutes after the Release run succeeds.
- Hosted macOS runners are sometimes unavailable and the job ends `cancelled`. Re-run it; read the job list before calling CI broken.
- Files under `docs/` ship inside the npm package. No secrets, tokens or personal paths.
