// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Read lockfiles and manifests. A range in package.json is not a resolved version.
import fs from 'node:fs';
import path from 'node:path';

const SKIP_DIR = new Set(['.git', 'node_modules', '.intentsutra', 'dist', 'coverage', 'documents']);
const NAME = /^(?:Dockerfile|Jenkinsfile|docker-compose[^/]*|compose[^/]*|\.env(?:\.[A-Za-z0-9_-]+)?|id_rsa|id_ed25519|package\.json|package-lock\.json|yarn\.lock|pnpm-lock\.yaml|requirements\.txt|Pipfile\.lock|poetry\.lock|Cargo\.lock|go\.sum|go\.mod|Gemfile\.lock|composer\.lock|pubspec\.lock|mix\.lock|Package\.resolved|packages\.lock\.json|pom\.xml|build\.gradle(?:\.kts)?|[^/]+\.csproj|[^/]+\.(?:pem|p12|key|map|ya?ml|tf|bicep|env|conf|ini|properties|toml|hcl))$/i;

export function walkFiles(root, {maxFiles = 400, maxBytes = 262144} = {}) {
  const rootReal = fs.realpathSync(root);
  const out = [];
  const stack = [rootReal];
  while (stack.length && out.length < maxFiles) {
    const dir = stack.pop();
    let entries = [];
    try { entries = fs.readdirSync(dir, {withFileTypes: true}); } catch { continue; }
    for (const ent of entries) {
      if (out.length >= maxFiles) break;
      if (SKIP_DIR.has(ent.name)) continue;
      const full = path.join(dir, ent.name);
      let st;
      try { st = fs.lstatSync(full); } catch { continue; }
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) { stack.push(full); continue; }
      if (!st.isFile() || st.size > maxBytes || st.size === 0) continue;
      const rel = path.relative(rootReal, full).split(path.sep).join('/');
      if (!NAME.test(ent.name) && !NAME.test(rel)) continue;
      const text = fs.readFileSync(full, 'utf8');
      if (text.includes('\0')) continue;
      out.push({file: rel, text: text.replace(/\r\n/g, '\n')});
    }
  }
  return out;
}

function push(out, row) {
  if (!row.name || /[\r\n]/.test(row.name)) return;
  out.push({ecosystem: row.ecosystem, name: row.name, version: row.version ?? null, requested: row.requested ?? null, file: row.file, installScripts: row.installScripts ?? [], missingLock: false});
}

function jsonOrNull(text) { try { return JSON.parse(text); } catch { return null; } }

function npmLock(json, file, out) {
  const pkgs = json && json.packages && typeof json.packages === 'object' ? json.packages : null;
  if (!pkgs) return;
  for (const [key, meta] of Object.entries(pkgs)) {
    if (!key || !meta || typeof meta.version !== 'string') continue;
    const name = typeof meta.name === 'string' ? meta.name : key.split('node_modules/').pop();
    if (!name || name.includes('node_modules')) continue;
    push(out, {ecosystem: 'npm', name, version: meta.version, requested: meta.version, file});
  }
}

function packageJson(json, file, out) {
  if (!json || typeof json !== 'object') return;
  const scripts = json.scripts && typeof json.scripts === 'object' ? json.scripts : {};
  const installScripts = ['preinstall', 'install', 'postinstall'].filter(k => typeof scripts[k] === 'string');
  for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    const block = json[section];
    if (!block || typeof block !== 'object') continue;
    for (const [name, requested] of Object.entries(block)) push(out, {ecosystem: 'npm', name, version: null, requested: String(requested), file, installScripts});
  }
}

function yarnLock(text, file, out) {
  const re = /^"?(@?[^@\s"]+)@.+\n(?:.*\n)*?\s+version "?([^"\n]+)"?/gm;
  let m;
  while ((m = re.exec(text))) push(out, {ecosystem: 'npm', name: m[1], version: m[2], requested: m[2], file});
}

function pnpmLock(text, file, out) {
  const re = /\/(@?[^@\s]+)@(\d+\.\d+\.\d+[0-9A-Za-z.-]*)/g;
  let m;
  while ((m = re.exec(text))) push(out, {ecosystem: 'npm', name: m[1], version: m[2], requested: m[2], file});
}

