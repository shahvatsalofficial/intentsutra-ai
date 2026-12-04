| In progress | nothing recorded. Open: Scorecard findings || CI on `main` at `e4dfb6b` | CI, CodeQL, Security, Quality, Scorecard, Pages passed; 0 open CodeQL alerts || Latest release | `0.2.4` (verify with `npm view intentsutra-ai dist-tags.latest` and `gh release list`) |# Shared context for Claude Code, Cursor and Antigravity

This file is the shared memory of the repository. Tool-private memory is not visible to the other tools, so anything the next session needs goes here.

## Now (update at the end of every session)

| Item | State on 2026-12-04 |
|---|---|
| Latest release | `0.2.3` on npm (`latest`), tag `v0.2.3` |
| Docs site | live at https://shahvatsalofficial.github.io/intentsutra-ai/ |
| CI on `main` at `5f05a80` | CI, CodeQL, Security, Quality, Scorecard passed; Pages passed on a fresh run after two deploy errors |
| Unreleased on `main` | check with `git log v0.2.3..main --oneline` |
| In progress | PR on `claude/codeql-fixes` for the CodeQL alerts; check its state with `gh pr list`. Open: Scorecard findings. SBOM step not yet run |

Open decisions for the owner:
- Whether the macOS CI job should become non-blocking. It is **not** applied. Do not change it without an explicit yes.
- `main` has no branch protection.
- Secret scanning, push protection and Dependabot alerts were enabled on 2026-12-04.

## What the product is
Local-first requirements-to-evidence traceability CLI. Node.js 22+, zero runtime dependencies. It never marks a requirement completed. See `README.md` and `docs/STATUS.md`.

## Where things live
| Path | Content |
|---|---|
| `packages/core/` | registry, requirements, trace, reports, `assurance.mjs` (11 audit checks), installer |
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
4. Commit, push, tag and publish only when the owner asks.
5. End: run `npm test`, update the **Now** table, and say what was not verified.

## Known traps
- `npm test` rebuilds `documents/html/` (the docs test runs the builder), so generated files can show as changed.
- `npm test` count and `docs/proof/environment.json` differ until the proof is regenerated.
- On Windows two file-symlink tests are skipped without Developer Mode. That is expected.
- On Windows `python3` may be a Store alias that hangs. Use Node scripts.
- `install-ide` copies `AGENTS.md`, `CLAUDE.md` and `GEMINI.md` into user projects. Keep repository-only notes in this file, not in those three.
- npm may show a new version many minutes after the Release run succeeds.
- Hosted macOS runners are sometimes unavailable and the job ends `cancelled`. Re-run it; read the job list before calling CI broken.
- Files under `docs/` ship inside the npm package. No secrets, tokens or personal paths.
