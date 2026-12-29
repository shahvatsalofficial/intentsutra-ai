IntentSutra AI is an offline command line tool for requirements traceability.

I built it to keep three things together: the revision of a requirement, the person who approved that revision, and the evidence linked to it.

What you can do:
- Import requirements from JSON or Markdown.
- Approve a specific revision.
- Link code, test runs, release notes and other evidence. Each link is pinned to a hash, so a later edit shows up as stale.
- Run an audit that writes a sealed report in JSON, Markdown and HTML, then verify that report offline.

Start with `npx intentsutra-ai doctor`.

Docs: https://shahvatsalofficial.github.io/intentsutra-ai/

Limits: it does not run your tests, and an audit PASS is not a certificate. Reviewer names are self-attested unless you sign the report. Rival tools have not been run on the same inputs yet.

Questions and feedback are welcome here.
