// said-vs-done — optional `init` command.
//
// Writes a least-privilege GitHub Actions workflow for pull requests. The
// command is opt-in: nothing here runs on install. Inspection of the target
// directory is read-only. `--dry-run` prints the YAML and touches no files.
import fs from 'node:fs';
import path from 'node:path';
import { firstPositional, hasFlag } from './args.mjs';
import { t } from './lang.mjs';

export const WORKFLOW_REL = path.join('.github', 'workflows', 'said-vs-done.yml');

// Exact pins already used by this repository's own workflows.
export const CHECKOUT_SHA = 'd23441a48e516b6c34aea4fa41551a30e30af803';
export const SETUP_NODE_SHA = '249970729cb0ef3589644e2896645e5dc5ba9c38';

const KNOWN_INIT_FLAGS = new Set(['--dry-run', '--force', '--lang', '--help', '-h']);

/** @param {string} p @returns {boolean} */
function isDir(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

/** @param {string} p @returns {boolean} */
function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

/** @param {string} root @returns {string | null} */
function gitDirOf(root) {
  const marker = path.join(root, '.git');
  try {
    const st = fs.statSync(marker);
    if (st.isDirectory()) return marker;
    if (st.isFile()) {
      const body = fs.readFileSync(marker, 'utf8');
      const match = /^gitdir:\s*(.+)$/m.exec(body);
      const captured = match && match[1];
      if (!captured) return null;
      const dir = captured.trim();
      return path.isAbsolute(dir) ? dir : path.resolve(root, dir);
    }
  } catch {
    return null;
  }
  return null;
}

/** @param {string | null} gitDir @returns {string | null} */
function gitCommonDir(gitDir) {
  if (!gitDir) return null;
  const marker = path.join(gitDir, 'commondir');
  if (!isFile(marker)) return gitDir;
  try {
    const rel = fs.readFileSync(marker, 'utf8').trim();
    if (!rel) return gitDir;
    return path.isAbsolute(rel) ? rel : path.resolve(gitDir, rel);
  } catch {
    return gitDir;
  }
}

/** @param {string | null} gitDir @returns {boolean} */
function readGitHubRemote(gitDir) {
  const common = gitCommonDir(gitDir);
  if (!common) return false;
  const configPath = path.join(common, 'config');
  if (!isFile(configPath)) return false;
  try {
    const body = fs.readFileSync(configPath, 'utf8');
    return /github\.com[:/]/i.test(body);
  } catch {
    return false;
  }
}

/** @param {string} root @returns {number} */
function countPullRequestWorkflows(root) {
  const dir = path.join(root, '.github', 'workflows');
  if (!isDir(dir)) return 0;
  let count = 0;
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch {
    return 0;
  }
  for (const name of names) {
    if (!/\.ya?ml$/i.test(name)) continue;
    try {
      const body = fs.readFileSync(path.join(dir, name), 'utf8');
      if (/\bpull_request\b/.test(body)) count++;
    } catch {
      // Unreadable workflow files are skipped; inspection stays read-only.
    }
  }
  return count;
}

/**
 * @param {string} root
 * @returns {{ hasGit: boolean, githubRemote: boolean, hasWorkflowsDir: boolean, pullRequestWorkflows: number, workflowExists: boolean }}
 */
export function inspectTarget(root) {
  const gitDir = gitDirOf(root);
  return {
    hasGit: gitDir !== null,
    githubRemote: readGitHubRemote(gitDir),
    hasWorkflowsDir: isDir(path.join(root, '.github', 'workflows')),
    pullRequestWorkflows: countPullRequestWorkflows(root),
    workflowExists: isFile(path.join(root, WORKFLOW_REL)),
  };
}

/** @returns {string} */
export function renderWorkflow() {
  return [
    'name: said-vs-done',
    'on:',
    '  pull_request:',
    '',
    '# Least privilege: this workflow reads the repository and writes nothing.',
    'permissions: {}',
    '',
    'jobs:',
    '  said-vs-done:',
    '    runs-on: ubuntu-24.04',
    '    permissions:',
    '      contents: read',
    '    steps:',
    '      - uses: actions/checkout@' + CHECKOUT_SHA + ' # v6.1.0',
    '        with:',
    '          persist-credentials: false',
    '      - uses: actions/setup-node@' + SETUP_NODE_SHA + ' # v6.5.0',
    '        with:',
    "          node-version: '22'",
    '          package-manager-cache: false',
    '      - run: npx said-vs-done done . --code .',
    '',
  ].join('\n');
}

/**
 * @param {string[]} argv
 * @returns {string[]}
 */
function unknownInitFlags(argv) {
  /** @type {string[]} */
  const unknown = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === undefined) continue;
    if (a === '--lang') { i++; continue; }
    if (a.startsWith('-') && !KNOWN_INIT_FLAGS.has(a)) unknown.push(a);
  }
  return unknown;
}

/**
 * @param {{ hasGit: boolean, githubRemote: boolean, pullRequestWorkflows: number }} info
 * @returns {void}
 */
function printInspection(info) {
  if (!info.hasGit) console.error(t('initNoGit'));
  else if (!info.githubRemote) console.error(t('initNoGithubRemote'));
  else console.error(t('initGitReady'));
  if (info.pullRequestWorkflows > 0) {
    console.error(t('initExistingPrWorkflows', info.pullRequestWorkflows));
  }
}

/**
 * Run `said-vs-done init`. Returns the process exit code.
 * Inspection never writes. `--dry-run` prints YAML to stdout only.
 */
/**
 * @param {string[]} argv
 * @param {string} [cwd]
 * @returns {number}
 */
export function runInit(argv, cwd = process.cwd()) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(t('initHelp'));
    return 0;
  }

  const unknown = unknownInitFlags(argv);
  if (unknown.length) {
    console.error(t('initUnknownFlag', unknown[0] ?? ''));
    return 2;
  }

  const dryRun = hasFlag(argv, 'dry-run');
  const force = hasFlag(argv, 'force');
  const rootArg = firstPositional(argv);
  const root = path.resolve(cwd, rootArg || '.');

  if (!isDir(root)) {
    console.error(t('inputNoSuchPath', rootArg || root));
    return 2;
  }

  const info = inspectTarget(root);
  const yaml = renderWorkflow();
  const dest = path.join(root, WORKFLOW_REL);

  if (dryRun) {
    printInspection(info);
    process.stdout.write(yaml);
    return 0;
  }

  if (info.workflowExists && !force) {
    console.error(t('initExists', dest));
    console.error(t('initExistsHint'));
    return 2;
  }

  printInspection(info);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, yaml, 'utf8');
  console.log(t(info.workflowExists ? 'initOverwrote' : 'initWrote', dest));
  return 0;
}
