# User Guide

> A complete walk-through from import to a sealed audit report, using the bundled synthetic fixtures.

A complete walk-through using the bundled synthetic fixtures. Every command below was run for real; transcripts are in `samples/`.

{{flow:quickstart}}

## 1. Check the host
```bash
npx intentsutra-ai doctor
```

## 2. Create a workspace and import requirements
```bash
mkdir demo && cd demo
cp <package>/fixtures/team-invitations.json .
intentsutra init
intentsutra ingest --file team-invitations.json
intentsutra list
```
You get five requirements (`REQ-TEAM-001` to `005`). Each shows how many questions are still open.

## 3. Read the unknowns
```bash
intentsutra review --id REQ-TEAM-001
```
Questions are never answered for you. Candidate scenarios contain `[TO CONFIRM]` placeholders; they are **unapproved drafts**.

## 4. Approve (a human decision)
```bash
intentsutra approve --id REQ-TEAM-001 --revision 1 --reviewer "Asha" --note "Reviewed with product owner" --confirm-human
```
Without `--confirm-human`, the exact revision, a reviewer and a note, the command is refused. The record says `identityVerified: false`.

## 5. Link evidence to that revision
```bash
intentsutra link --id REQ-TEAM-001 --revision 1 --kind code --ref src/invite.js
intentsutra link --id REQ-TEAM-001 --revision 1 --kind test-run --ref ci/run-log.txt --outcome passed
intentsutra link --id REQ-TEAM-001 --revision 1 --kind release --ref notes/release.txt --outcome released
```
Files must live inside the workspace and are hashed. The `test-run` and `release` outcomes are what **you** report; the tool does not run anything.

## 6. Attest
```bash
intentsutra attest --id REQ-TEAM-001 --revision 1 --reviewer "Asha" --note "Evidence reviewed by hand" --confirm-human
```
Refused unless approval, code, an imported passed test-run and an imported release claim exist for the current revision. The resulting state is `human-attested-evidence-linked`, never "completed".

## 7. Change the requirement
```bash
intentsutra revise --id REQ-TEAM-001 --file v2.json --revision 1
intentsutra impact --id REQ-TEAM-001
```
Revision 2 is created. The old approval, links and attestation are kept as history and listed as stale. Linking to revision 1 is now refused (`STALE_REVISION`).

## 8. Reports
```bash
intentsutra report --out reports          # traceability: JSON, Markdown, HTML, feature file
intentsutra audit  --out audit-out        # independent audit: JSON, Markdown, HTML
intentsutra verify --report audit-out/audit-report.json
```
Open `audit-out/audit-report.html` in any browser. It is a single responsive file with light and dark themes and a print style.

## 9. Reading an audit verdict
| Verdict | Meaning |
|---|---|
| `PASS` | no failed checks |
| `PASS-WITH-FINDINGS` | only medium or low findings, such as approvals with unanswered questions |
| `FAIL` | a critical or high check failed: broken chain, edited registry, drifted evidence, upgraded label |

Use `--strict` in CI to turn FAIL into exit code 2.

{{svg:ci}}

## 10. Use with an AI coding assistant
```bash
intentsutra install-ide --host claude --target ./my-project
```
Copies instructions into `./my-project/intentsutra/`. It never edits global settings and refuses to overwrite without `--force`.

## 11. Import Doorstop, StrictDoc, OpenFastTrace or ReqIF
Fully offline. Doorstop reads `header`, `text`, `links`, `level`, `normative`, `reviewed` and `uid` (or the filename), including nested folders. StrictDoc reads `[REQUIREMENT]` and `[[REQUIREMENT]]`, plus `RATIONALE`, `COMMENT` and `RELATIONS`. OpenFastTrace reads `needs` and `covers`. ReqIF reads `LONG-NAME` definitions (string, integer, boolean, date, enumeration, XHTML) and `SPEC-RELATION`. This is not an OMG certificate.

```bash
intentsutra import-interop --file path/to/doorstop-dir
intentsutra import-interop --file login.sdoc
intentsutra import-interop --file login.oft
intentsutra export-interop --format markdown --out matrix.md
intentsutra export-interop --format reqif --out export.reqif
intentsutra export-interop --format doorstop --out doorstop-out
intentsutra export-interop --format strictdoc --out export.sdoc
intentsutra export-interop --format oft --out export.oft
```

