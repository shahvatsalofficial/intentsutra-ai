// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Structural CycloneDX 1.6 and SPDX 2.3 documents. This does not run the official schema validators.
import fs from 'node:fs';
import {sha256} from '../common.mjs';

const VERSION = JSON.parse(fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')).version;

function purl(dep) {
  const name = encodeURIComponent(dep.name);
  const version = dep.version ? `@${encodeURIComponent(dep.version)}` : '';
  const type = {npm: 'npm', pypi: 'pypi', cargo: 'cargo', go: 'golang', maven: 'maven', nuget: 'nuget', rubygems: 'gem', composer: 'composer', pub: 'pub', hex: 'hex', swift: 'swift'}[dep.ecosystem] ?? 'generic';
  return `pkg:${type}/${name}${version}`;
}

export function toCycloneDx(deps, matches, {timestamp}) {
  const components = deps.filter(d => d.version).map(d => ({type: 'library', name: d.name, version: d.version, purl: purl(d), 'bom-ref': purl(d)}));
  const vulnerabilities = matches.filter(m => m.state === 'affected').map(m => ({
    id: m.advisory,
    ratings: [{severity: m.severity ?? 'unknown', method: 'other'}],
    description: m.summary,
    affects: [{ref: purl({ecosystem: m.ecosystem, name: m.name, version: m.version})}]
  }));
  return {bomFormat: 'CycloneDX', specVersion: '1.6', version: 1, metadata: {timestamp, tools: [{name: 'intentsutra-ai', version: VERSION}]}, components, vulnerabilities};
}

export function toSpdx(deps, {timestamp, namespace}) {
  const packages = deps.filter(d => d.version).map((d, i) => ({
    SPDXID: `SPDXRef-Package-${i + 1}`,
    name: d.name,
    versionInfo: d.version,
    downloadLocation: 'NOASSERTION',
    filesAnalyzed: false,
    externalRefs: [{referenceCategory: 'PACKAGE-MANAGER', referenceType: 'purl', referenceLocator: purl(d)}]
  }));
  return {
    spdxVersion: 'SPDX-2.3',
    dataLicense: 'CC0-1.0',
    SPDXID: 'SPDXRef-DOCUMENT',
    name: 'intentsutra-intel',
    documentNamespace: namespace || `https://intentsutra.local/spdx/${sha256(JSON.stringify(packages))}`,
    creationInfo: {created: timestamp, creators: [`Tool: intentsutra-ai-${VERSION}`]},
    packages
  };
}

export function toVex(matches) {
  return matches.filter(m => m.state === 'no-known-issue').map(m => ({
    id: m.advisories[0] ?? 'none',
    'bom-ref': purl({ecosystem: m.ecosystem, name: m.name, version: m.version}),
    analysis: {state: 'not_affected', justification: 'vulnerable_code_not_present', detail: 'Resolved version is outside the signed bundle range'}
  }));
}
