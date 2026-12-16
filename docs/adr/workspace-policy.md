# ADR: workspace policy is additional

Status: accepted for IntentSutra AI 0.7.0.

## Decision

`.intentsutra/config.json` names tiers, evidence and approval counts. `policy-check` prints the gaps. It does not replace `attest`.

The shipped rule stays: an attestation still needs a current human approval, code, a passed test-run and a release. A ticket or a pull request never satisfies a tier. `identityVerifiedInStarter` stays false in `policies/approval-gates.json`.

AUD-20 reads `.intentsutra/trust.json` when that file exists. With no file, the check passes and the note says not evaluated.

## Consequences

Two requirements in different tiers can show different `policy-check` results. A low tier still cannot reach `human-attested-evidence-linked` without the shipped evidence set.