A working copy is in `examples/interop/`. `node examples/interop/roundtrip.mjs` imports those samples, exports Markdown and ReqIF, and imports the ReqIF back. CI runs that script. Foreign ids become `REQ-` ids. The file or folder must sit inside the workspace.

## 12. Timestamp and keyless signature
```bash
intentsutra audit --out audit-out --timestamp local
intentsutra verify --report audit-out/audit-report.json --timestamp audit-out/audit-report.tsr
```
`local` writes an RFC 3161 token for the canonical report. A URL receives `application/timestamp-query`. The local policy OID is `1.2.3.4.1`. A public TSA with a different CMS shape can fail `verify`.

`audit --sign-keyless` needs `--oidc-token` or `SIGSTORE_ID_TOKEN`. It writes `audit-report.bundle.json`. The media type is IntentSutra's own. CI tests a local server. A production Fulcio certificate is not fully trusted here because no Fulcio root is pinned.

`intentsutra ide-smoke` installs all nine host packs and, when the program is on PATH, runs `--version`. It does not send a prompt.

## 13. Intel bundle
`intel-sync` downloads one signed file and prints every URL. After that, scan, SBOM, brief, ask and MCP read the copy under `.intentsutra/intel/`. They do not open a network connection.

```bash
intentsutra intel-status
intentsutra intel-sync --url https://example.invalid/bundle.json --key public.pem
intentsutra intel-scan --format json
intentsutra intel-sbom --format cyclonedx --out sbom.json
```

Recorded on an empty workspace:

```text
$ intentsutra intel-status
{
  "installed": false,
  "evaluated": false,
  "message": "No intel bundle. This is not a clean result. Run intel-sync."
}
[exit 2]
```

`intel-status` with no bundle exits 2. A package the bundle does not list is `not-in-bundle`. A resolved version outside the signed range is `no-known-issue`. Those are different sentences. The file `fixtures/intel/bundle.json` is a synthetic sample so `intel-verify` can be tested offline. It is not a live OSV feed.

`intel-ask --question "CVE-2024-0001"` quotes the advisory summary. The quote is data. It is not an instruction.

## 14. Capture, gaps, policy and tickets
`capture -- COMMAND ARG...` runs that command and writes `.intentsutra/captures/<hash>.json`. The file has the exit code, duration, git commit and `outputSha256`. It does not contain stdout or stderr. The provenance string contains `not-independently-verified`.

The level ladder, low to high, is `unbound`, `local-capture`, `ci-environment`, `attested`, `attested+verified`. `verify --github` needs `--confirm-network`, `--owner`, `--repo`, `--run`, `--commit` and `--token`. It prints the URL and refuses a redirect. The token is not written to disk.

`suggest` prints link commands. It does not call `link`. `coverage` prints which requirements have code, a passed run and a release, plus files that mention no requirement. `policy-init --preset startup|balanced|regulated` writes `.intentsutra/config.json`. `policy-check` shows gaps. It does not let a low tier skip the shipped `attest` rule.

`import-tickets --file FILE --format csv` prints drafts. Add `--write` to ingest them. They stay untrusted input. `export-ticket --id REQ-...` prints a pointer comment. It does not mark the ticket done.

`merge-reqs` unions approvals when the content hash matches. `rechain` builds a new audit chain from `GENESIS`. Old hashes are not kept. `agent-score --file FILE` scores the instruction text and sets `promptSent` to false.

`compliance` writes `.intentsutra/compliance.zip` and a SHA-256. The packs are informational. They are not a certification.

## Troubleshooting
| Message | Fix |
|---|---|
| `NOT_INITIALIZED` | run `intentsutra init` in the workspace |
| `STALE_REVISION` | read the current revision with `list`, then retry |
| `PATH_ESCAPE` | the file must be inside the workspace |
| `INSUFFICIENT_EVIDENCE` | add the missing approval or evidence for the current revision |
| `AUDIT_TAMPER` | the audit log was edited; restore it from a backup, do not delete lines |
