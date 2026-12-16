// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import http from 'node:http'; // intentsutra-allow-network: loopback listener only
import crypto from 'node:crypto';
import {load} from '../core/registry.mjs';
import {trace} from '../core/trace.mjs';
import {markdownReport, htmlReport} from '../core/reports.mjs';
import {IntentError} from '../core/common.mjs';
import {uiDocument} from '../core/trustkit.mjs';
import fs from 'node:fs';
import path from 'node:path';

const HOST_OK = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/;

export function createServer({workspace, token, port = 0, allowWrite = false}) {
  if (typeof token !== 'string' || token.length < 24) throw new IntentError('Bearer token must be at least 24 characters', 'INVALID_TOKEN');
  const {reg, s} = load(workspace);
  const buckets = new Map();
  const csrf = crypto.randomBytes(16).toString('hex');
  const server = http.createServer((req, res) => {
    const remote = req.socket.remoteAddress ?? '';
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote);
    const reply = (status, body, contentType = 'application/json; charset=utf-8', extra = {}) => {
      res.writeHead(status, {
        'content-type': contentType,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
        'referrer-policy': 'no-referrer',
        ...extra
      });
      res.end(req.method === 'HEAD' ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)));
    };
    if (!local) return reply(403, {error: 'Loopback clients only'});
    const host = String(req.headers.host ?? '');
    if (host && !HOST_OK.test(host)) return reply(403, {error: 'Host refused'});
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (url.searchParams.has('token')) return reply(401, {error: 'Token belongs in the Authorization header'});
    const writeAttempt = req.method === 'POST' && url.pathname === '/ui/note';
    if (req.method !== 'GET' && req.method !== 'HEAD' && !(allowWrite && writeAttempt)) return reply(405, {error: 'Read-only service'});
    const supplied = req.headers.authorization ?? '';
    const a = Buffer.from(supplied);
    const b = Buffer.from('Bearer ' + token);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return reply(401, {error: 'Unauthorized'});
    const minute = Math.floor(Date.now() / 60000);
    const key = remote + ':' + minute;
    const used = (buckets.get(key) ?? 0) + 1;
    buckets.set(key, used);
    if (buckets.size > 1000) buckets.clear();
    if (used > 120) return reply(429, {error: 'Rate limit exceeded'});
    if (writeAttempt) {
      if (req.headers['x-csrf-token'] !== csrf || req.headers['x-confirm-human'] !== 'true') return reply(403, {error: 'Write needs the CSRF header and x-confirm-human'});
      fs.writeFileSync(path.join(s.dir, 'ui-note.json'), JSON.stringify({ok: true}) + '\n', {encoding: 'utf8'});
      return reply(200, {wrote: true, registryUnchanged: true});
    }
    try {
      if (url.pathname === '/health') return reply(200, {status: 'ok', readOnly: !allowWrite, projectId: reg.projectId});
      if (url.pathname === '/ui') return reply(200, uiDocument(trace(workspace)), 'text/html; charset=utf-8', {'x-csrf-token': csrf});
      const data = trace(workspace);
      if (url.pathname === '/trace') return reply(200, data);
      if (url.pathname === '/requirements') return reply(200, data.requirements);
      if (url.pathname === '/report.md') return reply(200, markdownReport(data), 'text/markdown; charset=utf-8');
      if (url.pathname === '/report.html') return reply(200, htmlReport(data), 'text/html; charset=utf-8');
      return reply(404, {error: 'Not found'});
    } catch {
      return reply(500, {error: 'Report unavailable'});
    }
  });
  server.requestTimeout = 10000;
  server.headersTimeout = 8000;
  server.listen(port, '127.0.0.1');
  return server;
}
