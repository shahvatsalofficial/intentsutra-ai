Keeping requirements, approvals and evidence together with IntentSutra AI

When a requirement changes, it is easy to lose track of which version was approved and whether the test evidence still applies. I built IntentSutra AI to record that in one place.

It is a local Node.js command line tool. You import requirements, approve a specific revision, and link evidence such as code, test runs or release notes. Each link stores a hash of the evidence, so an edit makes the link stale. The audit command checks the workspace and writes a sealed report in JSON, Markdown and HTML. Anyone can verify that report offline.

The tool has no runtime dependencies and needs no API key. On the shipped benchmark, tamper detection is 1 and false alarms are 0. An audit PASS is not a certificate, and reviewer names are self-attested unless you sign the report.

Try it with `npx intentsutra-ai doctor`.

Source: https://github.com/shahvatsalofficial/intentsutra-ai
Docs: https://shahvatsalofficial.github.io/intentsutra-ai/
