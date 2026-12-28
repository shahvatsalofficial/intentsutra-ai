// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
if (!process.env.INTENTSUTRA_TEST_DATE) process.env.INTENTSUTRA_TEST_DATE = '2026-12-15T00:00:00.000Z';
import {temp, fixture, withReq, req} from './helpers.mjs';
import {generateSigningKey, runAudit} from '../packages/core/assurance.mjs';
import {link} from '../packages/core/registry.mjs';
import {applyDelta, assertBundleShape, freshness, signBundle, storeBundle, verifySignature} from '../packages/core/intel/bundle.mjs';
import {matchPackage} from '../packages/core/intel/match.mjs';
import {parseDeps} from '../packages/core/intel/lockfiles.mjs';
import {parseInventory, toIcs} from '../packages/core/intel/inventory.mjs';
import {toSarif} from '../packages/core/intel/rules.mjs';
import {toCycloneDx} from '../packages/core/intel/sbom.mjs';
import {renderScan, sbomFor, whatChanged, writeInside} from '../packages/core/intel/scan.mjs';
import {syncIntel} from '../packages/core/intel/sync.mjs';
import {ask, explainFinding} from '../packages/core/intel/ask.mjs';
import {reply} from '../packages/core/intel/mcp.mjs';
import {auditEol, auditPipelines} from '../packages/core/intel/audit-hooks.mjs';
import {liveValidate, preCommitHook, scanGitHistory, watchOrg} from '../packages/core/intel/exposure.mjs';
import {writeWatch} from '../packages/core/intel/watch.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(root, 'packages/cli/index.mjs');
const cli = (args, cwd, input) => spawnSync(process.execPath, [CLI, ...args], {cwd, encoding: 'utf8', input});
const bundle = JSON.parse(fs.readFileSync(path.join(root, 'fixtures/intel/bundle.json'), 'utf8'));
const boom = fn => { try { fn(); } catch (e) { return e; } throw new Error('expected throw'); };
const rejects = async fn => { try { await fn(); } catch (e) { return e; } throw new Error('expected throw'); };

function install(dir, doc = bundle) {
  const keys = generateSigningKey();
  storeBundle(dir, doc, signBundle(doc, keys.privatePem), keys.publicPem);
  return keys;
}

test('bundle shape, signature and delta reject bad input', () => {
  const keys = generateSigningKey();
  const sig = signBundle(bundle, keys.privatePem);
  assert.equal(boom(() => verifySignature(bundle, null, keys.publicPem)).code, 'SIGNATURE_INVALID');
  assert.equal(boom(() => verifySignature(bundle, {...sig, signature: ''}, keys.publicPem)).code, 'SIGNATURE_INVALID');
  assert.equal(boom(() => verifySignature(bundle, {...sig, publicKey: 'nope'}, '')).code, 'SIGNATURE_INVALID');
  assert.equal(boom(() => verifySignature(bundle, {...sig, publicKey: 'not a key', signature: 'AAAA'}, 'not a key')).code, 'SIGNATURE_INVALID');
  assert.equal(boom(() => assertBundleShape(null)).code, 'INVALID_INPUT');
  assert.equal(boom(() => assertBundleShape({...bundle, generatedAt: 'yesterday'})).code, 'INVALID_INPUT');
  assert.equal(boom(() => assertBundleShape({...bundle, sequence: 0})).code, 'INVALID_INPUT');
  assert.equal(boom(() => assertBundleShape({...bundle, advisories: null})).code, 'INVALID_INPUT');
  assert.equal(boom(() => assertBundleShape({...bundle, sources: []})).code, 'INVALID_INPUT');
  assert.equal(boom(() => assertBundleShape({...bundle, sources: [{id: '', licence: 'x'}]})).code, 'INVALID_INPUT');
  assert.equal(boom(() => assertBundleShape({...bundle, advisories: [{}]})).code, 'INVALID_INPUT');
  assert.equal(boom(() => assertBundleShape({...bundle, eol: [{}]})).code, 'INVALID_INPUT');
  assert.equal(freshness(bundle, Date.parse('2020-01-01T00:00:00.000Z')).future, true);
  const delta = {...bundle, sequence: 4, delta: true, advisories: [{id: 'NEW', ecosystem: 'npm', name: 'left-pad', summary: 'added'}], eol: [{product: 'redis', cycle: '6', eol: '2024-01-01'}]};
  const folded = applyDelta(bundle, delta);
  assert.equal(folded.advisories.some(a => a.id === 'NEW'), true);
  assert.equal(folded.eol.some(row => row.product === 'redis'), true);
  assert.equal(boom(() => applyDelta(bundle, {...delta, delta: false})).code, 'INVALID_INPUT');
  assert.equal(boom(() => applyDelta(bundle, {...delta, sequence: 1})).code, 'INVALID_INPUT');
  assert.equal(matchPackage({ecosystem: 'npm', name: 'left-pad', version: '1.2.0'}, {advisories: [{id: 'X', ecosystem: 'npm', name: 'left-pad', summary: 'x', ranges: [{introduced: 'nope', fixed: 'also-nope'}]}]}).state, 'unknown-version');
});

