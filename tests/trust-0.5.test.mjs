// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {spawn, spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {temp, fixture} from './helpers.mjs';
import {init, ingest} from '../packages/core/registry.mjs';
import {canonical} from '../packages/core/common.mjs';
import {derInt, derUtf8, derBit, derIa5, oidBytes, pemDecode, readDer, setOf, tlv} from '../packages/core/der.mjs';
import {issueCert, publicKeyFromCertPem, readName, verifyChain} from '../packages/core/x509.mjs';
import {encodeTimeStampReq, issueTimeStamp, requestTimestamp, verifyTimeStamp} from '../packages/core/rfc3161.mjs';
import {ephemeralKey, identityFromToken, issueBundle, signKeyless, verifyBundle, bundlePem} from '../packages/core/sigstore.mjs';
import {probeHost, smokeIdePacks} from '../packages/core/ide-smoke.mjs';
import {parseDoorstop, parseOft, parseReqif, parseStrictDoc, readInterop, toDoorstopFiles, toOft, toStrictDoc} from '../packages/core/interop.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(root, 'packages/cli/index.mjs');
const cli = (args, cwd) => spawnSync(process.execPath, [CLI, ...args], {cwd, encoding: 'utf8'});
const cliAsync = (args, cwd) => new Promise(resolve => {
  const child = spawn(process.execPath, [CLI, ...args], {cwd});
  let stdout = '', stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', d => { stdout += d; });
  child.stderr.on('data', d => { stderr += d; });
  child.on('close', status => resolve({status, stdout, stderr}));
});
const boom = fn => { try { fn(); } catch (e) { return e; } throw new Error('expected throw'); };
const digestOf = text => crypto.createHash('sha256').update(text).digest();

function listen(handler) {
  const server = http.createServer(handler);
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}
const bodyOf = async req => { const chunks = []; for await (const c of req) chunks.push(c); return Buffer.concat(chunks); };

test('DER helpers reject bad input and encode long values', () => {
  assert.equal(boom(() => derInt(-1)).code, 'INVALID_INPUT');
  assert.equal(boom(() => oidBytes('nope')).code, 'INVALID_INPUT');
  assert.equal(boom(() => pemDecode('not pem')).code, 'INVALID_INPUT');
  assert.equal(boom(() => readDer(Buffer.from([0x02]))).code, 'INVALID_INPUT');
  assert.equal(boom(() => readDer(Buffer.from([0x30, 0x04, 0x02, 0x01, 0x01, 0x00]))).code, 'INVALID_INPUT');
  const long = derUtf8('x'.repeat(200));
  assert.equal(long[1] & 0x80, 0x80);
  assert.equal(derBit(Buffer.from([0x01]))[0], 0x03);
  assert.equal(derIa5('abc')[0], 0x16);
  const sorted = setOf([Buffer.from([0x02, 0x01, 0x02]), Buffer.from([0x02, 0x01, 0x01])]);
  assert.ok(sorted.includes(Buffer.from([0x02, 0x01, 0x01])));
  assert.equal(tlv(0x02, Buffer.from([0x01]))[0], 0x02);
});

test('local RFC 3161 token verifies and rejects a mismatch or a future time', () => {
  const digest = digestOf('payload');
  const ts = issueTimeStamp({digest, serial: Buffer.from([0x80, 0x01])});
  const ok = verifyTimeStamp(ts.der, digest);
  assert.equal(ok.ok, true);
  assert.match(ts.pem, /BEGIN TIMESTAMP-RESPONSE/);
  assert.equal(encodeTimeStampReq(digest, {nonce: 9n, certReq: false})[0], 0x30);
  assert.equal(boom(() => encodeTimeStampReq(Buffer.from([1]))).code, 'INVALID_INPUT');
  assert.equal(boom(() => verifyTimeStamp(ts.der, digestOf('other'))).code, 'SIGNATURE_INVALID');
  const future = issueTimeStamp({digest, when: new Date(Date.now() + 10 * 60 * 1000)});
  assert.equal(boom(() => verifyTimeStamp(future.der, digest)).code, 'SIGNATURE_INVALID');
  assert.equal(boom(() => verifyTimeStamp(Buffer.from([0x30, 0x00]), digest)).code, 'SIGNATURE_INVALID');
});

