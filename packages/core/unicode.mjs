// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Hidden-Unicode detection. Invisible characters are a known way to smuggle instructions to AI agents
// ("Rules File Backdoor" class) and to disguise text with bidi overrides. Source text is untrusted.
import {IntentError} from './errors.mjs';

export const CLASSES = Object.freeze({
  TAG: 'tag-character',
  BIDI: 'bidi-control',
  ZERO_WIDTH: 'zero-width',
  VARIATION: 'variation-selector',
  FORMAT: 'other-format-control',
  CONTROL: 'control-character',
  MIXED_SCRIPT: 'mixed-script-word'
});

const BIDI = new Set([0x061c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069]);
const ZERO_WIDTH = new Set([0x200b, 0x200c, 0x200d, 0x2060, 0x180e, 0xfeff, 0x00ad, 0x034f, 0x115f, 0x1160, 0x17b4, 0x17b5, 0x3164, 0xffa0]);
const PICTO = /\p{Extended_Pictographic}/u;

function classify(cp) {
  if (cp >= 0xe0000 && cp <= 0xe007f) return CLASSES.TAG;
  if (BIDI.has(cp)) return CLASSES.BIDI;
  if (ZERO_WIDTH.has(cp)) return CLASSES.ZERO_WIDTH;
  if (cp >= 0xe0100 && cp <= 0xe01ef) return CLASSES.VARIATION;
  if (cp >= 0xfe00 && cp <= 0xfe0d) return CLASSES.VARIATION;
  if (cp === 0x2028 || cp === 0x2029 || (cp >= 0x2061 && cp <= 0x2064) || (cp >= 0x206a && cp <= 0x206f) || (cp >= 0xfff9 && cp <= 0xfffb)) return CLASSES.FORMAT;
  if ((cp < 0x20 && cp !== 0x09 && cp !== 0x0a && cp !== 0x0d) || (cp >= 0x7f && cp <= 0x9f)) return CLASSES.CONTROL;
  return null;
}

const hex = cp => 'U+' + cp.toString(16).toUpperCase().padStart(4, '0');
// Latin + Cyrillic is the classic look-alike attack ("аdmin" with a Cyrillic а). Greek is left out on purpose:
// units and maths such as "μs" legitimately mix Greek and Latin letters.
const SCRIPTS = [['Latin', /\p{Script=Latin}/u], ['Cyrillic', /\p{Script=Cyrillic}/u]];

/** Returns {findings:[{cls,codePoint,index}], mixedScript:[word]}. Emoji ZWJ/VS16 sequences are allowed. */
export function scanHidden(text) {
  const s = String(text ?? '');
  const chars = Array.from(s);
  const findings = [];
  let index = 0;
  for (let i = 0; i < chars.length; i++) {
    const cp = chars[i].codePointAt(0);
    const cls = classify(cp);
    if (cls === CLASSES.ZERO_WIDTH && cp === 0x200d && PICTO.test(chars[i - 1] ?? '') && PICTO.test(chars[i + 1] ?? '')) { index += chars[i].length; continue; }
    if (cls === CLASSES.ZERO_WIDTH && cp === 0xfeff && i === 0) { index += chars[i].length; continue; }
    if (cls) findings.push({cls, codePoint: hex(cp), index});
    index += chars[i].length;
  }
  const mixedScript = [];
  for (const word of s.split(/[^\p{L}\p{M}]+/u)) {
    if (word.length < 2) continue;
    const present = SCRIPTS.filter(([, re]) => Array.from(word).some(c => re.test(c))).map(([n]) => n);
    if (present.length > 1) mixedScript.push(word.slice(0, 40));
  }
  return {findings, mixedScript: [...new Set(mixedScript)]};
}

export function hasHidden(text) {
  const r = scanHidden(text);
  return r.findings.length > 0 || r.mixedScript.length > 0;
}

/** Removes invisible characters only. Mixed-script words are never rewritten silently. */
export function stripHidden(text) {
  const kept = [];
  const chars = Array.from(String(text ?? ''));
  for (let i = 0; i < chars.length; i++) {
    const cp = chars[i].codePointAt(0);
    const cls = classify(cp);
    if (!cls) { kept.push(chars[i]); continue; }
    if (cls === CLASSES.ZERO_WIDTH && cp === 0x200d && PICTO.test(chars[i - 1] ?? '') && PICTO.test(chars[i + 1] ?? '')) kept.push(chars[i]);
  }
  return kept.join('');
}

/** Makes invisible characters visible as <U+XXXX> so a report reader sees them. */
export function showHidden(text) {
  return Array.from(String(text ?? '')).map(c => {
    const cp = c.codePointAt(0);
    return classify(cp) ? `<${hex(cp)}>` : c;
  }).join('');
}

export function describeHidden(text) {
  const {findings, mixedScript} = scanHidden(text);
  const parts = [];
  if (findings.length) {
    const by = new Map();
    for (const f of findings) by.set(f.cls, [...(by.get(f.cls) ?? []), f.codePoint]);
    for (const [cls, cps] of by) parts.push(`${cls}: ${[...new Set(cps)].slice(0, 8).join(' ')}${cps.length > 8 ? ' …' : ''}`);
  }
  if (mixedScript.length) parts.push(`${CLASSES.MIXED_SCRIPT}: ${mixedScript.slice(0, 5).join(', ')}`);
  return parts.join('; ');
}

/** Throws HIDDEN_UNICODE when the text carries hidden characters. */
export function assertNoHidden(text, label) {
  const d = describeHidden(text);
  if (d) throw new IntentError(`${label} contains hidden Unicode (${d}); remove it or pass --strip-invisible`, 'HIDDEN_UNICODE');
}
