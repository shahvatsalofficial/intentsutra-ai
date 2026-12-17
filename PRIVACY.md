# Privacy

IntentSutra does not phone home. Requirements, approvals and evidence hashes stay in `.intentsutra/` on the machine where you run the command.

`pii-scan` flags emails, phone numbers and id-like digit patterns. It does not detect personal names. A warning is printed. The write is not blocked. The false-positive rate on `fixtures/trust/pii-clean.txt` is measured by the test suite. That fixture is not a production corpus.

`redact --id REQ --event N --field note --reason TEXT --yes` replaces the approval note in the registry with `redacted:` and the SHA-256 of the old note. The old audit line is not rewritten, because rewriting it would break the hash chain. A `field.redacted` event is appended.

`report --share-safe` and `pack --share-safe` strip notes, reviewer names, absolute paths and host-like tokens from the copy they write. They do not change the registry.

`encrypt-export` writes an AES-256-GCM file. It is for a lost laptop. It does not hide data from someone who can read the workspace. The live `requirements.json` stays readable JSON.

The CLI needs no account, cookie or analytics. The optional GitHub Pages docs site can count page views with Google Tag Manager (`GTM-KMNBCNR2`) and Google Analytics 4 (`G-KT1XQJ5YPN`) only after you Accept. Decline keeps those scripts off. Ads stay denied. See `documents/md/06-security-and-privacy.md#docs-site-analytics`.
