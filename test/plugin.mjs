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
const INIT_COMMAND = path.join(ROOT, 'commands', 'said-vs-done-init.md');
const SKILL = path.join(ROOT, 'skills', 'check-promises', 'SKILL.md');
const PKG = path.join(ROOT, 'package.json');
const README = path.join(ROOT, 'README.md');
const CONTRIBUTING = path.join(ROOT, 'CONTRIBUTING.md');
const LICENSE = path.join(ROOT, 'LICENSE');
const GITATTRIBUTES = path.join(ROOT, '.gitattributes');
const CLI = path.join(ROOT, 'bin', 'said-vs-done.mjs');
const HOOK = path.join(ROOT, 'examples', 'hook');
const PRECOMMIT = path.join(ROOT, '.pre-commit-hooks.yaml');
const ACTION = path.join(ROOT, 'action.yml');
const PLUGIN_DESCRIPTION = 'Checks whether anything in your code keeps the promises your project makes.';
const REQUIRED_KEYWORDS = [
  'cli', 'static-analysis', 'code-quality', 'github-action', 'claude-code',
  'developer-tools', 'mit', 'pr-review', 'git-diff', 'verification', 'code-review',
];

let failed = 0;
const check = (name, ok, detail) => {
  if (!ok) failed++;
  console.log('  ' + (ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? '  ' + detail : ''));
};

const nonempty = (value) => typeof value === 'string' && value.trim().length > 0;

const frontMatter = (body) => {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(body);
  return match ? match[1] : '';
};