test('HTTP time-stamp client accepts a local TSA and reports HTTP failure', async () => {
  const digest = digestOf('http-payload');
  const bad = await listen((req, res) => { res.writeHead(500); res.end('no'); });
  try {
    const url = `http://127.0.0.1:${bad.address().port}/tsa`;
    await assert.rejects(() => requestTimestamp(url, digest), /HTTP 500/);
  } finally { bad.close(); }
  const good = await listen(async (req, res) => {
    const raw = await bodyOf(req);
    const top = readDer(raw);
    const oct = top.children[1].children.find(c => c.tag === 0x04);
    const stamped = issueTimeStamp({digest: Buffer.from(oct.value)});
    res.writeHead(200, {'content-type': 'application/timestamp-reply'});
    res.end(stamped.der);
  });
  try {
    const url = `http://127.0.0.1:${good.address().port}/tsa`;
    const der = await requestTimestamp(url, digest);
    assert.equal(verifyTimeStamp(der, digest).ok, true);
  } finally { good.close(); }
  await assert.rejects(() => requestTimestamp('http://127.0.0.1:1/tsa', digest), /could not be reached/);
});

test('keyless bundle verifies against a local Fulcio and Rekor', async () => {
  assert.equal(identityFromToken('not-a-jwt'), '');
  assert.equal(identityFromToken('e30.%%%'), '');
  const token = `e30.${Buffer.from(JSON.stringify({email: 'dev@example.com'})).toString('base64url')}.x`;
  assert.equal(identityFromToken(token), 'dev@example.com');
  const caKeys = ephemeralKey();
  const ca = issueCert({
    subjectCN: 'IntentSutra Test CA', publicKey: caKeys.publicKey, issuerKey: caKeys.privateKey, isCA: true,
    notBefore: new Date(Date.now() - 60_000), notAfter: new Date(Date.now() + 86400000)
  });
  assert.equal(publicKeyFromCertPem(ca.pem).type, 'public');
  assert.ok(readName(ca.subjectDer).tag);
  const log = ephemeralKey();
  const logPem = log.publicKey.export({type: 'spki', format: 'pem'});
  const payload = Buffer.from('audit-report');
  const issued = issueBundle({payload, identity: 'https://github.com/example', issuerKey: caKeys.privateKey, issuerCert: ca, logPrivateKey: log.privateKey});
  assert.equal(verifyBundle(payload, issued.bundle, {logPublicKeyPem: logPem, identity: 'https://github.com/example'}).ok, true);
  assert.equal(boom(() => verifyBundle(payload, {...issued.bundle, mediaType: 'nope'}, {logPublicKeyPem: logPem})).code, 'SIGNATURE_INVALID');
  assert.equal(boom(() => verifyBundle(Buffer.from('other'), issued.bundle, {logPublicKeyPem: logPem})).code, 'SIGNATURE_INVALID');
  const expired = issueBundle({
    payload, identity: 'dev@example.com', issuerKey: caKeys.privateKey, issuerCert: ca, logPrivateKey: log.privateKey,
    now: new Date(Date.now() - 2 * 86400000)
  });
  assert.equal(boom(() => verifyBundle(payload, expired.bundle, {logPublicKeyPem: logPem})).code, 'SIGNATURE_INVALID');
  assert.match(bundlePem('TEST', Buffer.from([0x01])), /BEGIN TEST/);

  const server = await listen(async (req, res) => {
    const raw = await bodyOf(req);
    const json = JSON.parse(raw.toString('utf8'));
    if (req.url.includes('signingCert')) {
      const spki = Buffer.from(json.publicKeyRequest.publicKey.content, 'base64');
      const pub = crypto.createPublicKey({key: spki, format: 'der', type: 'spki'});
      const who = identityFromToken(json.credentials.oidcIdentityToken);
      const cert = issueCert({
        subjectCN: 'intentsutra-keyless', publicKey: pub, issuerKey: caKeys.privateKey, issuerNameDer: ca.subjectDer,
        email: who, notBefore: new Date(Date.now() - 60_000), notAfter: new Date(Date.now() + 10 * 60_000)
      });
      res.writeHead(200, {'content-type': 'application/json'});
      res.end(JSON.stringify({certificate: cert.pem, certificateChain: [ca.pem]}));
      return;
    }
    const hash = json.spec.data.hash.value;
    const signature = json.spec.signature.content;
    const certPem = Buffer.from(json.spec.signature.publicKey.content, 'base64').toString('utf8');
    const logged = Buffer.from(JSON.stringify({hash, signature, cert: certPem}));
    const logSignature = crypto.sign('sha256', logged, log.privateKey);
    res.writeHead(200, {'content-type': 'application/json'});
    res.end(JSON.stringify({body: logged.toString('base64'), logSignature: logSignature.toString('base64'), integratedTime: new Date().toISOString()}));
  });
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    await assert.rejects(() => signKeyless(payload, {fulcioUrl: base, rekorUrl: base}), /needs --oidc-token/);
    const bundle = await signKeyless(payload, {oidcToken: token, fulcioUrl: base, rekorUrl: base, logPublicKeyPem: logPem, identity: 'dev@example.com'});
    assert.equal(verifyBundle(payload, bundle, {logPublicKeyPem: logPem, identity: 'dev@example.com'}).identity, 'dev@example.com');
    const broken = {...bundle, messageSignature: Buffer.from('nope').toString('base64')};
    assert.equal(boom(() => verifyBundle(payload, broken, {logPublicKeyPem: logPem})).code, 'SIGNATURE_INVALID');
  } finally { server.close(); }
  assert.equal(boom(() => verifyChain(ca.pem, [], ca.pem, new Date(Date.now() + 10 * 86400000))).code, 'SIGNATURE_INVALID');
});

