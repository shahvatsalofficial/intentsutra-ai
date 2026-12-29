# Why JSON, Markdown and HTML

Status: accepted

## Context

A person needs a readable report. A script needs a machine file.

## Decision

`audit` writes JSON, Markdown and HTML. The JSON file carries the seal.

## Consequences

A reader can open the HTML. A script can check the JSON seal.
