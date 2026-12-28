# Release process

Same steps for Claude Code, Cursor, Antigravity and humans. Release only when the owner asks. One JIRA epic is one version: do not put a second epic in the same tag. Read `docs/HANDOFF.md` before editing. After a release, comment on the JIRA `OSC` issue with the merge commit, the tag, the npm version and any limit that is still true. Transition to Done only after the tag is on `main` and the npm publish succeeded. Do not paste local steering notes or tokens into JIRA. Do not use ClickUp.

## How publishing works
Pushing a tag `vX.Y.Z` runs `.github/workflows/release.yml`. It runs the tests, checks that the tag matches `package.json`, skips if that version is already on npm, then publishes with npm trusted publishing (OIDC) and provenance. No npm token is stored. The trusted publisher on npmjs.com is `shahvatsalofficial/intentsutra-ai`, workflow `release.yml`, no environment.

`pages.yml` publishes `documents/html/` when `documents/**` changes on `main`.

`quality.yml` also runs `node scripts/offline-lint.mjs`. That job is not a required check. Do not add it to branch protection until it has gone green on `main`.

`ci.yml` calls `.github/workflows/reusable-intentsutra.yml`. That check is not required. Do not add it until it has gone green on `main`. The weekly issue file in `examples/workflows/` is not enabled on this repository.

## Steps
Order matters: bump the version **before** the proof, so the proof records the version you ship.

1. Clean start: `git status`, `git pull --ff-only`.
2. Set the same new version in `package.json`, `.claude-plugin/plugin.json` and `CITATION.cff` (also `date-released`).
3. Add a `## X.Y.Z — YYYY-MM-DD` entry at the top of `CHANGELOG.md`.
4. `npm run proof`. Read the printed summary: `fail` must be `0` and the command must exit `0`.
5. `npm run docs:build`.
6. `npm test` (this includes the version-consistency and docs tests).
7. Update the **Now** table in `docs/HANDOFF.md`.
8. Commit on a branch and open a pull request. `main` is protected (required checks, strict, no force-push, no deletion, admins included, review threads must be resolved). Do not push straight to `main`. Wait until every required check is green, then merge.
9. From the merged `main`: `git tag -a vX.Y.Z -m "IntentSutra AI X.Y.Z"` and `git push origin vX.Y.Z`.
10. `.github/workflows/release.yml` publishes npm (OIDC, provenance). It does not create the GitHub Release. After that workflow succeeds: `gh release create vX.Y.Z --notes "..."`. State the limits in the notes.

## Verify
```bash
gh run list --limit 5
npm view intentsutra-ai dist-tags.latest
npx -y intentsutra-ai@X.Y.Z --version
```
Open the docs site and check `test-results/environment.json` shows the new version.

## If something fails
| Symptom | Action |
|---|---|
| Release run fails with E404 on `PUT` | the trusted publisher is missing or "Allow npm publish" is unticked on npmjs.com; the owner fixes it, then re-run the workflow |
| Bad version already published | never reuse or move the tag; fix and release the next patch version |
| macOS job `cancelled` | no runner was assigned; re-run the failed jobs |

`docs/RELEASE_CHECKLIST.md` lists the broader quality gates that are **not** yet met.

The docs theme is Auto, Light, Dark and Mix. FAQ text comes from `documents/faq.json`. The GitHub social preview file in the repo is `assets/brand/github-social-preview-1280x640.png`. The release workflow does not upload that image into the repository settings screen.
