#!/usr/bin/env node
// said-vs-done — a single entry point for both stages.
//
// Each stage is a module that reads process.argv on import. The dispatcher
// swaps argv and imports the right one — which keeps the stages runnable on
// their own (`node src/say.mjs ...`) as well as through this command.
//
// PATHS BECOME URLS THROUGH pathToFileURL, never by string concatenation. On
// Windows a path is `C:\Users\...`, and `'file://' + p` produces
// `file://C:\Users\...`, which Node rejects with ERR_UNSUPPORTED_ESM_URL_SCHEME
// — the drive letter is read as the scheme. Every hand-rolled version of this
// needs a backslash replacement to work, and that replacement is exactly the
// kind of thing that survives a copy-paste into a shell one backslash lighter.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { t } from '../src/lang.mjs';
import { firstPositional, valueOf } from '../src/args.mjs';
import { errorCode, errorMessage, isRecord } from '../src/types.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '..', 'src');
/** @param {string} f */
const mod = f => pathToFileURL(path.join(SRC, f)).href;

/** @type {Record<string, import('../src/types.mjs').CommandSpec>} */
const COMMANDS = {
  say: {
    module: 'say.mjs',
    arg: '<text-dir>',
    descKey: 'cmdSay',
    // --fail-on-state IS LISTED BECAUSE IT NOW DOES SOMETHING HERE. `say`
    // computed its exit code with its own arithmetic, so the flag was accepted
    // and ignored: the help was honest about a tool that was not. Now the flag
    // works, and a flag that works and is undocumented is the same defect
    // pointing the other way.
    options: '--tier sure|edge  --area deletion  --top 40  --json <file>  --fail-on-state',
  },
  done: {
    module: 'done.mjs',
    arg: '<text-dir> --code <repo> [<repo>...]',
    descKey: 'cmdDone',
    options: '--tier sure|all  --only no-witness  --area deletion  --top 40  --json <file>  --fail-on-state',
  },
  diff: {
    module: null,
    arg: '<previous.json> <current.json>',
    descKey: 'cmdDiff',
    options: '--all (also show unchanged promises)',
  },
  init: {
    module: null,
    arg: '[dir] [--dry-run] [--force]',
    descKey: 'cmdInit',
    options: '--dry-run  --force',
  },
};

const usageMod = await import(new URL('./usage.mjs', import.meta.url).href);
/** @type {(commands: Record<string, import('../src/types.mjs').CommandSpec>, code?: number) => never} */
const help = usageMod.help;
/** @param {number} [code] @returns {never} */
const usage = (code = 0) => help(COMMANDS, code);

const [cmd, ...rawRest] = process.argv.slice(2);
if (!cmd) usage(0);
const quiet = rawRest.includes('--quiet') || rawRest.includes('-q');
const rest = rawRest.filter((a) => a !== '--quiet' && a !== '-q');

if (cmd === '--mcp' || cmd === 'mcp') {
  const { startMcpServer } = await import(mod('mcp.mjs'));
  await new Promise((resolve) => {
    const rl = startMcpServer(process.stdin, process.stdout);
    rl.on('close', resolve);
  });
  process.exit(0);
}
if (cmd === '--help' || cmd === '-h' || cmd === 'help') usage(0);
if (cmd === '--version' || cmd === '-v') {
  const { createRequire } = await import('node:module');
  console.log(createRequire(import.meta.url)('../package.json').version);
  process.exit(0);
}
const spec = COMMANDS[cmd];
if (!spec) {
  console.error(t('unknownCommand', cmd));
  console.error('');
  usage(2);
}
if (cmd === 'init') {
  if (rest.includes('--help') || rest.includes('-h')) usage(0);
  const { runInit } = await import(mod('init.mjs'));
  process.exit(runInit(rest));
}
if (rest.length === 0) {
  console.error(t('inputMissingArg', cmd + ' ' + spec.arg));
  process.exit(2);
}

if (cmd === 'diff') {
  const { readSnapshot, printDiff } = await import(mod('snapshot.mjs'));
  // `--lang` eats the token after it; without this its value joins the file list.
  /** @type {string[]} */
  const files = [];
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (token === undefined) continue;
    if (token === '--lang') { i++; continue; }
    if (token.startsWith('--')) continue;
    files.push(token);
  }
  if (files.length !== 2 || files[0] === undefined || files[1] === undefined) {
    console.error(t('diffNeedsTwo'));
    process.exit(2);
  }
  if (quiet) console.log = () => {};
  const d = printDiff(readSnapshot(files[0]), readSnapshot(files[1]),
    { showUnchanged: rest.includes('--all') });
  process.exit(d.added.length ? 1 : 0);
}