const yamlField = (body, key) => {
  const block = frontMatter(body);
  const line = block.split(/\r?\n/).find(l => new RegExp('^' + key + ':\\s*').test(l));
  if (!line) return null;
  const value = line.replace(new RegExp('^' + key + ':\\s*'), '').trim();
  if (!value || value === '|' || value === '>' || value.startsWith('[') || value.startsWith('{')) return null;
  return value.replace(/^["']|["']$/g, '');
};

const yamlDescription = (body) => yamlField(body, 'description');

const wordsOutsideCode = (markdown) => {
  const stripped = markdown.replace(/```[\s\S]*?```/g, ' ').replace(/<[^>]+>/g, ' ');
  return (stripped.match(/[A-Za-z0-9][A-Za-z0-9'+.-]*/g) || []).length;
};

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
  check('plugin description matches the directory listing',
    plugin.description === PLUGIN_DESCRIPTION, plugin.description);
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

const pkgKeywords = Array.isArray(pkg.keywords) ? pkg.keywords : [];
const missingKeywords = REQUIRED_KEYWORDS.filter(k => !pkgKeywords.includes(k));
check('package.json keywords include the Marketplace set', missingKeywords.length === 0,
  missingKeywords.length ? 'missing: ' + missingKeywords.join(', ') : pkgKeywords.length + ' keywords');
check('package.json keywords are unique',
  pkgKeywords.length === new Set(pkgKeywords).size, pkgKeywords.join(', '));

check('.pre-commit-hooks.yaml exists', fs.existsSync(PRECOMMIT));
if (fs.existsSync(PRECOMMIT)) {
  const hooks = fs.readFileSync(PRECOMMIT, 'utf8');
  check('pre-commit hook id is said-vs-done', /^- id: said-vs-done\s*$/m.test(hooks));
  check('pre-commit hook runs the Node CLI',
    /language:\s*node/.test(hooks) && /entry:\s*said-vs-done\b/.test(hooks));
  check('pre-commit hook does not pass staged filenames', /pass_filenames:\s*false/.test(hooks));
  check('pre-commit hook runs on deletion-only commits', /always_run:\s*true/.test(hooks));
}

check('action.yml exists', fs.existsSync(ACTION));
if (fs.existsSync(ACTION)) {
  const action = fs.readFileSync(ACTION, 'utf8');
  check('action.yml runtime is composite or node24',
    /using:\s*['"]?(composite|node24)['"]?/.test(action) && !/node20/.test(action));
}

const binEntry = pkg.bin && pkg.bin['said-vs-done'];
check('package.json bin entry is bin/said-vs-done.mjs', binEntry === 'bin/said-vs-done.mjs', String(binEntry));
const bundledCli = 'node "${CLAUDE_PLUGIN_ROOT}/' + binEntry + '"';

check('commands/said-vs-done.md exists', fs.existsSync(COMMAND));
if (fs.existsSync(COMMAND)) {
  const command = fs.readFileSync(COMMAND, 'utf8');
  check('commands/said-vs-done.md is non-empty', command.trim().length > 0, command.trim().length + ' chars');
  check('slash command description is a single YAML string', nonempty(yamlDescription(command)),
    String(yamlDescription(command)));
  check('slash command invokes the bundled local CLI', command.includes(bundledCli), bundledCli);
  check('slash command does not contain npx ', !command.includes('npx '));
  check('slash command uses CLAUDE_PLUGIN_ROOT', command.includes('CLAUDE_PLUGIN_ROOT'));
  check('slash command verifies claims against code changes',
    /verif/i.test(command) && /code/i.test(command));
  check('slash command withholds done until unverified claims are resolved',
    /unverified/i.test(command) && /done/i.test(command));
}

check('commands/said-vs-done-init.md exists', fs.existsSync(INIT_COMMAND));
if (fs.existsSync(INIT_COMMAND)) {
  const initCommand = fs.readFileSync(INIT_COMMAND, 'utf8');
  check('init slash command is non-empty', initCommand.trim().length > 0, initCommand.trim().length + ' chars');
  check('init slash command description is a single YAML string', nonempty(yamlDescription(initCommand)),
    String(yamlDescription(initCommand)));
  const bundledInit = bundledCli + ' init --dry-run';
  check('init slash command invokes the bundled CLI with init --dry-run',
    initCommand.includes(bundledInit), bundledInit);
  check('init slash command does not contain npx', !/\bnpx\b/.test(initCommand));
  check('init slash command uses CLAUDE_PLUGIN_ROOT', initCommand.includes('CLAUDE_PLUGIN_ROOT'));
  check('init slash command writes the workflow only after confirmation',
    /confirm/i.test(initCommand) && initCommand.includes('.github/workflows/said-vs-done.yml'));
}

check('skills/check-promises/SKILL.md exists', fs.existsSync(SKILL));
if (fs.existsSync(SKILL)) {
  const skill = fs.readFileSync(SKILL, 'utf8');
  check('skill description is a single YAML string', nonempty(yamlDescription(skill)),
    String(yamlDescription(skill)));
  check('skill invokes the bundled local CLI', skill.includes(bundledCli), bundledCli);
  check('skill does not contain npx ', !skill.includes('npx '));
  const skillName = yamlField(skill, 'name') || 'said-vs-done';
  check('skill invocation name differs from the slash command',
    skillName !== 'said-vs-done', skillName);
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
  check('README has a zero-config command near the top',
    /^npx said-vs-done done \. --code \.\s*$/m.test(readme.split('## Requirements')[0] || ''));
  check('README has a three-line Action snippet using @v0',
    /```yaml\nsteps:\n  - uses: actions\/checkout@v6\n  - uses: wojnarowicz-dev\/said-vs-done@v0\n```/.test(readme));
  check('README names no SeniorCode AI', !/SeniorCode/i.test(readme));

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
  check('README has at least 40 words outside code blocks', wordsOutsideCode(readme) >= 40,
    wordsOutsideCode(readme) + ' words');
  const examples = [...readme.matchAll(/\bnpx\s+said-vs-done\b/g)];
  check('README has at least 3 working examples', examples.length >= 3, examples.length + ' examples');
}

check('LICENSE is in the repository root', fs.existsSync(LICENSE));
if (fs.existsSync(GITATTRIBUTES)) {
  const attrs = fs.readFileSync(GITATTRIBUTES, 'utf8');
  check('.gitattributes has no export-ignore', !/\bexport-ignore\b/.test(attrs));
  check('.gitattributes has no export-subst', !/\bexport-subst\b/.test(attrs));
  check('.gitattributes has no filter attribute', !/(^|\s)filter(=|\s|$)/m.test(attrs));
} else {
  check('.gitattributes is absent or free of export-ignore and filter', true, 'no .gitattributes');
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
