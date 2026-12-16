#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
import crypto from 'node:crypto';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {init, load, ingest, review, revise, approve, link, attest, revoke, supersede, migrate, getRequirement} from '../core/registry.mjs';
import {trace, impact} from '../core/trace.mjs';
import {generate} from '../core/reports.mjs';
import {verifyAudit} from '../core/audit.mjs';
import {writeAuditReports, verifyAuditReport, generateSigningKey, keyId, runAudit, diffAuditReports} from '../core/assurance.mjs';
import {createServer} from '../server/server.mjs';
import {installIde, checkInstall, uninstallIde, HOSTS} from '../core/installer.mjs';
import {canonical, readJson, readFileBounded, workspaceState, writeJsonAtomic, writeTextAtomic} from '../core/common.mjs';
import {IntentError, errorInfo} from '../core/errors.mjs';
import {repair} from '../core/store.mjs';
import {verifyPack} from '../core/pack.mjs';
import {scanWorkspace} from '../core/scan.mjs';
import {readInterop, renderExport, IMPORT_FORMATS, EXPORT_FORMATS} from '../core/interop.mjs';
import {issueTimeStamp, requestTimestamp, verifyTimeStamp} from '../core/rfc3161.mjs';
import {signKeyless, verifyBundle} from '../core/sigstore.mjs';
import {smokeIdePacks} from '../core/ide-smoke.mjs';
import {loadPolicy} from '../core/policy.mjs';
import {PRIVACY_MODES, PATTERN_COUNT} from '../core/secrets.mjs';
import {assertBundleShape, bundleStatus, freshness, verifySignature} from '../core/intel/bundle.mjs';
import {syncIntel} from '../core/intel/sync.mjs';
import {buildBrief, renderScan, sbomFor, scanWorkspace as intelScan, writeInside} from '../core/intel/scan.mjs';
import {writeWatch} from '../core/intel/watch.mjs';
import {ask} from '../core/intel/ask.mjs';
import {reply as mcpReply} from '../core/intel/mcp.mjs';
import {liveValidate, preCommitHook, publishCheck, scanExposure, scanGitHistory, watchOrg} from '../core/intel/exposure.mjs';
import {walkFiles} from '../core/intel/lockfiles.mjs';
import {captureCommand, staleAgainst, verifyGithubRun, withCi} from '../core/capture.mjs';
import {coverageMatrix, gitSubjects, orphans, suggestLinks, walkSource} from '../core/suggest.mjs';
import {gateStatus, loadWorkspaceConfig, presetConfig} from '../core/wpolicy.mjs';
import {ambiguousHits, PACKS, zipStored} from '../core/compliance.mjs';
import {auditSarif, changedFiles, jobSummary, ratchet, toJunit, touchedRequirements} from '../core/ciout.mjs';
import {draftFrom, exportComment, parseCsv} from '../core/tickets.mjs';
import {mergeRequirement, rechainEvents, sqliteAvailable} from '../core/layout.mjs';
import {scoreInstructions} from '../core/agentscore.mjs';
import {asOfBaseline, capabilityDocument, checkUpdate, createBaseline, decryptExport, diffBaselines, encryptExport, expectCheckpoint, exportIntel, gitTagCheckpoint, importIntel, interactiveAllowed, nextCommand, nodeSupport, packBaseline, present, readCheckpoints, redactNote, restoreSnapshot, scanRegistryPii, shareSafe, snapshotRegistry, statusReport, structuralProfiles, tightenStateDir, timeWarnings, undoLast, verifyInstall, verifyIsp, whyNotReady, writeCheckpoint, writeDemo, writeSums} from '../core/trustkit.mjs';

