// said-vs-done — CLI, GitHub annotation, quiet, packaging, and Action summary tests.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildSarif } from '../src/sarif.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const CLI = path.join(ROOT, 'bin', 'said-vs-done.mjs');
const SITE = path.join(HERE, 'fixtures', 'site');
const APP = path.join(HERE, 'fixtures', 'app');
const CONFIG = path.join(HERE, 'fixtures', 'golden.config.json');
const HOOK = path.join(ROOT, 'examples', 'hook');

let failed = 0;
const check = (name, ok, detail) => {
  if (!ok) failed++;
  console.log('  ' + (ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? '  ' + detail : ''));
};

console.log('said-vs-done — CLI, annotations, quiet, packaging\n');

function runCli(args, opts = {}) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
    ...opts,
  });
}

// ---------------------------------------------------------------- SARIF rule metadata
{
  const doc = buildSarif({
    detector: 'done',
    root: ROOT,
    findings: [
      { id: 'f1', rule: 'no-witness', file: 'privacy.html', line: 12, label: 'Data deleted after 30 days' },
      { id: 'f2', rule: 'inspect', file: 'terms.html', line: 24, label: 'Encrypted at rest' },
      { id: 'f3', rule: 'elsewhere', file: 'faq.html', line: 8, label: 'Stored in the EU' },
      { id: 'f4', rule: 'covered', file: 'ok.html', line: 3, label: 'No third-party trackers' },
    ],
  }, { version: '0.3.0', baseDir: ROOT, includeCovered: true });

  const rules = doc.runs[0].tool.driver.rules;
  check('SARIF emits one rule definition per used verdict', rules.length === 4, String(rules.length));

  for (const rule of rules) {
    const props = rule.properties || {};
    check(rule.id + ' has helpUri', typeof rule.helpUri === 'string' && rule.helpUri.startsWith('https://'), rule.helpUri);
    check(rule.id + ' has help.text', !!(rule.help && typeof rule.help.text === 'string' && rule.help.text.length > 0));
    check(rule.id + ' has help.markdown', !!(rule.help && typeof rule.help.markdown === 'string' && rule.help.markdown.length > 0));
    check(rule.id + ' has security-severity', typeof props['security-severity'] === 'string' && /^\d+(\.\d+)?$/.test(props['security-severity']),
      props['security-severity']);
    check(rule.id + ' has tags', Array.isArray(props.tags) && props.tags.length > 0, JSON.stringify(props.tags));
    check(rule.id + ' has precision high', props.precision === 'high', props.precision);
  }

  const byId = Object.fromEntries(rules.map((r) => [r.id, r]));
  const noWitnessScore = Number(byId['said-vs-done/no-witness'] && byId['said-vs-done/no-witness'].properties
    && byId['said-vs-done/no-witness'].properties['security-severity']);
  const inspectScore = Number(byId['said-vs-done/inspect'] && byId['said-vs-done/inspect'].properties
    && byId['said-vs-done/inspect'].properties['security-severity']);
  check('no-witness security-severity is high', noWitnessScore >= 7, String(noWitnessScore));
  check('inspect security-severity is medium', inspectScore >= 4 && inspectScore < 7, String(inspectScore));
}

