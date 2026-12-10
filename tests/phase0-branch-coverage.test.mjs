// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Exercises edge-case branches across CLI, errors, schema, evidence, installer and audit.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {IntentError, errorInfo} from '../packages/core/errors.mjs';
import {validate} from '../packages/core/schema.mjs';
import {evaluateTestRun} from '../packages/core/evidence.mjs';
import {checkEvidenceFile} from '../packages/core/evidence.mjs';
import {describeHidden, scanHidden, stripHidden} from '../packages/core/unicode.mjs';
import {parseTestResult} from '../packages/core/testresults.mjs';
import {loadPolicy, policyViolations} from '../packages/core/policy.mjs';
import {installIde, uninstallIde, HOSTS} from '../packages/core/installer.mjs';
import {approve, link, revoke, supersede, migrate} from '../packages/core/registry.mjs';
import {temp, fixture, withReq, req} from './helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'packages/cli/index.mjs');
const cli = (args, cwd) => spawnSync(process.execPath, [CLI, ...args], {cwd, encoding: 'utf8'});

test('error catalogue getters and fallback', () => {
  const e = new IntentError('bad', 'HIDDEN_UNICODE', {field: 'title'});
  assert.match(e.id, /^IS-E\d{3}$/);
  assert.ok(e.hint.length > 0);
  assert.equal(errorInfo('NONEXISTENT_CODE').code, 'INTENT_ERROR');
});

test('schema validator edge branches: enum, const, min/max, pattern, additionalProperties', () => {
  const s = {
    type: 'object',
    required: ['a'],
    additionalProperties: false,
    properties: {
      a: {type: 'string', minLength: 2, maxLength: 5, pattern: '^[a-z]+$'},
      b: {type: 'integer', minimum: 1, maximum: 10},
      c: {enum: ['x', 'y']},
      d: {const: false},
      e: {type: 'array', minItems: 1, maxItems: 2, items: {type: 'string'}}
    }
  };
  const errs = validate(s, {a: '1', b: 0, c: 'z', d: true, e: [1, 2, 3], extra: 1});
  assert.ok(errs.length >= 5);
});

test('evaluateTestRun handles unknown fallback and outcome mismatch', () => {
  const u = evaluateTestRun('unparsed log', 'unknown');
  assert.equal(u.outcome, 'unknown');
  assert.throws(() => evaluateTestRun('unparsed log', 'passed'), /UNRECOGNIZED_TEST_RESULT|format/i);
  assert.throws(() => evaluateTestRun('TAP version 13\n1..1\nnot ok 1 - fail\n', 'passed'), /file says failed/i);
  // Additional parser branches: 0-test suites, skipped, cypress, errors
  assert.equal(parseTestResult('<testsuite tests="0" failures="0"></testsuite>').outcome, 'unknown');
  assert.equal(parseTestResult('TAP version 13\n1..2\nok 1 - a # SKIP\nok 2 - b\n').skipped, 1);
  assert.equal(parseTestResult(JSON.stringify({numTotalTests: 1, numPassedTests: 0, numFailedTests: 1, numPendingTests: 0, testResults: []})).outcome, 'failed');
  assert.equal(parseTestResult(JSON.stringify({stats: {tests: 2, passes: 1, failures: 1, pending: 0}, tests: []})).outcome, 'failed');
  assert.equal(parseTestResult('<TestRun><ResultSummary><Counters total="1" passed="0" failed="1"/></ResultSummary></TestRun>').outcome, 'failed');
  // Policy violation branches
  const basePol = loadPolicy();
  assert.ok(policyViolations({
    ...basePol,
    neverAutoApprove: false,
    neverAutoMarkCompleted: false,
    forbidIdentityVerified: false,
    attestationRequires: {approvalForCurrentRevision: false, evidence: []}
  }).length >= 2);
});

test('reviewer allow-list, duplicate attestation and invalid void errors', () => {
  const t = withReq(req);
  try {
    fs.writeFileSync(path.join(t.path, '.intentsutra', 'reviewers.json'), JSON.stringify({reviewers: ['Asha']}));
    assert.throws(() => approve(t.path, t.id, {reviewer: 'Bob', note: 'ok', revision: 1, confirmHuman: true}), /allow-list|not allowed/i);
    approve(t.path, t.id, {reviewer: 'Asha', note: 'ok', revision: 1, confirmHuman: true});
    assert.throws(() => revoke(t.path, t.id, {target: 'approval', n: 99, reviewer: 'Asha', reason: 'x', confirmHuman: true}), /no approval/i);
    assert.throws(() => revoke(t.path, t.id, {target: 'approval', n: 1, reviewer: 'Asha', reason: 'x', confirmHuman: false}), /confirmation/i);
    assert.throws(() => supersede(t.path, t.id, {n: 1, ref: 'x.js', revision: 1, reviewer: 'Asha', reason: 'x', confirmHuman: false}), /confirmation/i);
    assert.equal(migrate(t.path, {write: false}).changed, false);
  } finally { t.clean(); }
});

test('installer installs all hosts and uninstall dry-run preserves files', () => {
  for (const host of HOSTS.slice(0, 4)) {
    const t = temp();
    try {
      installIde(t.path, host);
      const dry = uninstallIde(t.path, {dryRun: true});
      assert.equal(dry.dryRun, true);
      assert.ok(fs.existsSync(path.join(t.path, 'intentsutra')));
    } finally { t.clean(); }
  }
});

