# Why JSON rules and a hash-chained log

Status: accepted

## Context

A silent edit of the registry must be visible.

## Decision

Store requirements as JSON. Append every mutation to a hash-chained JSONL log.

## Consequences

The audit can recompute hashes. A full rewrite of both files can still lie. Keep the folder in Git.