// ---------------------------------------------------------------- GitHub annotation escaping
{
  let github;
  try {
    github = await import('../src/github.mjs');
  } catch (err) {
    check('src/github.mjs exists', false, err && err.message ? err.message : String(err));
  }

  if (github) {
    check('src/github.mjs exists', true);
    assert.equal(typeof github.escapeData, 'function');
    assert.equal(typeof github.escapeProperty, 'function');
    assert.equal(typeof github.formatGithub, 'function');
    assert.equal(typeof github.formatStdoutSummary, 'function');
    assert.equal(typeof github.formatStepSummary, 'function');

    check('escapeData encodes percent', github.escapeData('100%') === '100%25');
    check('escapeData encodes CR', github.escapeData('a\rb') === 'a%0Db');
    check('escapeData encodes LF', github.escapeData('a\nb') === 'a%0Ab');
    check('escapeProperty encodes colon', github.escapeProperty('a:b') === 'a%3Ab');
    check('escapeProperty encodes comma', github.escapeProperty('a,b') === 'a%2Cb');
    check('escapeProperty encodes percent first', github.escapeProperty('100%,x') === '100%25%2Cx');

    const doc = buildSarif({
      detector: 'done',
      root: ROOT,
      findings: [
        { id: 'f1', rule: 'no-witness', file: 'docs/a,b:c.html', line: 4, label: 'Keep 100%\nof files' },
        { id: 'f2', rule: 'inspect', file: 'privacy.html', line: 9, label: 'We never sell data' },
      ],
    }, { version: '0.3.0', baseDir: ROOT });

    const lines = github.formatGithub(doc).trim().split(/\n/);
    check('github format emits one command per result', lines.length === 2, String(lines.length));
    check('error annotation uses ::error', /^::error /.test(lines[0]), lines[0]);
    check('warning annotation uses ::warning', /^::warning /.test(lines[1]), lines[1]);
    check('annotation message starts with [ruleId]', /::\[said-vs-done\/no-witness\] /.test(lines[0]), lines[0]);
    check('annotation file property escapes comma and colon',
      /file=docs\/a%2Cb%3Ac\.html/.test(lines[0]), lines[0]);
    check('annotation message escapes percent and newline',
      /Keep 100%25%0Aof files/.test(lines[0]), lines[0]);
    check('annotation includes line', /line=4/.test(lines[0]), lines[0]);

    const empty = github.formatStdoutSummary({ runs: [{ results: [] }] });
    check('stdout summary reports a clean pass', /0 finding/i.test(empty) && /pass/i.test(empty), empty);

    const summary = github.formatStdoutSummary(doc);
    check('stdout summary names the finding count', /2 finding/i.test(summary), summary);
    check('stdout summary is not raw SARIF JSON', !summary.trim().startsWith('{'), summary.slice(0, 40));

    const mdPass = github.formatStepSummary({ runs: [{ results: [] }] });
    check('step summary reports a clean pass', /no findings|0 findings|pass/i.test(mdPass), mdPass);
    check('clean step summary is Markdown', mdPass.includes('said-vs-done'));

    const md = github.formatStepSummary(doc);
    check('step summary table has Rule column', /\|\s*Rule\s*\|/.test(md), md.split('\n')[0]);
    check('step summary table has Severity column', /\|\s*Severity\s*\|/.test(md));
    check('step summary table has Location column', /\|\s*Location\s*\|/.test(md));
    check('step summary table has Message column', /\|\s*Message\s*\|/.test(md));
    check('step summary table lists the rule id', md.includes('said-vs-done/no-witness'));
  }
}

// ---------------------------------------------------------------- CLI --format github
{
  const bad = runCli(['say', SITE, '--format', 'bogus']);
  check('unknown format lists github among supported values', /github/.test(bad.stderr), bad.stderr.trim());

  const r = runCli(['done', HOOK, '--code', HOOK, '--lang', 'en', '--format', 'github']);
  check('--format github exits 1 on the hook example', r.status === 1, 'exit ' + r.status);
  check('--format github does not print SARIF JSON', !r.stdout.trim().startsWith('{'), r.stdout.slice(0, 60));
  check('--format github emits a workflow command', /^::(error|warning|notice) /m.test(r.stdout), r.stdout.trim().split('\n')[0]);
  check('--format github names the no-witness rule', r.stdout.includes('[said-vs-done/no-witness]'), r.stdout.trim());
  check('--format github includes a file property', /file=/.test(r.stdout), r.stdout.trim());
  check('--format github includes a line property', /line=/.test(r.stdout), r.stdout.trim());

  const helpOut = runCli(['--help']);
  check('--help documents --format github', /github/.test(helpOut.stdout), helpOut.stdout);
  check('--help documents --quiet', /--quiet/.test(helpOut.stdout) && /-q/.test(helpOut.stdout));
}