function requirements(text, file, out) {
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('-')) continue;
    const m = trimmed.match(/^([A-Za-z0-9_.-]+)==([0-9][0-9A-Za-z.-]*)$/);
    if (m) push(out, {ecosystem: 'pypi', name: m[1], version: m[2], requested: m[2], file});
    else {
      const name = trimmed.match(/^([A-Za-z0-9_.-]+)/);
      if (name) push(out, {ecosystem: 'pypi', name: name[1], version: null, requested: trimmed, file});
    }
  }
}

function pipfile(json, file, out) {
  if (!json) return;
  for (const section of ['default', 'develop']) {
    const block = json[section];
    if (!block || typeof block !== 'object') continue;
    for (const [name, meta] of Object.entries(block)) {
      const version = meta && typeof meta.version === 'string' ? meta.version.replace(/^==/, '') : null;
      push(out, {ecosystem: 'pypi', name, version, requested: version, file});
    }
  }
}

function cargoOrPoetry(text, file, ecosystem, out) {
  const re = /\[\[package\]\][^\[]*?^name\s*=\s*"([^"]+)"[^\[]*?^version\s*=\s*"([^"]+)"/gm;
  let m;
  while ((m = re.exec(text))) push(out, {ecosystem, name: m[1], version: m[2], requested: m[2], file});
}

function goSum(text, file, out) {
  for (const line of text.split('\n')) {
    const m = line.match(/^(\S+)\s+v?(\d+\.\d+\.\d+[0-9A-Za-z.-]*)\s+/);
    if (m && !line.includes('/go.mod')) push(out, {ecosystem: 'go', name: m[1], version: m[2], requested: m[2], file});
  }
}

function gemfile(text, file, out) {
  const re = /^ {4}([A-Za-z0-9_.-]+) \(([0-9][^)\s]*)\)/gm;
  let m;
  while ((m = re.exec(text))) push(out, {ecosystem: 'rubygems', name: m[1], version: m[2], requested: m[2], file});
}

function composer(json, file, out) {
  const rows = json && Array.isArray(json.packages) ? json.packages : [];
  for (const row of rows) if (row && row.name && row.version) push(out, {ecosystem: 'composer', name: String(row.name), version: String(row.version).replace(/^v/, ''), requested: String(row.version), file});
}

function pubspec(text, file, out) {
  const re = /^ {2}([A-Za-z0-9_]+):\n(?:.*\n)*? {4}version:\s*"([^"]+)"/gm;
  let m;
  while ((m = re.exec(text))) push(out, {ecosystem: 'pub', name: m[1], version: m[2], requested: m[2], file});
}

function mixLock(text, file, out) {
  const re = /"([A-Za-z0-9_]+)":\s*\{:hex,\s*:[A-Za-z0-9_]+,\s*"([^"]+)"/g;
  let m;
  while ((m = re.exec(text))) push(out, {ecosystem: 'hex', name: m[1], version: m[2], requested: m[2], file});
}

function packageResolved(json, file, out) {
  const pins = json && Array.isArray(json.pins) ? json.pins : [];
  for (const pin of pins) {
    const version = pin && pin.state && typeof pin.state.version === 'string' ? pin.state.version : null;
    if (pin && pin.identity && version) push(out, {ecosystem: 'swift', name: String(pin.identity), version, requested: version, file});
  }
}

function packagesLock(json, file, out) {
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    const deps = node.dependencies && typeof node.dependencies === 'object' ? node.dependencies : node;
    for (const [name, meta] of Object.entries(deps)) {
      if (!meta || typeof meta !== 'object' || typeof meta.resolved !== 'string') continue;
      push(out, {ecosystem: 'nuget', name, version: meta.resolved, requested: meta.resolved, file});
      if (meta.dependencies) walk({dependencies: meta.dependencies});
    }
  };
  walk(json);
}

