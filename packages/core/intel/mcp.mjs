// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Read-only MCP over stdio. Tools return quoted bundle text. No model call.
import fs from 'node:fs';
import {ask, explainFinding} from './ask.mjs';
import {matchEol} from './inventory.mjs';
import {loadInstalled} from './bundle.mjs';
import {matchPackage} from './match.mjs';
import {whatChanged} from './scan.mjs';

const VERSION = JSON.parse(fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')).version;
const TOOLS = [
  {name: 'intel_lookup_package', description: 'Look up a package in the local intel bundle. No network.', inputSchema: {type: 'object', properties: {ecosystem: {type: 'string'}, name: {type: 'string'}, version: {type: 'string'}}, required: ['name']}},
  {name: 'intel_lookup_cve', description: 'Look up a CVE id in the local intel bundle. No network.', inputSchema: {type: 'object', properties: {id: {type: 'string'}}, required: ['id']}},
  {name: 'intel_eol', description: 'Look up an end-of-life row in the local intel bundle.', inputSchema: {type: 'object', properties: {product: {type: 'string'}, version: {type: 'string'}}, required: ['product', 'version']}},
  {name: 'requirement_status', description: 'Read one requirement state from the local registry.', inputSchema: {type: 'object', properties: {id: {type: 'string'}}, required: ['id']}},
  {name: 'what_changed', description: 'Compare the last two local intel briefs.', inputSchema: {type: 'object', properties: {}}},
  {name: 'explain_finding', description: 'Quote a shipped rule and its safe form.', inputSchema: {type: 'object', properties: {id: {type: 'string'}}, required: ['id']}}
];

function callTool(params, workspace) {
  const name = params.name;
  const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
  if (name === 'intel_lookup_package') {
    const installed = loadInstalled(workspace);
    if (!installed) return 'No intel bundle. This is not a clean answer.';
    const match = matchPackage({ecosystem: args.ecosystem || 'npm', name: String(args.name ?? ''), version: args.version || null}, installed.bundle);
    return `${match.name} is ${match.state} in this bundle.`;
  }
  if (name === 'intel_lookup_cve') return ask(workspace, String(args.id ?? '')).answer;
  if (name === 'intel_eol') {
    const installed = loadInstalled(workspace);
    if (!installed) return 'No intel bundle. This is not a clean answer.';
    const row = matchEol(String(args.product ?? ''), String(args.version ?? ''), installed.bundle.eol);
    return `${args.product} ${args.version} is ${row.state} in this bundle.`;
  }
  if (name === 'requirement_status') return ask(workspace, String(args.id ?? '')).answer;
  if (name === 'what_changed') return whatChanged(workspace).answer;
  if (name === 'explain_finding') return explainFinding(String(args.id ?? '')).answer;
  return 'Unknown tool. No model was called.';
}

export function reply(line, workspace) {
  let msg;
  try { msg = JSON.parse(line); } catch { return JSON.stringify({jsonrpc: '2.0', id: null, error: {code: -32700, message: 'parse error'}}); }
  const id = Object.hasOwn(msg, 'id') ? msg.id : null;
  const ok = (result) => JSON.stringify({jsonrpc: '2.0', id, result});
  if (msg.method === 'initialize') return ok({protocolVersion: '2024-11-05', capabilities: {tools: {}}, serverInfo: {name: 'intentsutra-intel', version: VERSION}});
  if (msg.method === 'notifications/initialized') return '';
  if (msg.method === 'tools/list') return ok({tools: TOOLS});
  if (msg.method === 'tools/call') return ok({content: [{type: 'text', text: callTool(msg.params ?? {}, workspace)}], isError: false});
  return JSON.stringify({jsonrpc: '2.0', id, error: {code: -32601, message: 'method not found'}});
}
