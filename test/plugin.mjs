// said-vs-done — Claude Code plugin manifest, slash command, and docs contract.
//
// Native install is `/plugin install wojnarowicz-dev/said-vs-done` on Claude
// Code v2.1.337+. The files that make that work are a manifest, a command, and
// the README/CONTRIBUTING lines that tell a reader how to install and verify.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const PLUGIN = path.join(ROOT, '.claude-plugin', 'plugin.json');
const COMMAND = path.join(ROOT, 'commands', 'said-vs-done.md');
const PKG = path.join(ROOT, 'package.json');
const README = path.join(ROOT, 'README.md');
const CONTRIBUTING = path.join(ROOT, 'CONTRIBUTING.md');
const CLI = path.join(ROOT, 'bin', 'said-vs-done.mjs');
const HOOK = path.join(ROOT, 'examples', 'hook');

let failed = 0;
const check = (name, ok, detail) => {
  if (!ok) failed++;
  console.log('  ' + (ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? '  ' + detail : ''));
};

const nonempty = (value) => typeof value === 'string' && value.trim().length > 0;

console.log('said-vs-done — Claude Code plugin contract\n');

const pkg = JSON.parse(fs.readFileSync(PKG, 'utf8'));

check('.claude-plugin/plugin.json exists', fs.existsSync(PLUGIN));

let plugin = null;
if (fs.existsSync(PLUGIN)) {
  const raw = fs.readFileSync(PLUGIN, 'utf8');
  try {
    plugin = JSON.parse(raw);
    check('plugin.json is valid JSON', plugin !== null && typeof plugin === 'object' && !Array.isArray(plugin));
  } catch (err) {
    check('plugin.json is valid JSON', false, String(err && err.message ? err.message : err));
  }
}

if (plugin) {
  check('plugin name is said-vs-done', plugin.name === 'said-vs-done', String(plugin.name));
  check('plugin version matches package.json', plugin.version === pkg.version,
    'plugin ' + plugin.version + ', package ' + pkg.version);
  check('plugin description is non-empty', nonempty(plugin.description), plugin.description);
  check('plugin author.name is Aleksander Wojnarowicz',
    plugin.author && plugin.author.name === 'Aleksander Wojnarowicz',
    plugin.author ? String(plugin.author.name) : 'missing author');
  check('plugin license is MIT', plugin.license === 'MIT', String(plugin.license));
  check('plugin repository is non-empty', nonempty(plugin.repository), String(plugin.repository));
  check('plugin repository points at this GitHub repo',
    nonempty(plugin.repository) && /github\.com\/wojnarowicz-dev\/said-vs-done/.test(plugin.repository),
    String(plugin.repository));
  check('plugin keywords is a non-empty array',
    Array.isArray(plugin.keywords) && plugin.keywords.length > 0
      && plugin.keywords.every(k => nonempty(k)),
    Array.isArray(plugin.keywords) ? plugin.keywords.join(', ') : String(plugin.keywords));
}

check('commands/said-vs-done.md exists', fs.existsSync(COMMAND));
if (fs.existsSync(COMMAND)) {
  const command = fs.readFileSync(COMMAND, 'utf8');
  check('commands/said-vs-done.md is non-empty', command.trim().length > 0, command.trim().length + ' chars');
  check('slash command runs npx said-vs-done', /\bnpx\s+said-vs-done\b/.test(command));
  check('slash command verifies claims against code changes',
    /verif/i.test(command) && /code/i.test(command));
  check('slash command withholds done until unverified claims are resolved',
    /unverified/i.test(command) && /done/i.test(command));
}

check('README.md exists', fs.existsSync(README));
if (fs.existsSync(README)) {
  const readme = fs.readFileSync(README, 'utf8');
  check('README documents Claude Code plugin install',
    readme.includes('/plugin install wojnarowicz-dev/said-vs-done'));
  check('README states Node.js requirement', /Node\.js 18\+/.test(readme));
  check('README states zero runtime dependencies', /zero runtime dependencies/i.test(readme));
  check('README names macOS, Linux, and Windows',
    /macOS/.test(readme) && /Linux/.test(readme) && /Windows/.test(readme));
  check('README has a post-install smoke check',
    /npx said-vs-done --version/.test(readme));
  check('README methodology note names Node.js and a reproduce command',
    /Node\.js/.test(readme) && /npx said-vs-done done examples\/hook --code examples\/hook/.test(readme));
  check('README does not link Polish docs',
    !/README\.pl\.md/.test(readme) && !/docs\/[^)\s]+\.pl\.md/.test(readme));

  const live = spawnSync(process.execPath, [CLI, 'done', 'examples/hook', '--code', 'examples/hook'], {
    cwd: ROOT, encoding: 'utf8', timeout: 30000,
  });
  check('example CLI run exits 1', live.status === 1, 'exit ' + live.status);
  const liveOut = (live.stdout || '') + (live.stderr || '');
  const stable = liveOut.split(/\r?\n/).filter(line =>
    line.startsWith('VERDICTS:')
    || /^\s+(covered|no-witness|elsewhere|inspect)\s/.test(line)
    || line.startsWith('summary:'));
  check('live example produced verdict lines', stable.length >= 4, stable.length + ' lines');
  for (const line of stable) {
    check('README CLI block contains live line', readme.includes(line), line.slice(0, 72));
  }
  check('README CLI block records exit 1', /exit 1/.test(readme));
}

check('CONTRIBUTING.md exists', fs.existsSync(CONTRIBUTING));
if (fs.existsSync(CONTRIBUTING)) {
  const contributing = fs.readFileSync(CONTRIBUTING, 'utf8');
  check('CONTRIBUTING has a Verifying your change block',
    /## Verifying your change/.test(contributing));
  check('CONTRIBUTING names the one-line CI reproduce command',
    /`npm test`/.test(contributing));
}

check('examples/hook fixture exists for the README run', fs.existsSync(HOOK));

console.log('\n  ' + (failed ? failed + ' failed' : 'plugin contract holds'));
if (failed) process.exit(1);
