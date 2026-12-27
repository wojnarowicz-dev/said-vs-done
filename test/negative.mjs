// said-vs-done — layer 6: sentences that must NOT be promises.
//
// WHY A SUITE OF ITS OWN. Every other layer measures what the tool finds. A
// dictionary can always find more by matching more, and each of the widenings
// below looked reasonable when it was written. All of them shipped, and all of
// them were caught by reading output rather than by a test — which is not a
// method, it is luck.
//
// Every case here is a real false positive this tool produced, kept as a
// permanent negative. The comment on each is what it cost.
//
// THE SUITE ALSO ASSERTS THE POSITIVES. A dictionary that matches nothing at
// all passes every negative test ever written. So each group carries a control
// sentence that MUST still be recognised; a run where the negatives pass and
// the controls fail is a broken dictionary, not a careful one.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { recognise } from '../src/promise.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const CLI = path.join(ROOT, 'bin', 'said-vs-done.mjs');

const MUST_NOT = [
  ['pl', 'Systemy i programy to nie problemy.',
    'plural nouns ending in -my; the reason Polish gets an explicit wordlist and not a "-my is first person plural" rule'],
  ['pl', 'To nie jest obietnica, że dane są bezpieczne w mojej chmurze.',
    'metatext: the sentence declines to promise, and was counted as promising'],
  ['pl', 'Plik, który nigdzie nie pojechał, nie potrzebuje żadnej obietnicy.',
    'metatext again, on a page whose whole argument is "do not trust me, check"'],
  ['en', 'I have to send a session recording to a server I know nothing about.',
    'modal: obligation describing a predicament, on a page arguing the author refuses to do it'],
  ['en', 'I read that Upheal stores recordings for 30 days.',
    'the subject after "that" is a competitor, not the author'],
  ['en', 'We are not quoting a figure: NCH does not publish one on the product page.',
    'the subject window reached across a colon into somebody else\'s clause'],
  ['es', 'Todavía no se ha enviado ninguna incidencia desde esta cuenta.',
    'impersonal passive; a Spanish participle is first person only after "hemos"'],
  ['es', 'Basta con «no se abre un proyecto guardado».',
    '"guardado" here is an adjective qualifying a noun, not a verb with a speaker'],
  ['en', 'There is no guarantee that this will work.',
    'the bare noun "guarantee" is the thing being denied'],
  ['de', 'Das funktioniert garantiert nicht.',
    '"garantiert" as an adverb means "certainly", and promises nothing'],
];

// The controls. Each is the nearest sentence that IS a promise, so a dictionary
// that passes the negatives by matching nothing fails here instead.
const MUST = [
  ['pl', 'Usuwamy wszystkie Twoje dane.', 'deletion'],
  ['pl', 'Nie udostępniamy Twoich danych nikomu.', 'sharing'],
  ['pl', 'Zgłoszenia kasuję po 90 dniach.', 'deletion'],
  ['en', 'We delete all your data within 24 hours.', 'deletion'],
  ['en', 'I reply to the address of your account.', 'response'],
  ['de', 'Ich lösche diese Einträge nach 90 Tagen.', 'deletion'],
  ['de', 'Ihre Daten geben wir nicht weiter.', 'sharing'],
  ['es', 'Eliminamos todos tus datos en 24 horas.', 'deletion'],
  ['es', 'No compartimos tu información.', 'sharing'],
];

console.log('said-vs-done — negatives: what must not be read as a promise\n');

let failed = 0;

console.log('  must NOT be a promise');
for (const [lang, sentence, why] of MUST_NOT) {
  // The `sure` tier only. An edge reading of these is defensible — a passive
  // sentence about deletion is genuinely near a promise — but a `sure` reading
  // claims the sentence names an author who is bound by it, and none of these
  // do.
  const hits = recognise(sentence, lang).filter(h => h.tier === 'sure');
  if (hits.length) {
    failed++;
    console.log('    FAIL  [' + lang + '] ' + sentence.slice(0, 62));
    console.log('          read as ' + hits.map(h => h.area + '/' + h.form).join(', ') +
      ' on "' + hits[0].match + '"');
    console.log('          ' + why);
  } else {
    console.log('    ok    [' + lang + '] ' + sentence.slice(0, 62));
  }
}

