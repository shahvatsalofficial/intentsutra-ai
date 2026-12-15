// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import {IntentError} from './errors.mjs';
import {hashObject, safeText, maskAndCut, isPlainObject, sha256} from './common.mjs';
import {scanHidden, stripHidden, describeHidden} from './unicode.mjs';
import {validate} from './schema.mjs';
import {readRegistrySchema} from './registry-schema.mjs';

export const CONTENT_KEYS = ['title', 'actor', 'trigger', 'behavior', 'constraints', 'acceptance', 'sourceNote', 'owner', 'priority'];
const MAX_LIST = 30;

// ---------- normalisation ----------
function makeCtx(opts) {
  return {opts: {privacy: 'balanced', stripInvisible: false, allowMixedScript: false, ...opts}, redactions: new Map(), stripped: [], warnings: []};
}

function field(v, name, ctx, max = 10000) {
  if (typeof v !== 'string') return '';
  let t = v.trim();
  const scan = scanHidden(t);
  if (scan.findings.length) {
    if (!ctx.opts.stripInvisible) throw new IntentError(`Field "${name}" contains hidden Unicode (${describeHidden(t)}); remove it or pass --strip-invisible`, 'HIDDEN_UNICODE');
    ctx.stripped.push({field: name, count: scan.findings.length});
    t = stripHidden(t).trim();
  }
  if (scan.mixedScript.length && !ctx.opts.allowMixedScript) {
    throw new IntentError(`Field "${name}" mixes Latin and Cyrillic letters in one word (${scan.mixedScript.slice(0, 3).join(', ')}); look-alike text is refused. Pass --allow-mixed-script if it is genuine`, 'HIDDEN_UNICODE');
  }
  const {text, findings} = maskAndCut(t, max, {privacy: ctx.opts.privacy});
  for (const f of findings) { const k = `${name}\u0000${f.kind}`; ctx.redactions.set(k, (ctx.redactions.get(k) ?? 0) + f.count); }
  return text;
}

function list(v, name, ctx) {
  if (!Array.isArray(v)) return [];
  const items = v.filter(x => typeof x === 'string').map(x => field(x, name, ctx)).filter(Boolean);
  if (items.length > MAX_LIST) ctx.warnings.push(`${name}: ${items.length - MAX_LIST} item(s) beyond the first ${MAX_LIST} were not stored`);
  return items.slice(0, MAX_LIST);
}

/** Returns {item, redactions, stripped, warnings}. Throws IntentError on invalid input. */
export function normalizeWithReport(input, opts = {}) {
  if (!isPlainObject(input)) throw new IntentError('Requirement must be an object', 'INVALID_REQUIREMENT');
  const ctx = makeCtx(opts);
  const title = field(input.title, 'title', ctx);
  if (title.length < 3 || title.length > 200) throw new IntentError('Title must be 3-200 characters', 'INVALID_TITLE');
  const item = {
    title, actor: field(input.actor, 'actor', ctx), trigger: field(input.trigger, 'trigger', ctx), behavior: field(input.behavior, 'behavior', ctx),
    constraints: list(input.constraints, 'constraints', ctx), acceptance: list(input.acceptance, 'acceptance', ctx), sourceNote: field(input.sourceNote, 'sourceNote', ctx)
  };
  const owner = field(input.owner, 'owner', ctx, 200), priority = field(input.priority, 'priority', ctx, 40);
  if (owner) item.owner = owner;
  if (priority) item.priority = priority;
  if (item.actor.length > 500 || item.trigger.length > 500 || item.behavior.length > 4000) throw new IntentError('Field too long (actor and trigger: 500, behavior: 4000 characters)', 'INVALID_FIELD');
  const redactions = [...ctx.redactions].map(([k, count]) => { const [f, kind] = k.split('\u0000'); return {field: f, kind, count}; });
  return {item, redactions, stripped: ctx.stripped, warnings: ctx.warnings};
}
export const normalizeInput = (input, opts) => normalizeWithReport(input, opts).item;

