# Roadmap and FAQ

> Milestones with honest status, and answers to the questions people ask first.

## Milestones and honest status
| Milestone | Scope | Status |
|---|---|---|
| M0 | offline registry, questions, acceptance drafts, revisions, evidence, reports, loopback API | **implemented**, tested on Windows/Node 24 (see [test report](08-test-report)) |
| M0.2 | independent audit with sealed JSON/Markdown/HTML reports, `verify`, CI smoke test, proof pack | **implemented** in {{VERSION}} |
| M1 | opt-in isolated runner that captures command, commit SHA, environment, exit code, logs and hashes; richer importer | planned |
| M2 | authenticated review (OIDC), tamper-resistant approvals | planned |
| M3 | Git/CI change graph and stale-impact analysis | planned |
| M4 | accessible dashboard with usability testing | planned |
| M5 | PostgreSQL, tenant isolation, encrypted evidence, external signed audit | planned |
| M6 | verified connectors (GitHub, ClickUp, Jira, OpenSpec, Spec Kit), per-IDE activation tests | planned |

Do not read M0 passing as "product released at enterprise grade".

## FAQ

The same short answers live in `documents/faq.json`. The README top ten, the FAQ page and `llms.txt` are checked against that file. Hindi and Gujarati are not in this release. A three-reader study was not run.


**Does it run my tests?** Only when you run `capture -- COMMAND`. That stores a hash of the output, not the output, and the label stays not independently verified. `audit` does not run tests.

**Why can I never mark a requirement "complete"?** Because a tool cannot know that. It reports what is observed, imported, attested, stale or missing, and a human decides.

**Is the audit a certification?** No. It is an evidence-integrity review of your own records.

**Can someone fake an approval?** With local write access, yes, by editing files. The audit catches silent edits to the registry (AUD-08) and the log (AUD-01) unless the whole record is rewritten. For stronger assurance, keep the folder in Git with protected branches and review.

**Does it need an AI key?** No. Skills and agents are optional instruction files for assistants you already use.

**Do the agents run automatically?** They are portable instruction files. Native activation in each IDE is not verified.

**Windows support?** Yes; tested on Windows. File-symlink tests are skipped there unless Developer Mode is on.

**Which Node versions?** 22 and 24 in CI.

**How do I start with a vague idea?** `ingest` a short Markdown note; read the questions; answer them in a revised file; approve.

**Where is my data?** `.intentsutra/` in your workspace. Nothing is uploaded unless you run `intel-sync` or pass `--confirm-network` to an exposure check. Both print the URL first.

**Does intel-scan call OSV?** No. It reads the signed bundle on disk. `not-in-bundle` means that bundle has no row for the name. It does not mean the package is safe. The sample bundle in this repository is synthetic.

**How is this different from a story-writing AI?** It produces fewer words and more accountability: stable IDs, version-bound evidence, human gates and an audit trail.

**Which license?** Apache-2.0.

**Can I import Doorstop, StrictDoc, ReqIF or OpenFastTrace?** Yes. Import and export are fully offline. Doorstop: `header`, `text`, `links`, `level`, `normative`, `reviewed`, nested folders. StrictDoc: `[REQUIREMENT]`, `[[REQUIREMENT]]`, `RATIONALE`, `COMMENT`, `RELATIONS`. OpenFastTrace: `needs` and `covers`. ReqIF: `LONG-NAME` attributes and `SPEC-RELATION`. Export formats are `reqif`, `markdown`, `doorstop`, `strictdoc` and `oft`. `examples/interop/roundtrip.mjs` runs in CI. This is not an OMG ReqIF certificate. shahvatsal.com is not in this repository.

**Is the approver really the approver?** An unsigned approval is a name you typed. `approve --sign --key` checks an Ed25519 signature offline. AUD-20 checks `.intentsutra/trust.json` when you add that file. There is no SSO.

**Does it mark my ticket done?** No. `export-ticket` says the ticket is a pointer. Import does not write a status back to ClickUp, Jira, Linear, GitHub or Notion.

**Can I timestamp or keyless-sign an audit?** `audit --timestamp local` writes an RFC 3161 token. `audit --sign-keyless` writes a P-256 bundle with media type `application/vnd.intentsutra.sigstore-bundle+json;version=1`. CI uses a local server. Live Fulcio, Rekor and the official Sigstore bundle are not what this verifier checks. No Fulcio root is pinned.