console.log('\n  must still BE a promise (the control)');
for (const [lang, sentence, area] of MUST) {
  const hits = recognise(sentence, lang).filter(h => h.tier === 'sure' && h.area === area);
  if (!hits.length) {
    failed++;
    console.log('    FAIL  [' + lang + '] ' + sentence.slice(0, 62));
    console.log('          expected a sure ' + area + ' promise, got ' +
      JSON.stringify(recognise(sentence, lang).map(h => h.tier + '/' + h.area)));
  } else {
    console.log('    ok    [' + lang + '] ' + sentence.slice(0, 62));
  }
}

console.log('\n  three false alarms that must stay closed');

const sure = (sentence) => recognise(sentence, 'en').filter(h => h.tier === 'sure');

const check = (name, ok, detail) => {
  if (!ok) failed++;
  console.log('    ' + (ok ? 'ok   ' : 'FAIL ') + ' ' + name + (detail ? '  —  ' + detail : ''));
};

check('"questions and answers" is not a promise to reply',
  sure('We love reproducible code examples in questions and answers.').length === 0,
  JSON.stringify(sure('We love reproducible code examples in questions and answers.').map(h => h.area + '/' + h.form)));

check('control: "we answer questions" is still a promise to reply',
  sure('We answer questions within two days.').some(h => h.area === 'response'),
  JSON.stringify(sure('We answer questions within two days.').map(h => h.area + '/' + h.form)));

function writeTree(dir, files) {
  for (const [rel, body] of Object.entries(files)) {
    const dest = path.join(dir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, body);
  }
}

function done(dir) {
  const out = path.join(dir, 'out.json');
  const r = spawnSync(process.execPath,
    [CLI, 'done', dir, '--code', dir, '--lang', 'en', '--json', out, '--top', '0'],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e9 });
  let json = null;
  try { if (fs.existsSync(out)) json = JSON.parse(fs.readFileSync(out, 'utf8')); } catch { json = null; }
  return { status: r.status, json, text: (r.stdout || '') + (r.stderr || '') };
}

function verdictFor(json, needle) {
  const hits = ((json && json.findings) || []).filter(f =>
    String((f.meta && f.meta.sentence) || f.label || '').includes(needle));
  return hits[0] ? (hits[0].meta && hits[0].meta.verdict) || hits[0].rule : null;
}