const VERSION = JSON.parse(fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../package.json'), 'utf8')).version;

// ---------- flag tables ----------
const BOOLEAN_FLAGS = new Set(['confirm-human', 'force', 'quiet', 'version', 'help', 'strict', 'json', 'dry-run', 'check', 'write', 'sign', 'sign-keyless', 'against-workspace', 'strip-invisible', 'allow-mixed-script', 'allow-sensitive', 'allow-stale', 'confirm-network', 'write-hook', 'github', 'anonymise', 'offline', 'yes', 'plain', 'capabilities', 'fix', 'interactive', 'git-tag', 'allow-write', 'share-safe', 'exclude-evidence-content', 'since-checkpoint']);
const VALUE_FLAGS = new Set(['workspace', 'file', 'id', 'revision', 'reviewer', 'note', 'kind', 'ref', 'outcome', 'out', 'token', 'port', 'target', 'host', 'report', 'key', 'signature', 'privacy', 'reason', 'approval', 'attestation', 'link', 'fail-on', 'path', 'shell', 'format', 'oidc-token', 'fulcio-url', 'rekor-url', 'certificate-identity', 'timestamp', 'trust-root', 'url', 'question', 'webhook', 'watch-org', 'live-url', 'preset', 'since', 'baseline', 'owner', 'repo', 'run', 'commit', 'name', 'to', 'event', 'field', 'passphrase', 'expect-checkpoint', 'as-of']);
const PRIVACY = ['privacy', 'strip-invisible', 'allow-mixed-script'];
const COMMON = ['workspace', 'json', 'quiet', 'dry-run', 'offline'];
const COMMANDS = {
  help: ['capabilities'], version: ['capabilities'], doctor: ['fix'],
  init: ['interactive'],
  ingest: ['file', ...PRIVACY],
  'import-interop': ['file', 'format', ...PRIVACY],
  'export-interop': ['format', 'out'],
  list: [],
  review: ['id'],
  trace: [],
  impact: ['id', 'since'],
  revise: ['id', 'file', 'revision', ...PRIVACY],
  approve: ['id', 'revision', 'reviewer', 'note', 'confirm-human', 'privacy', 'sign', 'key'],
  link: ['id', 'revision', 'kind', 'ref', 'outcome', 'allow-sensitive', 'privacy'],
  attest: ['id', 'revision', 'reviewer', 'note', 'confirm-human', 'privacy'],
  revoke: ['id', 'reviewer', 'reason', 'approval', 'attestation', 'link', 'confirm-human', 'privacy'],
  unlink: ['id', 'reviewer', 'reason', 'link', 'confirm-human', 'privacy'],
  supersede: ['id', 'revision', 'link', 'ref', 'outcome', 'reviewer', 'reason', 'confirm-human', 'allow-sensitive', 'privacy'],
  report: ['out', 'share-safe'],
  audit: ['out', 'fail-on', 'strict', 'sign', 'key', 'sign-keyless', 'oidc-token', 'fulcio-url', 'rekor-url', 'certificate-identity', 'timestamp', 'anonymise', 'expect-checkpoint', 'since-checkpoint', 'as-of'],
  'report-diff': ['file', 'report'],
  verify: ['report', 'key', 'signature', 'against-workspace', 'timestamp', 'trust-root', 'certificate-identity', 'github', 'owner', 'repo', 'run', 'commit', 'token', 'confirm-network'],
  keygen: ['out'],
  repair: ['confirm-human'],
  migrate: ['write'],
  'scan-secrets': ['path', 'privacy'],
  'verify-pack': ['path'],
  serve: ['token', 'port'],
  ui: ['token', 'port', 'allow-write'],
  'ide-smoke': [],
  'intel-sync': ['url', 'key'],
  'intel-status': [],
  'intel-verify': ['file', 'key'],
  'intel-scan': ['format', 'out', 'allow-stale'],
  'intel-sbom': ['format', 'out'],
  'intel-brief': [],
  'intel-watch': ['target', 'webhook'],
  'intel-ask': ['question'],
  'intel-exposure': ['path', 'watch-org', 'token', 'live-url', 'confirm-network', 'write-hook'],
  'intel-publish-check': ['path'],
  mcp: [],
  'install-ide': ['target', 'host', 'force', 'dry-run', 'check'],
  'uninstall-ide': ['target', 'force', 'dry-run'],
  completion: ['shell'],
  capture: ['file', 'confirm-network', 'token', 'owner', 'repo', 'run', 'commit'],
  suggest: [],
  coverage: [],
  'policy-init': ['preset'],
  'policy-check': [],
  compliance: [],
  'ci-export': ['format', 'out', 'since', 'baseline'],
  'import-tickets': ['file', 'format', 'write'],
  'export-ticket': ['id'],
  'merge-reqs': ['file'],
  rechain: ['file', 'out'],
  'agent-score': ['file'],
  'offline-check': [],
  'verify-install': ['path', 'write'],
  'check-update': ['confirm-network'],
  'intel-export': ['to'],
  'intel-import': ['file', 'key'],
  redact: ['id', 'event', 'field', 'reason', 'yes'],
  checkpoint: ['git-tag'],
  baseline: ['name', 'note'],
  diff: ['file', 'report'],
  pack: ['name', 'out', 'key', 'share-safe', 'exclude-evidence-content'],
  'verify-isp': ['file'],
  undo: ['yes'],
  restore: ['file', 'yes'],
  'encrypt-export': ['out', 'passphrase'],
  'decrypt-export': ['file', 'passphrase'],
  demo: [],
  next: ['plain'],
  why: ['id', 'plain'],
  status: ['plain'],
  profiles: [],
  'pii-scan': []
};
const WRITES = new Set(['init', 'ingest', 'import-interop', 'export-interop', 'revise', 'approve', 'link', 'attest', 'revoke', 'unlink', 'supersede', 'report', 'audit', 'repair', 'intel-sync', 'intel-brief', 'intel-watch', 'capture', 'policy-init', 'import-tickets', 'ci-export', 'rechain', 'redact', 'undo', 'restore', 'baseline', 'pack', 'checkpoint', 'demo', 'encrypt-export', 'intel-export', 'intel-import']);
const SNAPSHOTS = new Set(['ingest', 'import-interop', 'revise', 'approve', 'link', 'attest', 'revoke', 'unlink', 'supersede', 'import-tickets', 'redact']);

const help = `IntentSutra AI v${VERSION} · by Vatsal Shah
Requirement traceability with human gates. No cloud, no API key, no runtime dependencies.
Intel        intel-sync --url https://example/bundle.json --key public.pem
             intel-status | intel-verify --file bundle.json --key public.pem
             intel-scan [--format json|sarif|ics] [--out FILE] [--allow-stale]
             intel-sbom [--format cyclonedx|spdx] [--out FILE]
             intel-brief | intel-watch --target github|gitlab|systemd|windows [--webhook https://...]
             intel-ask --question "CVE-2024-0001"
             intel-exposure [--path DIR] [--write-hook] [--watch-org ORG --token TOKEN --confirm-network]
             intel-publish-check [--path DIR] | mcp

Setup        init                         create .intentsutra/ in the workspace
Requirements ingest --file brief.md|.json|.txt|.feature
Interop      import-interop --file doorstop-dir|file.sdoc|file.oft|file.reqif [--format ${IMPORT_FORMATS.join('|')}]
             export-interop --format ${EXPORT_FORMATS.join('|')} --out matrix.md|export.reqif
             list | review --id REQ-... | revise --id REQ-... --file new.md --revision N
Humans       approve --id REQ-... --revision N --reviewer NAME --note TEXT --confirm-human
             attest  --id REQ-... --revision N --reviewer NAME --note TEXT --confirm-human
Evidence     link --id REQ-... --revision N --kind code|test|test-run|release|ticket|pr --ref FILE_OR_REFERENCE
                  [--outcome passed|failed|unknown|released|blocked]   (test-run outcome is read from the result file)
Corrections  revoke --id REQ-... (--approval N | --attestation N | --link N) --reviewer NAME --reason TEXT --confirm-human
             unlink --id REQ-... --link N --reviewer NAME --reason TEXT --confirm-human
             supersede --id REQ-... --revision N --link N --ref NEW_FILE --reviewer NAME --reason TEXT --confirm-human
Views        trace | impact --id REQ-... | impact --since REF | report [--out reports]
Unique       capture -- COMMAND ARG...     record exit, duration, commit and output hash (not the output text)
             suggest | coverage            dry-run link suggestions and a coverage matrix; suggest never writes a link
             policy-init --preset startup|balanced|regulated | policy-check
             compliance                     informational packs and a stored zip (not a certification)
             ci-export --format junit|sarif|summary [--since REF] [--baseline FILE] [--out FILE]
             import-tickets --file FILE --format csv|clickup|jira|linear|github|notion|openspec|speckit [--write]
             export-ticket --id REQ-...    pointer comment; never marks a ticket done
             merge-reqs --file FILE | rechain --file FILE [--out FILE] | agent-score --file FILE
Audit        audit [--out audit-out] [--fail-on fail|findings|never] [--anonymise] [--sign --key private.pem] [--sign-keyless] [--timestamp local|URL] [--quiet]
             report-diff --file a.json --report b.json
             verify --report audit-report.json [--key public.pem] [--signature file.sig.json] [--timestamp file.tsr] [--trust-root ca.pem] [--against-workspace]
             keygen [--out DIR]           make an Ed25519 signing key pair
Safety       scan-secrets [--path DIR]    list secret-like text in state, reports and linked evidence (values never printed)
             verify-pack [--path ROOT]    check the shipped agent/skill/rule files for hidden characters
Recovery     repair [--confirm-human]     clear a stale lock, finish a half-written change, fix a torn audit tail
             migrate [--write]            bring an older or hand-edited registry to the current schema
Tools        ide-smoke                    install all 9 host packs and probe --version when that binary is on PATH
             install-ide --target PATH --host ${HOSTS.join('|')} [--dry-run|--check|--force]
             uninstall-ide --target PATH [--dry-run] [--force]
             serve [--token TOKEN] [--port 0]   read-only loopback viewer
             doctor [--fix] | completion --shell bash|zsh|fish|powershell | --version | --help | --capabilities
Trust        offline-check | verify-install --path DIR [--write] | check-update [--confirm-network] [--offline]
             checkpoint [--git-tag] | audit --expect-checkpoint HEAD [--since-checkpoint] [--as-of NAME]
             baseline --name NAME [--note TEXT] | diff --file a.json --report b.json | profiles
             pack --name NAME --out file.isp [--key private.pem] [--share-safe] [--exclude-evidence-content]
             verify-isp --file file.isp | redact --id REQ --event N --field note --reason TEXT --yes
             undo --yes | restore --file snapshots/N.json --yes | encrypt-export --out FILE --passphrase TEXT
             demo | next [--plain] | why --id REQ [--plain] | status [--plain] | pii-scan | ui [--token TOKEN] [--allow-write]
             intel-export --to DIR | intel-import --file DIR --key public.pem

Global       --workspace DIR  --json (errors as JSON)  --quiet  --privacy ${PRIVACY_MODES.join('|')}
Input        --strip-invisible removes hidden characters instead of refusing; --allow-mixed-script allows Latin+Cyrillic words
Flags        --name value, --name=value; use --name=--text for a value that starts with "--"; "--" ends flags.
Exit codes   0 ok · 1 error or action refused · 2 gate failed (audit FAIL, secrets found, pack unsafe, intel bundle missing or stale, intel finding)
Error ids    every error prints IS-E### CODE and a next step; see docs/ERRORS.md.
Approvals are local self-attestations; no automatic requirement completion or stakeholder approval.`;

// ---------- flag parser ----------
function distance(a, b) {
  const d = Array.from({length: a.length + 1}, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const suggest = (name, pool) => {
  const best = [...pool].map(p => [p, distance(name, p)]).sort((x, y) => x[1] - y[1])[0];
  const prefix = [...pool].find(p => name.length >= 3 && p.startsWith(name));
  if (prefix) return prefix;
  return best && best[1] <= Math.max(2, Math.floor(name.length / 3)) ? best[0] : null;
};

function parse(cmd, argv) {
  const allowed = new Set([...COMMON, ...(COMMANDS[cmd] ?? []), 'help']);
  const opts = Object.create(null);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') {
      if (cmd === 'capture') { opts.rest = argv.slice(i + 1); break; }
      if (argv.length > i + 1) throw new IntentError(`Unexpected argument ${argv[i + 1]}. This command takes only --flags`, 'INVALID_ARG');
      break;
    }
    if (!a.startsWith('--')) throw new IntentError(`Unexpected argument "${a}". Every value needs a flag in front of it, for example --file ${a}`, 'INVALID_ARG');
    const eq = a.indexOf('=');
    const key = eq === -1 ? a.slice(2) : a.slice(2, eq);
    if (!allowed.has(key)) {
      const guess = suggest(key, allowed);
      const elsewhere = BOOLEAN_FLAGS.has(key) || VALUE_FLAGS.has(key);
      throw new IntentError(`Unknown flag --${key} for ${cmd}${guess ? `. Did you mean --${guess}?` : elsewhere ? '. That flag exists but not for this command' : ''}`, 'UNKNOWN_FLAG', {flag: key, command: cmd, didYouMean: guess, allowed: [...allowed].sort()});
    }
    if (opts[key] !== undefined) throw new IntentError(`--${key} was given twice`, 'INVALID_FLAG_VALUE');
    if (BOOLEAN_FLAGS.has(key)) {
      if (eq === -1) opts[key] = true;
      else if (['true', 'false'].includes(a.slice(eq + 1))) opts[key] = a.slice(eq + 1) === 'true';
      else throw new IntentError(`--${key} is a switch; use --${key}, --${key}=true or --${key}=false`, 'INVALID_FLAG_VALUE');
      continue;
    }
    let value;
    if (eq !== -1) value = a.slice(eq + 1);
    else {
      value = argv[++i];
      const asFlag = typeof value === 'string' && value.startsWith('--') ? value.slice(2).split('=')[0] : null;
      if (value === undefined || (asFlag && (BOOLEAN_FLAGS.has(asFlag) || VALUE_FLAGS.has(asFlag)))) {
        throw new IntentError(`--${key} needs a value${value ? ` but the next item is the flag ${value}. To pass text that starts with "--", write --${key}=${value}` : ''}`, 'INVALID_FLAG_VALUE', {flag: key});
      }
    }
    if (value === '') throw new IntentError(`--${key} cannot be empty`, 'INVALID_FLAG_VALUE', {flag: key});
    opts[key] = value;
  }
  return opts;
}

// ---------- completions ----------
function completion(shell) {
  const cmds = Object.keys(COMMANDS).filter(c => c !== 'help' && c !== 'version');
  const flagsOf = c => [...new Set([...COMMON, ...COMMANDS[c]])].map(f => `--${f}`);
  if (shell === 'bash') return `# intentsutra bash completion\n_intentsutra() {\n  local cur=\${COMP_WORDS[COMP_CWORD]} cmd=\${COMP_WORDS[1]}\n  if [ "$COMP_CWORD" -eq 1 ]; then COMPREPLY=($(compgen -W "${cmds.join(' ')}" -- "$cur")); return; fi\n  case "$cmd" in\n${cmds.map(c => `    ${c}) COMPREPLY=($(compgen -W "${flagsOf(c).join(' ')}" -- "$cur"));;`).join('\n')}\n  esac\n}\ncomplete -F _intentsutra intentsutra\n`;
  if (shell === 'zsh') return `#compdef intentsutra\n_arguments '1: :(${cmds.join(' ')})' '*::flags:->flags'\ncase $state in flags)\n  case $words[1] in\n${cmds.map(c => `    ${c}) _values flags ${flagsOf(c).join(' ')};;`).join('\n')}\n  esac;;\nesac\n`;
  if (shell === 'fish') return cmds.map(c => `complete -c intentsutra -n '__fish_use_subcommand' -a ${c}\n${flagsOf(c).map(f => `complete -c intentsutra -n '__fish_seen_subcommand_from ${c}' -l ${f.slice(2)}`).join('\n')}`).join('\n') + '\n';
  if (shell === 'powershell') return `Register-ArgumentCompleter -Native -CommandName intentsutra -ScriptBlock {\n  param($word, $ast, $pos)\n  $map = @{\n${cmds.map(c => `    '${c}' = @(${flagsOf(c).map(f => `'${f}'`).join(',')})`).join('\n')}\n  }\n  $parts = $ast.ToString().Split(' ')\n  if ($parts.Count -le 2) { $map.Keys | Where-Object { $_ -like "$word*" } } else { $map[$parts[1]] | Where-Object { $_ -like "$word*" } }\n}\n`;
  throw new IntentError('Choose --shell bash, zsh, fish or powershell', 'INVALID_FLAG_VALUE');
}

