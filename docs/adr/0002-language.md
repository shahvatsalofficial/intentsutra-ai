# Why JavaScript on Node.js

Status: accepted

## Context

The tool must run on Windows and Linux with no runtime packages.

## Decision

Use Node.js built-ins only. Node 22 or newer.

## Consequences

Install is a Node package. There is no native binary in this release.