test('sync, watch and inventory cover failure paths', async () => {
  const t = temp();
  try {
    const keys = generateSigningKey();
    const fail = fetchImpl => rejects(() => syncIntel(t.path, {url: 'https://example.test/bundle', keyPem: keys.publicPem, fetchImpl, log() {}}));
    assert.equal((await rejects(() => syncIntel(t.path, {url: 'https://example.test/bundle.json', keyPem: 'nope', fetchImpl: async () => ({ok: true, status: 200, text: async () => '{}'}), log() {}}))).code, 'INVALID_KEY');
    assert.match((await fail(async () => { throw new Error('offline'); })).message, /could not reach/);
    assert.match((await fail(async () => ({ok: false, status: 500, text: async () => ''}))).message, /HTTP 500/);
    assert.match((await fail(async () => ({ok: true, status: 200, text: async () => 'not-json'}))).message, /not JSON/);
    const watched = [];
    for (const target of ['gitlab', 'systemd', 'windows']) watched.push(writeWatch(t.path, target).target);
    assert.deepEqual(watched, ['gitlab', 'systemd', 'windows']);
    assert.equal(boom(() => writeWatch(t.path, 'github', {webhook: 'http://example.test'})).code, 'INVALID_INPUT');
    assert.match(preCommitHook(), /intel-publish-check/);
    assert.equal(scanGitHistory(t.path).skipped, 'not a git repository');
    const rows = parseInventory([
      {file: 'Dockerfile', text: 'FROM library/node:latest\nFROM python:3.8\n'},
      {file: 'package.json', text: JSON.stringify({engines: {node: '>=22'}})},
      {file: 'broken.json', text: '{'},
      {file: 'go.mod', text: 'go 1.21.0\n'},
      {file: '.python-version', text: '3.8.18\n'},
      {file: 'main.tf', text: 'runtime = "python3.8"\n'}
    ], bundle.eol, Date.parse('2026-12-15T00:00:00.000Z'));
    assert.equal(rows.some(row => row.product === 'nodejs' && row.version === '22'), true);
    assert.equal(rows.some(row => row.product === 'python'), true);
    assert.equal(rows.some(row => row.product === 'go'), true);
    assert.equal(rows.some(row => row.product === 'lambda-runtime' && row.eol === null), true);
    assert.equal(rows.some(row => row.version === 'latest'), false);
    assert.match(toIcs([{product: 'x', version: '1', eol: {state: 'not-in-bundle'}}]), /END:VCALENDAR/);
    assert.equal(parseDeps([{file: 'package-lock.json', text: '{'}, {file: 'package.json', text: '{}'}]).length, 0);
    await assert.rejects(() => watchOrg('bad org', 'token', {confirm: true, fetchImpl: async () => ({ok: true, status: 200, json: async () => []})}), /org login/);
    await assert.rejects(() => watchOrg('acme', '', {confirm: true, fetchImpl: async () => ({ok: true, status: 200, json: async () => []})}), /needs --token/);
    await assert.rejects(() => watchOrg('acme', 'token', {confirm: true, fetchImpl: async () => ({ok: false, status: 302, json: async () => []})}), /redirected/);
    await assert.rejects(() => watchOrg('acme', 'token', {confirm: true, fetchImpl: async () => ({ok: false, status: 500, json: async () => ({})})}), /HTTP 500/);
    const org = await watchOrg('acme', 'token', {confirm: true, log() {}, fetchImpl: async () => ({ok: true, status: 200, json: async () => [{number: 1, state: 'open', rule: {id: 'js/x'}}]})});
    assert.equal(org.alerts[0].rule, 'js/x');
    assert.equal((await watchOrg('acme', 'token', {confirm: true, log() {}, fetchImpl: async () => ({ok: true, status: 200, json: async () => ({})})})).alerts.length, 0);
    await assert.rejects(() => liveValidate('http://example.test', 'x', {confirm: true, fetchImpl: async () => ({ok: true, status: 200})}), /https/);
    await assert.rejects(() => liveValidate('https://example.test', 'x', {confirm: true, fetchImpl: async () => ({ok: false, status: 302})}), /redirected/);
    await assert.rejects(() => liveValidate('https://example.test', 'x', {confirm: true, fetchImpl: async () => ({ok: false, status: 400})}), /HTTP 400/);
  } finally { t.clean(); }
});

