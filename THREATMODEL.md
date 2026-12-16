# Threat model

STRIDE for a local, single-user CLI. This is not a certification.

| Threat | What the tool does | Limit |
|---|---|---|
| Spoofing | Reviewer names are self-attested. `identityVerified: true` passes only when the Ed25519 signature checks | No SSO |
| Tampering | Hash-chained audit log. `audit --expect-checkpoint` fails if a saved head is gone | A full rewrite of the log and the outside copy is not caught |
| Repudiation | Approvals, links and undo events stay in the log | The tool does not prove who sat at the keyboard |
| Information disclosure | No telemetry. `report --share-safe` strips notes, reviewer names, absolute paths and host-like tokens | Heuristic. Not a guarantee |
| Denial of service | Size caps, rate limit on the loopback server | A local user can still fill the disk |
| Elevation | The server binds `127.0.0.1`, checks Host, and refuses a token in the query string | Do not expose the port |

## Files under `.intentsutra/`

| File | Contents |
|---|---|
| `requirements.json` | Requirements, approvals, links |
| `audit.jsonl` | Hash-chained events |
| `checkpoints.jsonl` | Head, event count, time |
| `snapshots/` | Registry copies taken before a write |
| `baselines/` | Head and requirement hashes at a name you choose |
| `intel/` | Signed intel bundle, if you installed one |
| `lock`, `journal.json` | Crash recovery |
| `reports/` | Generated reports |
| `reviewers.json`, `trust.json`, `config.json` | Optional local policy |

The live registry is not encrypted. `encrypt-export` encrypts a copy only.
