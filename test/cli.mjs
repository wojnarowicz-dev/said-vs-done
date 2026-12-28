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

  const reference = fs.readFileSync(path.join(ROOT, 'docs', 'reference.md'), 'utf8');
  for (const rule of rules) {
    const props = rule.properties || {};
    check(rule.id + ' has helpUri', typeof rule.helpUri === 'string' && rule.helpUri.startsWith('https://'), rule.helpUri);
    const fragment = typeof rule.helpUri === 'string' ? (rule.helpUri.split('#')[1] || '') : '';
    check(rule.id + ' helpUri ends with #<anchor>',
      typeof rule.helpUri === 'string' && /#[A-Za-z0-9._-]+$/.test(rule.helpUri) && fragment.length > 0,
      rule.helpUri);
    check(rule.id + ' helpUri anchor exists in docs/reference.md',
      fragment.length > 0 && (reference.includes('id="' + fragment + '"') || reference.includes("id='" + fragment + "'")),
      fragment || rule.helpUri);
    check(rule.id + ' has help.text', !!(rule.help && typeof rule.help.text === 'string' && rule.help.text.length > 0));
    check(rule.id + ' has help.markdown', !!(rule.help && typeof rule.help.markdown === 'string' && rule.help.markdown.length > 0));
    check(rule.id + ' has security-severity', typeof props['security-severity'] === 'string' && /^\d+(\.\d+)?$/.test(props['security-severity']),
      props['security-severity']);
    check(rule.id + ' has tags', Array.isArray(props.tags) && props.tags.length > 0, JSON.stringify(props.tags));
    check(rule.id + ' has precision high', props.precision === 'high', props.precision);
  }

  const fallbackDoc = buildSarif({
    detector: 'say',
    root: ROOT,
    findings: [
      { id: 'p1', rule: 'promise', file: 'privacy.html', line: 4, label: 'Extracted promise' },
    ],
  }, { version: '0.3.0', baseDir: ROOT });
  const fallbackRule = (fallbackDoc.runs[0].tool.driver.rules || [])[0] || {};
  const fallbackFragment = typeof fallbackRule.helpUri === 'string' ? (fallbackRule.helpUri.split('#')[1] || '') : '';
  check('fallback said-vs-done/promise helpUri ends with #<anchor>',
    fallbackRule.id === 'said-vs-done/promise' && /#[A-Za-z0-9._-]+$/.test(fallbackRule.helpUri || ''),
    fallbackRule.helpUri);
  check('fallback said-vs-done/promise helpUri anchor exists in docs/reference.md',
    fallbackFragment.length > 0
      && (reference.includes('id="' + fallbackFragment + '"') || reference.includes("id='" + fallbackFragment + "'")),
    fallbackFragment || fallbackRule.helpUri);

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

    const hostile = {
      runs: [{
        results: [{
          ruleId: 'said-vs-done/no-witness',
          level: 'error',
          message: { text: 'Use <script>alert(1)</script> and `code` | pipe *star* _under_ [link](x)' },
          locations: [{
            physicalLocation: {
              artifactLocation: { uri: 'docs/<img src=x>.html' },
              region: { startLine: 3 },
            },
          }],
        }],
      }],
    };
    const escaped = github.formatStepSummary(hostile);
    check('step summary HTML-escapes angle brackets in messages',
      !escaped.includes('<script>') && escaped.includes('&lt;script&gt;'), escaped);
    check('step summary HTML-escapes angle brackets in locations',
      !escaped.includes('<img') && escaped.includes('&lt;img'), escaped);
    check('step summary escapes backticks in table cells', /\\`code\\`/.test(escaped), escaped);
    check('step summary escapes pipes in table cells', /\\\| pipe/.test(escaped), escaped);
    check('step summary escapes asterisks in table cells', /\\\*star\\\*/.test(escaped), escaped);
    check('step summary escapes underscores in table cells', /\\_under\\_/.test(escaped), escaped);
    check('step summary escapes square brackets in table cells', /\\\[link\\\]/.test(escaped), escaped);

    const slashy = {
      runs: [{
        results: [{
          ruleId: 'said-vs-done/no-witness',
          level: 'error',
          message: { text: 'path\\to\\file and \\*literal*' },
          locations: [{
            physicalLocation: {
              artifactLocation: { uri: 'docs/slash.html' },
              region: { startLine: 2 },
            },
          }],
        }],
      }],
    };
    const slashMd = github.formatStepSummary(slashy);
    check('step summary escapes a literal backslash in table cells',
      slashMd.includes('path\\\\to\\\\file'), slashMd);
    check('step summary escapes \\*literal* after doubling the leading backslash',
      slashMd.includes('\\\\\\*literal\\*'), slashMd);

    const many = {
      runs: [{
        results: Array.from({ length: 51 }, (_, i) => ({
          ruleId: 'said-vs-done/no-witness',
          level: 'error',
          message: { text: 'finding ' + i },
          locations: [{
            physicalLocation: {
              artifactLocation: { uri: 'f' + i + '.html' },
              region: { startLine: 1 },
            },
          }],
        })),
      }],
    };
    const capped = github.formatStepSummary(many);
    const cappedRows = capped.split('\n').filter((line) => /^\| said-vs-done\//.test(line));
    check('step summary caps the findings table at 50 rows', cappedRows.length === 50, String(cappedRows.length));
    check('step summary notes a single overflow finding in the singular', /\.\.\.and 1 more finding$/.test(capped.trim()), capped.slice(-80));
    check('step summary omits findings past the 50-row cap', !capped.includes('finding 50'), capped.slice(-120));

    const overflowMany = {
      runs: [{
        results: Array.from({ length: 52 }, (_, i) => ({
          ruleId: 'said-vs-done/no-witness',
          level: 'error',
          message: { text: 'extra ' + i },
          locations: [{
            physicalLocation: {
              artifactLocation: { uri: 'h' + i + '.html' },
              region: { startLine: 1 },
            },
          }],
        })),
      }],
    };
    const overflowMd = github.formatStepSummary(overflowMany);
    check('step summary notes plural overflow after 50 rows', /\.\.\.and 2 more findings/.test(overflowMd), overflowMd.slice(-80));

    const exact = {
      runs: [{
        results: Array.from({ length: 50 }, (_, i) => ({
          ruleId: 'said-vs-done/inspect',
          level: 'warning',
          message: { text: 'row ' + i },
          locations: [{
            physicalLocation: {
              artifactLocation: { uri: 'g' + i + '.html' },
              region: { startLine: 1 },
            },
          }],
        })),
      }],
    };
    const exactMd = github.formatStepSummary(exact);
    const exactRows = exactMd.split('\n').filter((line) => /^\| said-vs-done\//.test(line));
    check('step summary keeps all 50 rows when there is no overflow', exactRows.length === 50, String(exactRows.length));
    check('step summary omits the overflow note at exactly 50 findings', !/more findings?/.test(exactMd), exactMd.slice(-80));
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
    /github\/codeql-action\/upload-sarif@536ab0cf61cdc964bbc218ac93b5274e7c297b2c/.test(action));
  check('action.yml documents upload-sarif v4.39.7', /v4\.39\.7/.test(action));
  check('action.yml removes a pre-existing SARIF file before the scan',
    /rm -f -- "\$INPUT_SARIF_FILE"/.test(action));
  check('action.yml uploads SARIF after findings only when a fresh report is ready',
    /if:\s*\$\{\{\s*always\(\)\s*&&\s*inputs\.upload-sarif\s*==\s*'true'\s*&&\s*steps\.scan\.outputs\.sarif_ready\s*==\s*'true'\s*\}\}/.test(action));
  check('action.yml lowercases the format input before comparing it',
    /tr '\[:upper:\]' '\[:lower:\]'/.test(action) || /INPUT_FORMAT,,/.test(action));
  check('action.yml does not append annotations onto JSON stdout',
    /FORMAT" != "json"/.test(action) || /INPUT_FORMAT" != "json"/.test(action));

  const runBlocks = [...action.matchAll(/run:\s*\|([\s\S]*?)(?=\n    - |\n*$)/g)].map((m) => m[1]);
  const interpolated = runBlocks.filter((block) => /\$\{\{/.test(block));
  check('action.yml run blocks contain no ${{ }} interpolation', interpolated.length === 0,
    interpolated.length ? 'found template expression in run' : 'clean');
  check('action.yml uses composite or node24',
    /using:\s*['"]?(composite|node24)['"]?/.test(action) && !/using:\s*['"]?node20['"]?/.test(action));
  const actionName = ((action.match(/^name:\s*['"]?(.+?)['"]?\s*$/m) || [])[1] || '').trim();
  const actionDescription = ((action.match(/^description:\s*['"](.+?)['"]\s*$/m) || [])[1] || '').trim();
  const marketplaceCategories = new Set([
    'api-management', 'chat', 'code-quality', 'code-review', 'continuous-integration',
    'dependency-management', 'deployment', 'ides', 'learning', 'localization',
    'monitoring', 'project-management', 'publishing', 'security', 'support',
    'testing', 'utilities',
  ]);
  check('action.yml name is unique and not a Marketplace category',
    actionName.length > 0 && actionName.length <= 64
      && !marketplaceCategories.has(actionName.toLowerCase().replace(/\s+/g, '-')),
    actionName);
  check('action.yml description is at most 125 characters',
    actionDescription.length > 0 && actionDescription.length <= 125,
    actionDescription.length + ' chars');
  check('action.yml branding uses the official Feather check-square icon',
    /branding:\s*\n\s*icon:\s*['"]check-square['"]\s*\n\s*color:\s*['"]blue['"]/.test(action));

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

      const staleDir = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-cli-stale-'));
      try {
        const staleSarif = path.join(staleDir, 'stale.sarif');
        fs.writeFileSync(staleSarif, JSON.stringify({
          version: '2.1.0',
          runs: [{
            tool: { driver: { name: 'said-vs-done', rules: [] } },
            results: [{
              ruleId: 'said-vs-done/no-witness',
              level: 'error',
              message: { text: 'STALE FINDING FROM PREVIOUS RUN' },
              locations: [{
                physicalLocation: {
                  artifactLocation: { uri: 'stale.html' },
                  region: { startLine: 1 },
                },
              }],
            }],
          }],
        }, null, 2) + '\n');
        const staleOutput = path.join(staleDir, 'github-output');
        const staleSummary = path.join(staleDir, 'step-summary.md');
        fs.writeFileSync(staleOutput, '');
        fs.writeFileSync(staleSummary, '');
        const staleStep = spawnSync('bash', ['-c', script], {
          cwd: staleDir,
          encoding: 'utf8',
          timeout: 30000,
          env: {
            ...process.env,
            INPUT_COMMAND: 'done',
            INPUT_PATH: path.join(staleDir, 'does-not-exist'),
            INPUT_CODE: staleDir,
            INPUT_FORMAT: 'sarif',
            INPUT_SARIF_FILE: 'stale.sarif',
            INPUT_FAIL_ON_FINDINGS: 'true',
            INPUT_ANNOTATIONS: 'true',
            INPUT_UPLOAD_SARIF: 'true',
            GITHUB_OUTPUT: staleOutput,
            GITHUB_STEP_SUMMARY: staleSummary,
            GITHUB_ACTION_PATH: ROOT,
            RUNNER_TEMP: staleDir,
          },
        });
        const staleOut = (staleStep.stdout || '') + (staleStep.stderr || '');
        const staleOutputs = fs.readFileSync(staleOutput, 'utf8');
        const staleMd = fs.readFileSync(staleSummary, 'utf8');
        check('failed scan with a stale SARIF file exits 2', staleStep.status === 2, 'exit ' + staleStep.status);
        check('failed scan does not print stale SARIF findings',
          !/STALE FINDING FROM PREVIOUS RUN/.test(staleOut), staleOut.slice(0, 200));
        check('failed scan does not emit stale annotations',
          !/^::error /m.test(staleStep.stdout || ''), (staleStep.stdout || '').trim());
        check('failed scan records findings_count=0', /findings_count=0/.test(staleOutputs), staleOutputs);
        check('failed scan records sarif_ready=false', /sarif_ready=false/.test(staleOutputs), staleOutputs);
        check('failed scan step summary is a failure notice',
          /fail/i.test(staleMd) && !/0 findings|clean pass|Pass: 0 findings/i.test(staleMd), staleMd);
        check('failed scan step summary does not list stale findings',
          !/STALE FINDING FROM PREVIOUS RUN/.test(staleMd), staleMd);
      } finally {
        fs.rmSync(staleDir, { recursive: true, force: true });
      }

      const readyOutput = path.join(tmp, 'github-output-ready');
      fs.writeFileSync(readyOutput, '');
      const readyStep = spawnSync('bash', ['-c', script], {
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
          INPUT_FAIL_ON_FINDINGS: 'false',
          INPUT_ANNOTATIONS: 'true',
          INPUT_UPLOAD_SARIF: 'false',
          GITHUB_OUTPUT: readyOutput,
          GITHUB_STEP_SUMMARY: summaryFile,
          GITHUB_ACTION_PATH: ROOT,
          RUNNER_TEMP: tmp,
        },
      });
      const readyOutputs = fs.readFileSync(readyOutput, 'utf8');
      check('successful findings scan records sarif_ready=true',
        readyStep.status === 0 && /sarif_ready=true/.test(readyOutputs),
        'exit ' + readyStep.status + ' ' + readyOutputs);
      const namedCountMatch = /^findings_count=(\d+)$/m.exec(readyOutputs);
      const namedCount = namedCountMatch ? namedCountMatch[1] : '';

      const emptySarifDir = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-cli-empty-sarif-'));
      try {
        fs.mkdirSync(path.join(emptySarifDir, 'site'));
        fs.mkdirSync(path.join(emptySarifDir, 'app'));
        fs.writeFileSync(path.join(emptySarifDir, 'site', 'privacy.html'), '<p>We encrypt your files.</p>\n');
        fs.writeFileSync(path.join(emptySarifDir, 'app', 'vault.js'),
          "import crypto from 'crypto'; export const id = () => crypto.randomUUID();\n");
        const emptyOutput = path.join(emptySarifDir, 'github-output');
        const emptySummary = path.join(emptySarifDir, 'step-summary.md');
        fs.writeFileSync(emptyOutput, '');
        fs.writeFileSync(emptySummary, '');
        const emptyStep = spawnSync('bash', ['-c', script], {
          cwd: emptySarifDir,
          encoding: 'utf8',
          timeout: 30000,
          env: {
            ...process.env,
            INPUT_COMMAND: 'done',
            INPUT_PATH: path.join(emptySarifDir, 'site'),
            INPUT_CODE: path.join(emptySarifDir, 'app'),
            INPUT_FORMAT: 'sarif',
            INPUT_SARIF_FILE: '',
            INPUT_FAIL_ON_FINDINGS: 'false',
            INPUT_ANNOTATIONS: 'true',
            INPUT_UPLOAD_SARIF: 'true',
            GITHUB_OUTPUT: emptyOutput,
            GITHUB_STEP_SUMMARY: emptySummary,
            GITHUB_ACTION_PATH: ROOT,
            RUNNER_TEMP: emptySarifDir,
          },
        });
        const emptyOutputs = fs.readFileSync(emptyOutput, 'utf8');
        const emptyMd = fs.readFileSync(emptySummary, 'utf8');
        const emptyCombined = (emptyStep.stdout || '') + (emptyStep.stderr || '') + emptyMd;
        check('empty sarif-file reports the same findings_count as a named file',
          namedCount !== '' && namedCount !== '0'
            && new RegExp('^findings_count=' + namedCount + '$', 'm').test(emptyOutputs),
          'named ' + namedCount + ' empty ' + emptyOutputs);
        check('empty sarif-file prints no scan failed text',
          !/scan failed|SARIF report is not available|No fresh SARIF report is available/i.test(emptyCombined),
          emptyCombined.slice(0, 240));
        check('empty sarif-file writes a Markdown summary table',
          /\|\s*Rule\s*\|/.test(emptyMd) && emptyMd.includes('said-vs-done/no-witness'), emptyMd);
        check('empty sarif-file keeps sarif_ready=false so upload stays gated',
          /sarif_ready=false/.test(emptyOutputs), emptyOutputs);
        const leftoverTemps = fs.readdirSync(emptySarifDir).filter((name) =>
          /^said-vs-done-(sarif|output|snap)\./.test(name));
        check('empty sarif-file removes the temporary SARIF file',
          leftoverTemps.length === 0, leftoverTemps.join(', '));
      } finally {
        fs.rmSync(emptySarifDir, { recursive: true, force: true });
      }

      const incompleteDir = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-cli-incomplete-'));
      try {
        fs.mkdirSync(path.join(incompleteDir, 'site'));
        fs.mkdirSync(path.join(incompleteDir, 'emptycode'));
        fs.writeFileSync(path.join(incompleteDir, 'site', 'privacy.html'),
          '<p>We delete your account within 30 days of your request.</p>\n');
        const incompleteOutput = path.join(incompleteDir, 'github-output');
        const incompleteSummary = path.join(incompleteDir, 'step-summary.md');
        fs.writeFileSync(incompleteOutput, '');
        fs.writeFileSync(incompleteSummary, '');
        const incompleteStep = spawnSync('bash', ['-c', script], {
          cwd: incompleteDir,
          encoding: 'utf8',
          timeout: 30000,
          env: {
            ...process.env,
            INPUT_COMMAND: 'done',
            INPUT_PATH: path.join(incompleteDir, 'site'),
            INPUT_CODE: path.join(incompleteDir, 'emptycode'),
            INPUT_FORMAT: 'sarif',
            INPUT_SARIF_FILE: 'fresh.sarif',
            INPUT_FAIL_ON_FINDINGS: 'true',
            INPUT_ANNOTATIONS: 'true',
            INPUT_UPLOAD_SARIF: 'true',
            GITHUB_OUTPUT: incompleteOutput,
            GITHUB_STEP_SUMMARY: incompleteSummary,
            GITHUB_ACTION_PATH: ROOT,
            RUNNER_TEMP: incompleteDir,
          },
        });
        const incompleteOutputs = fs.readFileSync(incompleteOutput, 'utf8');
        const incompleteMd = fs.readFileSync(incompleteSummary, 'utf8');
        const freshSarif = path.join(incompleteDir, 'fresh.sarif');
        const freshDoc = fs.existsSync(freshSarif)
          ? JSON.parse(fs.readFileSync(freshSarif, 'utf8'))
          : { runs: [{ results: [] }] };
        const freshResults = (freshDoc.runs && freshDoc.runs[0] && freshDoc.runs[0].results) || [];
        const expectedFindings = freshResults.filter((r) => r.ruleId === 'said-vs-done/no-witness').length;
        check('incomplete scan with a fresh SARIF file exits 2', incompleteStep.status === 2,
          'exit ' + incompleteStep.status);
        check('incomplete scan writes a fresh SARIF report', fs.existsSync(freshSarif)
          && freshResults.length > 0);
        check('incomplete scan records sarif_ready=true for the fresh report',
          /sarif_ready=true/.test(incompleteOutputs), incompleteOutputs);
        check('incomplete scan records findings_count from the fresh report',
          new RegExp('^findings_count=' + expectedFindings + '$', 'm').test(incompleteOutputs),
          incompleteOutputs);
        check('incomplete scan prints a summary of the fresh findings',
          new RegExp(freshResults.length + ' finding').test(incompleteStep.stdout || ''),
          (incompleteStep.stdout || '').slice(0, 200));
        check('incomplete scan does not claim the SARIF report is missing',
          !/SARIF report is not available|No fresh SARIF report is available/.test(
            (incompleteStep.stdout || '') + incompleteMd),
          (incompleteStep.stdout || '').slice(0, 200));
        check('incomplete scan does not report a clean pass',
          !/0 findings, pass|Pass: 0 findings/i.test((incompleteStep.stdout || '') + incompleteMd),
          (incompleteStep.stdout || '') + incompleteMd);
        check('incomplete scan step summary lists the fresh elsewhere finding',
          incompleteMd.includes('said-vs-done/elsewhere'), incompleteMd);
        check('incomplete scan emits an annotation for the fresh finding',
          /^::notice /m.test(incompleteStep.stdout || ''), (incompleteStep.stdout || '').trim());
        check('incomplete scan step summary says the scan could not finish reading',
          /incomplete|could not be read|could not finish/i.test(incompleteMd), incompleteMd);
      } finally {
        fs.rmSync(incompleteDir, { recursive: true, force: true });
      }

      const partialDir = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-cli-partial-'));
      try {
        fs.mkdirSync(path.join(partialDir, 'docs'));
        fs.writeFileSync(path.join(partialDir, 'docs', 'privacy.md'),
          'We delete your account within 30 days of your request.\n');
        fs.writeFileSync(path.join(partialDir, 'docs', 'locked.md'),
          'We never sell your data.\n');
        fs.chmodSync(path.join(partialDir, 'docs', 'locked.md'), 0);
        const partialOutput = path.join(partialDir, 'github-output');
        const partialSummary = path.join(partialDir, 'step-summary.md');
        fs.writeFileSync(partialOutput, '');
        fs.writeFileSync(partialSummary, '');
        const partialStep = spawnSync('bash', ['-c', script], {
          cwd: partialDir,
          encoding: 'utf8',
          timeout: 30000,
          env: {
            ...process.env,
            INPUT_COMMAND: 'say',
            INPUT_PATH: path.join(partialDir, 'docs'),
            INPUT_CODE: partialDir,
            INPUT_FORMAT: 'sarif',
            INPUT_SARIF_FILE: 'partial.sarif',
            INPUT_FAIL_ON_FINDINGS: 'true',
            INPUT_ANNOTATIONS: 'true',
            INPUT_UPLOAD_SARIF: 'true',
            GITHUB_OUTPUT: partialOutput,
            GITHUB_STEP_SUMMARY: partialSummary,
            GITHUB_ACTION_PATH: ROOT,
            RUNNER_TEMP: partialDir,
          },
        });
        const partialOutputs = fs.readFileSync(partialOutput, 'utf8');
        const partialMd = fs.readFileSync(partialSummary, 'utf8');
        const partialSarif = path.join(partialDir, 'partial.sarif');
        check('partial say scan with findings does not fail the Action step',
          partialStep.status === 0, 'exit ' + partialStep.status);
        check('partial say scan writes a fresh SARIF report', fs.existsSync(partialSarif)
          && JSON.parse(fs.readFileSync(partialSarif, 'utf8')).runs[0].results.length > 0);
        check('partial say scan records sarif_ready=true',
          /sarif_ready=true/.test(partialOutputs), partialOutputs);
        check('partial say scan step summary lists the extracted promise',
          /said-vs-done\//.test(partialMd), partialMd);
        check('partial say scan step summary says the scan could not finish reading',
          /incomplete|could not be read|could not finish/i.test(partialMd), partialMd);
        check('partial say scan stdout summary says the scan was incomplete',
          /incomplete|could not be read/i.test(partialStep.stdout || ''),
          (partialStep.stdout || '').slice(0, 240));
        check('partial say scan does not report a clean pass',
          !/0 findings, pass|Pass: 0 findings/i.test((partialStep.stdout || '') + partialMd),
          (partialStep.stdout || '') + partialMd);
      } finally {
        try { fs.chmodSync(path.join(partialDir, 'docs', 'locked.md'), 0o644); } catch { /* gone */ }
        fs.rmSync(partialDir, { recursive: true, force: true });
      }

      const partialDoneDir = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-cli-partial-done-'));
      try {
        fs.mkdirSync(path.join(partialDoneDir, 'site'));
        fs.mkdirSync(path.join(partialDoneDir, 'app'));
        fs.writeFileSync(path.join(partialDoneDir, 'site', 'privacy.html'),
          '<p>We encrypt your files.</p>\n');
        fs.writeFileSync(path.join(partialDoneDir, 'site', 'locked.html'),
          '<p>We delete your account within 30 days of your request.</p>\n');
        fs.chmodSync(path.join(partialDoneDir, 'site', 'locked.html'), 0);
        fs.writeFileSync(path.join(partialDoneDir, 'app', 'vault.js'),
          "import crypto from 'crypto'; export const id = () => crypto.randomUUID();\n");
        const partialDoneOutput = path.join(partialDoneDir, 'github-output');
        const partialDoneSummary = path.join(partialDoneDir, 'step-summary.md');
        fs.writeFileSync(partialDoneOutput, '');
        fs.writeFileSync(partialDoneSummary, '');
        const partialDoneStep = spawnSync('bash', ['-c', script], {
          cwd: partialDoneDir,
          encoding: 'utf8',
          timeout: 30000,
          env: {
            ...process.env,
            INPUT_COMMAND: 'done',
            INPUT_PATH: path.join(partialDoneDir, 'site'),
            INPUT_CODE: path.join(partialDoneDir, 'app'),
            INPUT_FORMAT: 'sarif',
            INPUT_SARIF_FILE: 'partial-done.sarif',
            INPUT_FAIL_ON_FINDINGS: 'true',
            INPUT_ANNOTATIONS: 'true',
            INPUT_UPLOAD_SARIF: 'true',
            GITHUB_OUTPUT: partialDoneOutput,
            GITHUB_STEP_SUMMARY: partialDoneSummary,
            GITHUB_ACTION_PATH: ROOT,
            RUNNER_TEMP: partialDoneDir,
          },
        });
        const partialDoneOutputs = fs.readFileSync(partialDoneOutput, 'utf8');
        const partialDoneMd = fs.readFileSync(partialDoneSummary, 'utf8');
        const partialDoneSarif = path.join(partialDoneDir, 'partial-done.sarif');
        check('partial done scan with findings exits 1', partialDoneStep.status === 1,
          'exit ' + partialDoneStep.status);
        check('partial done scan writes a fresh SARIF report', fs.existsSync(partialDoneSarif)
          && JSON.parse(fs.readFileSync(partialDoneSarif, 'utf8')).runs[0].results.length > 0);
        check('partial done scan records sarif_ready=true',
          /sarif_ready=true/.test(partialDoneOutputs), partialDoneOutputs);
        check('partial done scan step summary lists the no-witness finding',
          partialDoneMd.includes('said-vs-done/no-witness'), partialDoneMd);
        check('partial done scan step summary says the scan could not finish reading',
          /incomplete|could not be read|could not finish/i.test(partialDoneMd), partialDoneMd);
        check('partial done scan stdout summary says the scan was incomplete',
          /incomplete|could not be read/i.test(partialDoneStep.stdout || ''),
          (partialDoneStep.stdout || '').slice(0, 240));
        check('partial done scan does not report a clean pass',
          !/0 findings, pass|Pass: 0 findings/i.test((partialDoneStep.stdout || '') + partialDoneMd),
          (partialDoneStep.stdout || '') + partialDoneMd);
      } finally {
        try { fs.chmodSync(path.join(partialDoneDir, 'site', 'locked.html'), 0o644); } catch { /* gone */ }
        fs.rmSync(partialDoneDir, { recursive: true, force: true });
      }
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
    /uses:\s*wojnarowicz-dev\/said-vs-done@v0\s*$/m.test(primaryYaml)
      && !/uses:\s*wojnarowicz-dev\/said-vs-done@v0\n\s+with:/.test(primaryYaml)
      && !/fail-on-findings:/.test(primaryYaml)
      && !/command:\s*done/.test(primaryYaml),
    primaryYaml.trim().slice(0, 120));
  check('README workflow uses permissions: {}', /permissions:\s*\{\}/.test(readme));
  check('README workflow pins checkout to the required SHA',
    /actions\/checkout@d23441a48e516b6c34aea4fa41551a30e30af803/.test(readme));
  check('README workflow sets persist-credentials false', /persist-credentials:\s*false/.test(readme));
  check('README workflow runs on ubuntu-24.04', /runs-on:\s*ubuntu-24\.04/.test(readme));
  check('README keeps details folding for secondary workflows', /<details>/.test(readme));
  check('README does not link Polish docs', !/README\.pl\.md/.test(readme) && !/docs\/[^)\s]+\.pl\.md/.test(readme));
}

// ---------------------------------------------------------------- init
{
  const CHECKOUT = 'd23441a48e516b6c34aea4fa41551a30e30af803';
  const SETUP_NODE = '249970729cb0ef3589644e2896645e5dc5ba9c38';
  const workflowRel = path.join('.github', 'workflows', 'said-vs-done.yml');

  const dryDir = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-init-dry-'));
  try {
    const dry = runCli(['init', '--dry-run'], { cwd: dryDir });
    check('init --dry-run exits 0', dry.status === 0, 'exit ' + dry.status + ' ' + (dry.stderr || '').slice(0, 80));
    check('init --dry-run writes no workflow file', !fs.existsSync(path.join(dryDir, workflowRel)));
    check('init --dry-run creates no .github directory', !fs.existsSync(path.join(dryDir, '.github')));
    check('init --dry-run stdout contains permissions:', /permissions:/.test(dry.stdout), dry.stdout.slice(0, 120));
    check('init --dry-run stdout pins checkout SHA', dry.stdout.includes(CHECKOUT), dry.stdout);
    check('init --dry-run stdout pins setup-node SHA', dry.stdout.includes(SETUP_NODE), dry.stdout);
    check('init --dry-run workflow triggers on pull_request', /pull_request/.test(dry.stdout));
    check('init --dry-run sets contents: read', /contents:\s*read/.test(dry.stdout));
    check('init --dry-run disables setup-node package-manager cache',
      /package-manager-cache:\s*false/.test(dry.stdout), dry.stdout);
  } finally {
    fs.rmSync(dryDir, { recursive: true, force: true });
  }

  const helpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-init-help-'));
  try {
    const longHelp = runCli(['init', '--help'], { cwd: helpDir });
    check('init --help exits 0', longHelp.status === 0, 'exit ' + longHelp.status);
    check('init --help prints help', /Usage:/.test(longHelp.stdout) && /\binit\b/.test(longHelp.stdout),
      longHelp.stdout.slice(0, 80));
    check('init --help writes no workflow file', !fs.existsSync(path.join(helpDir, workflowRel)));
    const shortHelp = runCli(['init', '-h'], { cwd: helpDir });
    check('init -h exits 0', shortHelp.status === 0, 'exit ' + shortHelp.status);
    check('init -h writes no workflow file', !fs.existsSync(path.join(helpDir, workflowRel)));
  } finally {
    fs.rmSync(helpDir, { recursive: true, force: true });
  }

  const wtRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-init-wt-'));
  try {
    const mainRepo = path.join(wtRoot, 'main');
    const linked = path.join(wtRoot, 'linked');
    fs.mkdirSync(mainRepo);
    const gitEnv = {
      ...process.env,
      GIT_AUTHOR_NAME: 'Dev',
      GIT_COMMITTER_NAME: 'Dev',
      GIT_AUTHOR_EMAIL: 'dev@localhost',
      GIT_COMMITTER_EMAIL: 'dev@localhost',
    };
    const git = (args, cwd) => spawnSync('git', args, { cwd, encoding: 'utf8', env: gitEnv });
    git(['init'], mainRepo);
    git(['remote', 'add', 'origin', 'https://github.com/example/demo.git'], mainRepo);
    git(['commit', '--allow-empty', '-m', 'init'], mainRepo);
    const added = git(['worktree', 'add', linked], mainRepo);
    check('linked worktree was created', added.status === 0, (added.stderr || '').slice(0, 120));
    if (added.status === 0) {
      const inspected = runCli(['init', '--dry-run'], { cwd: linked });
      check('init detects a GitHub remote from a linked worktree',
        inspected.status === 0 && /GitHub remote detected/.test(inspected.stderr || ''),
        (inspected.stderr || '').trim());
      check('init --dry-run in a worktree writes no workflow',
        !fs.existsSync(path.join(linked, workflowRel)));
    }
  } finally {
    fs.rmSync(wtRoot, { recursive: true, force: true });
  }

  const writeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-init-write-'));
  try {
    const wrote = runCli(['init'], { cwd: writeDir });
    const dest = path.join(writeDir, workflowRel);
    check('init writes the workflow in a fresh directory', wrote.status === 0 && fs.existsSync(dest),
      'exit ' + wrote.status + ' ' + (wrote.stderr || '').slice(0, 80));
    if (fs.existsSync(dest)) {
      const body = fs.readFileSync(dest, 'utf8');
      check('written workflow contains permissions:', /permissions:/.test(body));
      check('written workflow pins checkout and setup-node SHAs',
        body.includes(CHECKOUT) && body.includes(SETUP_NODE));
    }

    const refused = runCli(['init'], { cwd: writeDir });
    check('init refuses to overwrite without --force', refused.status !== 0,
      'exit ' + refused.status);
    check('init refusal names --force', /--force/.test((refused.stderr || '') + (refused.stdout || '')),
      ((refused.stderr || '') + (refused.stdout || '')).trim());
    const beforeForce = fs.readFileSync(dest, 'utf8');
    fs.writeFileSync(dest, beforeForce + '# stale\n');
    const forced = runCli(['init', '--force'], { cwd: writeDir });
    const afterForce = fs.readFileSync(dest, 'utf8');
    check('init --force overwrites the existing workflow',
      forced.status === 0 && afterForce.includes(CHECKOUT) && !afterForce.includes('# stale'),
      'exit ' + forced.status);
  } finally {
    fs.rmSync(writeDir, { recursive: true, force: true });
  }

  const helpOut = runCli(['--help']);
  check('--help documents init', /\binit\b/.test(helpOut.stdout), helpOut.stdout);

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  check('package.json has no install hook that would run init',
    !pkg.scripts || (!pkg.scripts.preinstall && !pkg.scripts.install && !pkg.scripts.postinstall));
}

// ---------------------------------------------------------------- HTML entities, exit 2, exclusions
{
  const { decode, normalizeSource, posixRel } = await import('../src/collect.mjs');
  const { isNonProductPath, normalizeMatchPath } = await import('../src/config.mjs');
  const STACK_FRAME = /^\s+at .+:\d+:\d+\)?\s*$/m;
  const payloads = [
    '&#12345678;', '&#xFF000000F6;', '&#55296;', '&#xD800;', '&#xDFFF;',
    '&#x110000;', '&#99999999999999999999;', '&#0;',
  ];
  for (const payload of payloads) {
    let decoded;
    let threw = null;
    try { decoded = decode('Keep ' + payload + ' intact.'); }
    catch (err) { threw = err; }
    check('decode leaves ' + payload + ' as written',
      !threw && decoded === 'Keep ' + payload + ' intact.',
      threw ? String(threw) : String(decoded));
  }
  check('decode still expands a valid decimal entity', decode('&#65;') === 'A', decode('&#65;'));
  check('decode still expands a valid hex apostrophe', decode('&#x27;') === "'", decode('&#x27;'));
  check('decode still expands a valid emoji entity', decode('&#x1F600;') === '😀', decode('&#x1F600;'));
  check('normalizeSource strips a UTF-8 BOM', normalizeSource('\uFEFFHello') === 'Hello');
  check('normalizeSource folds CRLF to LF', normalizeSource('a\r\nb\r\n') === 'a\nb\n');
  check('posixRel rewrites Windows separators', posixRel('docs\\privacy.md') === 'docs/privacy.md');
  check('normalizeMatchPath drops a leading ./', normalizeMatchPath('./README.md') === 'README.md');
  check('isNonProductPath matches Test\\\\Fixtures case-insensitively',
    isNonProductPath('Test\\Fixtures\\copy.md') === true);
  check('isNonProductPath leaves README.md', isNonProductPath('README.md') === false);
  check('isNonProductPath leaves docs/privacy.md', isNonProductPath('docs/privacy.md') === false);
  check('isNonProductPath matches changelog.md', isNonProductPath('CHANGELOG.md') === true);
  check('isNonProductPath matches CHANGELOG-old.md', isNonProductPath('CHANGELOG-old.md') === true);
  check('isNonProductPath matches CONTRIBUTING-guide.md', isNonProductPath('docs\\CONTRIBUTING-guide.md') === true);
  check('isNonProductPath matches USERS.md', isNonProductPath('users.md') === true);
  check('isNonProductPath matches BREAKING_CHANGES.md', isNonProductPath('Breaking_Changes.md') === true);
  check('isNonProductPath matches BREAKING_CHANGES-v2.md', isNonProductPath('BREAKING_CHANGES-v2.md') === true);

  const { loadConfig } = await import('../src/config.mjs');
  const { textFiles } = await import('../src/collect.mjs');
  const winCfg = loadConfig([], ROOT);
  check('isExcluded matches a Windows fixtures path case-insensitively',
    winCfg.isExcluded('Test\\Fixtures\\copy.md') === true);
  check('isExcluded leaves README.md', winCfg.isExcluded('README.md') === false);

  const walkDir = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-walk-'));
  try {
    fs.writeFileSync(path.join(walkDir, 'zeta.md'), 'We delete your account within 30 days of your request.\r\n');
    fs.writeFileSync(path.join(walkDir, 'alpha.md'), '\uFEFFWe never sell your personal data to third parties.\r\n');
    fs.writeFileSync(path.join(walkDir, 'skip.txt'), 'not collected\r\n');
    try {
      fs.symlinkSync(path.join(walkDir, 'alpha.md'), path.join(walkDir, 'link.md'));
    } catch {
      // Creating a symlink can require extra privilege; the skip is still in the walker.
    }
    const listed = textFiles(walkDir, winCfg).map((f) => path.basename(f));
    check('textFiles sorts collected names deterministically',
      listed.filter((n) => n === 'alpha.md' || n === 'zeta.md').join(',') === 'alpha.md,zeta.md',
      listed.join(','));
    check('textFiles skips a symlink when the OS allowed creating one',
      !listed.includes('link.md'), listed.join(','));
    const crlf = runCli(['say', walkDir, '--lang', 'en']);
    check('CRLF and BOM pages still yield customer-facing promises',
      /We delete your account within 30 days/.test(crlf.stdout || '')
        && /We never sell your personal data/.test(crlf.stdout || ''),
      (crlf.stdout || '').slice(0, 240));
  } finally {
    fs.rmSync(walkDir, { recursive: true, force: true });
  }

  const missingJson = runCli(['say', path.join(os.tmpdir(), 'svd-missing-dir-does-not-exist'), '--lang', 'en', '--format', 'json']);
  check('missing directory with --format json exits 2', missingJson.status === 2, 'exit ' + missingJson.status);
  check('missing directory with --format json keeps stdout empty',
    (missingJson.stdout || '') === '', JSON.stringify(missingJson.stdout));
  check('missing directory with --format json prints ASCII stderr',
    /^[\x09\x0A\x0D\x20-\x7E]*$/.test(missingJson.stderr || ''),
    JSON.stringify(missingJson.stderr));

  const missingSarif = runCli(['say', path.join(os.tmpdir(), 'svd-missing-dir-does-not-exist'), '--lang', 'en', '--format', 'sarif']);
  check('missing directory with --format sarif exits 2', missingSarif.status === 2, 'exit ' + missingSarif.status);
  check('missing directory with --format sarif keeps stdout empty',
    (missingSarif.stdout || '') === '', JSON.stringify(missingSarif.stdout));

  const binSrc = fs.readFileSync(path.join(ROOT, 'bin', 'said-vs-done.mjs'), 'utf8');
  const staticImports = [...binSrc.matchAll(/^\s*import\s+.+from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
  check('bin/said-vs-done.mjs has no static project imports',
    staticImports.every((spec) => spec.startsWith('node:')),
    staticImports.join(', ') || 'none');
  check('bin/said-vs-done.mjs dynamically imports src/cli.mjs',
    /await import\(['"]\.\.\/src\/cli\.mjs['"]\)/.test(binSrc));

  const lone = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-missing-mod-'));
  try {
    fs.mkdirSync(path.join(lone, 'bin'));
    fs.copyFileSync(CLI, path.join(lone, 'bin', 'said-vs-done.mjs'));
    const missing = spawnSync(process.execPath, [path.join(lone, 'bin', 'said-vs-done.mjs'), 'say', lone, '--format', 'json'], {
      encoding: 'utf8', timeout: 15000,
    });
    const missingErr = missing.stderr || '';
    check('missing src module exits 2', missing.status === 2, 'exit ' + missing.status + ' ' + missingErr.slice(0, 160));
    check('missing src module prints one ASCII stderr line',
      /^[\x20-\x7E]+\n?$/.test(missingErr) && /internal error/.test(missingErr),
      JSON.stringify(missingErr));
    check('missing src module keeps stdout empty for --format json',
      (missing.stdout || '') === '', JSON.stringify(missing.stdout));
    check('missing src module prints no stack by default', !STACK_FRAME.test(missingErr), missingErr);
    const missingDebug = spawnSync(process.execPath, [path.join(lone, 'bin', 'said-vs-done.mjs'), '--debug', 'say', lone], {
      encoding: 'utf8', timeout: 15000,
    });
    check('--debug prints a stack after a missing-module error',
      missingDebug.status === 2 && STACK_FRAME.test(missingDebug.stderr || ''),
      'exit ' + missingDebug.status + ' ' + (missingDebug.stderr || '').slice(0, 200));
  } finally {
    fs.rmSync(lone, { recursive: true, force: true });
  }

  for (const payload of payloads) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-entity-'));
    try {
      fs.writeFileSync(path.join(dir, 'index.html'),
        '<html lang="en"><body><p>We delete your account within 30 days of your request. ' +
        payload + '</p></body></html>\n');
      const r = runCli(['say', dir, '--lang', 'en']);
      const out = (r.stdout || '') + (r.stderr || '');
      check('CLI scan with ' + payload + ' does not crash',
        r.status === 0 || r.status === 1,
        'exit ' + r.status + ' ' + out.slice(0, 160));
      check('CLI scan with ' + payload + ' prints no RangeError',
        !/RangeError/.test(out) && !/Invalid code point/.test(out),
        out.slice(0, 160));
      check('CLI scan with ' + payload + ' prints no stack trace',
        !STACK_FRAME.test(out),
        out.slice(0, 160));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  const fatalUrl = new URL('../src/fatal.mjs', import.meta.url).href;
  const boom = spawnSync(process.execPath, ['--input-type=module', '-e',
    'import { installFatalHandlers } from ' + JSON.stringify(fatalUrl) + ';\n' +
    'installFatalHandlers();\n' +
    'throw new Error("forced-internal-failure");\n',
  ], { cwd: ROOT, encoding: 'utf8', timeout: 15000 });
  const boomOut = (boom.stdout || '') + (boom.stderr || '');
  check('internal error handler exits 2', boom.status === 2, 'exit ' + boom.status + ' ' + boomOut.slice(0, 160));
  check('internal error handler prints a one-line message',
    /^said-vs-done: internal error: forced-internal-failure\s*$/m.test(boom.stderr || ''),
    (boom.stderr || '').slice(0, 200));
  check('internal error handler hides the stack by default',
    !STACK_FRAME.test(boomOut), boomOut.slice(0, 200));
  check('internal error handler never exits 1', boom.status !== 1, 'exit ' + boom.status);

  const boomDebug = spawnSync(process.execPath, ['--input-type=module', '-e',
    'import { installFatalHandlers } from ' + JSON.stringify(fatalUrl) + ';\n' +
    'installFatalHandlers();\n' +
    'throw new Error("forced-internal-failure");\n',
  ], { cwd: ROOT, encoding: 'utf8', timeout: 15000, env: { ...process.env, DEBUG: '1' } });
  check('DEBUG=1 prints the stack after the one-line message',
    boomDebug.status === 2 && /forced-internal-failure/.test(boomDebug.stderr || '')
      && STACK_FRAME.test(boomDebug.stderr || ''),
    'exit ' + boomDebug.status + ' ' + (boomDebug.stderr || '').slice(0, 200));

  const boomFlag = spawnSync(process.execPath, ['--input-type=module', '-e',
    'import { installFatalHandlers } from ' + JSON.stringify(fatalUrl) + ';\n' +
    'installFatalHandlers();\n' +
    'throw new Error("forced-internal-failure");\n',
    '--', '--debug',
  ], { cwd: ROOT, encoding: 'utf8', timeout: 15000 });
  check('--debug prints the stack after the one-line message',
    boomFlag.status === 2 && STACK_FRAME.test(boomFlag.stderr || ''),
    'exit ' + boomFlag.status + ' ' + (boomFlag.stderr || '').slice(0, 200));

  const helpOut = runCli(['--help']);
  check('--help documents --debug', /--debug/.test(helpOut.stdout), helpOut.stdout);
  check('--help documents --include-tests', /--include-tests/.test(helpOut.stdout), helpOut.stdout);

  const noise = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-noise-'));
  try {
    fs.mkdirSync(path.join(noise, 'mdtest'), { recursive: true });
    fs.mkdirSync(path.join(noise, 'fixtures'), { recursive: true });
    fs.mkdirSync(path.join(noise, '__fixtures__'), { recursive: true });
    fs.mkdirSync(path.join(noise, 'test'), { recursive: true });
    fs.mkdirSync(path.join(noise, 'tests'), { recursive: true });
    fs.mkdirSync(path.join(noise, '__tests__'), { recursive: true });
    fs.mkdirSync(path.join(noise, '__snapshots__'), { recursive: true });
    const promise = 'We delete your account within 30 days of your request.\n';
    fs.writeFileSync(path.join(noise, 'mdtest', 'case.md'), promise);
    fs.writeFileSync(path.join(noise, 'fixtures', 'copy.md'), promise);
    fs.writeFileSync(path.join(noise, '__fixtures__', 'copy.md'), promise);
    fs.writeFileSync(path.join(noise, 'test', 'copy.md'), promise);
    fs.writeFileSync(path.join(noise, 'tests', 'copy.md'), promise);
    fs.writeFileSync(path.join(noise, '__tests__', 'copy.md'), promise);
    fs.writeFileSync(path.join(noise, '__snapshots__', 'out.md'), promise);
    fs.writeFileSync(path.join(noise, 'out.snap'), promise);
    fs.writeFileSync(path.join(noise, 'CHANGELOG.md'), promise);
    fs.writeFileSync(path.join(noise, 'CONTRIBUTING.md'), promise);
    fs.writeFileSync(path.join(noise, 'BREAKING_CHANGES.md'), promise);
    fs.writeFileSync(path.join(noise, 'USERS.md'), promise);

    const skipped = runCli(['say', noise, '--lang', 'en']);
    const skippedOut = (skipped.stdout || '') + (skipped.stderr || '');
    check('fixture-only tree prints No customer-facing text found',
      /No customer-facing text found/.test(skippedOut), skippedOut.slice(0, 200));
    check('fixture-only tree exits 0', skipped.status === 0, 'exit ' + skipped.status);
    check('fixture-only tree does not report covered promises',
      !/\bcovered\b/.test(skippedOut) && !/PROMISES=[1-9]/.test(skippedOut),
      skippedOut.slice(0, 200));

    const included = runCli(['say', noise, '--lang', 'en', '--include-tests']);
    check('--include-tests reads fixture promises',
      included.status === 0 || included.status === 1,
      'exit ' + included.status + ' ' + ((included.stdout || '') + (included.stderr || '')).slice(0, 160));
    check('--include-tests finds the fixture promise text',
      /We delete your account within 30 days/.test(included.stdout || ''),
      (included.stdout || '').slice(0, 200));

    fs.writeFileSync(path.join(noise, 'privacy.md'), promise);
    const mixed = runCli(['say', noise, '--lang', 'en']);
    check('product prose is still collected beside excluded fixtures',
      /privacy\.md/.test(mixed.stdout || '') && /We delete your account within 30 days/.test(mixed.stdout || ''),
      (mixed.stdout || '').slice(0, 240));
    check('excluded fixture paths stay out of the mixed scan',
      !/mdtest\//.test(mixed.stdout || '') && !/CHANGELOG\.md/.test(mixed.stdout || ''),
      (mixed.stdout || '').slice(0, 240));
  } finally {
    fs.rmSync(noise, { recursive: true, force: true });
  }

  const product = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-product-'));
  try {
    fs.mkdirSync(path.join(product, 'docs'));
    fs.mkdirSync(path.join(product, 'test'));
    const promise = 'We delete your account within 30 days of your request.\n';
    fs.writeFileSync(path.join(product, 'README.md'), promise);
    fs.writeFileSync(path.join(product, 'docs', 'privacy.md'),
      '\uFEFFWe never sell your personal data to third parties.\r\n');
    fs.writeFileSync(path.join(product, 'test', 'noise.md'), promise);
    const kept = runCli(['say', product, '--lang', 'en']);
    const keptOut = kept.stdout || '';
    check('README.md promise is still extracted',
      /README\.md/.test(keptOut) && /We delete your account within 30 days/.test(keptOut),
      keptOut.slice(0, 240));
    check('docs/privacy.md promise is still extracted from CRLF+BOM text',
      /docs\/privacy\.md/.test(keptOut) && /We never sell your personal data/.test(keptOut),
      keptOut.slice(0, 240));
    check('test/ noise stays out of the product scan',
      !/test\/noise\.md/.test(keptOut), keptOut.slice(0, 240));
    check('product scan with real promises does not exit 2',
      kept.status === 0 || kept.status === 1, 'exit ' + kept.status);
  } finally {
    fs.rmSync(product, { recursive: true, force: true });
  }

  const unread = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-unread-'));
  try {
    fs.mkdirSync(path.join(unread, 'node_modules'), { recursive: true });
    fs.writeFileSync(path.join(unread, 'node_modules', 'copy.md'),
      'We delete your account within 30 days of your request.\n');
    const unreadRun = runCli(['say', unread, '--lang', 'en']);
    const unreadOut = (unreadRun.stdout || '') + (unreadRun.stderr || '');
    check('node_modules-only tree still exits 2', unreadRun.status === 2, 'exit ' + unreadRun.status);
    check('node_modules-only tree keeps the unread diagnostic',
      /No \.html\/\.js\/\.md files/.test(unreadOut), unreadOut.slice(0, 200));
    check('node_modules-only tree does not claim a filtered success',
      !/^No customer-facing text found\s*$/.test(unreadOut.trim()), unreadOut.slice(0, 200));
  } finally {
    fs.rmSync(unread, { recursive: true, force: true });
  }

  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-empty-msg-'));
  try {
    const emptyRun = runCli(['say', empty, '--lang', 'en']);
    const emptyOut = emptyRun.stdout || '';
    check('empty directory still exits 2', emptyRun.status === 2, 'exit ' + emptyRun.status);
    check('empty directory starts with the no-sources diagnostic',
      /^No \.html\/\.js\/\.md files/.test(emptyOut.trim()), emptyOut.slice(0, 200));
  } finally {
    fs.rmSync(empty, { recursive: true, force: true });
  }

  const filtered = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-filtered-json-'));
  const snapDir = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-snapdir-'));
  try {
    fs.mkdirSync(path.join(filtered, 'mdtest'), { recursive: true });
    fs.writeFileSync(path.join(filtered, 'mdtest', 'case.md'),
      'We delete your account within 30 days of your request.\n');
    const sayFail = runCli(['say', filtered, '--lang', 'en', '--json', snapDir]);
    check('filtered empty say with a directory --json exits 2',
      sayFail.status === 2, 'exit ' + sayFail.status);
    const doneFail = runCli(['done', filtered, '--code', filtered, '--lang', 'en', '--json', snapDir]);
    check('filtered empty done with a directory --json exits 2',
      doneFail.status === 2, 'exit ' + doneFail.status);
  } finally {
    fs.rmSync(filtered, { recursive: true, force: true });
    fs.rmSync(snapDir, { recursive: true, force: true });
  }

  const distCase = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-dist-case-'));
  try {
    fs.mkdirSync(path.join(distCase, 'Dist'));
    fs.writeFileSync(path.join(distCase, 'Dist', 'privacy.md'),
      'We delete your account within 30 days of your request.\n');
    const distRun = runCli(['say', distCase, '--lang', 'en']);
    check('Dist/ is still read on a case-sensitive filesystem',
      /Dist\/privacy\.md/.test(distRun.stdout || '')
        && /We delete your account within 30 days/.test(distRun.stdout || ''),
      (distRun.stdout || '').slice(0, 240));
  } finally {
    fs.rmSync(distCase, { recursive: true, force: true });
  }
}

console.log('\n  ' + (failed ? failed + ' failed' : 'all CLI, annotation, quiet, and packaging checks passed'));
if (failed) process.exit(1);
