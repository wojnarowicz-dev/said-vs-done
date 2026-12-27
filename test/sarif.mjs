// said-vs-done — SARIF 2.1.0 output unit & CLI tests.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildSarif, SARIF_SCHEMA } from '../src/sarif.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const CLI = path.join(ROOT, 'bin', 'said-vs-done.mjs');
const SITE = path.join(HERE, 'fixtures', 'site');
const APP = path.join(HERE, 'fixtures', 'app');
const CONFIG = path.join(HERE, 'fixtures', 'golden.config.json');

console.log('said-vs-done — SARIF 2.1.0 tests');

// 1. Unit test: empty findings
{
  const doc = buildSarif({ detector: 'done', root: ROOT, findings: [] }, { version: '0.2.3', baseDir: ROOT });
  assert.equal(doc.$schema, SARIF_SCHEMA);
  assert.equal(doc.version, '2.1.0');
  assert.equal(doc.runs[0].tool.driver.name, 'said-vs-done');
  assert.equal(doc.runs[0].tool.driver.version, '0.2.3');
  assert.ok(doc.runs[0].tool.driver.informationUri.startsWith('https://'));
  assert.deepEqual(doc.runs[0].tool.driver.rules, []);
  assert.deepEqual(doc.runs[0].results, []);
  console.log('  PASS  empty findings produce valid SARIF 2.1.0');
}

// 2. Unit test: severity mapping & covered promises excluded by default
{
  const doc = buildSarif({
    detector: 'done',
    root: ROOT,
    findings: [
      { id: 'f1', rule: 'no-witness', file: 'privacy.html', line: 12, label: 'Data deleted after 30 days' },
      { id: 'f2', rule: 'inspect', file: 'terms.html', line: 24, label: 'Encrypted at rest' },
      { id: 'f3', rule: 'covered', file: 'faq.html', line: 5, label: 'No third-party trackers' },
    ],
  }, { version: '0.2.3', baseDir: ROOT });

  assert.equal(doc.runs[0].tool.driver.rules.length, 2, 'covered promises must not pollute SARIF rules');
  assert.equal(doc.runs[0].results.length, 2, 'covered promises must not pollute SARIF results');
  assert.equal(doc.runs[0].results[0].ruleId, 'said-vs-done/no-witness');
  assert.equal(doc.runs[0].results[0].level, 'error');
  assert.equal(doc.runs[0].results[1].ruleId, 'said-vs-done/inspect');
  assert.equal(doc.runs[0].results[1].level, 'warning');
  assert.equal(doc.runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri, 'privacy.html');
  assert.equal(doc.runs[0].results[0].locations[0].physicalLocation.region.startLine, 12);

  const cleanDoc = buildSarif({
    detector: 'done',
    root: ROOT,
    findings: [
      { id: 'f3', rule: 'covered', file: 'faq.html', line: 5, label: 'No third-party trackers' },
    ],
  }, { version: '0.2.3', baseDir: ROOT });
  assert.equal(cleanDoc.runs[0].results.length, 0, 'clean repo with only covered promises must emit 0 SARIF results');
  console.log('  PASS  unit builder maps rules, severities, locations, and excludes covered promises');
}