// ---------- run ----------
function failure(e, json) {
  const known = e instanceof IntentError;
  const info = known ? errorInfo(e.code) : null;
  const code = known ? e.code : (typeof e.code === 'string' && /^E[A-Z]+$/.test(e.code) ? 'FILE_SYSTEM' : 'UNEXPECTED');
  const id = info?.id ?? (code === 'FILE_SYSTEM' ? 'IS-E000' : 'IS-E999');
  const hint = known ? e.hint : null;
  const message = known ? e.message : code === 'FILE_SYSTEM' ? `File system error (${e.code}): ${e.message.split(',')[0]}` : `Unexpected error: ${e.message}`;
  if (json) console.error(JSON.stringify({error: {id, code, message, ...(hint ? {hint} : {}), ...(known && e.details ? {details: e.details} : {})}}));
  else {
    console.error(`${id} ${code}: ${message}`);
    if (hint) console.error(`  next: ${hint}`);
    if (!known && code === 'UNEXPECTED') console.error('  This is a bug. Please report it: https://github.com/shahvatsalofficial/intentsutra-ai/issues');
  }
  process.exitCode = 1;
}

const out = v => console.log(JSON.stringify(v, null, 2));
const readPem = (file, ws) => readFileBounded(path.resolve(ws, file), 64 * 1024);
const reportBytes = report => Buffer.from(canonical(report));
const reportDigest = report => crypto.createHash('sha256').update(reportBytes(report)).digest();

