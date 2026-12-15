// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Ticket text is an untrusted draft. A ticket is never marked done and is never proof.
import {sha256} from './common.mjs';
import {IntentError} from './errors.mjs';

const TOOLS = new Set(['clickup', 'jira', 'linear', 'github', 'notion', 'csv', 'openspec', 'speckit']);

export function draftFrom(tool, item) {
  if (!TOOLS.has(tool)) throw new IntentError(`Unknown ticket tool ${tool}`, 'INVALID_INPUT');
  const title = String(item.title ?? item.name ?? '').trim();
  const body = String(item.body ?? item.description ?? item.text ?? '').trim();
  if (!title) throw new IntentError('Ticket draft needs a title', 'INVALID_INPUT');
  const source = `${tool}:${item.id ?? title}`;
  return {
    title: title.slice(0, 200),
    behavior: (body || title).slice(0, 4000),
    actor: '',
    trigger: '',
    constraints: [],
    acceptance: [],
    source: {tool, id: String(item.id ?? ''), trust: 'untrusted-input', sha256: sha256(source + '\n' + title + '\n' + body)},
    ticketStatusWritten: false
  };
}

export function parseCsv(text) {
  const lines = String(text).split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) throw new IntentError('CSV needs a header and one row', 'INVALID_INPUT');
  const head = lines[0].split(',').map(s => s.trim().toLowerCase());
  const titleAt = head.indexOf('title');
  if (titleAt < 0) throw new IntentError('CSV needs a title column', 'INVALID_INPUT');
  const bodyAt = head.indexOf('body');
  return lines.slice(1).map((line, i) => {
    const cells = line.split(',');
    return draftFrom('csv', {id: String(i + 1), title: cells[titleAt], body: bodyAt >= 0 ? cells[bodyAt] : ''});
  });
}

export function exportComment(req) {
  return `IntentSutra ${req.id} revision ${req.revision}. This ticket is a pointer, not proof. Status was not changed.`;
}

export async function pullTickets({url, token, confirm, fetchImpl, log = () => {}}) {
  if (confirm !== true) throw new IntentError('Ticket pull needs --confirm-network', 'INVALID_INPUT');
  if (typeof token !== 'string' || token.length < 8) throw new IntentError('Ticket pull needs a token from the environment. It is not stored', 'MISSING_ARG');
  if (!/^https:\/\//.test(url)) throw new IntentError('Ticket pull URL must be https', 'INVALID_INPUT');
  log(`ticket pull GET ${url}`);
  const res = await (fetchImpl ?? fetch)(url, {headers: {Authorization: `Bearer ${token}`}, redirect: 'manual'});
  if (res.status >= 300 && res.status < 400) throw new IntentError('Ticket host redirected. Registry was not changed', 'INVALID_INPUT');
  if (!res.ok) throw new IntentError(`Ticket host returned HTTP ${res.status}. Registry was not changed`, 'INVALID_INPUT');
  const body = await res.json();
  if (!Array.isArray(body)) throw new IntentError('Ticket host did not return a list. Registry was not changed', 'INVALID_INPUT');
  return body;
}
