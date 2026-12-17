# Security and Privacy

> Threat model, controls with the tests that prove them, fuzzing results and honest limits.

## Data handling
Default is local. There is no telemetry. The tool reads files you point it at, inside the workspace, and writes `.intentsutra/` and report folders you choose. `intel-sync` is the command that downloads a bundle: it prints every URL, accepts only `https`, and refuses redirects. `verify --github` and a ticket pull use the same rule. `capture` runs only the command after `--` and stores a hash of the output, not the output. `intel-exposure --watch-org` and `--live-url` send a request only after `--confirm-network`. Live validation sends a SHA-256, not the secret value.

{{svg:trust}}

## Threat model
| Threat | Control in {{VERSION}} | Test |
|---|---|---|
| Prompt injection in requirement or issue text | text is data; no LLM in the CLI; source labelled `untrusted-input` | requirements tests |
| Path traversal | `inside()` resolves against the real workspace root and rejects escapes | `refuses path traversal` |
| Symlink escape | symlinks refused for inputs, evidence, state dir, install target, report dir | symlink tests (skipped where the OS forbids creating links) |
| Oversized input | 2 MiB cap (5 MiB registry); import max 500 items | `refuses oversized input` |
| Secret leakage | heuristic redaction of `sk-`, `ghp_`, `password=`-style strings in stored text | unit test |
| Forged reviewer | unsigned approvals stay `identityVerified:false`. `identityVerified:true` passes AUD-07 only when the Ed25519 signature verifies. No SSO | assurance tests |
| Evidence substitution | SHA-256 per link; re-checked at trace and audit (AUD-03) | drift test |
| Audit rewriting | hash chain; refuses to append when broken; AUD-01 | tamper test + {{TAMPER}} fuzzed byte edits |
| Silent registry edit | every mutation must have an audit event (AUD-08) | forgery test |
| Stale evidence promotion | link must match current revision; old links are history | revision tests |
| HTML/Markdown injection | all output escaped; pipes escaped in tables | injection tests + {{RENDER}} fuzzed renders |
| Local API abuse | loopback only, bearer token 24+ chars, GET only unless `ui --allow-write`, Host check, token refused in the query string, no CORS, rate limit | server tests |
| Rolled-back audit log | `audit --expect-checkpoint HEAD` fails when that head is gone. The head is a hash you keep outside the folder | trust tests |
| Malicious test scripts | the tool never executes tests or project code | by design |
| Poisoned or stale intel bundle | Ed25519 over canonical JSON, pinned public key, monotonic sequence, 7-day age warning, 5 MB cap | intel tests |
| Secret printed by intel | findings name the kind and a revoke URL; the matched text is not printed | exposure tests |
| Cross-tenant access | not applicable: single-user local tool | n/a |

## Fuzzing
{{REQCASES}} randomized requirement records and {{IMPORTS}} hostile import files produced no exception other than the intended `IntentError`. {{TAMPER}} single-character edits to the audit log were **all** detected. See `test-results/fuzz-results.json`.

## Known limits (read these)
- A user with write access can rewrite both registry and audit log. The chain detects partial edits, not a full rewrite or truncation of the newest events.
- No SSO and no multi-process locking. Ed25519 signatures exist for audit reports and intel bundles. The audit seal by itself is not a signature.
- Hashes show a file is unchanged since linking. They do not show that it works.
- Secret redaction is heuristic, not data-loss prevention. Do not put real secrets or personal data in requirements.
- The API has no TLS and must not be exposed beyond loopback.
- `audit --expect-checkpoint` compares a head you stored outside the workspace. A person who rewrites both the log and that outside copy is not caught. A checkpoint does not prove the wall clock. `audit --as-of` re-checks the stored head. It does not replay the workspace.

## Reporting a vulnerability
Use GitHub private vulnerability reporting on the repository, or the contact in `SECURITY.md`. Do not post secrets in public issues.

## Privacy
No personal data is collected by the tool. Reviewer names you type are stored in your own registry. Exported reports contain requirement text and file paths; review before sharing.

### Docs site analytics
The GitHub Pages docs site is separate from the CLI. After you Accept on the banner, the site can load Google Tag Manager (`GTM-KMNBCNR2`) and Google Analytics 4 (`G-KT1XQJ5YPN`) to count page views. Decline keeps those scripts off. Ads and ad personalization stay denied. The choice is stored in this browser as `is-docs-analytics`. Open **Cookie settings** in the footer to change it. The CLI still sends nothing.