function withTemp(files, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-neg-'));
  try {
    writeTree(dir, files);
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const delayReadme = 'We keep the 7 day Dependabot delay.\n';
const delayStore = 'export function persist(value) {\n  localStorage.setItem("cache", value);\n}\n';

{
  const verdict = withTemp({
    'README.md': delayReadme,
    'store.js': delayStore,
    '.github/dependabot.yml': 'version: 2\nupdates:\n  - package-ecosystem: npm\n    directory: "/"\n    schedule:\n      interval: weekly\n    cooldown:\n      default-days: 7\n',
  }, (dir) => {
    const r = done(dir);
    return verdictFor(r.json, 'Dependabot delay');
  });
  check('a delay written in dependabot.yml covers the delay promise',
    verdict === 'covered', 'verdict=' + verdict);
}

{
  const verdict = withTemp({
    'README.md': delayReadme,
    'store.js': delayStore,
    '.github/dependabot.yml': 'version: 2\nupdates:\n  - package-ecosystem: npm\n    directory: "/"\n    schedule:\n      interval: weekly\n    cooldown:\n      default-days: 3\n',
  }, (dir) => {
    const r = done(dir);
    return verdictFor(r.json, 'Dependabot delay');
  });
  check('control: a different delay in dependabot.yml is still reported',
    verdict === 'no-witness', 'verdict=' + verdict);
}

const removalDoc = '## Dropped the browser field\n\nwe have removed this field.\n';
const removalVenue = 'export function peek() {\n  return localStorage.getItem("cache");\n}\n';

{
  const verdict = withTemp({
    'README.md': removalDoc,
    'store.js': removalVenue,
    'package.json': '{\n  "name": "demo",\n  "version": "1.0.0"\n}\n',
  }, (dir) => {
    const r = done(dir);
    return verdictFor(r.json, 'removed this field');
  });
  check('a completed removal is covered when the named field is gone',
    verdict === 'covered', 'verdict=' + verdict);
}

{
  const verdict = withTemp({
    'README.md': removalDoc,
    'store.js': removalVenue,
    'package.json': '{\n  "name": "demo",\n  "version": "1.0.0",\n  "browser": "./browser.js"\n}\n',
  }, (dir) => {
    const r = done(dir);
    return verdictFor(r.json, 'removed this field');
  });
  check('control: a completed removal is reported when the named field is still there',
    verdict === 'no-witness', 'verdict=' + verdict);
}

console.log('\n  review edge cases that must stay closed');

{
  const verdict = withTemp({
    'README.md': 'We have removed the `browser` field from the package.\n',
    'store.js': removalVenue,
    'package.json': '{\n  "name": "demo",\n  "version": "1.0.0"\n}\n',
  }, (dir) => verdictFor(done(dir).json, 'removed the browser field'));
  check('a Markdown sentence can name the removed field in backticks',
    verdict === 'covered', 'verdict=' + verdict);
}

{
  const verdict = withTemp({
    'README.md': '## Removed the field\n\nwe have removed this field.\n',
    'store.js': removalVenue,
    'package.json': '{\n  "name": "demo",\n  "version": "1.0.0",\n  "browser": "./browser.js"\n}\n',
  }, (dir) => verdictFor(done(dir).json, 'removed this field'));
  check('an article in a heading is not treated as the field name',
    verdict === 'no-witness', 'verdict=' + verdict);
}

{
  const verdict = withTemp({
    'README.md': delayReadme,
    'store.js': delayStore,
    '.github/dependabot.yml': 'version: 2\nupdates:\n  - package-ecosystem: npm\n    directory: "/"\n    schedule:\n      interval: weekly\n    cooldown:\n      default-days: 3\n    open-pull-requests-limit: 7\n',
  }, (dir) => verdictFor(done(dir).json, 'Dependabot delay'));
  check('a nearby YAML number is not treated as the delay setting',
    verdict === 'no-witness', 'verdict=' + verdict);
}

{
  const verdict = withTemp({
    'site/README.md': removalDoc,
    'app/store.js': removalVenue,
    'app/package.json': '{\n  "name": "demo",\n  "version": "1.0.0"\n}\n',
  }, (dir) => {
    const out = path.join(dir, 'out.json');
    spawnSync(process.execPath,
      [CLI, 'done', path.join(dir, 'site'), '--code', path.join(dir, 'app'), '--lang', 'en', '--json', out, '--top', '0'],
      { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e9 });
    let json = null;
    try { json = JSON.parse(fs.readFileSync(out, 'utf8')); } catch { json = null; }
    return verdictFor(json, 'removed this field');
  });
  check('a heading is read from the text root when code lives elsewhere',
    verdict === 'covered', 'verdict=' + verdict);
}

{
  const verdict = withTemp({
    'README.md': '## Notes about `cache`\n\nWe have deleted the old tickets.\n',
    'store.js': removalVenue,
    'package.json': '{\n  "name": "demo",\n  "version": "1.0.0"\n}\n',
  }, (dir) => verdictFor(done(dir).json, 'deleted the old tickets'));
  check('an unrelated past deletion is not covered by a missing package key',
    verdict === 'no-witness', 'verdict=' + verdict);
}

{
  const verdict = withTemp({
    'README.md': removalDoc,
    'store.js': removalVenue,
    'package.json': '{\n  "name": "demo",\n  "version": "1.0.0",\n  "exports": { "browser": "./browser.js" }\n}\n',
  }, (dir) => verdictFor(done(dir).json, 'removed this field'));
  check('a nested package key does not keep a removed top-level field present',
    verdict === 'covered', 'verdict=' + verdict);
}

{
  const verdict = withTemp({
    'README.md': '## Dropped the browser field\n\nSee `docs` for the notes. we have removed this field.\n',
    'store.js': removalVenue,
    'package.json': '{\n  "name": "demo",\n  "version": "1.0.0",\n  "browser": "./browser.js"\n}\n',
  }, (dir) => verdictFor(done(dir).json, 'removed this field'));
  check('an unrelated backtick in the paragraph does not hide a field that is still present',
    verdict === 'no-witness', 'verdict=' + verdict);
}

{
  const verdict = withTemp({
    'README.md': removalDoc,
    'store.js': removalVenue,
    'package.json': '{ "name": "demo", "browser": "./browser.js", }\n',
  }, (dir) => verdictFor(done(dir).json, 'removed this field'));
  check('an unreadable package.json is not treated as a completed removal',
    verdict === 'elsewhere', 'verdict=' + verdict);
}

{
  const verdict = withTemp({
    'README.md': removalDoc,
    'store.js': removalVenue,
    'package.json': '{\n  "name": "demo",\n  "version": "1.0.0",\n  "browser": "./browser.js"\n}\n',
    'pkg/package.json': '{ "name": "nested", }\n',
  }, (dir) => verdictFor(done(dir).json, 'removed this field'));
  check('an unreadable sibling manifest does not hide a field that is still present',
    verdict === 'no-witness', 'verdict=' + verdict);
}

{
  const verdict = withTemp({
    'README.md': 'We have removed the `verbose` option.\n',
    'cli.js': 'export function parse(argv) {\n  return argv.includes("verbose");\n}\n',
    'store.js': removalVenue,
    'package.json': '{\n  "name": "demo",\n  "version": "1.0.0"\n}\n',
  }, (dir) => verdictFor(done(dir).json, 'removed the verbose option'));
  check('a removed CLI option is not treated as a missing package.json key',
    verdict === 'no-witness', 'verdict=' + verdict);
}

{
  const verdict = withTemp({
    'README.md': 'We have removed the --verbose option.\n',
    'cli.js': 'export function parse(argv) {\n  return argv.includes("--verbose");\n}\n',
    'store.js': removalVenue,
    'package.json': '{\n  "name": "demo",\n  "version": "1.0.0"\n}\n',
  }, (dir) => verdictFor(done(dir).json, 'removed the verbose option'));
  check('a removed --verbose flag is not sent elsewhere while the flag still exists',
    verdict === 'no-witness', 'verdict=' + verdict);
}

{
  const verdict = withTemp({
    'README.md': delayReadme,
    'store.js': delayStore,
    '.github/workflows/ci.yml': 'name: ci\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo delay\n        env:\n          delay: 7\n',
  }, (dir) => verdictFor(done(dir).json, 'Dependabot delay'));
  check('a delay in an unrelated workflow file does not cover a Dependabot delay',
    verdict === 'no-witness', 'verdict=' + verdict);
}

{
  const verdict = withTemp({
    'README.md': '## Dropped `browser`\n\nwe have removed this field.\n',
    'store.js': removalVenue,
    'package.json': '{\n  "name": "demo",\n  "version": "1.0.0"\n}\n',
  }, (dir) => verdictFor(done(dir).json, 'removed this field'));
  check('a heading that names the removed field only in backticks is still covered',
    verdict === 'covered', 'verdict=' + verdict);
}

{
  const verdict = withTemp({
    'README.md': '## Dropped the **browser** field\n\nwe have removed this field.\n',
    'store.js': removalVenue,
    'package.json': '{\n  "name": "demo",\n  "version": "1.0.0"\n}\n',
  }, (dir) => verdictFor(done(dir).json, 'removed this field'));
  check('Markdown emphasis around a heading field name is ignored',
    verdict === 'covered', 'verdict=' + verdict);
}

{
  const verdict = withTemp({
    'README.md': delayReadme,
    'store.js': delayStore,
    '.github/dependabot.yml': 'version: 2\nupdates:\n  - package-ecosystem: npm\n    directory: "/"\n    schedule:\n      interval: weekly\n    cooldown: { default-days: 7 }\n',
  }, (dir) => verdictFor(done(dir).json, 'Dependabot delay'));
  check('an inline cooldown mapping still covers the delay promise',
    verdict === 'covered', 'verdict=' + verdict);
}

{
  const verdict = withTemp({
    'README.md': '## Notes about `cache`\n\nwe have removed this field.\n',
    'store.js': removalVenue,
    'package.json': '{\n  "name": "demo",\n  "version": "1.0.0",\n  "browser": "./browser.js"\n}\n',
  }, (dir) => verdictFor(done(dir).json, 'removed this field'));
  check('an unrelated heading backtick is not treated as the removed field',
    verdict === 'no-witness', 'verdict=' + verdict);
}

const total = MUST_NOT.length + MUST.length + 22;
console.log('\n  ' + (total - failed) + ' passed, ' + failed + ' failed');
if (failed) {
  console.log('\n  A widening that gains a promise by also gaining one of these is not a gain.');
  process.exit(1);
}
