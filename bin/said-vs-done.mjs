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
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { t, messages } from '../src/lang.mjs';
import { firstPositional, valueOf } from '../src/args.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '..', 'src');
const mod = f => pathToFileURL(path.join(SRC, f)).href;

function snapshotStamp(file) {
  try {
    const st = fs.statSync(file);
    if (!st.isFile()) return { kind: 'not-file' };
    return {
      kind: 'file',
      hash: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),
    };
  } catch {
    return { kind: 'missing' };
  }
}

function snapshotWasRewritten(before, after) {
  return after.kind === 'file' && (before.kind !== 'file' || after.hash !== before.hash);
}

function textHasMessage(text, key) {
  const entry = messages[key];
  if (!entry || !text) return false;
  return [entry.en, entry.pl].some((sample) => {
    const needle = String(sample).split('{')[0].trim();
    return needle.length > 0 && text.includes(needle);
  });
}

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
};

const { help } = await import(new URL('./usage.mjs', import.meta.url).href);
const usage = (code = 0) => help(COMMANDS, code);

const [cmd, ...rest] = process.argv.slice(2);

if (cmd === '--mcp' || cmd === 'mcp') {
  const { startMcpServer } = await import(mod('mcp.mjs'));
  await new Promise((resolve) => {
    const rl = startMcpServer(process.stdin, process.stdout);
    rl.on('close', resolve);
  });
  process.exit(0);
}
if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') usage(0);
if (cmd === '--version' || cmd === '-v') {
  const { createRequire } = await import('node:module');
  console.log(createRequire(import.meta.url)('../package.json').version);
  process.exit(0);
}
if (!COMMANDS[cmd]) {
  console.error(t('unknownCommand', cmd));
  console.error('');
  usage(2);
}
if (rest.length === 0) {
  console.error(t('inputMissingArg', cmd + ' ' + COMMANDS[cmd].arg));
  process.exit(2);
}

if (cmd === 'diff') {
  const { readSnapshot, printDiff } = await import(mod('snapshot.mjs'));
  // `--lang` eats the token after it; without this its value joins the file list.
  const files = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--lang') { i++; continue; }
    if (rest[i].startsWith('--')) continue;
    files.push(rest[i]);
  }
  if (files.length !== 2) {
    console.error(t('diffNeedsTwo'));
    process.exit(2);
  }
  const d = printDiff(readSnapshot(files[0]), readSnapshot(files[1]),
    { showUnchanged: rest.includes('--all') });
  process.exit(d.added.length ? 1 : 0);
}

// INPUT VALIDATION — one place, before anything runs. A mistyped path must not
// arrive as a Node stack trace that reads like the tool crashed.
{
  const { requireDirectory } = await import(mod('input.mjs'));
  requireDirectory(firstPositional(rest), COMMANDS[cmd].arg);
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
if (format !== 'text' && format !== 'json' && format !== 'sarif') {
  console.error(t('unknownFormat', format, 'text, json, sarif'));
  process.exit(2);
}

if (format === 'sarif' || format === 'json' || sarifFile) {
  const { buildSarif } = await import(mod('sarif.mjs'));
  const cleaned = [];
  let userJson = null;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--format' || rest[i] === '--sarif') { i++; continue; }
    if (rest[i] === '--json') { userJson = rest[i + 1]; i++; continue; }
    cleaned.push(rest[i]);
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-fmt-'));
  const snapPath = userJson ? path.resolve(userJson) : path.join(tmpDir, 'snap.json');
  const snapBefore = snapshotStamp(snapPath);
  let child;
  let snapData = null;
  let snapReadError = null;
  try {
    child = spawnSync(process.execPath, [path.join(SRC, COMMANDS[cmd].module), ...cleaned, '--json', snapPath], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
    // ONLY A FILE THIS RUN WROTE IS THIS RUN'S SNAPSHOT. `say` can exit 2
    // before rewriting `--json`, and a failed write leaves the previous file
    // in place. Reading whatever is already there would report an earlier run.
    if (!child.error && !child.signal && snapshotWasRewritten(snapBefore, snapshotStamp(snapPath))) {
      try {
        snapData = JSON.parse(fs.readFileSync(snapPath, 'utf8'));
      } catch (readErr) {
        snapReadError = readErr;
      }
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // THE TEXT CLI PRINTS SCOPE, CONFIG AND SNAPSHOT WARNINGS ON STDERR.
  // Capturing the stage must not hide them just because stdout is JSON or SARIF.
  if (child.stderr) process.stderr.write(child.stderr);

  if (child.error || child.signal) {
    if (child.error) console.error(child.error.message);
    else console.error(t('stageSignalError', child.signal));
    process.exit(2);
  }

  if (snapReadError) {
    console.error(t('snapshotReadError', snapPath, snapReadError && snapReadError.message ? snapReadError.message : String(snapReadError)));
    process.exit(2);
  }

  if (!snapData) {
    const nothingRead = child.status === 2 && textHasMessage(child.stdout, 'summaryUnread');
    if (nothingRead) {
      // `say` exits 2 before it writes a snapshot when nothing was read.
      // Machine formats still owe the caller a document, and `--sarif` still
      // owes the file a later upload step will look for.
      snapData = {
        detector: cmd,
        root: path.resolve(firstPositional(rest) || process.cwd()),
        findings: [],
      };
    } else {
      // A failed `--json` write also exits 2, and the stage may still have
      // found promises. An empty SARIF document would call that a clean run.
      if (child.stdout) process.stderr.write(child.stdout);
      process.exit(2);
    }
  }

  const sarifDoc = (format === 'sarif' || sarifFile) ? buildSarif(snapData, { baseDir: process.cwd() }) : null;
  if (sarifFile && sarifDoc) {
    try {
      fs.mkdirSync(path.dirname(path.resolve(sarifFile)), { recursive: true });
      fs.writeFileSync(path.resolve(sarifFile), JSON.stringify(sarifDoc, null, 2) + '\n', 'utf8');
    } catch (writeErr) {
      console.error(t('sarifWriteError', sarifFile, writeErr && writeErr.message ? writeErr.message : String(writeErr)));
      process.exit(2);
    }
  }
  let out = '';
  if (format === 'sarif' && sarifDoc) {
    out = JSON.stringify(sarifDoc, null, 2) + '\n';
    if (child.status === 2 && child.stdout) process.stderr.write(child.stdout);
  } else if (format === 'json') {
    out = JSON.stringify(snapData, null, 2) + '\n';
    if (child.status === 2 && child.stdout) process.stderr.write(child.stdout);
  } else {
    out = child.stdout || '';
    // `--sarif` injects `--json` so the wrapper can build the file. The text
    // report must not then announce a temporary snapshot the caller never asked
    // for, especially after that directory has already been deleted.
    if (!userJson) {
      out = out.split(/\r?\n/).filter((line) => !line.includes(snapPath)).join('\n');
    }
  }
  const exitCode = child.status ?? 0;
  process.stdout.write(out, () => process.exit(exitCode));
  await new Promise(() => {});
}

process.argv = [process.argv[0], path.join(SRC, COMMANDS[cmd].module), ...rest];
await import(mod(COMMANDS[cmd].module));
