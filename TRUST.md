# Trust

IntentSutra AI stays on your computer. There is no telemetry and no automatic update check.

## Commands that can use the network

| Command | What it contacts |
|---|---|
| `serve` and `ui` | `127.0.0.1` only |
| `intel-sync --url` | the https URL you pass. The URL is printed first |
| `verify --github --confirm-network` | `https://api.github.com/repos/<owner>/<repo>/actions/runs/<run>` |
| `intel-exposure --watch-org` or `--live-url` | the host you name, only after `--confirm-network` |
| `audit --timestamp URL` | the timestamp URL you pass |
| `check-update --confirm-network` | `https://registry.npmjs.org/intentsutra-ai` |

`intentsutra offline-check` prints this list. `--offline` or `INTENTSUTRA_OFFLINE=1` refuses those commands.

## Install check

`verify-install --path DIR --write` writes `SHA256SUMS` for the files in that folder. A later `verify-install --path DIR` hashes those files and names a one-byte change. It does not use the network. `SHA256SUMS` itself is not in the list.

`npm pack` puts tar timestamps in the archive. Two packs are not claimed to be byte-identical. The release workflow uploads a CycloneDX SBOM from `npm sbom`. That file is a structural bill of materials, not an official schema validation.

## Pages

The docs page is [Offline trust](https://shahvatsalofficial.github.io/intentsutra-ai/15-offline-trust.html). Threats are in `THREATMODEL.md`. Data is in `PRIVACY.md`.