// ---------- Markdown ----------
const SECTION_ALIASES = {
  actor: ['actor', 'user', 'persona', 'role', 'who'],
  trigger: ['trigger', 'when', 'event'],
  behavior: ['behavior', 'behaviour', 'expected behavior', 'expected behaviour', 'outcome', 'description', 'request', 'summary', 'goal', 'overview', 'user story', 'story', 'body'],
  constraints: ['constraints', 'rules', 'business rules', 'limits', 'non functional requirements', 'nonfunctional requirements', 'nfr'],
  acceptance: ['acceptance', 'acceptance criteria', 'scenarios', 'examples', 'definition of done']
};
const SECTION_OF = new Map(Object.entries(SECTION_ALIASES).flatMap(([k, names]) => names.map(n => [n, k])));
const sectionKey = text => text.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/;
const BULLET = /^(\s*)(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.*)$/;
const GWT = /^\s*(?:[-*+]\s+)?(Scenario(?: Outline)?|Given|When|Then|And|But)\b\s*:?\s*(.*)$/i;
const STORY = /\bAs an?\s+(.+?),?\s+(I\s+(?:want|need|would like|can|should be able)(?:\s+to)?\s+.+?)\s*$/is;
const SEPARATOR = /^\s*\|?\s*:?-{1,}:?\s*(?:\|\s*:?-{1,}:?\s*)*\|?\s*$/;