function directoryInsideOrCreate(ws, file) {
  const dest = insideWorkspace(ws, file);
  fs.mkdirSync(dest, {recursive: true});
  const real = fs.realpathSync(dest);
  const root = fs.realpathSync(ws);
  if (real !== root && !real.startsWith(root + path.sep)) throw new IntentError('Path escapes approved workspace', 'PATH_ESCAPE');
  return real;
}
function directoryInside(ws, file) {
  const root = fs.realpathSync(ws);
  const dest = path.resolve(root, file);
  if (!fs.existsSync(dest)) throw new IntentError('Path does not exist', 'INVALID_INPUT');
  const real = fs.realpathSync(dest);
  if (real !== root && !real.startsWith(root + path.sep)) throw new IntentError('Path escapes approved workspace', 'PATH_ESCAPE');
  return real;
}
function readStdin() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    process.stdin.on('data', chunk => chunks.push(chunk));
    process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    process.stdin.on('error', reject);
  });
}
function insideWorkspace(ws, file) {
  const root = path.resolve(ws);
  const dest = path.resolve(root, file);
  if (dest !== root && !dest.startsWith(root + path.sep)) throw new IntentError('Path escapes approved workspace', 'PATH_ESCAPE');
  return dest;
}

function writeStamp(dir, der) {
  const file = path.join(dir, 'audit-report.tsr');
  fs.writeFileSync(file, der);
  return file;
}

async function githubOidcToken() {
  const url = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const bearer = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!url || !bearer) return '';
  const endpoint = url.includes('?') ? `${url}&audience=sigstore` : `${url}?audience=sigstore`;
  const res = await fetch(endpoint, {headers: {Authorization: `bearer ${bearer}`}}); // intentsutra-allow-network: GitHub OIDC token URL only
  if (!res.ok) throw new IntentError(`GitHub OIDC token request returned HTTP ${res.status}`, 'INVALID_INPUT');
  const json = await res.json();
  if (typeof json.value !== 'string' || !json.value) throw new IntentError('GitHub OIDC response had no token', 'INVALID_INPUT');
  return json.value;
}

function publishAudit(ws, opts, report, files, failOn) {
  const chain = verifyAudit(load(ws).s.audit);
  if (!opts.quiet) out({...chain, verdict: report.verdict, summary: report.summary, files, ...(typeof opts['as-of'] === 'string' ? {asOf: asOfBaseline(ws, opts['as-of'])} : {})});
  if ((failOn !== 'never' || opts.strict) && report.verdict === 'FAIL') process.exitCode = 2;
  if (failOn === 'findings' && report.verdict !== 'PASS') process.exitCode = 2;
}