test('CLI edge flags: duplicate flag, boolean=false, empty value, keygen, scan-secrets, verify-pack, repair, migrate', () => {
  const t = withReq(req);
  try {
    assert.equal(cli(['list', '--quiet', '--quiet'], t.path).status, 1);
    assert.equal(cli(['list', '--quiet=false'], t.path).status, 0);
    assert.equal(cli(['list', '--quiet=maybe'], t.path).status, 1);
    assert.equal(cli(['list', '--workspace='], t.path).status, 1);
    assert.equal(cli(['list', '--', 'extra'], t.path).status, 1);
    assert.equal(cli(['keygen', '--out', 'keys'], t.path).status, 0);
    assert.equal(cli(['keygen', '--out', 'keys'], t.path).status, 1); // refuses overwrite
    assert.equal(cli(['audit', '--sign', '--key', 'keys/intentsutra-signing.key', '--out', 'signed-out', '--quiet'], t.path).status, 0);
    assert.equal(cli(['verify', '--report', 'signed-out/audit-report.json', '--key', 'keys/intentsutra-signing.pub', '--against-workspace'], t.path).status, 0);
    assert.equal(cli(['scan-secrets'], t.path).status, 0);
    assert.equal(cli(['verify-pack'], t.path).status, 0);
    assert.equal(cli(['repair'], t.path).status, 0);
    assert.equal(cli(['migrate'], t.path).status, 0);
    assert.equal(cli(['report'], t.path).status, 0);
    assert.equal(cli(['audit', '--fail-on', 'never', '--quiet'], t.path).status, 0);
    assert.equal(cli(['audit', '--fail-on', 'bad'], t.path).status, 1);
    assert.equal(cli(['audit', '--sign'], t.path).status, 1);
    assert.equal(cli(['completion', '--shell', 'bad'], t.path).status, 1);
    assert.equal(cli(['list', '--privacy', 'bad'], t.path).status, 1);
    assert.equal(cli(['list', '--help'], t.path).status, 0);
    // Directory scan in scan-secrets
    fs.mkdirSync(path.join(t.path, 'sub'), {recursive: true});
    fs.writeFileSync(path.join(t.path, 'sub', 'ok.txt'), 'clean');
    assert.equal(cli(['scan-secrets', '--path', 'sub'], t.path).status, 0);
    // CLI revoke, unlink, supersede, install-ide --dry-run/--check, uninstall-ide
    fixture(t.path, 'a.js', 'const a = 1;');
    fixture(t.path, 'b.js', 'const b = 2;');
    assert.equal(cli(['approve', '--id', t.id, '--revision', '1', '--reviewer', 'Asha', '--note', 'ok', '--confirm-human'], t.path).status, 0);
    assert.equal(cli(['revoke', '--id', t.id, '--approval', '1', '--reviewer', 'Asha', '--reason', 'fix', '--confirm-human'], t.path).status, 0);
    assert.equal(cli(['link', '--id', t.id, '--revision', '1', '--kind', 'code', '--ref', 'a.js'], t.path).status, 0);
    assert.equal(cli(['supersede', '--id', t.id, '--revision', '1', '--link', '1', '--ref', 'b.js', '--reviewer', 'Asha', '--reason', 'new', '--confirm-human'], t.path).status, 0);
    assert.equal(cli(['unlink', '--id', t.id, '--link', '2', '--reviewer', 'Asha', '--reason', 'rm', '--confirm-human'], t.path).status, 0);
    const ideDir = path.join(t.path, 'ide-test');
    assert.equal(cli(['install-ide', '--target', ideDir, '--host', 'cursor', '--dry-run'], t.path).status, 0);
    assert.equal(cli(['install-ide', '--target', ideDir, '--host', 'cursor'], t.path).status, 0);
    assert.equal(cli(['install-ide', '--target', ideDir, '--check'], t.path).status, 0);
    assert.equal(cli(['uninstall-ide', '--target', ideDir], t.path).status, 0);
    assert.equal(cli(['review', '--id', t.id], t.path).status, 0);
    assert.equal(cli(['trace'], t.path).status, 0);
    assert.equal(cli(['doctor'], t.path).status, 0);
    assert.equal(cli(['help'], t.path).status, 0);
    // Extra unicode + evidence branches
    assert.equal(stripHidden('plain text'), 'plain text');
    assert.equal(scanHidden('\uFEFFplain').findings.length, 0);
    assert.ok(typeof describeHidden('a\u200Bb\u202Ec') === 'string');
    assert.throws(() => checkEvidenceFile('key.txt', '-----BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----', {kind: 'code'}), /private key|SENSITIVE_FILE/i);
    assert.throws(() => checkEvidenceFile('empty.txt', '', {kind: 'test-run'}), /empty/i);
    assert.equal(Boolean(checkEvidenceFile('ok.js', 'const x = 1;', {kind: 'code'}).sensitiveOverride), false);
    assert.throws(() => checkEvidenceFile('id_rsa', 'key', {kind: 'code'}), /secret|SENSITIVE_FILE/i);
    assert.equal(cli(['verify', '--report', 'signed-out/audit-report.json', '--key', 'keys/intentsutra-signing.pub'], t.path).status, 0);
    assert.equal(cli(['verify', '--report', 'signed-out/audit-report.json', '--against-workspace'], t.path).status, 0);
    assert.equal(cli(['audit', '--fail-on', 'findings', '--quiet'], t.path).status, 0);
  } finally { t.clean(); }
});
