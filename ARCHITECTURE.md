# Architecture

IntentSutra AI is a local command-line tool. It records what was agreed, who approved it, and what proves it.

## Purpose

A closed ticket is a pointer. This tool binds an approval to one requirement revision and marks older proof stale. It never marks a requirement complete.

## Main parts

- `packages/cli` reads commands.
- `packages/core` holds the registry, evidence, audit and reports.
- `packages/server` is an optional loopback read-only API.
- `.intentsutra/` in the workspace stores the registry and the hash-chained log.

## One request

1. `ingest` reads a brief and writes requirements.
2. A person answers questions and approves one revision.
3. Evidence is linked to that revision.
4. `audit` writes JSON, Markdown and HTML reports.

## Files

The tool reads files you name inside the workspace. It writes `.intentsutra/` and report folders you choose. Daily commands stay offline. `intel-sync` is the download and prints every URL.

What leaves the machine: nothing unless the user opts in.

See `docs/architecture/` for the diagrams and `docs/adr/` for the decision records.
