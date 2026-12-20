// said-vs-done — MCP stdio server integration tests.
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const CLI = path.join(ROOT, 'bin', 'said-vs-done.mjs');
const SITE = path.join(HERE, 'fixtures', 'site');
const APP = path.join(HERE, 'fixtures', 'app');
const CONFIG = path.join(HERE, 'fixtures', 'golden.config.json');

function runMcp(args, messages) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI, ...args], {
      cwd: ROOT,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString('utf8'); });
    child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    child.on('error', reject);
    child.on('close', (code) => {
      const lines = stdout.split(/\r?\n/).filter((l) => l.trim().length > 0);
      const responses = lines.map((l) => JSON.parse(l));
      resolve({ code, responses, stderr });
    });
    for (const msg of messages) child.stdin.write(JSON.stringify(msg) + '\n');
    child.stdin.end();
  });
}

console.log('said-vs-done — MCP stdio server tests');

const { code, responses, stderr } = await runMcp(['--mcp'], [
  { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1.0.0' } } },
  { jsonrpc: '2.0', method: 'notifications/initialized' },
  { jsonrpc: '2.0', id: 2, method: 'ping' },
  { jsonrpc: '2.0', id: 3, method: 'tools/list' },
  { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'said_vs_done_say', arguments: { path: SITE, config: CONFIG, format: 'sarif' } } },
  { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'said_vs_done_done', arguments: { path: SITE, code: [SITE, APP], config: CONFIG, format: 'sarif' } } },
]);

assert.equal(code, 0, 'stderr: ' + stderr);
assert.equal(stderr, '');
assert.equal(responses.length, 5);
assert.equal(responses[0].result.serverInfo.name, 'said-vs-done');
assert.deepEqual(responses[1].result, {});
const names = responses[2].result.tools.map((t) => t.name);
assert.ok(names.includes('said_vs_done_say'));
assert.ok(names.includes('said_vs_done_done'));

const saySarif = JSON.parse(responses[3].result.content[0].text);
assert.equal(saySarif.version, '2.1.0');
assert.ok(saySarif.runs[0].results.length > 0);

const doneSarif = JSON.parse(responses[4].result.content[0].text);
assert.equal(doneSarif.version, '2.1.0');
assert.ok(doneSarif.runs[0].results.length > 0);
console.log('  PASS  --mcp initialize, ping, tools/list, tools/call (say & done SARIF)');

const sub = await runMcp(['mcp'], [{ jsonrpc: '2.0', id: 1, method: 'ping' }]);
assert.equal(sub.code, 0);
assert.deepEqual(sub.responses[0].result, {});
console.log('  PASS  mcp subcommand works identically');

{
  const reg = await runMcp(['--mcp'], [
    { jsonrpc: '2.0', method: 'ping' },
    { jsonrpc: '2.0', id: 10 },
    { jsonrpc: '2.0', id: 11, method: 'tools/call', params: { name: 'said_vs_done_say', arguments: { path: SITE, format: 'xml' } } },
    { jsonrpc: '2.0', id: 12, method: 'tools/call', params: { name: 'said_vs_done_done', arguments: { path: SITE, code: ['/nonexistent/code/dir'], format: 'json' } } },
  ]);
  assert.equal(reg.code, 0, 'stderr: ' + reg.stderr);
  assert.equal(reg.responses.length, 3, 'notification without id must not emit response');
  assert.equal(reg.responses[0].id, 10);
  assert.equal(reg.responses[0].error.code, -32600);
  assert.equal(reg.responses[1].id, 11);
  assert.equal(reg.responses[1].result.isError, true);
  assert.equal(reg.responses[2].id, 12);
  assert.equal(reg.responses[2].result.isError, true);
  console.log('  PASS  JSON-RPC 2.0 notifications, missing method (-32600), invalid format, and missing code path');
}
