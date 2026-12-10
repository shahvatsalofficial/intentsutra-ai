// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Test-result parsers. The outcome is computed from the file, never typed by hand.
// Formats: JUnit XML (also pytest, Surefire, Cypress/mocha-junit, PHPUnit), TAP, Jest/Vitest JSON,
// `go test -json`, Playwright JSON, Mochawesome/Cypress JSON, TRX (MSTest/dotnet).
// Zero tests, or every test skipped, is `unknown`, never `passed`.
import {IntentError} from './errors.mjs';

const num = v => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0; };
const secToMs = v => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.round(n * 1000) : undefined; };

function finish(s) {
  const out = {format: s.format, tool: s.tool ?? s.format, total: num(s.total), passed: num(s.passed), failed: num(s.failed), skipped: num(s.skipped)};
  if (s.toolVersion) out.toolVersion = String(s.toolVersion).slice(0, 40);
  if (s.durationMs !== undefined) out.durationMs = s.durationMs;
  out.outcome = out.failed > 0 ? 'failed' : out.total === 0 || out.passed === 0 ? 'unknown' : 'passed';
  return out;
}

function attrs(tag) {
  const o = {};
  for (const m of tag.matchAll(/([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) o[m[1]] = m[2] ?? m[3];
  return o;
}

function stripXml(text) {
  return text.replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
}

function parseJunit(text) {
  const x = stripXml(text);
  let total = 0, failed = 0, skipped = 0, time = 0, hasCases = false;
  let from = 0;
  for (;;) {
    const open = x.indexOf('<testcase', from);
    if (open === -1) break;
    const endTag = x.indexOf('>', open);
    if (endTag === -1) break;
    const tag = x.slice(open, endTag);
    const selfClosing = tag.endsWith('/');
    let body = '';
    if (selfClosing) from = endTag + 1;
    else {
      const close = x.indexOf('</testcase>', endTag);
      body = close === -1 ? '' : x.slice(endTag + 1, close);
      from = close === -1 ? endTag + 1 : close + 11;
    }
    hasCases = true; total++;
    if (/<(?:failure|error)\b/.test(body)) failed++;
    else if (/<skipped\b/.test(body) || /status\s*=\s*"skipped"/.test(tag)) skipped++;
    time += Number(attrs(tag).time) || 0;
  }
  let name = '';
  const suites = [...x.matchAll(/<testsuite\b[^>]*>/g)].map(m => attrs(m[0]));
  if (!hasCases) {
    // Summary-only files: add up the leaf suites.
    for (const a of suites) { total += num(a.tests); failed += num(a.failures) + num(a.errors); skipped += num(a.skipped ?? a.disabled); time += Number(a.time) || 0; }
  }
  name = suites[0]?.name ?? '';
  const tool = /surefire/i.test(x.slice(0, 4000)) ? 'surefire' : /pytest/i.test(name) ? 'pytest' : /phpunit/i.test(x.slice(0, 2000)) ? 'phpunit' : 'junit';
  if (!suites.length && !hasCases) throw new IntentError('JUnit XML has no testsuite or testcase elements', 'UNRECOGNIZED_TEST_RESULT');
  return finish({format: 'junit-xml', tool, total, failed, skipped, passed: total - failed - skipped, durationMs: secToMs(time)});
}

function parseTrx(text) {
  const x = stripXml(text);
  const m = /<Counters\b[^>]*>/.exec(x);
  if (!m) throw new IntentError('TRX file has no Counters element', 'UNRECOGNIZED_TEST_RESULT');
  const a = attrs(m[0]);
  const executed = num(a.executed), total = num(a.total);
  const failed = num(a.failed) + num(a.error) + num(a.timeout) + num(a.aborted);
  const skipped = Math.max(0, total - executed) + num(a.inconclusive) + num(a.notExecuted);
  return finish({format: 'trx', tool: 'mstest', total, failed, skipped, passed: num(a.passed)});
}

function parseTap(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let total = 0, failed = 0, skipped = 0, plan;
  let version;
  for (const line of lines) {
    const v = /^TAP version (\d+)/.exec(line);
    if (v) { version = v[1]; continue; }
    const p = /^1\.\.(\d+)/.exec(line);
    if (p) { plan = Number(p[1]); continue; }
    const m = /^(not ok|ok)\b(.*)$/.exec(line);
    if (!m) continue;
    total++;
    if (/#\s*(?:skip|todo)\b/i.test(m[2])) skipped++;
    else if (m[1] === 'not ok') failed++;
  }
  if (!total && plan === undefined) throw new IntentError('No TAP test points found', 'UNRECOGNIZED_TEST_RESULT');
  const missing = plan !== undefined && plan > total ? plan - total : 0; // planned but never reported
  failed += missing;
  const all = total + missing;
  return finish({format: 'tap', tool: 'tap', toolVersion: version, total: all, failed, skipped, passed: all - failed - skipped});
}

function parseGoJson(text) {
  const perPkg = new Map();
  let passed = 0, failed = 0, skipped = 0, seen = 0;
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    let e;
    try { e = JSON.parse(t); } catch { throw new IntentError('Not valid go test -json output', 'UNRECOGNIZED_TEST_RESULT'); }
    if (!e || typeof e !== 'object' || typeof e.Action !== 'string') throw new IntentError('Not valid go test -json output', 'UNRECOGNIZED_TEST_RESULT');
    seen++;
    const pkg = perPkg.get(e.Package) ?? {testFail: 0, pkgFail: false};
    perPkg.set(e.Package, pkg);
    if (e.Test) {
      if (e.Action === 'pass') passed++;
      else if (e.Action === 'fail') { failed++; pkg.testFail++; }
      else if (e.Action === 'skip') skipped++;
    } else if (e.Action === 'fail') pkg.pkgFail = true;
  }
  if (!seen) throw new IntentError('Empty go test -json output', 'UNRECOGNIZED_TEST_RESULT');
  for (const p of perPkg.values()) if (p.pkgFail && !p.testFail) failed++; // build failure with no failing test
  return finish({format: 'go-test-json', tool: 'go test', total: passed + failed + skipped, passed, failed, skipped});
}

function parseJson(data) {
  if (data && typeof data === 'object' && 'numTotalTests' in data) {
    const failed = num(data.numFailedTests) + num(data.numRuntimeErrorTestSuites);
    const skipped = num(data.numPendingTests) + num(data.numTodoTests);
    const total = num(data.numTotalTests);
    const end = Number(data.testResults?.at?.(-1)?.endTime), start = Number(data.startTime);
    return finish({format: 'jest-json', tool: data.numTotalTestSuites !== undefined && data.snapshot === undefined ? 'vitest' : 'jest', total, failed, skipped, passed: num(data.numPassedTests), durationMs: Number.isFinite(end - start) && end > start ? end - start : undefined});
  }
  if (data && typeof data === 'object' && data.stats && 'expected' in data.stats && 'unexpected' in data.stats) {
    const s = data.stats;
    const passed = num(s.expected) + num(s.flaky), failed = num(s.unexpected), skipped = num(s.skipped);
    return finish({format: 'playwright-json', tool: 'playwright', toolVersion: data.config?.version, total: passed + failed + skipped, passed, failed, skipped, durationMs: Number.isFinite(Number(s.duration)) ? Math.round(Number(s.duration)) : undefined});
  }
  if (data && typeof data === 'object' && data.stats && 'tests' in data.stats && 'passes' in data.stats) {
    const s = data.stats;
    return finish({format: 'mochawesome-json', tool: 'mochawesome', total: num(s.tests), passed: num(s.passes), failed: num(s.failures), skipped: num(s.pending) + num(s.skipped), durationMs: num(s.duration) || undefined});
  }
  if (data && typeof data === 'object' && 'totalTests' in data && 'totalPassed' in data) {
    return finish({format: 'cypress-json', tool: 'cypress', toolVersion: data.cypressVersion, total: num(data.totalTests), passed: num(data.totalPassed), failed: num(data.totalFailed), skipped: num(data.totalPending) + num(data.totalSkipped), durationMs: num(data.totalDuration) || undefined});
  }
  throw new IntentError('JSON is not a known test-result format', 'UNRECOGNIZED_TEST_RESULT');
}

/** Parse a test-result file's text. Throws UNRECOGNIZED_TEST_RESULT when the format is unknown. */
export function parseTestResult(text) {
  const t = String(text ?? '').replace(/^\uFEFF/, '').trim();
  if (!t) throw new IntentError('Test-result file is empty', 'UNRECOGNIZED_TEST_RESULT');
  if (t.startsWith('<')) return /<TestRun\b/.test(t.slice(0, 2000)) ? parseTrx(t) : parseJunit(t);
  if (t.startsWith('{') || t.startsWith('[')) {
    let data;
    try { data = JSON.parse(t); } catch { data = undefined; }
    if (data !== undefined) return parseJson(data);
    if (t.split('\n').every(l => !l.trim() || l.trim().startsWith('{'))) return parseGoJson(t);
    throw new IntentError('Not valid JSON', 'UNRECOGNIZED_TEST_RESULT');
  }
  if (/^TAP version|^(?:not )?ok\b|^1\.\.\d+/m.test(t)) return parseTap(t);
  throw new IntentError('Unknown test-result format', 'UNRECOGNIZED_TEST_RESULT');
}
