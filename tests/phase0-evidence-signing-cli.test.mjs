// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {parseTestResult} from '../packages/core/testresults.mjs';
import {checkEvidenceFile, sensitiveReason} from '../packages/core/evidence.mjs';
import {approve, link, attest, revoke, supersede} from '../packages/core/registry.mjs';
import {trace} from '../packages/core/trace.mjs';
import {runAudit, writeAuditReports, verifyAuditReport, generateSigningKey} from '../packages/core/assurance.mjs';
import {installIde, checkInstall, uninstallIde} from '../packages/core/installer.mjs';
import {createServer} from '../packages/server/server.mjs';
import {temp, fixture, withReq, req} from './helpers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'packages/cli/index.mjs');
const cli = (args, cwd) => spawnSync(process.execPath, [CLI, ...args], {cwd, encoding: 'utf8'});

test('parseTestResult supports all 8 formats and computes outcome accurately', () => {
  const cases = [
    ['junit', '<testsuite tests="2" failures="0" errors="0" skipped="0"><testcase name="a"/><testcase name="b"/></testsuite>', 'passed'],
    ['junit-fail', '<testsuite tests="2" failures="1"><testcase name="a"/><testcase name="b"><failure/></testcase></testsuite>', 'failed'],
    ['tap', 'TAP version 13\n1..2\nok 1 - a\nok 2 - b\n', 'passed'],
    ['jest', JSON.stringify({numTotalTests: 3, numPassedTests: 3, numFailedTests: 0, numPendingTests: 0, testResults: []}), 'passed'],
    ['go', '{"Action":"pass","Test":"TestA"}\n{"Action":"fail","Test":"TestB"}\n', 'failed'],
    ['playwright', JSON.stringify({stats: {expected: 2, unexpected: 0, skipped: 0}, suites: []}), 'passed'],
    ['mochawesome', JSON.stringify({stats: {tests: 1, passes: 1, failures: 0, pending: 0}, results: []}), 'passed'],
    ['trx', '<TestRun><ResultSummary><Counters total="2" passed="2" failed="0"/></ResultSummary></TestRun>', 'passed']
  ];
  for (const [name, body, expected] of cases) {
    const r = parseTestResult(body);
    assert.ok(r, `failed to parse ${name}`);
    assert.equal(r.outcome, expected, `wrong outcome for ${name}`);
  }
  assert.throws(() => parseTestResult('just random text'), /Unknown test-result format/);
});

test('sensitive file deny list and empty evidence refusal', () => {
  assert.ok(sensitiveReason('.env'));
  assert.ok(sensitiveReason('certs/id_rsa'));
  assert.throws(() => checkEvidenceFile('.env', 'SECRET=1', {kind: 'code'}), /SENSITIVE_FILE|secret/i);
  assert.equal(checkEvidenceFile('.env', 'SECRET=1', {kind: 'code', allowSensitive: true}).sensitiveOverride, true);
  assert.throws(() => checkEvidenceFile('empty.js', '   \n', {kind: 'code'}), /EMPTY_EVIDENCE|empty/i);
});

test('revoke, unlink and supersede exclude voided entries and pass audit', () => {
  const t = withReq(req);
  try {
    fixture(t.path, 'a.js', 'v1');
    fixture(t.path, 'b.js', 'v2');
    const a = approve(t.path, t.id, {reviewer: 'Asha', note: 'ok', revision: 1, confirmHuman: true});
    assert.throws(() => approve(t.path, t.id, {reviewer: 'Asha', note: 'dup', revision: 1, confirmHuman: true}), /already approved/);
    revoke(t.path, t.id, {target: 'approval', n: a.n, reviewer: 'Asha', reason: 'wrong rev', confirmHuman: true});
    assert.equal(trace(t.path).requirements[0].approval, 'not-approved');

    const l = link(t.path, t.id, {kind: 'code', ref: 'a.js', revision: 1});
    const sup = supersede(t.path, t.id, {n: l.n, ref: 'b.js', revision: 1, reviewer: 'Asha', reason: 'moved', confirmHuman: true});
    assert.equal(sup.new.ref, 'b.js');
    const tr = trace(t.path).requirements[0];
    assert.equal(tr.currentEvidence.length, 1);
    assert.equal(tr.voided.length, 2);
    assert.equal(runAudit(t.path).verdict, 'PASS');
  } finally { t.clean(); }
});

test('Ed25519 signing, verification and --against-workspace forgery detection', () => {
  const t = withReq(req);
  try {
    const {privatePem, publicPem} = generateSigningKey();
    const {report, files} = writeAuditReports(t.path, 'out', {signingKeyPem: privatePem});
    const signature = JSON.parse(fs.readFileSync(files.signature, 'utf8'));
    const ok = verifyAuditReport(report, {signature, publicKey: publicPem, workspace: t.path});
    assert.equal(ok.sealIntact, true);
    assert.equal(ok.trusted, true);

    // Tamper signature
    const bad = verifyAuditReport(report, {signature: {...signature, signature: 'AAAA'}, publicKey: publicPem});
    assert.equal(bad.trusted, false);

    // Legitimate newer event -> advancedBy: 1, still historically matches
    approve(t.path, t.id, {reviewer: 'Asha', note: 'later', revision: 1, confirmHuman: true});
    const advanced = verifyAuditReport(report, {workspace: t.path});
    assert.equal(advanced.workspace.advancedBy, 1);

    // Different workspace -> headInChain: false, matches: false
    const other = withReq(req);
    try {
      const wrong = verifyAuditReport(report, {workspace: other.path});
      assert.equal(wrong.workspace.matches, false);
    } finally { other.clean(); }
  } finally { t.clean(); }
});

test('manifest installer supports dry-run, check and uninstall', () => {
  const t = temp();
  try {
    const dry = installIde(t.path, 'cursor', {dryRun: true});
    assert.equal(dry.dryRun, true);
    assert.equal(fs.existsSync(path.join(t.path, 'intentsutra')), false);

    installIde(t.path, 'cursor');
    const chk = checkInstall(t.path);
    assert.equal(chk.ok, true);
    assert.ok(chk.files > 0);

    const un = uninstallIde(t.path);
    assert.ok(un.removed.length > 0);
    assert.throws(() => checkInstall(t.path), /nothing was installed/i);
  } finally { t.clean(); }
});

test('CLI flag parser, did-you-mean, --json errors, completion and server HEAD', async () => {
  const t = withReq(req);
  try {
    const unk = cli(['list', '--worksp', t.path, '--json'], t.path);
    assert.equal(unk.status, 1);
    const err = JSON.parse(unk.stderr);
    assert.equal(err.error.code, 'UNKNOWN_FLAG');
    assert.match(err.error.message, /--workspace/);

    const eq = cli(['list', `--workspace=${t.path}`], t.path);
    assert.equal(eq.status, 0);

    for (const sh of ['bash', 'zsh', 'fish', 'powershell']) {
      const c = cli(['completion', '--shell', sh], t.path);
      assert.equal(c.status, 0, sh);
    }

    // Server HEAD support
    const token = 'a'.repeat(32);
    const srv = createServer({workspace: t.path, token, port: 0});
    await new Promise(r => srv.on('listening', r));
    const port = srv.address().port;
    const res = await fetch(`http://127.0.0.1:${port}/health`, {method: 'HEAD', headers: {authorization: `Bearer ${token}`}});
    assert.equal(res.status, 200);
    srv.close();
  } finally { t.clean(); }
});