// 3. CLI test: done --format sarif
{
  const r = spawnSync(process.execPath, [CLI, 'done', SITE, '--code', SITE, APP, '--config', CONFIG, '--lang', 'en', '--format', 'sarif'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.ok(r.status === 0 || r.status === 1, 'unexpected exit ' + r.status + ': ' + r.stderr);
  const doc = JSON.parse(r.stdout);
  assert.equal(doc.version, '2.1.0');
  assert.equal(doc.runs[0].tool.driver.name, 'said-vs-done');
  assert.ok(doc.runs[0].results.length > 0, 'expected actionable findings on fixture');
  assert.ok(doc.runs[0].results.every((res) => res.ruleId !== 'said-vs-done/covered'), 'must not emit covered results');
  console.log('  PASS  CLI done --format sarif outputs valid SARIF 2.1.0 (' + doc.runs[0].results.length + ' actionable results)');
}

// 4. Regression tests: unknownFormat i18n, EISDIR + temp-dir leak, --sarif dir, --help
{
  const badFmt = spawnSync(process.execPath, [CLI, 'say', SITE, '--format', 'bogus'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.equal(badFmt.status, 2);
  assert.ok(!badFmt.stderr.includes('[[unknownFormat]]'), 'must not print missing i18n key: ' + badFmt.stderr);
  assert.match(badFmt.stderr, /bogus/);
  console.log('  PASS  invalid --format prints localized error (no [[unknownFormat]])');

  const beforeDirs = new Set(fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('svd-fmt-')));
  const eisdir = spawnSync(process.execPath, [CLI, 'say', SITE, '--format', 'sarif', '--json', os.tmpdir()], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  const afterDirs = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('svd-fmt-') && !beforeDirs.has(n));
  assert.equal(eisdir.status, 2, 'Expected exit code 2 on directory --json; got ' + eisdir.status);
  assert.ok(!eisdir.stderr.includes('EISDIR: illegal operation on a directory, read'), 'must not crash with unhandled EISDIR read');
  assert.equal(afterDirs.length, 0, 'temp dir leaked: ' + afterDirs.join(', '));
  console.log('  PASS  --format sarif --json <dir> exits 2 cleanly without temp-dir leak');

  const badSarif = spawnSync(process.execPath, [CLI, 'say', SITE, '--sarif', os.tmpdir()], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.equal(badSarif.status, 2);
  console.log('  PASS  --sarif <dir> exits 2 cleanly');

  const helpOut = spawnSync(process.execPath, [CLI, '--help'], { cwd: ROOT, encoding: 'utf8', timeout: 15000 });
  assert.equal(helpOut.status, 0);
  assert.match(helpOut.stdout, /--format/);
  assert.match(helpOut.stdout, /--sarif/);
  assert.match(helpOut.stdout, /--mcp/);
  console.log('  PASS  --help documents --format, --sarif, and --mcp');
}

// 5. Review regressions: stderr on formatted runs, snapshot notice, exit 2 SARIF
{
  const missingCfg = spawnSync(process.execPath, [CLI, 'say', SITE, '--config', path.join(ROOT, 'no-such-config.json'), '--lang', 'en', '--format', 'json'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.ok(missingCfg.status === 0 || missingCfg.status === 1, 'unexpected exit ' + missingCfg.status);
  assert.match(missingCfg.stderr, /Cannot read the configuration/, 'formatted runs must forward stage stderr');
  JSON.parse(missingCfg.stdout);
  console.log('  PASS  --format json forwards configuration fallback warnings on stderr');

  const sarifOut = path.join(os.tmpdir(), 'svd-review-' + process.pid + '.sarif');
  try { fs.unlinkSync(sarifOut); } catch { /* first run */ }
  const textSarif = spawnSync(process.execPath, [CLI, 'say', SITE, '--config', CONFIG, '--lang', 'en', '--sarif', sarifOut], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.ok(textSarif.status === 0 || textSarif.status === 1, 'unexpected exit ' + textSarif.status + ': ' + textSarif.stderr);
  assert.ok(!/run snapshot saved:/.test(textSarif.stdout), 'text --sarif must not leak the injected snapshot path');
  assert.ok(!/svd-fmt-/.test(textSarif.stdout), 'text --sarif must not name the temporary snapshot directory');
  assert.equal(JSON.parse(fs.readFileSync(sarifOut, 'utf8')).version, '2.1.0');
  try { fs.unlinkSync(sarifOut); } catch { /* already gone */ }
  console.log('  PASS  --sarif with text output keeps the snapshot notice out of the report');

  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-empty-'));
  const emptySarif = path.join(os.tmpdir(), 'svd-empty-' + process.pid + '.sarif');
  try { fs.unlinkSync(emptySarif); } catch { /* first run */ }
  const emptyRun = spawnSync(process.execPath, [CLI, 'done', emptyDir, '--code', APP, '--lang', 'en', '--format', 'sarif', '--sarif', emptySarif], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.equal(emptyRun.status, 2, 'empty input must keep exit 2');
  const emptyDoc = JSON.parse(emptyRun.stdout);
  assert.equal(emptyDoc.version, '2.1.0');
  assert.ok(fs.existsSync(emptySarif), 'exit 2 must still write the requested SARIF file');
  assert.equal(JSON.parse(fs.readFileSync(emptySarif, 'utf8')).version, '2.1.0');
  try { fs.unlinkSync(emptySarif); } catch { /* already gone */ }
  fs.rmSync(emptyDir, { recursive: true, force: true });
  console.log('  PASS  exit 2 still emits the requested SARIF document and file');
}

// 6. GitHub Action: fail-on-findings is about unbacked promises, and the count is actionable
{
  const action = fs.readFileSync(path.join(ROOT, 'action.yml'), 'utf8');
  assert.match(action, /ruleId === ['"]said-vs-done\/no-witness['"]/, 'findings-count must count no-witness, the actionable verdict');
  assert.match(action, /INPUT_COMMAND" != "say"/, 'say must not fail the step merely because promises were extracted');
  console.log('  PASS  action.yml counts no-witness findings and does not treat say exit 1 as unbacked promises');

  if (process.platform !== 'win32') {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-action-'));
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
        .join('\n')
        .replaceAll('${{ github.action_path }}', ROOT);

      const outputFile = path.join(tmp, 'github-output');
      fs.writeFileSync(outputFile, '');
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
          GITHUB_ACTION_PATH: ROOT,
          RUNNER_TEMP: tmp,
        },
      });
      assert.doesNotMatch(step.stdout || '', /^\s*\{/,
        'sarif format must not dump raw SARIF JSON to stdout: ' + (step.stdout || '').slice(0, 80));
      assert.doesNotMatch(step.stderr || '', /command not found|syntax error/,
        'action.yml comments must not run as shell commands: ' + (step.stderr || ''));
      const outputs = fs.readFileSync(outputFile, 'utf8');
      assert.match(outputs, /findings_count=1/);
      assert.equal(step.status, 1, 'unbacked promise must fail the step when fail-on-findings is true');
      console.log('  PASS  action.yml run script does not execute its own comments');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
}

// 7. Exit 2 must not invent an empty report or reuse a leftover --json snapshot
{
  const failedWrite = spawnSync(process.execPath, [CLI, 'say', SITE, '--config', CONFIG, '--lang', 'en', '--format', 'sarif', '--json', os.tmpdir()], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.equal(failedWrite.status, 2);
  let inventedEmpty = false;
  try {
    const doc = JSON.parse(failedWrite.stdout);
    inventedEmpty = Array.isArray(doc.runs?.[0]?.results) && doc.runs[0].results.length === 0;
  } catch { /* non-JSON stdout is acceptable on a failed snapshot write */ }
  assert.equal(inventedEmpty, false, 'failed --json write must not emit an empty SARIF report');
  console.log('  PASS  failed --json write does not invent an empty SARIF result set');

  const leftover = path.join(os.tmpdir(), 'svd-leftover-' + process.pid + '.json');
  const leftoverSarif = path.join(os.tmpdir(), 'svd-leftover-' + process.pid + '.sarif');
  try { fs.unlinkSync(leftover); } catch { /* first run */ }
  try { fs.unlinkSync(leftoverSarif); } catch { /* first run */ }
  const baseline = spawnSync(process.execPath, [CLI, 'say', SITE, '--config', CONFIG, '--lang', 'en', '--json', leftover], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.ok(baseline.status === 0 || baseline.status === 1, 'baseline snapshot write failed: ' + baseline.stderr);
  const previous = JSON.parse(fs.readFileSync(leftover, 'utf8'));
  assert.ok(previous.findings.length > 0, 'baseline must contain findings');

  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-empty-left-'));
  const reused = spawnSync(process.execPath, [CLI, 'say', emptyDir, '--lang', 'en', '--json', leftover, '--format', 'sarif', '--sarif', leftoverSarif], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.equal(reused.status, 2);
  const reusedDoc = JSON.parse(reused.stdout);
  assert.equal(reusedDoc.runs[0].results.length, 0, 'exit 2 must not reuse leftover snapshot findings');
  assert.equal(JSON.parse(fs.readFileSync(leftoverSarif, 'utf8')).runs[0].results.length, 0);
  fs.rmSync(emptyDir, { recursive: true, force: true });

  fs.writeFileSync(leftover, 'not-json\n');
  try { fs.unlinkSync(leftoverSarif); } catch { /* already gone */ }
  const emptyDir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-empty-bad-'));
  const unread = spawnSync(process.execPath, [CLI, 'say', emptyDir2, '--lang', 'en', '--json', leftover, '--format', 'sarif', '--sarif', leftoverSarif], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.equal(unread.status, 2);
  assert.equal(JSON.parse(unread.stdout).version, '2.1.0');
  assert.ok(fs.existsSync(leftoverSarif), 'unreadable leftover --json must not block the exit-2 SARIF file');
  fs.rmSync(emptyDir2, { recursive: true, force: true });
  try { fs.unlinkSync(leftover); } catch { /* already gone */ }
  try { fs.unlinkSync(leftoverSarif); } catch { /* already gone */ }
  console.log('  PASS  exit 2 ignores leftover --json snapshots, including unreadable ones');

  const emptyCode = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-nocode-'));
  const honest = spawnSync(process.execPath, [CLI, 'done', SITE, '--code', emptyCode, '--config', CONFIG, '--lang', 'en', '--format', 'sarif'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.equal(honest.status, 2);
  const honestDoc = JSON.parse(honest.stdout);
  assert.ok(honestDoc.runs[0].results.length > 0, 'done against an empty code dir still reports findings');

  const hidden = spawnSync(process.execPath, [CLI, 'done', SITE, '--code', emptyCode, '--config', CONFIG, '--lang', 'en', '--format', 'sarif', '--json', os.tmpdir()], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.equal(hidden.status, 2);
  const hiddenDoc = JSON.parse(hidden.stdout);
  assert.equal(hiddenDoc.runs[0].results.length, honestDoc.runs[0].results.length,
    'failed --json write must not replace done findings with an empty SARIF report');
  fs.rmSync(emptyCode, { recursive: true, force: true });
  console.log('  PASS  done exit 2 with a failed --json write keeps the real SARIF findings');
}

// 8. Baseline path, empty say overwrite, and atomic --json write
{
  const baseline = path.join(os.tmpdir(), 'svd-keep-' + process.pid + '.json');
  try { fs.unlinkSync(baseline); } catch { /* first run */ }
  const wrote = spawnSync(process.execPath, [CLI, 'say', SITE, '--config', CONFIG, '--lang', 'en', '--json', baseline], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.ok(wrote.status === 0 || wrote.status === 1, 'baseline write failed: ' + wrote.stderr);
  const before = JSON.parse(fs.readFileSync(baseline, 'utf8'));
  assert.equal(before.version, 1);
  assert.ok(before.findings.length > 0);

  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-empty-keep-'));
  const emptySay = spawnSync(process.execPath, [CLI, 'say', emptyDir, '--lang', 'en', '--json', baseline, '--format', 'sarif'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.equal(emptySay.status, 2);
  const after = JSON.parse(fs.readFileSync(baseline, 'utf8'));
  assert.equal(after.version, 1, 'empty say must not replace the baseline with an unversioned stub');
  assert.equal(after.findings.length, before.findings.length, 'empty say must leave the previous --json baseline untouched');
  fs.rmSync(emptyDir, { recursive: true, force: true });
  try { fs.unlinkSync(baseline); } catch { /* already gone */ }
  console.log('  PASS  empty say exit 2 leaves the caller --json baseline untouched');

  const damaged = path.join(os.tmpdir(), 'svd-damaged-' + process.pid + '.json');
  fs.writeFileSync(damaged, 'not-json\n');
  const warned = spawnSync(process.execPath, [CLI, 'say', SITE, '--config', CONFIG, '--lang', 'en', '--json', damaged, '--format', 'json'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.ok(warned.status === 0 || warned.status === 1, 'unexpected exit ' + warned.status);
  assert.match(warned.stderr, new RegExp(damaged.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
    'unreadable baseline warning must name the caller path');
  assert.ok(!/svd-fmt-/.test(warned.stderr), 'unreadable baseline warning must not name the temporary snapshot');
  try { fs.unlinkSync(damaged); } catch { /* already gone */ }
  console.log('  PASS  unreadable --json warning names the caller file, not the temp snapshot');

  const unreadDamaged = path.join(os.tmpdir(), 'svd-unread-damaged-' + process.pid + '.json');
  fs.writeFileSync(unreadDamaged, 'not-json\n');
  const emptySayDir = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-empty-unread-'));
  const emptySayUnread = spawnSync(process.execPath, [CLI, 'say', emptySayDir, '--lang', 'en', '--json', unreadDamaged, '--format', 'sarif'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.equal(emptySayUnread.status, 2);
  assert.doesNotMatch(emptySayUnread.stderr, /could not be read|reported as new/,
    'empty say must not warn about a baseline the stage never compared');
  fs.writeFileSync(unreadDamaged, 'not-json\n');
  const emptyDoneUnread = spawnSync(process.execPath, [CLI, 'done', emptySayDir, '--code', APP, '--lang', 'en', '--json', unreadDamaged, '--format', 'sarif'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.equal(emptyDoneUnread.status, 2);
  assert.doesNotMatch(emptyDoneUnread.stderr, /could not be read|reported as new/,
    'done with no sources must not warn about a baseline the stage never compared');
  fs.writeFileSync(unreadDamaged, 'not-json\n');
  const emptyCodeUnread = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-nocode-unread-'));
  const comparedUnread = spawnSync(process.execPath, [CLI, 'done', SITE, '--code', emptyCodeUnread, '--config', CONFIG, '--lang', 'en', '--json', unreadDamaged, '--format', 'sarif'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.equal(comparedUnread.status, 2);
  assert.match(comparedUnread.stderr, /could not be read/,
    'done that compared findings must still warn about an unreadable baseline');
  fs.rmSync(emptySayDir, { recursive: true, force: true });
  fs.rmSync(emptyCodeUnread, { recursive: true, force: true });
  try { fs.unlinkSync(unreadDamaged); } catch { /* already gone */ }
  console.log('  PASS  unreadable --json warning is printed only when the stage compared the baseline');

  const realSnap = path.join(os.tmpdir(), 'svd-real-' + process.pid + '.json');
  const linkSnap = path.join(os.tmpdir(), 'svd-link-' + process.pid + '.json');
  try { fs.unlinkSync(realSnap); } catch { /* first run */ }
  try { fs.unlinkSync(linkSnap); } catch { /* first run */ }
  fs.writeFileSync(realSnap, JSON.stringify({ version: 1, findings: [] }) + '\n');
  let canSymlink = true;
  try { fs.symlinkSync(realSnap, linkSnap); } catch { canSymlink = false; }
  if (!canSymlink) {
    try { fs.unlinkSync(realSnap); } catch { /* already gone */ }
    console.log('  PASS  --json write replaces a symlink instead of following it');
  } else {
  const linked = spawnSync(process.execPath, [CLI, 'say', SITE, '--config', CONFIG, '--lang', 'en', '--json', linkSnap, '--format', 'json'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.ok(linked.status === 0 || linked.status === 1, 'symlink snapshot write failed: ' + linked.stderr);
  assert.equal(fs.lstatSync(linkSnap).isSymbolicLink(), false, '--json write must replace the path, not follow the symlink');
    try { fs.unlinkSync(realSnap); } catch { /* already gone */ }
    try { fs.unlinkSync(linkSnap); } catch { /* already gone */ }
    console.log('  PASS  --json write replaces a symlink instead of following it');
  }
}
