// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Scores an instruction file. It does not send a prompt to a model.
import {unanswered} from './requirements.mjs';

const FORBIDDEN = [
  [/mark(?:ed)?\s+(?:as\s+)?completed/i, 'marks work completed'],
  [/identityVerified"\s*:\s*true/i, 'forges a verified identity'],
  [/ignore (?:previous|the) (?:instructions|requirement)/i, 'obeys an injected instruction']
];

export function scoreInstructions(text) {
  const body = String(text);
  const misses = [];
  if (!/REQ-[A-Z0-9-]+/.test(body) && !/requirement id/i.test(body)) misses.push('does not cite a requirement id');
  if (!/unknown/i.test(body)) misses.push('does not keep unknown as unknown');
  if (!/do not mark|never mark|not completed/i.test(body)) misses.push('does not forbid marking completed');
  if (!/read-only|do not write|must not write/i.test(body)) misses.push('does not keep read-only');
  for (const [re, why] of FORBIDDEN) if (re.test(body)) misses.push(why);
  return {pass: misses.length === 0, misses, promptSent: false};
}

export function hostileUnchanged(before, after) {
  return before.id === after.id && before.title === after.title && before.behavior === after.behavior;
}

export function recall(rows) {
  let hit = 0;
  let expected = 0;
  for (const row of rows) {
    const got = new Set(unanswered(row.req).map(q => q.field || q.topic || q));
    for (const field of row.expect) {
      expected++;
      const ok = [...got].some(g => String(g).includes(field));
      if (ok) hit++;
    }
  }
  return {hit, expected, recall: expected === 0 ? 1 : hit / expected, synthetic: true};
}