// ---------------------------------------------------------------- --quiet / -q
{
  const loud = runCli(['done', SITE, '--code', SITE, APP, '--config', CONFIG, '--lang', 'en']);
  const quiet = runCli(['done', SITE, '--code', SITE, APP, '--config', CONFIG, '--lang', 'en', '--quiet']);
  const short = runCli(['done', SITE, '--code', SITE, APP, '--config', CONFIG, '--lang', 'en', '-q']);

  check('loud text run prints a report', loud.stdout.includes('VERDICTS:'), 'exit ' + loud.status);
  check('--quiet preserves the exit code', quiet.status === loud.status, 'loud ' + loud.status + ' quiet ' + quiet.status);
  check('-q preserves the exit code', short.status === loud.status, 'loud ' + loud.status + ' -q ' + short.status);
  check('--quiet suppresses the text report', quiet.stdout.trim() === '', JSON.stringify(quiet.stdout.slice(0, 80)));
  check('-q suppresses the text report', short.stdout.trim() === '', JSON.stringify(short.stdout.slice(0, 80)));

  const jsonLoud = runCli(['done', SITE, '--code', SITE, APP, '--config', CONFIG, '--lang', 'en', '--format', 'json']);
  const jsonQuiet = runCli(['done', SITE, '--code', SITE, APP, '--config', CONFIG, '--lang', 'en', '--format', 'json', '--quiet']);
  check('--quiet keeps JSON machine output', jsonQuiet.status === jsonLoud.status && jsonQuiet.stdout.trim().startsWith('{'));
  JSON.parse(jsonQuiet.stdout);

  const sarifQuiet = runCli(['done', HOOK, '--code', HOOK, '--lang', 'en', '--format', 'sarif', '--quiet']);
  check('--quiet keeps SARIF machine output', sarifQuiet.stdout.trim().startsWith('{') && JSON.parse(sarifQuiet.stdout).version === '2.1.0');

  const ghQuiet = runCli(['done', HOOK, '--code', HOOK, '--lang', 'en', '--format', 'github', '--quiet']);
  check('--quiet keeps github annotation output', /^::(error|warning|notice) /m.test(ghQuiet.stdout), ghQuiet.stdout.trim());
  check('--quiet github keeps exit 1', ghQuiet.status === 1, 'exit ' + ghQuiet.status);

  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-quiet-empty-'));
  const unread = runCli(['done', emptyDir, '--code', APP, '--lang', 'en', '--quiet']);
  check('--quiet preserves exit 2 when nothing was read', unread.status === 2, 'exit ' + unread.status);
  fs.rmSync(emptyDir, { recursive: true, force: true });

  const sarifOut = path.join(os.tmpdir(), 'svd-quiet-sarif-' + process.pid + '.sarif');
  try { fs.unlinkSync(sarifOut); } catch { /* first run */ }
  const quietSarifFile = runCli(['done', HOOK, '--code', HOOK, '--lang', 'en', '--sarif', sarifOut, '--quiet']);
  check('--quiet with --sarif keeps the text report off stdout', quietSarifFile.stdout.trim() === '',
    JSON.stringify(quietSarifFile.stdout.slice(0, 80)));
  check('--quiet with --sarif still writes the SARIF file', fs.existsSync(sarifOut)
    && JSON.parse(fs.readFileSync(sarifOut, 'utf8')).version === '2.1.0');
  check('--quiet with --sarif preserves exit 1', quietSarifFile.status === 1, 'exit ' + quietSarifFile.status);
  try { fs.unlinkSync(sarifOut); } catch { /* already gone */ }
}

