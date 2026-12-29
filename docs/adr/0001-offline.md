# Why offline

Status: accepted

## Context

A requirements record can hold private product text. A network call would send that text off the machine.

## Decision

Daily commands stay offline. `intel-sync` is the download and prints every URL.

## Consequences

The tool works without an API key. A missing intel bundle is not a clean scan.
