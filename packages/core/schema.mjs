// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Small zero-dependency JSON Schema validator (the subset the shipped schemas use) with path messages.
// Supported: type, const, enum, required, properties, additionalProperties, items, minItems, maxItems,
// minLength, maxLength, minimum, maximum, pattern, format (date-time), $ref (#/$defs/...), x-expect (message hint).

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const typeOf = v => v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

function typeOk(want, v) {
  const t = typeOf(v);
  if (want === 'number') return t === 'number' || t === 'integer';
  return want === t;
}

export function validate(schema, value, {maxErrors = 25} = {}) {
  const errors = [];
  const root = schema;
  const resolve = s => {
    let cur = s, guard = 0;
    while (cur && typeof cur.$ref === 'string' && guard++ < 20) {
      if (!cur.$ref.startsWith('#/')) throw new Error(`Unsupported $ref ${cur.$ref}`);
      cur = cur.$ref.slice(2).split('/').reduce((n, k) => n?.[k], root);
    }
    return cur ?? {};
  };
  const add = (path, msg) => { if (errors.length < maxErrors) errors.push(`${path || '$'}: ${msg}`); };
  const walk = (s0, v, path) => {
    if (errors.length >= maxErrors) return;
    const s = resolve(s0);
    const hint = s['x-expect'];
    if (s.const !== undefined && v !== s.const) return add(path, `expected ${JSON.stringify(s.const)}`);
    if (s.enum && !s.enum.includes(v)) return add(path, `expected one of ${s.enum.join('|')}`);
    if (s.type) {
      const types = Array.isArray(s.type) ? s.type : [s.type];
      if (!types.some(t => typeOk(t, v))) return add(path, `expected ${hint ?? types.join(' or ')}, got ${typeOf(v)}`);
    }
    if (typeof v === 'string') {
      if (s.minLength !== undefined && v.length < s.minLength) add(path, `expected at least ${s.minLength} characters`);
      if (s.maxLength !== undefined && v.length > s.maxLength) add(path, `expected at most ${s.maxLength} characters`);
      if (s.pattern && !new RegExp(s.pattern).test(v)) add(path, `expected ${hint ?? 'pattern ' + s.pattern}`);
      if (s.format === 'date-time' && (!ISO.test(v) || Number.isNaN(Date.parse(v)))) add(path, 'expected an ISO 8601 date-time');
    }
    if (typeof v === 'number') {
      if (s.minimum !== undefined && v < s.minimum) add(path, `expected a value >= ${s.minimum}`);
      if (s.maximum !== undefined && v > s.maximum) add(path, `expected a value <= ${s.maximum}`);
    }
    if (Array.isArray(v)) {
      if (s.minItems !== undefined && v.length < s.minItems) add(path, `expected at least ${s.minItems} item(s)`);
      if (s.maxItems !== undefined && v.length > s.maxItems) add(path, `expected at most ${s.maxItems} item(s)`);
      if (s.items) for (let i = 0; i < v.length && errors.length < maxErrors; i++) walk(s.items, v[i], `${path}[${i}]`);
    }
    if (isObj(v)) {
      for (const k of s.required ?? []) if (!(k in v) || v[k] === undefined) add(path ? `${path}.${k}` : k, 'missing required field');
      const props = s.properties ?? {};
      for (const [k, sub] of Object.entries(props)) if (k in v && v[k] !== undefined) walk(sub, v[k], path ? `${path}.${k}` : k);
      for (const k of Object.keys(v)) {
        if (k in props) continue;
        const at = path ? `${path}.${k}` : k;
        if (s.additionalProperties === false) add(at, 'unknown field');
        else if (isObj(s.additionalProperties)) walk(s.additionalProperties, v[k], at);
      }
    }
  };
  walk(schema, value, '');
  return errors;
}
