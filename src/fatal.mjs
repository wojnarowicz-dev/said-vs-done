// said-vs-done — unexpected internal errors leave through one door.
//
// EXIT 1 MEANS FINDINGS. An uncaught RangeError used to exit 1 with a Node
// stack, which a build reads as "new promises nothing keeps". Internal
// failures are not findings: they set exit code 2, with one ASCII line a
// person can read. The stack is for the person debugging the tool, and only
// when they ask.

import { errorMessage } from './types.mjs';

let installed = false;

/**
 * @param {string[]} [argv]
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {boolean}
 */
export function debugEnabled(argv = process.argv, env = process.env) {
  return env.DEBUG === '1' || argv.includes('--debug');
}

/**
 * @param {string} text
 * @returns {string}
 */
export function asciiOnly(text) {
  return String(text).replace(/[^\x09\x0A\x0D\x20-\x7E]/g, '?');
}

/**
 * @param {unknown} err
 * @param {{ debug?: boolean }} [opts]
 * @returns {string}
 */
export function formatInternalError(err, opts = {}) {
  const debug = opts.debug === true;
  const raw = errorMessage(err);
  const first = raw.split(/\r?\n/)[0];
  const line = (first && first.trim()) ? first.trim() : 'unexpected error';
  let out = 'said-vs-done: internal error: ' + asciiOnly(line);
  if (debug && err instanceof Error && typeof err.stack === 'string' && err.stack) {
    out += '\n' + asciiOnly(err.stack);
  }
  return out;
}

/**
 * @param {unknown} err
 * @returns {void}
 */
export function reportInternalError(err) {
  console.error(formatInternalError(err, { debug: debugEnabled() }));
  process.exitCode = 2;
}

/**
 * Leave with `code` without calling `process.exit(code)`. PowerShell 5.1
 * treats a numeric `process.exit` as a hard kill that can drop stderr.
 * @param {number} code
 * @returns {never}
 */
export function halt(code) {
  process.exitCode = code;
  process.exit();
}

export function installFatalHandlers() {
  if (installed) return;
  installed = true;
  process.on('uncaughtException', (err) => {
    reportInternalError(err);
    process.exit();
  });
  process.on('unhandledRejection', (err) => {
    reportInternalError(err);
    process.exit();
  });
}
