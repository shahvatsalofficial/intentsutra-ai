// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {parseMarkdownDocument, validateRegistry} from '../packages/core/requirements.mjs';
import {validate} from '../packages/core/schema.mjs';
import {readRegistrySchema} from '../packages/core/registry-schema.mjs';
import {loadPolicy, policyViolations} from '../packages/core/policy.mjs';
import {init, migrate} from '../packages/core/registry.mjs';
import {workspaceState} from '../packages/core/common.mjs';
import {temp} from './helpers.mjs';

test('fence-aware Markdown parser handles front matter, tables, GWT, nested bullets, stories and multi-req', () => {
  const md = `---
id: REQ-FM-001
title: Front Matter Title
owner: Asha
priority: P1
---
As a workspace admin, I want to invite teammates so that they can collaborate.

\`\`\`markdown
# Not a heading inside fence
## Actor
Fake
\`\`\`

## Constraints
- Must expire in 7 days
  - Revocable by owner
| Rule | Limit |
| --- | --- |
| Rate | 10/min |

## Acceptance Criteria
Given an authenticated admin
When they submit an invite
Then an email is sent

## Unknown Section
Ignored note

# REQ-MULTI-002: Second Requirement
## Actor
Billing admin
## Behavior
Export monthly invoice
`;
  const doc = parseMarkdownDocument(md);
  assert.equal(doc.items.length, 2);
  assert.equal(doc.items[0].id, 'REQ-FM-001');
  assert.equal(doc.items[0].title, 'Front Matter Title');
  assert.equal(doc.items[0].owner, 'Asha');
  assert.equal(doc.items[0].priority, 'P1');
  assert.equal(doc.items[0].actor, 'workspace admin');
  assert.ok(doc.items[0].constraints.some(c => c.includes('Revocable')));
  assert.ok(doc.items[0].constraints.some(c => c.includes('Rate')));
  assert.ok(doc.items[0].acceptance.some(a => a.includes('Given')));
  assert.ok(doc.warnings.some(w => /Unknown Section/i.test(w)));
  assert.equal(doc.items[1].id, 'REQ-MULTI-002');
  assert.equal(doc.items[1].title, 'Second Requirement');
});

test('schema validator reports exact paths and rejects malformed registries', () => {
  const schema = readRegistrySchema();
  const errs = validate(schema, {schemaVersion: '1.0', projectId: 'x', createdAt: 'not-a-date', requirements: [{id: 'bad'}]});
  assert.ok(errs.some(e => e.includes('createdAt')));
  assert.ok(errs.some(e => e.includes('requirements[0]')));
  assert.throws(() => validateRegistry({schemaVersion: '1.0', projectId: 'x', createdAt: 'bad', requirements: []}), /Invalid registry/);
});

test('migrate previews and applies schema fixes', () => {
  const t = temp();
  try {
    init(t.path);
    const s = workspaceState(t.path);
    const reg = JSON.parse(fs.readFileSync(s.registry, 'utf8'));
    reg.schemaVersion = 1;
    reg.requirements.push({
      id: 'REQ-OLD-001', revision: 1, title: 'Old req', contentHash: 'a'.repeat(64),
      links: [{kind: 'ticket', ref: 'T-1', revision: 1, time: new Date().toISOString(), provenance: 'unverified-reference'}]
    });
    fs.writeFileSync(s.registry, JSON.stringify(reg, null, 2));

    const dry = migrate(t.path, {write: false});
    assert.equal(dry.changed, false);
    assert.ok(dry.wouldChange >= 4);

    const applied = migrate(t.path, {write: true});
    assert.equal(applied.changed, true);
    const after = JSON.parse(fs.readFileSync(s.registry, 'utf8'));
    assert.equal(after.schemaVersion, '1.0');
    assert.equal(after.requirements[0].links[0].outcome, 'unknown');
    assert.equal(migrate(t.path, {write: false}).changed, false);
  } finally { t.clean(); }
});

test('policy loader validates shipped policy and invariants', () => {
  const p = loadPolicy();
  assert.match(p.sha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(policyViolations(p), []);
  assert.ok(policyViolations({...p, attestationRequires: {approvalForCurrentRevision: false, evidence: []}}).length > 0);
});
