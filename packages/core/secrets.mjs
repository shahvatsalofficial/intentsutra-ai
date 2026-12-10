// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Shared secret engine: one pattern pack used by redaction, `scan-secrets`, evidence checks and CI.
// Heuristic by design: a clean scan is not proof that no secret is present.
import {IntentError} from './errors.mjs';

export const PRIVACY_MODES = Object.freeze(['strict', 'balanced', 'off']);

// [kind, regex]. Every regex must be linear-time on hostile input (no nested quantifiers).
const PROVIDERS = [
  ['aws-access-key', /\b(?:AKIA|ASIA|AGPA|AIDA|AROA|ANPA|ANVA|AIPA|ABIA|ACCA)[A-Z0-9]{16}\b/g],
  ['aws-secret-key', /\baws[_\s-]?secret[_\s-]?(?:access[_\s-]?)?key["']?\s*[:=]\s*["']?(?<v>[A-Za-z0-9/+=]{40})\b/gid],
  ['google-api-key', /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ['google-oauth-secret', /\bGOCSPX-[A-Za-z0-9_-]{20,}\b/g],
  ['google-oauth-token', /\bya29\.[A-Za-z0-9_-]{20,}\b/g],
  ['stripe-key', /\b(?:sk|rk|pk)_(?:live|test)_[0-9A-Za-z]{10,}\b/g],
  ['stripe-webhook-secret', /\bwhsec_[A-Za-z0-9]{16,}\b/g],
  ['slack-token', /\bxox[abeprs]-[A-Za-z0-9-]{10,}\b/g],
  ['slack-app-token', /\bxapp-\d-[A-Za-z0-9-]{10,}\b/g],
  ['slack-webhook', /https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/]{20,}/g],
  ['discord-webhook', /https:\/\/(?:discord|discordapp)\.com\/api\/webhooks\/\d{6,}\/[A-Za-z0-9_-]{20,}/g],
  ['discord-bot-token', /\b[MNO][A-Za-z\d_-]{23,25}\.[A-Za-z\d_-]{6}\.[A-Za-z\d_-]{27,38}\b/g],
  ['telegram-bot-token', /\b\d{8,10}:AA[A-Za-z0-9_-]{33}\b/g],
  ['github-token', /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g],
  ['github-fine-grained-token', /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g],
  ['gitlab-token', /\bglpat-[A-Za-z0-9_-]{20,}\b/g],
  ['bitbucket-app-password', /\bATBB[A-Za-z0-9_=.-]{24,}\b/g],
  ['anthropic-key', /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g],
  ['openai-key', /\bsk-(?:proj-|svcacct-|live-)?[A-Za-z0-9_-]{16,}\b/g],
  ['huggingface-token', /\bhf_[A-Za-z0-9]{30,}\b/g],
  ['npm-token', /\bnpm_[A-Za-z0-9]{36}\b/g],
  ['pypi-token', /\bpypi-AgEI[A-Za-z0-9_-]{50,}\b/g],
  ['rubygems-token', /\brubygems_[0-9a-f]{48}\b/g],
  ['sendgrid-key', /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/g],
  ['twilio-key', /\bSK[0-9a-f]{32}\b/g],
  ['mailgun-key', /\bkey-[0-9a-f]{32}\b/g],
  ['mailchimp-key', /\b[0-9a-f]{32}-us\d{1,2}\b/g],
  ['square-token', /\bsq0(?:atp|csp)-[A-Za-z0-9_-]{22,}\b/g],
  ['shopify-token', /\bshp(?:at|ss|ca|pa)_[0-9a-f]{32}\b/g],
  ['digitalocean-token', /\bdo[opr]_v1_[0-9a-f]{64}\b/g],
  ['hashicorp-tf-token', /\b[A-Za-z0-9]{14}\.atlasv1\.[A-Za-z0-9_-]{60,}\b/g],
  ['vault-token', /\bhvs\.[A-Za-z0-9_-]{24,}\b/g],
  ['databricks-token', /\bdapi[0-9a-f]{32}\b/g],
  ['doppler-token', /\bdp\.(?:pt|st|sa|ct)\.[A-Za-z0-9]{40,}\b/g],
  ['linear-key', /\blin_api_[A-Za-z0-9]{40}\b/g],
  ['clickup-token', /\bpk_\d{6,}_[A-Z0-9]{32}\b/g],
  ['notion-token', /\b(?:secret_[A-Za-z0-9]{43}|ntn_[A-Za-z0-9]{40,})\b/g],
  ['postman-key', /\bPMAK-[0-9a-f]{24}-[0-9a-f]{34}\b/g],
  ['planetscale-token', /\bpscale_(?:tkn|pw|oauth)_[A-Za-z0-9_-]{32,}\b/g],
  ['newrelic-key', /\bNR(?:AK|II|JS)-[A-Z0-9]{20,}\b/g],
  ['sentry-dsn', /https:\/\/[0-9a-f]{32}@[A-Za-z0-9.-]+\/\d+/g],
  ['sentry-auth-token', /\bsntry[su]_[A-Za-z0-9]{40,}\b/g],
  ['alibaba-access-key', /\bLTAI[A-Za-z0-9]{12,20}\b/g],
  ['tencent-secret-id', /\bAKID[A-Za-z0-9]{32}\b/g],
  ['azure-storage-key', /\bAccountKey=[A-Za-z0-9+/=]{60,}/g],
  ['azure-sas-signature', /\bsv=\d{4}-\d{2}-\d{2}&[^\s"']{0,300}?\bsig=[A-Za-z0-9%+/=]{20,}/g],
  ['firebase-server-key', /\bAAAA[A-Za-z0-9_-]{7}:[A-Za-z0-9_-]{140,}\b/g],
  ['jwt', /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g],
  ['private-key-block', /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY(?: BLOCK)?-----[\s\S]{0,8000}?-----END (?:[A-Z]+ )*PRIVATE KEY(?: BLOCK)?-----/g],
  ['private-key-header', /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY(?: BLOCK)?-----[A-Za-z0-9+/=\s]{0,4000}/g],
  ['connection-string', /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqps?|mssql|sqlserver|cockroachdb|clickhouse):\/\/[^\s:/@]+:[^\s@/]+@[^\s'"<>]+/gi],
  ['url-credentials', /\bhttps?:\/\/[^\s:/@]+:[^\s@/]{3,}@[^\s'"<>]+/gi],
  ['bearer-token', /\bBearer\s+(?<v>[A-Za-z0-9._~+/=-]{20,})/gd],
  ['basic-auth-header', /\bAuthorization["']?\s*[:=]\s*["']?Basic\s+(?<v>[A-Za-z0-9+/=]{12,})/gid]
];

const KEYWORD = '(?:password|passwd|pwd|passphrase|secret|client[_-]?secret|api[_-]?key|apikey|access[_-]?key|access[_-]?token|auth[_-]?token|refresh[_-]?token|private[_-]?key|signing[_-]?key|token)';
const ASSIGN = new RegExp(String.raw`\b(?<k>[A-Za-z0-9_.-]{0,40}${KEYWORD})["']?\s*[:=]\s*["']?(?<v>[^\s"',;<>()\[\]{}]{6,200})`, 'gid');
const PLACEHOLDER = /^(?:your[_-]|<|\$\{|\{\{|x{3,}|\*{3,}|\.{3}|changeme|change[_-]me|example|placeholder|dummy|sample|todo|tbd|none|null|undefined|true|false|env\.|process\.env|\[(?:redacted|secret))/i;
const STRONG_WORD = /(?:password|passwd|pwd|passphrase|secret|api[_-]?key|apikey|private[_-]?key|signing[_-]?key)$/i;

function entropy(s) {
  const f = new Map();
  for (const c of s) f.set(c, (f.get(c) ?? 0) + 1);
  let h = 0;
  for (const n of f.values()) { const p = n / s.length; h -= p * Math.log2(p); }
  return h;
}
const looksRandom = v => /\d/.test(v) && /[A-Za-z]/.test(v) || (/[a-z]/.test(v) && /[A-Z]/.test(v)) || /[^A-Za-z0-9]/.test(v) && v.length >= 10;

function assignmentIsSecret(key, value, privacy) {
  if (PLACEHOLDER.test(value)) return false;
  const v = value.replace(/^["']|["']$/g, '');
  if (v.length < 6) return false;
  if (/^[a-z]+$/.test(v) && privacy !== 'strict') return false; // prose such as "expires" or "required"
  if (/^\d+$/.test(v)) return false; // durations and counts such as "token: 3600"
  if (privacy === 'strict') return STRONG_WORD.test(key) || looksRandom(v);
  if (v.length >= 16 && entropy(v) >= 3.3) return true;
  return looksRandom(v) && v.length >= 8;
}

const EMAIL = /\b[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}\b/g;
const HIGH_ENTROPY = /\b[A-Za-z0-9+/_-]{32,128}={0,2}(?![A-Za-z0-9+/_-])/g;

/** @returns {{kind:string,start:number,end:number}[]} non-overlapping, sorted */
export function findSecrets(text, {privacy = 'balanced'} = {}) {
  if (!PRIVACY_MODES.includes(privacy)) throw new IntentError(`--privacy must be ${PRIVACY_MODES.join('|')}`, 'INVALID_FLAG_VALUE');
  const s = String(text ?? '');
  if (privacy === 'off' || !s) return [];
  const hits = [];
  for (const [kind, re] of PROVIDERS) {
    re.lastIndex = 0;
    for (const m of s.matchAll(re)) {
      const span = m.indices?.groups?.v ?? [m.index, m.index + m[0].length];
      hits.push({kind, start: span[0], end: span[1]});
    }
  }
  ASSIGN.lastIndex = 0;
  for (const m of s.matchAll(ASSIGN)) {
    const [start, end] = m.indices.groups.v;
    if (assignmentIsSecret(m.groups.k, m.groups.v, privacy)) hits.push({kind: 'secret-assignment', start, end});
  }
  if (privacy === 'strict') {
    for (const m of s.matchAll(EMAIL)) hits.push({kind: 'email-address', start: m.index, end: m.index + m[0].length});
    for (const m of s.matchAll(HIGH_ENTROPY)) {
      const t = m[0];
      if (/^[0-9a-f]+$/i.test(t) && [32, 40, 64, 96, 128].includes(t.length)) continue; // digests, not secrets
      if (/^[A-Za-z]+$/.test(t) || /^[a-z0-9-]+$/.test(t)) continue; // words and slugs
      if (entropy(t) >= 4.2 && /[A-Z]/.test(t) && /[a-z]/.test(t) && /\d/.test(t)) hits.push({kind: 'high-entropy-string', start: m.index, end: m.index + t.length});
    }
  }
  hits.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
  const out = [];
  for (const h of hits) {
    const last = out.at(-1);
    if (last && h.start < last.end) { if (h.end > last.end && h.start === last.start) last.end = h.end; continue; }
    out.push({...h});
  }
  return out;
}

/** Replaces each secret with a counted, typed marker so meaning is never lost silently. */
export function maskSecrets(text, opts = {}) {
  const s = String(text ?? '');
  const hits = findSecrets(s, opts);
  if (!hits.length) return {text: s, findings: []};
  let out = '', pos = 0;
  const counts = new Map();
  for (const h of hits) {
    out += s.slice(pos, h.start) + `[SECRET:${h.kind}]`;
    pos = h.end;
    counts.set(h.kind, (counts.get(h.kind) ?? 0) + 1);
  }
  out += s.slice(pos);
  return {text: out, findings: [...counts].map(([kind, count]) => ({kind, count}))};
}

/** Scan text and return findings with line numbers and no secret values. */
export function scanText(text, opts = {}) {
  const s = String(text ?? '');
  return findSecrets(s, opts).map(h => ({kind: h.kind, line: s.slice(0, h.start).split('\n').length}));
}

export const PATTERN_COUNT = PROVIDERS.length;