test('Doorstop, StrictDoc, OpenFastTrace and ReqIF keep the extra interchange fields', () => {
  const t = temp();
  try {
    init(t.path);
    const door = parseDoorstop('uid: REQ-UID-1\nlevel: 1.2\nnormative: true\nreviewed: no\nheader: |\n  Uid title\ntext: |\n  Uid statement is here.\n', 'other.yml');
    assert.equal(door[0].id, 'REQ-UID-1');
    assert.match(door[0].sourceNote, /level:1.2/);
    assert.match(door[0].sourceNote, /normative:true/);
    const sdoc = parseStrictDoc('[[REQUIREMENT]]\nUID: REQ-DBL-1\nTITLE: Double marker\nSTATEMENT: >>>\nDouble statement.\n<<<\nRATIONALE: Because the session ends.\nCOMMENT: Reviewer note.\nRELATIONS:\n  - TYPE: Refinement\n    VALUE: REQ-OTHER\n');
    assert.equal(sdoc[0].id, 'REQ-DBL-1');
    assert.match(sdoc[0].sourceNote, /rationale:Because the session ends/);
    assert.match(sdoc[0].sourceNote, /relations:REQ-OTHER/);
    const oft = parseOft('[specobject]\nid: REQ-OFT-9\nneeds: REQ-NEED\ncovers: REQ-COVER\n[needs]\nREQ-ALSO\n[/needs]\n[covers]\nREQ-MORE\n[/covers]\n[text]\nCovered statement.\n[/text]\n[/specobject]\n');
    assert.match(oft[0].sourceNote, /needs:REQ-NEED,REQ-ALSO/);
    assert.match(oft[0].sourceNote, /covers:REQ-COVER,REQ-MORE/);
    const xml = `<?xml version="1.0"?>
<REQ-IF>
  <ATTRIBUTE-DEFINITION-STRING IDENTIFIER="_t" LONG-NAME="Title"/>
  <ATTRIBUTE-DEFINITION-XHTML IDENTIFIER="_d" LONG-NAME="Statement"/>
  <ATTRIBUTE-DEFINITION-INTEGER IDENTIFIER="_p" LONG-NAME="Priority"/>
  <ATTRIBUTE-DEFINITION-BOOLEAN IDENTIFIER="_b" LONG-NAME="Normative"/>
  <ATTRIBUTE-DEFINITION-DATE IDENTIFIER="_when" LONG-NAME="Date"/>
  <ATTRIBUTE-DEFINITION-ENUMERATION IDENTIFIER="_e" LONG-NAME="Status"/>
  <SPEC-OBJECT IDENTIFIER="REQ-NAMED">
    <VALUES>
      <ATTRIBUTE-VALUE-INTEGER THE-VALUE="2"><DEFINITION><ATTRIBUTE-DEFINITION-INTEGER-REF>_p</ATTRIBUTE-DEFINITION-INTEGER-REF></DEFINITION></ATTRIBUTE-VALUE-INTEGER>
      <ATTRIBUTE-VALUE-BOOLEAN THE-VALUE="true"><DEFINITION><ATTRIBUTE-DEFINITION-BOOLEAN-REF>_b</ATTRIBUTE-DEFINITION-BOOLEAN-REF></DEFINITION></ATTRIBUTE-VALUE-BOOLEAN>
      <ATTRIBUTE-VALUE-DATE THE-VALUE="2026-12-13T00:00:00Z"><DEFINITION><ATTRIBUTE-DEFINITION-DATE-REF>_when</ATTRIBUTE-DEFINITION-DATE-REF></DEFINITION></ATTRIBUTE-VALUE-DATE>
      <ATTRIBUTE-VALUE-ENUMERATION><DEFINITION><ATTRIBUTE-DEFINITION-ENUMERATION-REF>_e</ATTRIBUTE-DEFINITION-ENUMERATION-REF></DEFINITION><VALUES><ENUM-VALUE VALUE="Draft"/></VALUES></ATTRIBUTE-VALUE-ENUMERATION>
      <ATTRIBUTE-VALUE-XHTML><DEFINITION><ATTRIBUTE-DEFINITION-XHTML-REF>_d</ATTRIBUTE-DEFINITION-XHTML-REF></DEFINITION><THE-VALUE><xhtml:div>Named statement here</xhtml:div></THE-VALUE></ATTRIBUTE-VALUE-XHTML>
      <ATTRIBUTE-VALUE-STRING THE-VALUE="Named title"><DEFINITION><ATTRIBUTE-DEFINITION-STRING-REF>_t</ATTRIBUTE-DEFINITION-STRING-REF></DEFINITION></ATTRIBUTE-VALUE-STRING>
    </VALUES>
  </SPEC-OBJECT>
  <SPEC-RELATION IDENTIFIER="_r"><SOURCE><SPEC-OBJECT-REF>REQ-NAMED</SPEC-OBJECT-REF></SOURCE><TARGET><SPEC-OBJECT-REF>REQ-OTHER</SPEC-OBJECT-REF></TARGET></SPEC-RELATION>
</REQ-IF>`;
    const named = parseReqif(xml);
    assert.equal(named[0].title, 'Named title');
    assert.equal(named[0].behavior, 'Named statement here');
    assert.match(named[0].sourceNote, /rel:REQ-OTHER/);
    const again = parseStrictDoc(toStrictDoc(sdoc));
    assert.equal(again[0].behavior, 'Double statement.');
    assert.match(again[0].sourceNote, /relations:REQ-OTHER/);
    const oftBack = parseOft(toOft(oft));
    assert.match(oftBack[0].sourceNote, /needs:REQ-NEED,REQ-ALSO/);
    const files = toDoorstopFiles(door).files;
    const back = parseDoorstop(files['REQ-UID-1.yml'], 'REQ-UID-1.yml');
    assert.equal(back[0].behavior, 'Uid statement is here.');
    fs.mkdirSync(path.join(t.path, 'tree', 'sub'), {recursive: true});
    fs.writeFileSync(path.join(t.path, 'tree', '.hidden.yml'), 'text: Hidden statement should stay out.\n');
    fs.writeFileSync(path.join(t.path, 'tree', 'sub', 'REQ-NEST.yml'), 'header: Nested title\ntext: Nested statement is here.\n');
    const nested = readInterop(t.path, 'tree');
    assert.deepEqual(nested.map(r => r.id), ['REQ-NEST']);
  } finally { t.clean(); }
});