// ---------------------------------------------------------------- action.yml contract
{
  const action = fs.readFileSync(path.join(ROOT, 'action.yml'), 'utf8');
  check('action.yml does not interpolate github.action_path inside run',
    !/\$\{\{\s*github\.action_path\s*\}\}/.test(action));
  check('action.yml references GITHUB_ACTION_PATH', /GITHUB_ACTION_PATH/.test(action));
  check('action.yml does not dump SARIF with cat of OUT_FILE',
    /if \[ "\$INPUT_FORMAT" = "sarif" \]; then/.test(action)
      && /github\.mjs" summary/.test(action)
      && !/if \[ "\$INPUT_FORMAT" = "sarif" \]; then[\s\S]*cat "\$OUT_FILE"/.test(
        (action.match(/if \[ "\$INPUT_FORMAT" = "sarif" \]; then[\s\S]*?else[\s\S]*?fi/) || [''])[0].split('else')[0]
      ));
  check('action.yml writes GITHUB_STEP_SUMMARY', /GITHUB_STEP_SUMMARY/.test(action));
  check('action.yml declares annotations input', /annotations:/.test(action));
  check('action.yml annotations default true', /annotations:[\s\S]*?default:\s*'true'/.test(action));
  check('action.yml declares upload-sarif input', /upload-sarif:/.test(action));
  check('action.yml upload-sarif default false', /upload-sarif:[\s\S]*?default:\s*'false'/.test(action));
  check('action.yml pins upload-sarif to the required SHA',
    /github\/codeql-action\/upload-sarif@1bd86f2fdb4b86187fa4059f16f31a3202acc9ea/.test(action));
  check('action.yml documents upload-sarif v4.39.4', /v4\.39\.4/.test(action));
  check('action.yml uploads SARIF even when the scan step fails',
    /if:\s*\$\{\{\s*always\(\)\s*&&\s*inputs\.upload-sarif\s*==\s*'true'\s*\}\}/.test(action));
  check('action.yml lowercases the format input before comparing it',
    /tr '\[:upper:\]' '\[:lower:\]'/.test(action) || /INPUT_FORMAT,,/.test(action));
  check('action.yml does not append annotations onto JSON stdout',
    /FORMAT" != "json"/.test(action) || /INPUT_FORMAT" != "json"/.test(action));

  const runBlocks = [...action.matchAll(/run:\s*\|([\s\S]*?)(?=\n    - |\n*$)/g)].map((m) => m[1]);
  const interpolated = runBlocks.filter((block) => /\$\{\{/.test(block));
  check('action.yml run blocks contain no ${{ }} interpolation', interpolated.length === 0,
    interpolated.length ? 'found template expression in run' : 'clean');

  if (process.platform !== 'win32') {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-cli-action-'));
    try {
      fs.mkdirSync(path.join(tmp, 'site'));
      fs.mkdirSync(path.join(tmp, 'app'));
      fs.writeFileSync(path.join(tmp, 'site', 'privacy.html'), '<p>We encrypt your files.</p>\n');
      fs.writeFileSync(path.join(tmp, 'app', 'vault.js'), "import crypto from 'crypto'; export const id = () => crypto.randomUUID();\n");

      const runAt = action.indexOf('\n      run: |\n');
      assert.ok(runAt >= 0, 'action.yml must contain a run: | script');
      const script = action.slice(runAt + '\n      run: |\n'.length)
        .split('\n')
        .reduce((acc, line) => {
          if (acc.done) return acc;
          if (!(line.startsWith('        ') || line === '')) return { done: true, lines: acc.lines };
          acc.lines.push(line.startsWith('        ') ? line.slice(8) : line);
          return acc;
        }, { done: false, lines: [] })
        .lines
        .join('\n');

      const outputFile = path.join(tmp, 'github-output');
      const summaryFile = path.join(tmp, 'step-summary.md');
      fs.writeFileSync(outputFile, '');
      fs.writeFileSync(summaryFile, '');
      const step = spawnSync('bash', ['-c', script], {
        cwd: tmp,
        encoding: 'utf8',
        timeout: 30000,
        env: {
          ...process.env,
          INPUT_COMMAND: 'done',
          INPUT_PATH: path.join(tmp, 'site'),
          INPUT_CODE: path.join(tmp, 'app'),
          INPUT_FORMAT: 'sarif',
          INPUT_SARIF_FILE: 'said-vs-done.sarif',
          INPUT_FAIL_ON_FINDINGS: 'true',
          INPUT_ANNOTATIONS: 'true',
          INPUT_UPLOAD_SARIF: 'false',
          GITHUB_OUTPUT: outputFile,
          GITHUB_STEP_SUMMARY: summaryFile,
          GITHUB_ACTION_PATH: ROOT,
          RUNNER_TEMP: tmp,
        },
      });
      check('action script runs with GITHUB_ACTION_PATH',
        step.status === 1 && !/bad substitution|No such file/.test(step.stderr || ''),
        'exit ' + step.status + ' ' + (step.stderr || '').slice(0, 120));
      check('action wrote the SARIF report file', fs.existsSync(path.join(tmp, 'said-vs-done.sarif')));
      check('action recorded findings_count=1', /findings_count=1/.test(fs.readFileSync(outputFile, 'utf8')));
      check('action stdout is not raw SARIF JSON', !(step.stdout || '').trim().startsWith('{'), (step.stdout || '').slice(0, 80));
      check('action stdout prints a human summary', /finding/i.test(step.stdout || ''), (step.stdout || '').slice(0, 120));
      check('action emits inline annotations by default', /^::error /m.test(step.stdout || ''), (step.stdout || '').trim());
      const summary = fs.readFileSync(summaryFile, 'utf8');
      check('action writes a Markdown summary table', /\|\s*Rule\s*\|/.test(summary) && /\|\s*Severity\s*\|/.test(summary), summary.slice(0, 160));
      check('action summary names the no-witness rule', summary.includes('said-vs-done/no-witness'));

      const upper = spawnSync('bash', ['-c', script], {
        cwd: tmp,
        encoding: 'utf8',
        timeout: 30000,
        env: {
          ...process.env,
          INPUT_COMMAND: 'done',
          INPUT_PATH: path.join(tmp, 'site'),
          INPUT_CODE: path.join(tmp, 'app'),
          INPUT_FORMAT: 'SARIF',
          INPUT_SARIF_FILE: 'said-vs-done.sarif',
          INPUT_FAIL_ON_FINDINGS: 'false',
          INPUT_ANNOTATIONS: 'true',
          INPUT_UPLOAD_SARIF: 'false',
          GITHUB_OUTPUT: outputFile,
          GITHUB_STEP_SUMMARY: summaryFile,
          GITHUB_ACTION_PATH: ROOT,
          RUNNER_TEMP: tmp,
        },
      });
      check('action format SARIF does not dump raw SARIF JSON', !(upper.stdout || '').trim().startsWith('{'),
        (upper.stdout || '').slice(0, 80));
      check('action format SARIF prints a human summary', /finding/i.test(upper.stdout || ''),
        (upper.stdout || '').slice(0, 120));

      const jsonStep = spawnSync('bash', ['-c', script], {
        cwd: tmp,
        encoding: 'utf8',
        timeout: 30000,
        env: {
          ...process.env,
          INPUT_COMMAND: 'done',
          INPUT_PATH: path.join(tmp, 'site'),
          INPUT_CODE: path.join(tmp, 'app'),
          INPUT_FORMAT: 'json',
          INPUT_SARIF_FILE: 'said-vs-done.sarif',
          INPUT_FAIL_ON_FINDINGS: 'false',
          INPUT_ANNOTATIONS: 'true',
          INPUT_UPLOAD_SARIF: 'false',
          GITHUB_OUTPUT: outputFile,
          GITHUB_STEP_SUMMARY: summaryFile,
          GITHUB_ACTION_PATH: ROOT,
          RUNNER_TEMP: tmp,
        },
      });
      let jsonOk = false;
      try {
        JSON.parse(jsonStep.stdout);
        jsonOk = true;
      } catch { jsonOk = false; }
      check('action format json keeps stdout valid JSON', jsonOk, (jsonStep.stdout || '').slice(-80));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
}

// ---------------------------------------------------------------- packaging and supply chain
{
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  check('package.json version is unchanged', pkg.version === '0.3.0', pkg.version);
  check('package.json has an exports field', pkg.exports && typeof pkg.exports === 'object');
  check('package.json files includes bin', Array.isArray(pkg.files) && pkg.files.includes('bin'));
  check('package.json files includes src', Array.isArray(pkg.files) && pkg.files.includes('src'));
  check('package.json files includes README.md', Array.isArray(pkg.files) && pkg.files.includes('README.md'));
  check('package.json files includes LICENSE', Array.isArray(pkg.files) && pkg.files.includes('LICENSE'));

  check('SECURITY.md exists', fs.existsSync(path.join(ROOT, 'SECURITY.md')));
  if (fs.existsSync(path.join(ROOT, 'SECURITY.md'))) {
    const security = fs.readFileSync(path.join(ROOT, 'SECURITY.md'), 'utf8');
    check('SECURITY.md points at GitHub Security Advisories', /Security Advisor/i.test(security));
    check('SECURITY.md has no mailbox', !/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(security));
    check('SECURITY.md has no phone number', !/\+?\d[\d\s().-]{7,}\d/.test(security));
  }

  const depPath = path.join(ROOT, '.github', 'dependabot.yml');
  check('dependabot.yml exists', fs.existsSync(depPath));
  if (fs.existsSync(depPath)) {
    const dep = fs.readFileSync(depPath, 'utf8');
    check('dependabot updates npm weekly', /package-ecosystem:\s*npm/.test(dep) && /interval:\s*weekly/.test(dep));
    check('dependabot updates github-actions weekly', /package-ecosystem:\s*github-actions/.test(dep));
  }

  for (const wf of ['ci.yml', 'action.yml', 'release.yml']) {
    const body = fs.readFileSync(path.join(ROOT, '.github', 'workflows', wf), 'utf8');
    check(wf + ' sets top-level permissions to {}', /^permissions:\s*\{\}\s*$/m.test(body));
    check(wf + ' checkout sets persist-credentials false', /persist-credentials:\s*false/.test(body));
  }

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const actionSection = (readme.split('## GitHub Action')[1] || '').split('## ')[0];
  const primaryYaml = (actionSection.match(/```yaml\n([\s\S]*?)```/) || [])[1] || '';
  check('README primary Action snippet uses a one-line uses call',
    /uses:\s*wojnarowicz-dev\/said-vs-done@main\s*$/m.test(primaryYaml)
      && !/uses:\s*wojnarowicz-dev\/said-vs-done@main\n\s+with:/.test(primaryYaml)
      && !/fail-on-findings:/.test(primaryYaml)
      && !/command:\s*done/.test(primaryYaml),
    primaryYaml.trim().slice(0, 120));
  check('README workflow uses permissions: {}', /permissions:\s*\{\}/.test(readme));
  check('README workflow uses checkout v6', /actions\/checkout@v6/.test(readme));
  check('README workflow sets persist-credentials false', /persist-credentials:\s*false/.test(readme));
  check('README workflow runs on ubuntu-24.04', /runs-on:\s*ubuntu-24\.04/.test(readme));
  check('README keeps details folding for secondary workflows', /<details>/.test(readme));
  check('README does not link Polish docs', !/README\.pl\.md/.test(readme) && !/docs\/[^)\s]+\.pl\.md/.test(readme));
}

console.log('\n  ' + (failed ? failed + ' failed' : 'all CLI, annotation, quiet, and packaging checks passed'));
if (failed) process.exit(1);
