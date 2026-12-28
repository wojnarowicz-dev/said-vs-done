#!/usr/bin/env node
// said-vs-done — ESM bootstrap.
//
// STATIC IMPORTS HERE ARE ONLY `node:*`. A missing or broken `src/` module
// used to throw during ESM linking, print a Node stack, and exit 1 — the
// findings code. Dynamic import keeps that failure inside this try/catch so
// the process can leave with exit code 2 and one ASCII line on stderr.

/**
 * @returns {boolean}
 */
function debugEnabled() {
  return process.env.DEBUG === '1' || process.argv.includes('--debug');
}

/**
 * @param {unknown} err
 * @returns {string}
 */
function asciiMessage(err) {
  let raw = 'unexpected error';
  if (err instanceof Error && err.message) raw = err.message;
  else if (err !== null && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    raw = err.message;
  } else if (err !== undefined && err !== null) {
    raw = String(err);
  }
  const first = raw.split(/\r?\n/)[0] || 'unexpected error';
  const ascii = first.replace(/[^\x20-\x7E]/g, '?').trim();
  return ascii || 'unexpected error';
}

try {
  await import('../src/cli.mjs');
} catch (err) {
  const code = err !== null && typeof err === 'object' && 'code' in err ? err.code : undefined;
  const missing = code === 'ERR_MODULE_NOT_FOUND' || code === 'MODULE_NOT_FOUND';
  const line = missing
    ? 'said-vs-done: internal error: missing module'
    : 'said-vs-done: internal error: ' + asciiMessage(err);
  console.error(line);
  if (debugEnabled() && err instanceof Error && typeof err.stack === 'string' && err.stack) {
    console.error(String(err.stack).replace(/[^\x09\x0A\x0D\x20-\x7E]/g, '?'));
  }
  process.exitCode = 2;
}