test('scan render, sbom, ask and mcp cover the remaining commands', () => {
  const t = withReq(req);
  try {
    install(t.path);
    fixture(t.path, 'package-lock.json', JSON.stringify({packages: {'node_modules/left-pad': {version: '1.2.0'}}}));
    fixture(t.path, 'ci.yml', 'continue-on-error: true\n');
    const empty = temp();
    try { assert.match(whatChanged(empty.path).answer, /No earlier brief/); } finally { empty.clean(); }
    assert.match(whatChanged(t.path).answer, /No earlier brief/);
    const sarif = renderScan({rules: [{id: 'ci-x', severity: 'medium', message: 'm', safe: 's', file: 'ci.yml', line: 1}], compromised: [{action: 'compromised/action', file: 'ci.yml'}], inventory: []}, 'sarif', '0.6.0');
    assert.equal(sarif.version, '2.1.0');
    assert.equal(toSarif([{id: 'low', severity: 'low', message: 'm', safe: '', file: 'a', line: 1}], '0.6.0').runs[0].results[0].level, 'warning');
    assert.equal(renderScan({inventory: []}, 'ics', '0.6.0').includes('VCALENDAR'), true);
    assert.equal(boom(() => renderScan({inventory: []}, 'xml', '0.6.0')).code, 'INVALID_FLAG_VALUE');
    const bom = sbomFor(t.path, 'spdx', '2026-12-14T12:00:00.000Z');
    assert.equal(bom.sbom.spdxVersion, 'SPDX-2.3');
    assert.equal(boom(() => sbomFor(t.path, 'csv', '2026-12-14T12:00:00.000Z')).code, 'INVALID_FLAG_VALUE');
    assert.equal(toCycloneDx([{ecosystem: 'other', name: 'lib', version: '1.0.0'}], [], {timestamp: '2026-12-14T12:00:00.000Z'}).components[0].purl.startsWith('pkg:generic/'), true);
    assert.match(writeInside(t.path, 'out/note.txt', 'ok'), /note.txt/);
    assert.equal(boom(() => writeInside(t.path, '../out.txt', 'x')).code, 'PATH_ESCAPE');
    assert.match(ask(t.path, 'REQ-TEST-001').answer, /state /);
    assert.match(ask(t.path, 'REQ-MISSING').answer, /not in this registry/);
    assert.match(ask(t.path, 'hello there').answer, /No model was called/);
    assert.match(explainFinding('not-a-rule').answer, /not a shipped rule/);
    const bare = temp();
    try { install(bare.path); assert.match(ask(bare.path, 'REQ-TEST-001').answer, /No registry/); } finally { bare.clean(); }
    const call = (method, params) => JSON.parse(reply(JSON.stringify({jsonrpc: '2.0', id: 7, method, params}), t.path));
    assert.equal(call('initialize').result.serverInfo.name, 'intentsutra-intel');
    assert.equal(reply(JSON.stringify({jsonrpc: '2.0', method: 'notifications/initialized'}), t.path), '');
    assert.match(call('tools/call', {name: 'intel_lookup_package', arguments: {name: 'left-pad', version: '1.2.0'}}).result.content[0].text, /affected/);
    assert.match(call('tools/call', {name: 'intel_eol', arguments: {product: 'nodejs', version: '18'}}).result.content[0].text, /end-of-life/);
    assert.match(call('tools/call', {name: 'requirement_status', arguments: {id: 'REQ-TEST-001'}}).result.content[0].text, /REQ-TEST-001/);
    assert.match(call('tools/call', {name: 'what_changed'}).result.content[0].text, /brief/);
    assert.match(call('tools/call', {name: 'explain_finding', arguments: {id: 'db-redis-protected-off'}}).result.content[0].text, /redis/i);
    assert.match(call('tools/call', {name: 'missing'}).result.content[0].text, /Unknown tool/);
    assert.equal(JSON.parse(reply(JSON.stringify({jsonrpc: '2.0', id: 1, method: 'nope'}), t.path)).error.code, -32601);
    const noBundle = temp();
    try {
      const text = JSON.parse(reply(JSON.stringify({jsonrpc: '2.0', id: 1, method: 'tools/call', params: {name: 'intel_lookup_package'}}), noBundle.path)).result.content[0].text;
      assert.match(text, /No intel bundle/);
    } finally { noBundle.clean(); }
  } finally { t.clean(); }
});

