# Privacy and data handling

Default is local processing. Requirements may include sensitive commercial information: avoid using real PII or credentials. Imported text is untrusted and redaction is heuristic. Reports contain titles, questions, paths and hashes; share only after review. Do not transmit to external LLMs or connectors without explicit authorization. Enterprise data retention and deletion controls are roadmap items.

`intel-sync` downloads a bundle from a URL you pass and prints that URL. `intel-exposure --watch-org` sends a bearer token to `api.github.com` only after `--confirm-network`. `intel-exposure --live-url` posts a SHA-256 to a URL you pass, not the secret value. Scan, SBOM, brief, ask and MCP do not open a network connection. Intel findings name a pattern kind. They do not print the matched text.