// INPUT VALIDATION — one place, before anything runs. A mistyped path must not
// arrive as a Node stack trace that reads like the tool crashed.
{
  const { requireDirectory } = await import(mod('input.mjs'));
  requireDirectory(firstPositional(rest), spec.arg);
  if (cmd === 'done') {
    const { flagAll } = await import(mod('args.mjs'));
    // EVERY --code PATH IS CHECKED, and a bad one is fatal rather than skipped.
    // A typo in one of several repositories would otherwise drop it from the
    // search in silence, and the result would be the very false alarm this
    // stage exists to avoid: promises reported unkept because the code that
    // keeps them was never read.
    for (const c of flagAll(rest, 'code')) requireDirectory(c, '--code <repo>');
  }
}

const format = String(valueOf(rest, 'format', 'text')).toLowerCase();
const sarifFile = valueOf(rest, 'sarif');
if (format !== 'text' && format !== 'json' && format !== 'sarif' && format !== 'github') {
  console.error(t('unknownFormat', format, 'text, json, sarif, github'));
  process.exit(2);
}

if (format === 'sarif' || format === 'json' || format === 'github' || sarifFile) {
  const { buildSarif } = await import(mod('sarif.mjs'));
  /** @type {string[]} */
  const cleaned = [];
  /** @type {string | null} */
  let userJson = null;
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (token === undefined) continue;
    if (token === '--format' || token === '--sarif') { i++; continue; }
    if (token === '--json') { userJson = rest[i + 1] ?? null; i++; continue; }
    cleaned.push(token);
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-fmt-'));
  // ALWAYS SNAPSHOT INTO A FRESH TEMP FILE. Pointing the stage at the caller's
  // `--json` path mixed three different failures into one missing file: `say`
  // exiting 2 before rewriting a leftover baseline, a write onto a directory,
  // and `done` printing `summaryUnread` after a completed scan. The temp file
  // is empty at the start, so whatever appears there belongs to this run.
  const snapPath = path.join(tmpDir, 'snap.json');
  let baselineUnreadable = null;
  if (userJson) {
    try {
      const previous = path.resolve(userJson);
      if (fs.existsSync(previous) && fs.statSync(previous).isFile()) {
        // COPY ONLY A READABLE BASELINE. The stage names the `--json` path in
        // its warning; a damaged file copied into the temp snapshot would
        // name a directory that is deleted before stderr is forwarded.
        /** @type {unknown} */
        const previousSnap = JSON.parse(fs.readFileSync(previous, 'utf8'));
        if (!isRecord(previousSnap) || previousSnap.version !== 1) {
          throw new Error('snapshot version ' + (isRecord(previousSnap) ? previousSnap.version : undefined));
        }
        fs.copyFileSync(previous, snapPath);
      }
    } catch (readErr) {
      baselineUnreadable = readErr;
    }
  }
  const snapBefore = fs.existsSync(snapPath) ? fs.readFileSync(snapPath) : null;
  let child;
  /** @type {unknown} */
  let snapData = null;
  /** @type {unknown} */
  let snapReadError = null;
  try {
    child = spawnSync(process.execPath, [path.join(SRC, spec.module ?? ''), ...cleaned, '--json', snapPath], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
    if (!child.error && !child.signal) {
      try {
        if (fs.existsSync(snapPath) && fs.statSync(snapPath).isFile()) {
          const snapAfter = fs.readFileSync(snapPath);
          // A copied baseline is not this run's result. `say` can exit 2
          // before rewriting `--json`, and the copied bytes would then look
          // like a finished scan of the empty directory.
          if (!snapBefore || !snapAfter.equals(snapBefore)) {
            /** @type {unknown} */
            const parsedSnap = JSON.parse(snapAfter.toString('utf8'));
            snapData = parsedSnap;
          }
        }
      } catch (readErr) {
        snapReadError = readErr;
      }
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  if (child.error || child.signal) {
    if (child.stderr) process.stderr.write(child.stderr);
    if (child.error) console.error(child.error.message);
    else console.error(t('stageSignalError', child.signal));
    process.exit(2);
  }

  if (snapReadError) {
    if (child.stderr) process.stderr.write(child.stderr);
    console.error(t('snapshotReadError', snapPath, errorMessage(snapReadError)));
    process.exit(2);
  }

  let inventedEmpty = false;
  if (!snapData) {
    if (cmd === 'say' && child.status === 2) {
      // `say` exits 2 before it writes a snapshot when nothing was read.
      // Machine formats still owe the caller a document, and `--sarif` still
      // owes the file a later upload step will look for. The caller's `--json`
      // baseline stays untouched, which is what `say` itself does on this path.
      inventedEmpty = true;
      snapData = {
        detector: cmd,
        root: path.resolve(firstPositional(rest) || process.cwd()),
        findings: [],
      };
    } else {
      if (child.stdout) process.stderr.write(child.stdout);
      process.exit(2);
    }
  }

  // THE TEXT CLI PRINTS THE UNREADABLE-BASELINE WARNING ONLY FROM prepare(),
  // after sources were read and the previous snapshot was actually compared.
  // `say` exits 2 before that, and `done` with no sources writes an unread
  // snapshot whose counts stay empty. Warning on those paths claims the
  // results are new even though nothing was compared.
  const stageCompared = !inventedEmpty && isRecord(snapData) && isRecord(snapData.counts)
    && Object.keys(snapData.counts).length > 0;
  if (baselineUnreadable && userJson && stageCompared) {
    console.error('');
    console.error(t('snapshotUnreadable', path.resolve(userJson),
      errorCode(baselineUnreadable) || errorMessage(baselineUnreadable)));
    console.error(t('snapshotUnreadableHint'));
  }
  // THE TEXT CLI PRINTS SCOPE, CONFIG AND SNAPSHOT WARNINGS ON STDERR.
  // Capturing the stage must not hide them just because stdout is JSON or SARIF.
  if (child.stderr) process.stderr.write(child.stderr);

  let userJsonFailed = false;
  if (userJson && !inventedEmpty) {
    const { writeSnapshot } = await import(mod('snapshot.mjs'));
    if (!isRecord(snapData) || !writeSnapshot(userJson, {
      version: typeof snapData.version === 'number' ? snapData.version : 1,
      detector: typeof snapData.detector === 'string' ? snapData.detector : cmd,
      root: typeof snapData.root === 'string' ? snapData.root : '',
      findings: Array.isArray(snapData.findings) ? snapData.findings : [],
      counts: isRecord(snapData.counts) ? snapData.counts : {},
      args: Array.isArray(snapData.args) ? snapData.args.filter((a) => typeof a === 'string') : [],
      createdAt: typeof snapData.createdAt === 'string' ? snapData.createdAt : undefined,
      summary: isRecord(snapData.summary) ? /** @type {import('../src/types.mjs').Summary} */ (snapData.summary) : undefined,
      tool: typeof snapData.tool === 'string' ? snapData.tool : undefined,
    })) userJsonFailed = true;
  }

  const sarifDoc = (format === 'sarif' || format === 'github' || sarifFile)
    ? buildSarif(isRecord(snapData) ? {
      detector: typeof snapData.detector === 'string' ? snapData.detector : cmd,
      root: typeof snapData.root === 'string' ? snapData.root : undefined,
      findings: Array.isArray(snapData.findings) ? snapData.findings : [],
    } : {}, { baseDir: process.cwd() })
    : null;
  if (sarifFile && sarifDoc) {
    try {
      fs.mkdirSync(path.dirname(path.resolve(sarifFile)), { recursive: true });
      fs.writeFileSync(path.resolve(sarifFile), JSON.stringify(sarifDoc, null, 2) + '\n', 'utf8');
    } catch (writeErr) {
      console.error(t('sarifWriteError', sarifFile, errorMessage(writeErr)));
      process.exit(2);
    }
  }
  let out = '';
  if (format === 'sarif' && sarifDoc) {
    out = JSON.stringify(sarifDoc, null, 2) + '\n';
    if (child.status === 2 && child.stdout) process.stderr.write(child.stdout);
  } else if (format === 'github' && sarifDoc) {
    const { formatGithub } = await import(mod('github.mjs'));
    out = formatGithub(sarifDoc);
    if (child.status === 2 && child.stdout) process.stderr.write(child.stdout);
  } else if (format === 'json') {
    out = JSON.stringify(snapData, null, 2) + '\n';
    if (child.status === 2 && child.stdout) process.stderr.write(child.stdout);
  } else {
    out = child.stdout || '';
    // `--sarif` injects `--json` so the wrapper can build the file. The text
    // report must not then announce a temporary snapshot the caller never asked
    // for, especially after that directory has already been deleted.
    out = out.split(/\r?\n/).filter((line) => !line.includes(snapPath)).join('\n');
    // `--quiet` still writes the SARIF file. The text report on this path is
    // replayed with stdout.write, so muting console.log is not enough.
    if (quiet) out = '';
  }
  const exitCode = userJsonFailed ? 2 : (child.status ?? 0);
  process.stdout.write(out, () => process.exit(exitCode));
  await new Promise(() => {});
}

if (quiet) console.log = () => {};
process.argv = [process.argv[0] ?? 'node', path.join(SRC, spec.module ?? ''), ...rest];
await import(mod(spec.module ?? ''));