async function main(argv) {
  const first = argv[0];
  const cmd = first && !first.startsWith('-') ? argv.shift()
    : argv.includes('--version') ? 'version'
      : 'help';
  if (!Object.hasOwn(COMMANDS, cmd)) {
    const guess = suggest(cmd, Object.keys(COMMANDS));
    throw new IntentError(`Unknown command "${cmd}"${guess ? `. Did you mean ${guess}?` : ''}. Run intentsutra help`, 'INVALID_COMMAND');
  }
  const opts = parse(cmd, cmd === 'version' ? argv.filter(a => a !== '--version') : argv);
  if (opts.help && cmd !== 'help') { console.log(help); return; }
  const ws = typeof opts.workspace === 'string' ? opts.workspace : process.cwd();
  const req = k => { if (typeof opts[k] !== 'string') throw new IntentError(`Missing --${k}`, 'MISSING_ARG', {flag: k}); return opts[k]; };
  const privacy = opts.privacy ?? 'balanced';
  if (!PRIVACY_MODES.includes(privacy)) throw new IntentError(`--privacy must be one of ${PRIVACY_MODES.join(', ')}`, 'INVALID_FLAG_VALUE');
  const inputOpts = {privacy, stripInvisible: opts['strip-invisible'] === true, allowMixedScript: opts['allow-mixed-script'] === true};
  const human = () => ({reviewer: req('reviewer'), note: req('note'), revision: req('revision'), confirmHuman: opts['confirm-human'] === true, privacy, ...(opts.sign ? {privateKeyPem: readPem(req('key'), ws)} : {})});
  const voidInput = () => {
    const picks = ['approval', 'attestation', 'link'].filter(k => opts[k] !== undefined);
    if (picks.length !== 1) throw new IntentError('Choose exactly one of --approval N, --attestation N, --link N', 'INVALID_VOID');
    return {target: picks[0], n: opts[picks[0]], reviewer: req('reviewer'), reason: req('reason'), confirmHuman: opts['confirm-human'] === true, privacy};
  };
  if ((cmd === 'help' || cmd === 'version') && opts.capabilities === true) {
    out(capabilityDocument(Object.keys(COMMANDS)));
    return;
  }
  const offline = opts.offline === true || process.env.INTENTSUTRA_OFFLINE === '1';
  const networkCmd = cmd === 'intel-sync' || cmd === 'check-update' || (cmd === 'verify' && opts.github === true) || (cmd === 'audit' && typeof opts.timestamp === 'string' && opts.timestamp !== 'local') || (cmd === 'intel-exposure' && (typeof opts['watch-org'] === 'string' || typeof opts['live-url'] === 'string'));
  if (offline && networkCmd) throw new IntentError('Offline mode refuses network commands. Unset INTENTSUTRA_OFFLINE or drop --offline.', 'OFFLINE_REFUSED');
  if (opts['dry-run'] === true && WRITES.has(cmd)) {
    out({dryRun: true, command: cmd, writes: []});
    return;
  }
  if (SNAPSHOTS.has(cmd) && opts['dry-run'] !== true) {
    try { snapshotRegistry(ws); } catch { /* a missing workspace is reported by the command */ }
  }
  const confirmed = () => {
    if (opts.yes === true) return;
    if (process.env.CI === 'true' || !process.stdin.isTTY) throw new IntentError('Pass --yes. No prompt when stdin is not a terminal or when CI=true.', 'NEEDS_CONFIRM');
    throw new IntentError('Pass --yes to confirm.', 'NEEDS_CONFIRM');
  };
  if (WRITES.has(cmd) && !opts.quiet && !opts.json) {
    const resolved = (() => { try { return workspaceState(ws).root; } catch { return null; } })();
    if (resolved) console.error(`workspace: ${resolved}`);
  }

  switch (cmd) {
    case 'help': console.log(help); break;
    case 'version': console.log(VERSION); break;
    case 'init': {
      if (opts.interactive === true) {
        const gate = interactiveAllowed({ci: process.env.CI === 'true', tty: Boolean(process.stdin.isTTY)});
        if (!gate.ok) throw new IntentError(gate.message, 'NEEDS_CONFIRM');
      }
      out(init(ws));
      break;
    }
    case 'ingest': {
      const result = ingest(ws, req('file'), inputOpts);
      const pii = scanRegistryPii(ws);
      if (pii.rows.length && !opts.quiet) console.error(`PII warning: ${pii.rows.map(r => r.id + ' ' + r.kinds.join(',')).join('; ')}. Personal names are not detected. The write was not blocked.`);
      out({...result, changed: result.added.length, piiWarnings: pii.rows.length});
      break;
    }
    case 'import-interop': {
      const fmt = opts.format;
      if (fmt && !IMPORT_FORMATS.includes(fmt)) throw new IntentError(`--format must be one of ${IMPORT_FORMATS.join(', ')}`, 'INVALID_FLAG_VALUE');
      const items = readInterop(ws, req('file'), fmt);
      const rel = '.intentsutra/interop-import.json';
      const dest = path.join(workspaceState(ws).root, rel);
      writeTextAtomic(dest, JSON.stringify(items));
      try { out(ingest(ws, rel, inputOpts)); } finally { fs.rmSync(dest, {force: true}); }
      break;
    }
    case 'export-interop': {
      const fmt = req('format');
      if (!EXPORT_FORMATS.includes(fmt)) throw new IntentError(`--format must be one of ${EXPORT_FORMATS.join(', ')}`, 'INVALID_FLAG_VALUE');
      const state = workspaceState(ws);
      const reqs = load(ws).reg.requirements;
      const rendered = renderExport(reqs, fmt);
      const dest = path.resolve(state.root, req('out'));
      if (dest !== state.root && !dest.startsWith(state.root + path.sep)) throw new IntentError('Path escapes approved workspace', 'PATH_ESCAPE');
      if (rendered && typeof rendered === 'object') {
        if (fs.existsSync(dest) && !fs.statSync(dest).isDirectory()) throw new IntentError('Export path exists and is not a directory', 'EXISTS');
        fs.mkdirSync(dest, {recursive: true});
        for (const name of Object.keys(rendered.files)) {
          if (name !== path.basename(name) || name.startsWith('.')) throw new IntentError('Export file name is not safe', 'PATH_ESCAPE');
          writeTextAtomic(path.join(dest, name), rendered.files[name]);
        }
        out({format: fmt, out: path.relative(state.root, dest).split(path.sep).join('/'), count: reqs.length, files: Object.keys(rendered.files).length});
      } else {
        writeTextAtomic(dest, rendered);
        out({format: fmt, out: path.relative(state.root, dest).split(path.sep).join('/'), count: reqs.length});
      }
      break;
    }
    case 'list': out(load(ws).reg.requirements.map(r => ({id: r.id, revision: r.revision, title: r.title, questions: r.questions.length}))); break;
    case 'review': out(review(ws, req('id'))); break;
    case 'trace': out(trace(ws)); break;
    case 'impact': {
      if (typeof opts.since === 'string') {
        const files = changedFiles(ws, opts.since);
        out({since: opts.since, files, requirements: touchedRequirements(load(ws).reg.requirements, files)});
        break;
      }
      const x = impact(ws, req('id'));
      if (!x) throw new IntentError('Requirement not found', 'NOT_FOUND');
      out(x); break;
    }
    case 'revise': {
      const r = getRequirement(ws, req('id'));
      out(revise(ws, r.id, req('file'), {...inputOpts, expectedRevision: req('revision')})); break;
    }
    case 'approve': out(approve(ws, req('id'), human())); break;
    case 'link': out(link(ws, req('id'), {kind: req('kind'), ref: req('ref'), revision: req('revision'), outcome: opts.outcome, allowSensitive: opts['allow-sensitive'] === true, privacy})); break;
    case 'attest': out(attest(ws, req('id'), human())); break;
    case 'revoke': out(revoke(ws, req('id'), voidInput())); break;
    case 'unlink': out(revoke(ws, req('id'), {target: 'link', n: req('link'), reviewer: req('reviewer'), reason: req('reason'), confirmHuman: opts['confirm-human'] === true, privacy})); break;
    case 'supersede': out(supersede(ws, req('id'), {n: req('link'), ref: req('ref'), revision: req('revision'), outcome: opts.outcome, reviewer: req('reviewer'), reason: req('reason'), confirmHuman: opts['confirm-human'] === true, allowSensitive: opts['allow-sensitive'] === true, privacy})); break;
    case 'report': {
      const outputs = generate(ws, typeof opts.out === 'string' ? opts.out : undefined).outputs;
      if (opts['share-safe'] === true) {
        const safe = shareSafe(readJson(outputs.json));
        outputs.share = outputs.json.replace(/\.json$/, '.share.json');
        writeJsonAtomic(outputs.share, safe);
      }
      out(outputs);
      break;
    }
    case 'report-diff': {
      out(diffAuditReports(readJson(insideWorkspace(ws, req('file'))), readJson(insideWorkspace(ws, req('report')))));
      break;
    }
    case 'audit': {
      if (typeof opts['expect-checkpoint'] === 'string') expectCheckpoint(ws, opts['expect-checkpoint']);
      if (opts['since-checkpoint'] === true) {
        const cps = readCheckpoints(ws);
        if (!cps.length) throw new IntentError('No checkpoint', 'NOT_FOUND');
        expectCheckpoint(ws, cps.at(-1).head);
      }
      if (typeof opts['as-of'] === 'string') asOfBaseline(ws, opts['as-of']);
      const failOn = opts['fail-on'] ?? 'fail';
      if (!['fail', 'findings', 'never'].includes(failOn)) throw new IntentError('--fail-on must be fail, findings or never', 'INVALID_FLAG_VALUE');
      if (opts.sign && opts['sign-keyless']) throw new IntentError('Use either --sign or --sign-keyless', 'INVALID_FLAG_VALUE');
      if (opts.sign && typeof opts.key !== 'string') throw new IntentError('--sign needs --key private.pem. Make one with: intentsutra keygen', 'MISSING_ARG');
      const ts = opts.timestamp;
      if (ts !== undefined && ts !== 'local' && !/^https?:\/\//.test(ts)) throw new IntentError('--timestamp must be local or an http(s) URL', 'INVALID_FLAG_VALUE');
      const signingKeyPem = opts.sign ? readPem(opts.key, ws) : undefined;
      const {report, files} = writeAuditReports(ws, typeof opts.out === 'string' ? opts.out : undefined, {signingKeyPem, anonymise: opts.anonymise === true});
      const dir = path.dirname(files.json);
      const jobs = [];
      if (ts === 'local') {
        const stamped = issueTimeStamp({digest: reportDigest(report)});
        files.timestamp = writeStamp(dir, stamped.der);
        files.timestampCa = path.join(dir, 'audit-report.tsa.pem');
        writeTextAtomic(files.timestampCa, stamped.caPem);
      } else if (typeof ts === 'string') {
        jobs.push(requestTimestamp(ts, reportDigest(report)).then(der => { files.timestamp = writeStamp(dir, der); }));
      }
      if (opts['sign-keyless']) {
        jobs.push((async () => {
          const token = opts['oidc-token'] || process.env.SIGSTORE_ID_TOKEN || await githubOidcToken();
          const bundle = await signKeyless(reportBytes(report), {
            oidcToken: token,
            identity: opts['certificate-identity'],
            fulcioUrl: opts['fulcio-url'],
            rekorUrl: opts['rekor-url'],
            logPublicKeyPem: typeof opts.key === 'string' ? readPem(opts.key, ws) : undefined
          });
          files.bundle = path.join(dir, 'audit-report.bundle.json');
          writeTextAtomic(files.bundle, JSON.stringify(bundle, null, 2) + '\n');
        })());
      }
      if (!jobs.length) { publishAudit(ws, opts, report, files, failOn); break; }
      return Promise.all(jobs).then(() => publishAudit(ws, opts, report, files, failOn));
    }
    case 'verify': {
      if (opts.github === true) {
        return verifyGithubRun({
          owner: req('owner'), repo: req('repo'), runId: req('run'), token: req('token'),
          confirm: opts['confirm-network'] === true, expectedCommit: req('commit'),
          log: m => { if (!opts.quiet) console.error(m); }
        }).then(r => out(r));
      }
      const file = path.resolve(ws, req('report'));
      const report = readJson(file);
      const sigFile = typeof opts.signature === 'string' ? path.resolve(ws, opts.signature) : file.replace(/\.json$/, '.sig.json');
      const signature = fs.existsSync(sigFile) ? readJson(sigFile) : undefined;
      if (signature?.mediaType) {
        const checked = verifyBundle(reportBytes(report), signature, {
          trustRootPem: typeof opts['trust-root'] === 'string' ? readPem(opts['trust-root'], ws) : undefined,
          logPublicKeyPem: typeof opts.key === 'string' ? readPem(opts.key, ws) : undefined,
          identity: opts['certificate-identity']
        });
        const sealIntact = verifyAuditReport(report, {}).sealIntact;
        const body = {sealIntact, keyless: checked};
        if (typeof opts.timestamp === 'string') body.timestamp = verifyTimeStamp(fs.readFileSync(insideWorkspace(ws, opts.timestamp)), reportDigest(report));
        out(body);
        if (!sealIntact || !checked.ok) process.exitCode = 1;
        break;
      }
      const wantsTrust = typeof opts.key === 'string' || opts['against-workspace'] === true;
      const v = verifyAuditReport(report, {signature, publicKey: typeof opts.key === 'string' ? readPem(opts.key, ws) : undefined, workspace: opts['against-workspace'] ? ws : undefined});
      if (typeof opts.timestamp === 'string') {
        const der = fs.readFileSync(insideWorkspace(ws, opts.timestamp));
        v.timestamp = verifyTimeStamp(der, reportDigest(report));
      }
      out(v);
      if (!v.sealIntact || (wantsTrust && !v.trusted)) process.exitCode = 1;
      break;
    }
    case 'keygen': {
      const dir = path.resolve(ws, typeof opts.out === 'string' ? opts.out : '.');
      fs.mkdirSync(dir, {recursive: true});
      const {privatePem, publicPem} = generateSigningKey();
      const priv = path.join(dir, 'intentsutra-signing.key'), pub = path.join(dir, 'intentsutra-signing.pub');
      for (const f of [priv, pub]) if (fs.existsSync(f)) throw new IntentError(`${path.basename(f)} already exists; refusing to overwrite a key`, 'EXISTS');
      fs.writeFileSync(priv, privatePem, {flag: 'wx', mode: 0o600});
      fs.writeFileSync(pub, publicPem, {flag: 'wx', mode: 0o644});
      out({privateKey: priv, publicKey: pub, keyId: keyId(publicPem), warning: 'Keep the private key out of git. Anyone with it can sign reports as you.'});
      break;
    }
    case 'repair': out(repair(ws, {confirmHuman: opts['confirm-human'] === true})); break;
    case 'migrate': out(migrate(ws, {write: opts.write === true})); break;
    case 'scan-secrets': {
      const r = scanWorkspace(ws, {privacy, paths: typeof opts.path === 'string' ? [opts.path] : []});
      out(r);
      if (!r.clean) process.exitCode = 2;
      break;
    }
    case 'verify-pack': {
      const r = verifyPack(typeof opts.path === 'string' ? path.resolve(opts.path) : undefined);
      out(r);
      if (!r.clean) process.exitCode = 2;
      break;
    }
    case 'doctor': {
      const policy = loadPolicy();
      const base = {version: VERSION, node: process.version, minimumNode22: Number(process.versions.node.split('.')[0]) >= 22, offline: true, runtimeDependencies: 0, secretPatterns: PATTERN_COUNT, policySha256: policy.sha256, ideAdapters: HOSTS, hostExecutionVerified: false, serverMode: 'authenticated-loopback-read-only', supportedNode: nodeSupport()};
      if (opts.fix === true) {
        let permissions = {fixed: false, reason: 'not-initialized'};
        try {
          const state = workspaceState(ws);
          if (fs.existsSync(state.registry)) permissions = tightenStateDir(state.dir);
        } catch { permissions = {fixed: false, reason: 'not-initialized'}; }
        out({...base, permissions});
      } else out(base);
      break;
    }
    case 'serve': {
      const token = typeof opts.token === 'string' ? opts.token : process.env.INTENTSUTRA_TOKEN;
      if (!token) throw new IntentError('Set INTENTSUTRA_TOKEN or --token', 'MISSING_TOKEN');
      const port = opts.port ? Number(opts.port) : 0;
      if (!Number.isInteger(port) || port < 0 || port > 65535) throw new IntentError('Invalid port', 'INVALID_PORT');
      const server = createServer({workspace: ws, token, port});
      server.on('listening', () => console.log(`IntentSutra read-only server listening at http://127.0.0.1:${server.address().port}`));
      break;
    }
    case 'ide-smoke': {
      const result = smokeIdePacks();
      out({ok: result.ok, hosts: result.hosts, results: result.results.map(r => ({host: r.host, packOk: r.packOk, files: r.files, binary: r.binary}))});
      if (!result.ok) process.exitCode = 1;
      break;
    }
    case 'install-ide': {
      const target = req('target');
      if (opts.check) out(checkInstall(target));
      else out(installIde(target, req('host'), {force: opts.force === true, dryRun: opts['dry-run'] === true}));
      break;
    }
    case 'uninstall-ide': out(uninstallIde(req('target'), {force: opts.force === true, dryRun: opts['dry-run'] === true})); break;
    case 'completion': process.stdout.write(completion(req('shell'))); break;
    case 'intel-sync': return syncIntel(ws, {url: req('url'), keyPem: readPem(req('key'), ws)}).then(result => { out(result); if (result.stale || result.future) process.exitCode = 2; });
    case 'intel-status': { const st = bundleStatus(ws); out(st); if (!st.installed || st.stale || st.future) process.exitCode = 2; break; }
    case 'intel-verify': {
      const file = path.resolve(ws, req('file'));
      const bundle = readJson(file);
      const sig = readJson(file.replace(/\.json$/, '.sig.json'));
      verifySignature(bundle, sig, readPem(req('key'), ws));
      assertBundleShape(bundle);
      const fresh = freshness(bundle);
      out({ok: true, ...fresh, sources: bundle.sources});
      if (fresh.stale || fresh.future) process.exitCode = 2;
      break;
    }
    case 'intel-scan': {
      const format = opts.format ?? 'json';
      const report = intelScan(ws, {allowStale: opts['allow-stale'] === true});
      const rendered = renderScan(report, format, VERSION);
      if (typeof opts.out === 'string') writeInside(ws, opts.out, typeof rendered === 'string' ? rendered : JSON.stringify(rendered, null, 2) + '\n');
      if (format === 'ics') process.stdout.write(rendered);
      else out(rendered);
      if (report.blocked) process.exitCode = 2;
      break;
    }
    case 'intel-sbom': {
      const body = sbomFor(ws, opts.format ?? 'cyclonedx', new Date().toISOString());
      if (typeof opts.out === 'string') writeInside(ws, opts.out, JSON.stringify(body.sbom, null, 2) + '\n');
      out(body);
      if (body.blocked || body.freshness.stale || body.freshness.future) process.exitCode = 2;
      break;
    }
    case 'intel-brief': { const body = buildBrief(ws); out(body); if (body.blocked) process.exitCode = 2; break; }
    case 'intel-watch': out(writeWatch(ws, req('target'), {webhook: opts.webhook})); break;
    case 'intel-ask': { const body = ask(ws, req('question')); out(body); if (!body.evaluated) process.exitCode = 2; break; }
    case 'intel-exposure': {
      const root = directoryInside(ws, typeof opts.path === 'string' ? opts.path : '.');
      const files = walkFiles(root);
      const findings = scanExposure(files);
      const history = scanGitHistory(root);
      const body = {findings, history: {skipped: history.skipped, count: history.findings.length, kinds: [...new Set(history.findings.map(f => f.kind))]}};
      if (opts['write-hook'] === true) { writeInside(ws, '.intentsutra/intel/pre-commit', preCommitHook()); body.hook = '.intentsutra/intel/pre-commit'; }
      const jobs = [];
      if (typeof opts['watch-org'] === 'string') jobs.push(watchOrg(opts['watch-org'], opts.token, {confirm: opts['confirm-network'] === true}).then(r => { body.org = {url: r.url, alerts: r.alerts.length}; }));
      if (typeof opts['live-url'] === 'string') jobs.push(liveValidate(opts['live-url'], files.map(f => f.text).join('\n'), {confirm: opts['confirm-network'] === true}).then(r => { body.live = {url: r.url, sent: r.sent}; }));
      const finish = () => { out(body); if (findings.length || history.findings.length) process.exitCode = 2; };
      if (jobs.length) return Promise.all(jobs).then(finish);
      finish();
      break;
    }
    case 'intel-publish-check': {
      const root = directoryInside(ws, typeof opts.path === 'string' ? opts.path : '.');
      const findings = publishCheck(walkFiles(root));
      out({clean: findings.length === 0, findings});
      if (findings.length) process.exitCode = 2;
      break;
    }
    case 'mcp': return readStdin().then(text => { for (const line of text.split(/\n/)) { if (!line.trim()) continue; const row = mcpReply(line, ws); if (row) console.log(row); } });
    case 'capture': {
      const rest = opts.rest;
      if (!Array.isArray(rest) || rest.length === 0) throw new IntentError('capture needs a command after --', 'MISSING_ARG');
      let record = captureCommand(ws, {command: rest[0], args: rest.slice(1)});
      if (typeof opts.file === 'string') record = withCi(record, readJson(path.resolve(ws, opts.file)));
      record.staleAgainstHead = staleAgainst(record, record.commit);
      const dir = path.join(ws, '.intentsutra', 'captures');
      fs.mkdirSync(dir, {recursive: true});
      const name = `${record.outputSha256.slice(0, 16)}.json`;
      writeJsonAtomic(path.join(dir, name), record);
      out({file: `.intentsutra/captures/${name}`, level: record.level, exitCode: record.exitCode, commit: record.commit, outputSha256: record.outputSha256, provenance: record.provenance});
      break;
    }
    case 'suggest': {
      let ids = [];
      try { ids = load(ws).reg.requirements.map(r => r.id); } catch { ids = []; }
      const files = walkSource(ws);
      out(suggestLinks(ids, files, gitSubjects(ws)));
      break;
    }
    case 'coverage': {
      const reqs = load(ws).reg.requirements;
      out({matrix: coverageMatrix(reqs), orphans: orphans(walkSource(ws), reqs.flatMap(r => (r.links ?? []).map(l => l.ref)))});
      break;
    }
    case 'policy-init': {
      const cfg = presetConfig(req('preset'));
      writeJsonAtomic(path.join(ws, '.intentsutra', 'config.json'), cfg);
      out({wrote: '.intentsutra/config.json', preset: cfg.preset});
      break;
    }
    case 'policy-check': {
      const cfg = loadWorkspaceConfig(ws);
      if (!cfg) { out({evaluated: false, note: 'No .intentsutra/config.json. Shipped audit rules are unchanged.'}); break; }
      const rows = load(ws).reg.requirements.map(r => gateStatus(r, cfg));
      out({rows});
      if (rows.some(r => r.open)) process.exitCode = 2;
      break;
    }
    case 'compliance': {
      const hits = ambiguousHits(load(ws).reg.requirements);
      const body = JSON.stringify({packs: PACKS, hits}, null, 2);
      const packed = zipStored([{name: 'compliance.json', data: body}]);
      const dest = path.join(ws, '.intentsutra', 'compliance.zip');
      fs.mkdirSync(path.dirname(dest), {recursive: true});
      fs.writeFileSync(dest, packed.zip);
      out({certified: false, packs: PACKS.map(p => p.id), hits: hits.rows.length, sha256: packed.sha256});
      break;
    }
    case 'ci-export': {
      const fmt = opts.format ?? 'summary';
      const report = runAudit(ws);
      let body = jobSummary(report);
      if (fmt === 'junit') body = toJunit(report.checks);
      else if (fmt === 'sarif') body = JSON.stringify(auditSarif(report.checks), null, 2);
      else if (fmt !== 'summary') throw new IntentError('--format must be junit, sarif or summary', 'INVALID_FLAG_VALUE');
      if (typeof opts.out === 'string') writeTextAtomic(path.resolve(ws, opts.out), body.endsWith('\n') ? body : body + '\n');
      else if (!opts.quiet) console.log(body);
      const extra = {};
      if (typeof opts.since === 'string') extra.touched = touchedRequirements(load(ws).reg.requirements, changedFiles(ws, opts.since));
      if (typeof opts.baseline === 'string') {
        const base = readJson(path.resolve(ws, opts.baseline));
        extra.ratchet = ratchet(report.checks.filter(c => c.status === 'fail').map(c => c.id), Array.isArray(base) ? base : (base.ids ?? []));
        if (extra.ratchet.failed) process.exitCode = 2;
      }
      if (Object.keys(extra).length || opts.quiet) out({format: fmt, ...extra});
      break;
    }
    case 'import-tickets': {
      const fmt = req('format');
      const text = readFileBounded(path.resolve(ws, req('file')));
      let parsed;
      if (fmt === 'csv') parsed = parseCsv(text);
      else {
        try { parsed = JSON.parse(text); } catch { throw new IntentError('Ticket file is not valid JSON', 'INVALID_JSON'); }
        if (!Array.isArray(parsed)) throw new IntentError('Ticket file must be a JSON list', 'INVALID_INPUT');
        parsed = parsed.map(item => draftFrom(fmt, item));
      }
      const drafts = parsed;
      if (opts.write !== true) { out({written: false, drafts}); break; }
      const file = path.join(ws, '.intentsutra', 'ticket-drafts.json');
      writeJsonAtomic(file, drafts);
      out({written: true, ...ingest(ws, file)});
      break;
    }
    case 'export-ticket': out({comment: exportComment(getRequirement(ws, req('id'))), ticketStatusWritten: false}); break;
    case 'merge-reqs': {
      const body = readJson(path.resolve(ws, req('file')));
      out(mergeRequirement(body.ours, body.theirs));
      break;
    }
    case 'rechain': {
      const raw = readJson(path.resolve(ws, req('file')));
      if (!Array.isArray(raw)) throw new IntentError('rechain expects a JSON array of events', 'INVALID_INPUT');
      const lines = rechainEvents(raw);
      const text = lines.map(e => JSON.stringify(e)).join('\n') + '\n';
      return sqliteAvailable().then(sqlite => {
        if (typeof opts.out === 'string') writeTextAtomic(path.resolve(ws, opts.out), text);
        out({events: lines.length, lastHash: lines.at(-1)?.hash ?? 'GENESIS', sqlite});
      });
    }
    case 'agent-score': {
      const text = readFileBounded(path.resolve(ws, req('file')));
      out(scoreInstructions(text));
      break;
    }
    case 'offline-check': out({paths: capabilityDocument([]).network, lint: 'node scripts/offline-lint.mjs'}); break;
    case 'verify-install': {
      const dir = directoryInside(ws, typeof opts.path === 'string' ? opts.path : '.');
      if (opts.write === true) writeSums(dir);
      const result = verifyInstall(dir);
      out(result);
      if (!result.ok) process.exitCode = 2;
      break;
    }
    case 'check-update': out(await checkUpdate({confirm: opts['confirm-network'] === true, offline, fetchImpl: globalThis.fetch})); break;
    case 'intel-export': out(exportIntel(ws, directoryInsideOrCreate(ws, req('to')))); break;
    case 'intel-import': out(importIntel(ws, directoryInside(ws, req('file')), readPem(req('key'), ws))); break;
    case 'redact': {
      confirmed();
      if (opts.field !== 'note') throw new IntentError('--field must be note. The audit log line is not rewritten.', 'INVALID_INPUT');
      out(redactNote(ws, {id: req('id'), event: req('event'), reason: req('reason')}));
      break;
    }
    case 'checkpoint': {
      const row = writeCheckpoint(ws);
      let git = null;
      if (opts['git-tag'] === true) {
        const {execFileSync} = await import('node:child_process'); // intentsutra-allow-network: local git tag, only when --git-tag is passed
        git = gitTagCheckpoint(ws, row.head, execFileSync);
      }
      out({...row, code: row.head, git, warnings: timeWarnings(ws), qr: false});
      break;
    }
    case 'baseline': out(createBaseline(ws, req('name'), typeof opts.note === 'string' ? opts.note : '')); break;
    case 'diff': out(diffBaselines(readJson(insideWorkspace(ws, req('file'))), readJson(insideWorkspace(ws, req('report'))))); break;
    case 'pack': {
      const packed = packBaseline(ws, {name: req('name'), shareSafePack: opts['share-safe'] === true, excludeEvidence: opts['exclude-evidence-content'] === true, privatePem: typeof opts.key === 'string' ? readPem(opts.key, ws) : undefined});
      const dest = insideWorkspace(ws, req('out'));
      fs.writeFileSync(dest, packed.zip);
      out({file: dest, sha256: packed.sha256, certified: false});
      break;
    }
    case 'verify-isp': {
      const result = verifyIsp(insideWorkspace(ws, req('file')));
      out(result);
      if (!result.ok) process.exitCode = 2;
      break;
    }
    case 'undo': confirmed(); out(undoLast(ws)); break;
    case 'restore': confirmed(); out(restoreSnapshot(ws, req('file'))); break;
    case 'encrypt-export': out(encryptExport(ws, {passphrase: req('passphrase'), out: insideWorkspace(ws, req('out'))})); break;
    case 'decrypt-export': out({text: decryptExport(insideWorkspace(ws, req('file')), req('passphrase'))}); break;
    case 'demo': out(writeDemo(ws)); break;
    case 'next': out(present(nextCommand(ws), {plain: opts.plain === true, noColor: process.env.NO_COLOR !== undefined})); break;
    case 'why': out(present(whyNotReady(ws, req('id')), {plain: opts.plain === true, noColor: process.env.NO_COLOR !== undefined})); break;
    case 'status': out(present(statusReport(ws), {plain: opts.plain === true, noColor: process.env.NO_COLOR !== undefined})); break;
    case 'profiles': out(structuralProfiles({verdict: 'see-audit', requirements: []})); break;
    case 'pii-scan': out(scanRegistryPii(ws)); break;
    case 'ui': {
      const token = typeof opts.token === 'string' ? opts.token : process.env.INTENTSUTRA_TOKEN;
      if (!token) throw new IntentError('Set INTENTSUTRA_TOKEN or --token', 'MISSING_TOKEN');
      const port = opts.port ? Number(opts.port) : 0;
      if (!Number.isInteger(port) || port < 0 || port > 65535) throw new IntentError('Invalid port', 'INVALID_PORT');
      const server = createServer({workspace: ws, token, port, allowWrite: opts['allow-write'] === true});
      server.on('listening', () => console.log(`IntentSutra ui at http://127.0.0.1:${server.address().port}/ui`));
      break;
    }
    /* node:coverage ignore next */
    default: throw new IntentError('Unknown command', 'INVALID_COMMAND');
  }
}

const launched = nodeSupport();
if (!launched.ok) {
  console.error(launched.message);
  process.exit(1);
}
const argv = process.argv.slice(2);
try {
  const result = main(argv);
  if (result && typeof result.then === 'function') result.catch(e => failure(e, argv.includes('--json')));
} catch (e) { failure(e, argv.includes('--json')); }
