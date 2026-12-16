# Offline trust

> What {{VERSION}} can prove about the network, a rolled-back log, and a pack you hand to someone else.

## No telemetry

Daily commands do not open a socket. The paths that can are listed by `intentsutra offline-check`. `intel-sync` is the download. `check-update` prints `https://registry.npmjs.org/intentsutra-ai` and does not fetch unless you pass `--confirm-network`. `--offline` and `INTENTSUTRA_OFFLINE=1` refuse those commands. There is no automatic update check.

`node scripts/offline-lint.mjs` fails the build if `packages/` (except `packages/server`) adds `fetch(` or a Node network import without the comment `intentsutra-allow-network` on that same line.

## Checkpoints

`intentsutra checkpoint` prints the audit head and appends `.intentsutra/checkpoints.jsonl`. Keep that head outside the folder. `intentsutra audit --expect-checkpoint HEAD` fails when the log no longer contains that head. `checkpoint --git-tag` creates a local git tag only inside a git repository, and only when you ask. The tag is not pushed. There is no QR code and no live Rekor.

A checkpoint does not prove the wall clock. Time still comes from `audit --timestamp` when you ask for it. `audit --as-of NAME` says whether the current head moved. It does not rebuild the workspace from the log.

## Safe writes

`--dry-run` on a write command prints the plan and exits without writing. `undo --yes` restores the previous registry snapshot and appends `mutation.undone`. The old log lines stay. `redact --field note` replaces an approval note with `redacted:` plus a SHA-256. It does not rewrite the old log line.

`encrypt-export` encrypts a copy of the registry. The live registry stays plain JSON. The file protects a lost laptop. It does not stop a person who can already read the folder.

## What this release does not ship

No Linux, macOS and Windows single-file binaries. Node cannot cross-compile a single-file executable from one machine. No published container digest. The `Dockerfile` is a distroless, non-root starting point. It was not pushed to a registry. No VS Code Marketplace publish. The extension source is `editors/vscode/`. Lighthouse and axe were not measured. Five people did not time a first run.

See [Security and privacy](06-security-and-privacy.md) and `TRUST.md`.
