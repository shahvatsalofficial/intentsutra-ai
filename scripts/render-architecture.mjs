#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// First-party mermaid subset renderer. Offline. Writes SVG next to each .mmd file.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, fail } from './lib/osc-root.mjs';

export function renderMermaid(src, title) {
  const nodes = [...src.matchAll(/([A-Za-z0-9_./-]+)\[([^\]]+)\]/g)].map((m) => m[2]);
  if (!nodes.length) throw new Error('diagram has no nodes');
  const boxes = nodes.map((label, i) => {
    const x = 12 + (i % 3) * 120;
    const y = 24 + Math.floor(i / 3) * 56;
    return `<rect x="${x}" y="${y}" width="108" height="40" rx="8"/><text x="${x + 54}" y="${y + 24}" text-anchor="middle">${label}</text>`;
  }).join('');
  const height = 40 + Math.ceil(nodes.length / 3) * 56;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 ${height}" role="img" aria-label="${title}"><title>${title}</title><desc>${title}</desc>${boxes}</svg>\n`;
}

const self = process.argv[1] && process.argv[1].endsWith('render-architecture.mjs');
if (self) {
  const ROOT = repoRoot();
  const dir = join(ROOT, 'docs/architecture');
  const errors = [];
  if (process.argv.includes('--planted-bad')) {
    try {
      renderMermaid('flowchart LR\n', 'bad');
      errors.push('planted-bad diagram rendered');
    } catch {
      errors.push('planted-bad: diagram does not render');
    }
  }
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.mmd'))) {
    try {
      const svg = renderMermaid(readFileSync(join(dir, name), 'utf8'), name.replace(/\.mmd$/, ''));
      writeFileSync(join(dir, name.replace(/\.mmd$/, '.svg')), svg);
    } catch (err) {
      errors.push(`${name}: ${err.message}`);
    }
  }
  fail(errors, 'architecture diagrams rendered');
}