test('CLI writes a local timestamp, talks to a local keyless server, and exports every format', async () => {
  const t = temp();
  const caKeys = ephemeralKey();
  const ca = issueCert({
    subjectCN: 'IntentSutra Test CA', publicKey: caKeys.publicKey, issuerKey: caKeys.privateKey, isCA: true,
    notBefore: new Date(Date.now() - 60_000), notAfter: new Date(Date.now() + 86400000)
  });
  const log = ephemeralKey();
  const logPem = log.publicKey.export({type: 'spki', format: 'pem'});
  const server = await listen(async (req, res) => {
    const raw = await bodyOf(req);
    if ((req.headers['content-type'] || '').includes('timestamp-query')) {
      const top = readDer(raw);
      const oct = top.children[1].children.find(c => c.tag === 0x04);
      const stamped = issueTimeStamp({digest: Buffer.from(oct.value)});
      res.writeHead(200, {'content-type': 'application/timestamp-reply'});
      res.end(stamped.der);
      return;
    }
    const json = JSON.parse(raw.toString('utf8'));
    if (req.url.includes('signingCert')) {
      const spki = Buffer.from(json.publicKeyRequest.publicKey.content, 'base64');
      const pub = crypto.createPublicKey({key: spki, format: 'der', type: 'spki'});
      const cert = issueCert({
        subjectCN: 'intentsutra-keyless', publicKey: pub, issuerKey: caKeys.privateKey, issuerNameDer: ca.subjectDer,
        email: 'dev@example.com', notBefore: new Date(Date.now() - 60_000), notAfter: new Date(Date.now() + 10 * 60_000)
      });
      res.writeHead(200, {'content-type': 'application/json'});
      res.end(JSON.stringify({certificate: cert.pem, certificateChain: [ca.pem]}));
      return;
    }
    const hash = json.spec.data.hash.value;
    const signature = json.spec.signature.content;
    const certPem = Buffer.from(json.spec.signature.publicKey.content, 'base64').toString('utf8');
    const logged = Buffer.from(JSON.stringify({hash, signature, cert: certPem}));
    const logSignature = crypto.sign('sha256', logged, log.privateKey);
    res.writeHead(200, {'content-type': 'application/json'});
    res.end(JSON.stringify({body: logged.toString('base64'), logSignature: logSignature.toString('base64'), integratedTime: new Date().toISOString()}));
  });
  try {
    init(t.path);
    fixture(t.path, 'req.json', JSON.stringify([{id: 'REQ-TEST-001', title: 'User can invite teammate', actor: 'Workspace owner', trigger: 'Owner sends invitation', behavior: 'Invitation is pending', constraints: ['No privilege escalation'], acceptance: ['Pending invite is visible']}]));
    assert.equal(cli(['ingest', '--file', 'req.json', '--workspace', t.path, '--quiet'], t.path).status, 0);
    const local = cli(['audit', '--timestamp', 'local', '--out', 'audit-local', '--workspace', t.path, '--quiet'], t.path);
    assert.equal(local.status, 0, local.stderr);
    const report = JSON.parse(fs.readFileSync(path.join(t.path, 'audit-local', 'audit-report.json'), 'utf8'));
    const der = fs.readFileSync(path.join(t.path, 'audit-local', 'audit-report.tsr'));
    assert.equal(verifyTimeStamp(der, digestOf(canonical(report))).ok, true);
    const verified = cli(['verify', '--report', 'audit-local/audit-report.json', '--timestamp', 'audit-local/audit-report.tsr', '--workspace', t.path], t.path);
    assert.equal(verified.status, 0, verified.stderr);
    assert.match(verified.stdout, /genTime/);
    assert.equal(cli(['audit', '--timestamp', 'nope', '--workspace', t.path], t.path).status, 1);
    assert.equal(cli(['audit', '--sign', '--sign-keyless', '--key', 'missing.pem', '--workspace', t.path], t.path).status, 1);
    fs.writeFileSync(path.join(t.path, 'log.pub'), logPem);
    fs.writeFileSync(path.join(t.path, 'ca.pem'), ca.pem);
    const base = `http://127.0.0.1:${server.address().port}`;
    const token = `e30.${Buffer.from(JSON.stringify({email: 'dev@example.com'})).toString('base64url')}.x`;
    const remote = await cliAsync(['audit', '--timestamp', `${base}/tsa`, '--sign-keyless', '--oidc-token', token, '--fulcio-url', base, '--rekor-url', base, '--key', 'log.pub', '--certificate-identity', 'dev@example.com', '--out', 'audit-remote', '--workspace', t.path, '--quiet'], t.path);
    assert.equal(remote.status, 0, remote.stderr);
    const bundleCheck = cli(['verify', '--report', 'audit-remote/audit-report.json', '--signature', 'audit-remote/audit-report.bundle.json', '--timestamp', 'audit-remote/audit-report.tsr', '--key', 'log.pub', '--trust-root', 'ca.pem', '--certificate-identity', 'dev@example.com', '--workspace', t.path], t.path);
    assert.equal(bundleCheck.status, 0, bundleCheck.stderr);
    assert.match(bundleCheck.stdout, /dev@example.com/);
    for (const [fmt, out] of [['doorstop', 'door-out'], ['strictdoc', 'out.sdoc'], ['oft', 'out.oft']]) {
      const exported = cli(['export-interop', '--format', fmt, '--out', out, '--workspace', t.path, '--quiet'], t.path);
      assert.equal(exported.status, 0, exported.stderr);
    }
    assert.match(fs.readFileSync(path.join(t.path, 'door-out', 'REQ-TEST-001.yml'), 'utf8'), /Invitation is pending/);
    assert.match(fs.readFileSync(path.join(t.path, 'out.sdoc'), 'utf8'), /\[REQUIREMENT\]/);
    assert.match(fs.readFileSync(path.join(t.path, 'out.oft'), 'utf8'), /\[specobject\]/);
  } finally {
    server.close();
    t.clean();
  }
});

test('IDE pack smoke installs every host and probes a binary only when lookup says it exists', () => {
  const smoked = smokeIdePacks({probe: false, hosts: ['cursor']});
  assert.equal(smoked.ok, true);
  assert.equal(smoked.hosts, 1);
  assert.equal(smoked.results[0].packOk, true);
  assert.equal(smoked.results[0].binary.skipped, true);
  const lookedUp = probeHost('cline');
  assert.equal(typeof lookedUp.present, 'boolean');
  const missing = probeHost('cline', () => { throw new Error('should not spawn'); }, () => false);
  assert.equal(missing.present, false);
  const present = probeHost('claude', () => ({status: 0, stdout: 'claude 1.2.3\nextra'}), () => true);
  assert.equal(present.present, true);
  assert.equal(present.version, 'claude 1.2.3');
  fs.rmSync(smoked.root, {recursive: true, force: true, maxRetries: 5, retryDelay: 50});
});