test('audit hooks and the CLI cover installed-bundle commands', () => {
  const t = withReq(req);
  try {
    const keys = install(t.path);
    fixture(t.path, 'result.tap', 'TAP version 13\n1..1\nok 1 - ok\n');
    link(t.path, t.id, {kind: 'test-run', ref: 'result.tap', revision: 1});
    fs.mkdirSync(path.join(t.path, '.github/workflows'), {recursive: true});
    fixture(t.path, '.github/workflows/ci.yml', 'continue-on-error: true\n');
    const report = runAudit(t.path);
    assert.equal(report.checks.find(c => c.id === 'AUD-19').status, 'fail');
    const part = path.join(t.path, '.intentsutra/intel/part-000003.json');
    fs.writeFileSync(part, fs.readFileSync(part, 'utf8').replace('"sequence": 3', '"sequence": 8'));
    assert.match(auditEol(t.path).failures[0], /could not be verified/);
    assert.equal(auditPipelines(t.path, [{t: {currentEvidence: []}}]).passNote.includes('No imported'), true);
    const verify = cli(['intel-verify', '--file', '.intentsutra/intel/part-000003.json', '--key', '.intentsutra/intel/trusted-public.pem', '--workspace', t.path], t.path);
    assert.notEqual(verify.status, 0);
    fs.writeFileSync(part, JSON.stringify(bundle));
    fs.writeFileSync(`${part}.sig.json`, JSON.stringify(signBundle(bundle, keys.privatePem)));
    fs.writeFileSync(path.join(t.path, 'sample.json'), JSON.stringify(bundle));
    fs.writeFileSync(path.join(t.path, 'sample.sig.json'), JSON.stringify(signBundle(bundle, keys.privatePem)));
    const again = cli(['intel-verify', '--file', 'sample.json', '--key', '.intentsutra/intel/trusted-public.pem', '--workspace', t.path], t.path);
    assert.equal(again.status, 0, again.stderr);
    fs.rmSync(path.join(t.path, '.github'), {recursive: true, force: true, maxRetries: 5, retryDelay: 50});
    fixture(t.path, 'package-lock.json', JSON.stringify({packages: {'node_modules/left-pad': {version: '1.3.0'}}}));
    assert.equal(cli(['intel-scan', '--format', 'sarif', '--allow-stale', '--workspace', t.path], t.path).status, 0);
    assert.equal(cli(['intel-scan', '--format', 'ics', '--allow-stale', '--workspace', t.path], t.path).status, 0);
    assert.equal(cli(['intel-scan', '--format', 'nope', '--workspace', t.path], t.path).status, 1);
    assert.equal(cli(['intel-sbom', '--format', 'spdx', '--out', 'sbom.json', '--workspace', t.path], t.path).status, 0);
    assert.equal(cli(['intel-brief', '--workspace', t.path], t.path).status, 0);
    assert.match(whatChanged(t.path).answer, /Only one brief/);
    assert.equal(cli(['intel-watch', '--target', 'github', '--webhook', 'https://example.test/hook', '--workspace', t.path], t.path).status, 0);
    assert.equal(cli(['intel-ask', '--question', 'hello', '--workspace', t.path], t.path).status, 0);
    assert.equal(cli(['intel-exposure', '--write-hook', '--workspace', t.path], t.path).status, 0);
    assert.equal(cli(['intel-exposure', '--watch-org', 'acme', '--token', 't', '--workspace', t.path], t.path).status, 1);
    assert.equal(cli(['intel-publish-check', '--path', 'missing-dir', '--workspace', t.path], t.path).status, 1);
    const mcp = cli(['mcp', '--workspace', t.path], t.path, '{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n');
    assert.equal(mcp.status, 0);
    assert.match(mcp.stdout, /intel_lookup_package/);
    assert.equal(cli(['intel-sync', '--url', 'http://example.test/bundle.json', '--key', '.intentsutra/intel/trusted-public.pem', '--workspace', t.path], t.path).status, 1);
  } finally { t.clean(); }
});