function csproj(text, file, out) {
  const re = /Include="([^"]+)"[^>]*Version="([^"]+)"/g;
  let m;
  while ((m = re.exec(text))) push(out, {ecosystem: 'nuget', name: m[1], version: m[2], requested: m[2], file});
}

function pom(text, file, out) {
  const re = /<dependency>([\s\S]{0,800}?)<\/dependency>/g;
  let m;
  while ((m = re.exec(text))) {
    const block = m[1];
    const group = (block.match(/<groupId>([^<]+)<\/groupId>/) || [])[1];
    const artifact = (block.match(/<artifactId>([^<]+)<\/artifactId>/) || [])[1];
    const version = (block.match(/<version>([^<]+)<\/version>/) || [])[1];
    if (group && artifact) push(out, {ecosystem: 'maven', name: `${group}:${artifact}`, version: version && /^\d+\.\d+\.\d+/.test(version) ? version : null, requested: version ?? null, file});
  }
}

function gradle(text, file, out) {
  const re = /(?:implementation|api|compileOnly|runtimeOnly)\s*\(?['"]([^:'"]+):([^:'"]+):([^'"]+)['"]\)?/g;
  let m;
  while ((m = re.exec(text))) push(out, {ecosystem: 'maven', name: `${m[1]}:${m[2]}`, version: /^\d+\.\d+\.\d+/.test(m[3]) ? m[3] : null, requested: m[3], file});
}

export function parseDeps(files) {
  const out = [];
  for (const {file, text} of files) {
    const base = file.split('/').pop();
    if (base === 'package-lock.json') npmLock(jsonOrNull(text), file, out);
    else if (base === 'package.json') packageJson(jsonOrNull(text), file, out);
    else if (base === 'yarn.lock') yarnLock(text, file, out);
    else if (base === 'pnpm-lock.yaml') pnpmLock(text, file, out);
    else if (base === 'requirements.txt') requirements(text, file, out);
    else if (base === 'Pipfile.lock') pipfile(jsonOrNull(text), file, out);
    else if (base === 'Cargo.lock') cargoOrPoetry(text, file, 'cargo', out);
    else if (base === 'poetry.lock') cargoOrPoetry(text, file, 'pypi', out);
    else if (base === 'go.sum') goSum(text, file, out);
    else if (base === 'Gemfile.lock') gemfile(text, file, out);
    else if (base === 'composer.lock') composer(jsonOrNull(text), file, out);
    else if (base === 'pubspec.lock') pubspec(text, file, out);
    else if (base === 'mix.lock') mixLock(text, file, out);
    else if (base === 'Package.resolved') packageResolved(jsonOrNull(text), file, out);
    else if (base === 'packages.lock.json') packagesLock(jsonOrNull(text), file, out);
    else if (base.endsWith('.csproj')) csproj(text, file, out);
    else if (base === 'pom.xml') pom(text, file, out);
    else if (base === 'build.gradle' || base === 'build.gradle.kts') gradle(text, file, out);
  }
  const locked = new Set(out.filter(d => d.version && (d.file.endsWith('package-lock.json') || d.file.endsWith('yarn.lock') || d.file.endsWith('pnpm-lock.yaml'))).map(d => `${path.posix.dirname(d.file)}\0${d.name}`));
  for (const dep of out) {
    if (dep.file.endsWith('package.json') && !locked.has(`${path.posix.dirname(dep.file)}\0${dep.name}`)) dep.missingLock = true;
  }
  const scriptsByDir = new Map();
  for (const dep of out) {
    if (dep.file.endsWith('package.json') && dep.installScripts.length) scriptsByDir.set(path.posix.dirname(dep.file), dep.installScripts);
  }
  const kept = out.filter(d => !(d.file.endsWith('package.json') && !d.missingLock));
  const covered = new Set(kept.filter(d => d.file.endsWith('package.json')).map(d => path.posix.dirname(d.file)));
  for (const [dir, scripts] of scriptsByDir) {
    if (covered.has(dir)) continue;
    kept.push({ecosystem: 'npm', name: 'package.json', version: null, requested: null, file: dir === '.' ? 'package.json' : `${dir}/package.json`, installScripts: scripts, missingLock: false});
  }
  return kept;
}