function parseFrontMatter(lines, warnings) {
  if (lines[0]?.trim() !== '---') return {fm: null, rest: lines, offset: 0};
  const end = lines.slice(1, 60).findIndex(l => /^(?:---|\.\.\.)\s*$/.test(l));
  if (end === -1) return {fm: null, rest: lines, offset: 0};
  const fm = {};
  for (const [i, l] of lines.slice(1, end + 1).entries()) {
    if (!l.trim() || l.trim().startsWith('#')) continue;
    const m = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(l);
    if (!m) { warnings.push(`line ${i + 2}: front matter line not understood and ignored`); continue; }
    const key = m[1].toLowerCase();
    const val = m[2].trim().replace(/^(["'])(.*)\1$/, '$2');
    if (['id', 'title', 'owner', 'priority'].includes(key)) fm[key] = val;
    else warnings.push(`line ${i + 2}: front matter key "${key}" is not used and was ignored`);
  }
  return {fm, rest: lines.slice(end + 2), offset: end + 2};
}

function tokenize(lines, offset) {
  const tokens = [];
  let fence = null;
  lines.forEach((text, i) => {
    const line = i + 1 + offset;
    if (fence) {
      const close = new RegExp(`^ {0,3}\\${fence.char}{${fence.len},}\\s*$`);
      if (close.test(text)) { tokens.push({type: 'fence', lines: fence.body, line: fence.line}); fence = null; } else fence.body.push(text);
      return;
    }
    const f = FENCE_OPEN.exec(text);
    if (f && !(f[1][0] === '`' && f[2].includes('`'))) { fence = {char: f[1][0], len: f[1].length, body: [], line}; return; }
    const h = HEADING.exec(text);
    if (h) { tokens.push({type: 'heading', level: h[1].length, text: h[2].trim(), line}); return; }
    tokens.push({type: 'line', text, line});
  });
  if (fence) tokens.push({type: 'fence', lines: fence.body, line: fence.line, unclosed: true});
  return tokens;
}

const fenceText = t => '```\n' + t.lines.join('\n') + '\n```';
const textOf = tokens => tokens.map(t => t.type === 'fence' ? fenceText(t) : t.text).join('\n').replace(/\n{3,}/g, '\n\n').trim();

function tableRows(tokens) {
  // returns {rows: string[], rest: tokens without table lines}
  const rows = [], rest = [];
  for (let i = 0; i < tokens.length; i++) {
    const a = tokens[i], b = tokens[i + 1];
    if (a.type === 'line' && b?.type === 'line' && a.text.includes('|') && SEPARATOR.test(b.text) && b.text.includes('-')) {
      const cells = s => s.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
      const head = cells(a.text);
      i += 2;
      while (i < tokens.length && tokens[i].type === 'line' && tokens[i].text.includes('|') && tokens[i].text.trim()) {
        const row = cells(tokens[i].text);
        const pairs = row.map((c, k) => c ? (head[k] ? `${head[k]}: ${c}` : c) : '').filter(Boolean);
        if (pairs.length) rows.push(pairs.join('; '));
        i++;
      }
      i--;
    } else rest.push(a);
  }
  return {rows, rest};
}

function gwtGroups(tokens) {
  const groups = [], rest = [];
  let cur = null;
  const flush = () => { if (cur) { groups.push(cur.join(' ').replace(/\s+/g, ' ').trim()); cur = null; } };
  for (const t of tokens) {
    const m = t.type === 'line' ? GWT.exec(t.text) : null;
    const kw = m ? m[1].toLowerCase() : '';
    const starts = kw === 'given' || kw.startsWith('scenario');
    if (m && (cur || starts)) {
      // A new Scenario, or a Given after a finished Then, opens a new group.
      if (kw.startsWith('scenario') || (kw === 'given' && cur?.some(p => /^Then\b/.test(p)))) flush();
      cur ??= [];
      cur.push(`${m[1].replace(/\b\w/g, c => c.toUpperCase())}${kw.startsWith('scenario') ? ':' : ''} ${m[2]}`.trim());
      continue;
    }
    if (t.type === 'line' && !t.text.trim()) { rest.push(t); continue; } // blank lines may sit inside a scenario
    flush();
    rest.push(t);
  }
  flush();
  return {groups, rest};
}
function listItems(tokens) {
  const items = [];
  let stack = []; // [{indent, text, index}]
  const push = (text, indent) => {
    while (stack.length && stack.at(-1).indent >= indent) stack.pop();
    const parent = stack.at(-1);
    const entry = {indent, text, index: items.length, parent: parent?.text};
    items.push(parent ? `${parent.text} > ${text}` : text);
    stack.push(entry);
  };
  for (const t of tokens) {
    if (t.type === 'fence') { items.push(t.lines.map(l => l.trim()).filter(Boolean).join('; ')); stack = []; continue; }
    if (!t.text.trim()) { continue; }
    const b = BULLET.exec(t.text);
    if (b) { if (b[2].trim()) push(b[2].trim(), b[1].replace(/\t/g, '    ').length); continue; }
    const indent = t.text.length - t.text.trimStart().length;
    if (stack.length && indent > stack.at(-1).indent) {
      const last = stack.at(-1);
      last.text += ' ' + t.text.trim();
      items[last.index] = last.parent ? `${last.parent} > ${last.text}` : last.text;
    } else { stack = []; items.push(t.text.trim()); }
  }
  return items.filter(Boolean);
}

const LIFT_FROM = new Set(['acceptance', 'body']);
const splitId = text => { const m = /^(REQ-[A-Z0-9-]{3,40})\s*[:\-–—]\s*(.+)$/.exec(text); return m ? {id: m[1], title: m[2].trim()} : {id: undefined, title: text}; };

/** Parses a Markdown/plain-text brief into one or more requirement inputs. Never drops text without a warning. */
export function parseMarkdownDocument(content) {
  if (typeof content !== 'string' || content.length > 100000) throw new IntentError('Invalid Markdown input (must be text, at most 100000 characters)', 'INVALID_INPUT');
  const warnings = [];
  const lines = content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const {fm, rest, offset} = parseFrontMatter(lines, warnings);
  const tokens = tokenize(rest, offset);

  const reqs = [];
  const fresh = (title = '', id) => ({title, id, sections: new Map([['body', []]]), ignored: new Map()});
  let cur = fresh(fm?.title ?? '', fm?.id);
  if (fm?.owner) cur.owner = fm.owner;
  if (fm?.priority) cur.priority = fm.priority;
  // With a front-matter title, a heading that repeats it is the title heading; any other unknown heading is a section.
  let section = 'body', ignoredName = null, titleHeadingSeen = !!fm?.title, titleLevel = fm?.title ? 1 : 0, fmHeadingUsed = false;
  const push = t => {
    if (ignoredName) cur.ignored.get(ignoredName).tokens.push(t);
    else { if (!cur.sections.has(section)) cur.sections.set(section, []); cur.sections.get(section).push(t); }
  };

  for (const t of tokens) {
    if (t.type !== 'heading') { push(t); continue; }
    const key = SECTION_OF.get(sectionKey(t.text));
    if (fm?.title && !fmHeadingUsed && !key && sectionKey(t.text) === sectionKey(fm.title)) {
      fmHeadingUsed = true; titleLevel = t.level; section = 'body'; ignoredName = null;
      continue;
    }
    if (!titleHeadingSeen && !key) {
      titleHeadingSeen = true; titleLevel = t.level;
      const {id, title} = splitId(t.text);
      cur.title = title;
      if (id && !cur.id) cur.id = id;
      section = 'body'; ignoredName = null;
      continue;
    }
    if (key) { section = key; ignoredName = null; continue; }
    if (t.level <= titleLevel && cur.title) {
      reqs.push(cur);
      const {id, title} = splitId(t.text);
      cur = fresh(title, id); section = 'body'; ignoredName = null;
      continue;
    }
    ignoredName = t.text;
    cur.ignored.set(t.text, {line: t.line, tokens: []});
  }
  reqs.push(cur);

  const items = reqs.map(r => {
    const text = k => textOf(r.sections.get(k) ?? []);
    const constraints = [], acceptance = [];
    // Tables and Given/When/Then are lifted out of their section, so nothing is lost.
    for (const k of [...r.sections.keys()]) {
      const tab = tableRows(r.sections.get(k));
      (k === 'acceptance' ? acceptance : constraints).push(...tab.rows);
      if (LIFT_FROM.has(k)) { const g = gwtGroups(tab.rest); acceptance.push(...g.groups); r.sections.set(k, g.rest); } else r.sections.set(k, tab.rest);
    }
    constraints.push(...listItems(r.sections.get('constraints') ?? []));
    acceptance.push(...listItems(r.sections.get('acceptance') ?? []));
    let actor = text('actor'), behavior = [text('behavior'), text('body')].filter(Boolean).join('\n\n');
    const trigger = text('trigger');
    const story = STORY.exec(behavior.replace(/\s+/g, ' ').trim());
    if (story) {
      if (!actor) actor = story[1].trim();
      if (story.index === 0) behavior = story[2].trim();
    }
    for (const [name, ig] of r.ignored) {
      const chars = textOf(ig.tokens).length;
      if (chars) warnings.push(`line ${ig.line}: ${chars} character(s) under "${name}" were not imported ("${name}" is not a known section; known: actor, trigger, behavior, constraints, acceptance and their aliases). Use one top-level heading per requirement`);
    }
    if (!r.title) { r.title = (behavior.split('\n')[0] || '').slice(0, 120) || 'Untitled request'; warnings.push('no title heading found; the title was taken from the first line of text'); }
    const out = {title: r.title, actor, trigger, behavior, constraints, acceptance, sourceNote: 'Imported untrusted Markdown; stakeholder confirmation required'};
    if (r.id) out.id = r.id;
    if (r.owner) out.owner = r.owner;
    if (r.priority) out.priority = r.priority;
    return out;
  });
  for (const it of items) for (const k of ['constraints', 'acceptance']) if (it[k].length > MAX_LIST) warnings.push(`${k}: ${it[k].length - MAX_LIST} item(s) beyond the first ${MAX_LIST} will not be stored`);
  return {items, warnings};
}
/** Single-requirement helper (kept for revise and older callers). */
export function parseMarkdown(content, opts) {
  const {items} = parseMarkdownDocument(content);
  if (items.length !== 1) throw new IntentError(`Expected one requirement but found ${items.length}`, 'INVALID_REVISION');
  const {id: _id, ...rest} = items[0];
  return normalizeInput(rest, opts);
}

// ---------- questions, acceptance, records ----------
export function unanswered(req) {
  const q = [];
  if (!req.actor) q.push({field: 'actor', question: 'Who is authorized to perform this task, and which personas are excluded?'});
  if (!req.trigger) q.push({field: 'trigger', question: 'What event or user action starts the behavior?'});
  if (!req.behavior) q.push({field: 'behavior', question: 'What observable outcome must occur?'});
  if (!req.constraints?.length) q.push({field: 'constraints', question: 'What limits, failure conditions, permissions and nonfunctional constraints apply?'});
  if (!req.acceptance?.length) q.push({field: 'acceptance', question: 'Which stakeholder-approved, independently testable acceptance examples define success?'});
  const t = (req.title + ' ' + req.behavior).toLowerCase();
  if (/invit|role|permission/.test(t)) q.push({field: 'authorization', question: 'Who can invite whom, assign which roles, revoke invitations, and prevent privilege escalation?'});
  if (/invit|email/.test(t)) q.push({field: 'delivery', question: 'What happens when an invitation expires, is duplicated, is rejected, or delivery fails?'});
  if (/payment|refund|billing/.test(t)) q.push({field: 'money', question: 'What currency, failure recovery, idempotency and authorization rules apply?'});
  if (/\b(auth|login|password|session)\b/.test(t)) q.push({field: 'auth', question: 'What session, lockout and recovery rules apply, and which actors stay signed out?'});
  if (/\b(privacy|pii|gdpr)\b/.test(t)) q.push({field: 'privacy', question: 'Which personal data is stored, for how long, and who can read it?'});
  if (/\b(accessibility|a11y)\b/.test(t)) q.push({field: 'accessibility', question: 'Which assistive-technology path must succeed, and what is the failure signal?'});
  if (/\b(performance|latency)\b/.test(t)) q.push({field: 'performance', question: 'Which latency or throughput bound is measured, and on which path?'});
  if (/\b(retention|ttl)\b/.test(t)) q.push({field: 'retention', question: 'When is the record deleted, and what remains in backups?'});
  if (/\b(i18n|locale|translation)\b/.test(t)) q.push({field: 'i18n', question: 'Which locales are in scope, and what happens for an unsupported locale?'});
  if (/\b(safety|hazard)\b/.test(t)) q.push({field: 'safety', question: 'What is the safe state when the action fails, and who is allowed to override it?'});
  return q;
}

export function draftAcceptance(req) {
  if (req.acceptance?.length) return req.acceptance.map((a, i) => ({id: `AC-${String(i + 1).padStart(2, '0')}`, kind: 'stakeholder-supplied-unapproved', gherkin: `Scenario: ${safeText(a, 120)}\n  Given [PRECONDITION TO CONFIRM]\n  When [TRIGGER TO CONFIRM]\n  Then ${safeText(a, 300)}`, review: 'Requires human approval'}));
 return [
    {id: 'AC-01', kind: 'candidate', gherkin: `Scenario: Primary outcome\n  Given ${req.actor || '[ACTOR TO CONFIRM]'} has the required access\n  When ${req.trigger || '[TRIGGER TO CONFIRM]'}\n  Then ${req.behavior || '[OBSERVABLE OUTCOME TO CONFIRM]'}`},
    {id: 'AC-02', kind: 'candidate', gherkin: 'Scenario: Unauthorized actor\n  Given [UNAUTHORIZED ACTOR TO CONFIRM]\n  When [ACTION TO CONFIRM]\n  Then [ACCESS CONTROL EXPECTATION TO CONFIRM]'},
    {id: 'AC-03', kind: 'candidate', gherkin: 'Scenario: Invalid input\n  Given [INVALID INPUT TO CONFIRM]\n  When [ACTION TO CONFIRM]\n  Then [ERROR MESSAGE AND RECOVERY TO CONFIRM]'},
    {id: 'AC-04', kind: 'candidate', gherkin: 'Scenario: Repeated action\n  Given [DUPLICATE OR RETRY TO CONFIRM]\n  When [ACTION REPEATS]\n  Then [IDEMPOTENT OR DUPLICATE BEHAVIOR TO CONFIRM]'},
    {id: 'AC-05', kind: 'candidate', gherkin: 'Scenario: Audit and observability\n  Given [ACTOR AND EVENT TO CONFIRM]\n  When [STATE CHANGES]\n  Then [TRACEABLE OUTCOME WITHOUT PERSONAL DATA TO CONFIRM]'}
  ].map(x => ({...x, review: 'Unapproved candidate; placeholders are not facts'}));
}

/** Builds a requirement record plus the import report (hidden characters stripped, warnings). */
export function buildRequirement(input, providedId, opts = {}) {
  const {item, redactions, stripped, warnings} = normalizeWithReport(input, opts);
  const id = providedId ?? `REQ-${sha256(item.title.toLowerCase() + '\n' + item.behavior.toLowerCase()).slice(0, 10).toUpperCase()}`;
  if (typeof id !== 'string' || !/^REQ-[A-Z0-9-]{3,40}$/.test(id)) throw new IntentError('Invalid requirement ID', 'INVALID_ID');
  const rec = {id, revision: 1, ...item, contentHash: hashObject(item), questions: unanswered(item), draftAcceptance: draftAcceptance(item), history: [], approvals: [], links: [], attestations: [], voids: []};
  if (redactions.length) rec.redactions = redactions;
  return {rec, stripped, warnings};
}
export const makeRequirement = (input, providedId, opts) => buildRequirement(input, providedId, opts).rec;
// ---------- registry validation ----------
export function validateRegistry(reg) {
  if (!isPlainObject(reg)) throw new IntentError('Registry must be a JSON object', 'INVALID_REGISTRY');
  const errors = validate(readRegistrySchema(), reg);
  const ids = new Set();
  if (!errors.length) {
    for (const [i, r] of reg.requirements.entries()) {
      if (ids.has(r.id)) errors.push(`requirements[${i}].id: duplicate ID ${r.id}`);
      ids.add(r.id);
      for (const [k, arr] of [['approvals', r.approvals], ['attestations', r.attestations]]) for (const [j, a] of arr.entries()) if (a.revision > r.revision) errors.push(`requirements[${i}].${k}[${j}].revision: ${a.revision} is above the current revision ${r.revision}`);
      for (const [j, v] of (r.voids ?? []).entries()) {
        const target = {approval: r.approvals, attestation: r.attestations, link: r.links}[v.target];
        if (v.index >= target.length) errors.push(`requirements[${i}].voids[${j}].index: no ${v.target} number ${v.index + 1}`);
      }
    }
  }
  if (errors.length) {
    const hint = errors.some(e => /missing required field/.test(e)) ? ' If this registry came from an older version, run `intentsutra migrate` to see the fix.' : '';
    throw new IntentError(`Invalid registry: ${errors.slice(0, 3).join('; ')}${errors.length > 3 ? `; and ${errors.length - 3} more` : ''}.${hint}`, 'INVALID_REGISTRY', errors);
  }
  return true;
}
