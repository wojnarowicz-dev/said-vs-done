// said-vs-done — MCP stdio server (JSON-RPC 2.0, zero external dependencies).
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { errorMessage, isRecord } from './types.mjs';

const require = createRequire(import.meta.url);
const PKG = require('../package.json');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', 'bin', 'said-vs-done.mjs');
const PROTOCOL_VERSION = '2024-11-05';

export const TOOLS = [
  {
    name: 'said_vs_done_say',
    description: 'Extract user-facing promises (privacy, deletion, retention, security, support) from docs, HTML, or i18n text files.',
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Directory containing user-facing copy / docs.',
        },
        tier: {
          type: 'string',
          enum: ['sure', 'edge'],
          description: 'Optional confidence tier filter.',
        },
        config: {
          type: 'string',
          description: 'Optional path to config JSON.',
        },
        format: {
          type: 'string',
          enum: ['json', 'sarif', 'text'],
          description: 'Output format (default: "json").',
        },
      },
      required: ['path'],
    },
  },
  {
    name: 'said_vs_done_done',
    description: 'Cross-check user-facing promises against one or more code repositories to find unbacked claims (no-witness) or claims needing inspection.',
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Directory containing user-facing copy / docs.',
        },
        code: {
          type: 'array',
          items: { type: 'string' },
          description: 'One or more code repository directories to verify promises against.',
        },
        only: {
          type: 'string',
          description: 'Optional verdict filter (e.g. "no-witness").',
        },
        config: {
          type: 'string',
          description: 'Optional path to config JSON.',
        },
        format: {
          type: 'string',
          enum: ['json', 'sarif', 'text'],
          description: 'Output format (default: "json").',
        },
      },
      required: ['path', 'code'],
    },
  },
];

/**
 * @param {string[]} cliArgs
 * @returns {import('./types.mjs').McpToolResult}
 */
function runCli(cliArgs) {
  const res = spawnSync(process.execPath, [CLI, ...cliArgs], {
    encoding: 'utf8',
    timeout: 120_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.error) {
    return { isError: true, content: [{ type: 'text', text: res.error.message }] };
  }
  if (res.signal) {
    return { isError: true, content: [{ type: 'text', text: 'Command terminated by signal ' + res.signal }] };
  }
  if (res.status === 2 || (res.status !== 0 && res.status !== 1) || (!res.stdout && res.stderr)) {
    return {
      isError: true,
      content: [{ type: 'text', text: (res.stderr || res.stdout || 'Command failed with exit code ' + res.status).trim() }],
    };
  }
  return { content: [{ type: 'text', text: res.stdout || '' }] };
}

/**
 * @param {unknown} name
 * @param {unknown} args
 * @returns {import('./types.mjs').McpToolResult}
 */
function handleToolCall(name, args = {}) {
  const rec = isRecord(args) ? args : {};
  if (name === 'said_vs_done_say') {
    const target = rec.path;
    if (!target || typeof target !== 'string') {
      return { isError: true, content: [{ type: 'text', text: 'Missing required argument: path' }] };
    }
    const resolved = path.resolve(target);
    if (!fs.existsSync(resolved)) {
      return { isError: true, content: [{ type: 'text', text: 'Target path does not exist: ' + resolved }] };
    }
    const format = rec.format || 'json';
    if (format !== 'json' && format !== 'sarif' && format !== 'text') {
      return { isError: true, content: [{ type: 'text', text: 'Invalid format "' + format + '" (supported: json, sarif, text)' }] };
    }
    const cliArgs = ['say', resolved, '--lang', 'en', '--format', format];
    if (rec.tier) cliArgs.push('--tier', String(rec.tier));
    if (rec.config) cliArgs.push('--config', String(rec.config));
    return runCli(cliArgs);
  }

  if (name === 'said_vs_done_done') {
    const target = rec.path;
    const codeDirs = Array.isArray(rec.code) ? rec.code : (typeof rec.code === 'string' ? [rec.code] : []);
    if (!target || typeof target !== 'string') {
      return { isError: true, content: [{ type: 'text', text: 'Missing required argument: path' }] };
    }
    if (codeDirs.length === 0) {
      return { isError: true, content: [{ type: 'text', text: 'Missing required argument: code (array of paths)' }] };
    }
    const resolved = path.resolve(target);
    if (!fs.existsSync(resolved)) {
      return { isError: true, content: [{ type: 'text', text: 'Target path does not exist: ' + resolved }] };
    }
    const format = rec.format || 'json';
    if (format !== 'json' && format !== 'sarif' && format !== 'text') {
      return { isError: true, content: [{ type: 'text', text: 'Invalid format "' + format + '" (supported: json, sarif, text)' }] };
    }
    /** @type {string[]} */
    const resolvedCodes = [];
    for (const c of codeDirs) {
      const rc = path.resolve(String(c));
      if (!fs.existsSync(rc)) {
        return { isError: true, content: [{ type: 'text', text: 'Code path does not exist: ' + rc }] };
      }
      resolvedCodes.push(rc);
    }
    const cliArgs = ['done', resolved, '--code', ...resolvedCodes, '--lang', 'en', '--format', format];
    if (rec.only) cliArgs.push('--only', String(rec.only));
    if (rec.config) cliArgs.push('--config', String(rec.config));
    return runCli(cliArgs);
  }

  return { isError: true, content: [{ type: 'text', text: 'Unknown tool: ' + name }] };
}

/** @param {unknown} msg */
export function handleMessage(msg) {
  if (!isRecord(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string' || !msg.method) {
    return {
      jsonrpc: '2.0',
      id: isRecord(msg) && msg.id !== undefined ? msg.id : null,
      error: { code: -32600, message: 'Invalid Request' },
    };
  }

  const { id, method, params } = msg;
  if (id === undefined) {
    return null;
  }
  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: PKG.name, version: PKG.version },
      },
    };
  }
  if (method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} };
  }
  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
  }
  if (method === 'tools/call') {
    try {
      const rec = isRecord(params) ? params : {};
      const result = handleToolCall(rec.name, rec.arguments || {});
      return { jsonrpc: '2.0', id, result };
    } catch (err) {
      return { jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text: errorMessage(err) }] } };
    }
  }
  if (id === undefined) return null;
  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: 'Method not found: ' + method },
  };
}

/**
 * @param {NodeJS.ReadableStream} [input]
 * @param {NodeJS.WritableStream} [output]
 */
export function startMcpServer(input = process.stdin, output = process.stdout) {
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    /** @type {unknown} */
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      process.stderr.write('[said-vs-done mcp] parse error: ' + errorMessage(err) + '\n');
      output.write(JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' },
      }) + '\n');
      return;
    }
    const resp = handleMessage(parsed);
    if (resp !== null) {
      output.write(JSON.stringify(resp) + '\n');
    }
  });
  rl.on('error', (err) => {
    process.stderr.write('[said-vs-done mcp] stream error: ' + errorMessage(err) + '\n');
  });
  return rl;
}
