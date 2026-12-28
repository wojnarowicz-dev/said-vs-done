// said-vs-done / say — stage one: the promises, and nothing about the code.
//
// Reads client-facing text and reports every sentence that commits somebody to
// an act. It does NOT look at the code; `done` does that. The split is not
// tidiness — stage one has to be usable on its own, because the first question
// about a project is "how much am I promising", and that is answerable before
// any repository has been named.

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { t } from './lang.mjs';
import { makeFlag } from './args.mjs';
import { reportNonUtf8 } from './input.mjs';
import { loadConfig } from './config.mjs';
import { collect, sentenceRows, unreadableFiles } from './collect.mjs';
import { recognise, lexiconSize } from './promise.mjs';
import { summaryOf, summaryOfSay, exitCodeFor } from './summary.mjs';
import { noSourcesIn } from './population.mjs';
import { halt, installFatalHandlers } from './fatal.mjs';

const argv = process.argv.slice(2);
const ROOT = argv[0] ?? '';
const flag = makeFlag(argv);
const TOP = Number(flag('top', 40) ?? 40);
const TIER = String(flag('tier', 'all'));
const AREA = flag('area', null);

const cfg = loadConfig(argv, ROOT);

/**
 * @param {string} root
 * @param {import('./types.mjs').Config} cfg
 * @returns {import('./types.mjs').ScanResult}
 */
export function findPromises(root, cfg) {
  const collected = collect(root, cfg);
  const { rows, unknown } = sentenceRows(collected);

  /** @type {(import('./types.mjs').SentenceRow & import('./types.mjs').PromiseHit)[]} */
  const found = [];
  // SENTENCES LOOKED AT AND SET ASIDE, counted here rather than derived later.
  // `sentences - promises` would have been wrong twice over: promises are
  // de-duplicated across pages, and one sentence can carry two of them. This
  // is the number `notApplicable` needs — sentences the dictionaries were run
  // over, which committed nobody to anything.
  let rejected = 0;
  for (const r of rows) {
    const hits = recognise(r.sentence, r.lang);
    if (!hits.length) { rejected++; continue; }
    for (const h of hits) found.push({ ...r, ...h });
  }

  // ONE SENTENCE, MANY PAGES, ONE PROMISE. A site repeats its navigation and
  // its meta description on every page; counting occurrences would say this
  // project makes five hundred promises when it makes a few hundred. The
  // occurrences are kept as a number, because "said on 40 pages" is worth
  // knowing when the promise turns out to be unkept.
  /** @param {string} s */
  const norm = s => s.toLowerCase().replace(/\s+/g, ' ').trim();
  /** @type {Map<string, import('./types.mjs').PromiseRecord>} */
  const distinct = new Map();
  for (const p of found) {
    const k = [p.lang, p.area, p.form, norm(p.sentence)].join('|');
    if (!distinct.has(k)) distinct.set(k, { ...p, occurrences: 0, files: [] });
    const d = distinct.get(k);
    if (!d) continue;
    d.occurrences++;
    if (!d.files.includes(p.file)) d.files.push(p.file);
  }

  return {
    root,
    files: collected.files,
    skippedNonProduct: collected.skippedNonProduct || 0,
    sentences: rows.length,
    unknown,
    rejected,
    promises: [...distinct.values()].sort((a, b) =>
      a.file.localeCompare(b.file) || a.line - b.line),
  };
}

/**
 * @param {import('./types.mjs').PromiseRecord[]} promises
 * @returns {import('./types.mjs').Finding[]}
 */
export function toFindings(promises) {
  return promises.map(p => ({
    rule: p.area,
    file: p.file,
    // THE ANCHOR IS THE KEY WHERE THERE IS ONE. An i18n key is the project's
    // own stable name for a sentence and survives every rewording; without one
    // the normalised sentence has to do, and a reworded sentence then reads as
    // one promise gone and one arrived. That is the honest outcome: reworded
    // copy IS a different promise until somebody says otherwise.
    anchor: p.key || p.sentence.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 90),
    line: p.line,
    label: '[' + p.lang + '] ' + p.area + '/' + p.form + (p.negated ? '/NEG' : '') +
      '  ' + p.sentence.slice(0, 110),
    meta: {
      lang: p.lang, area: p.area, form: p.form, tier: p.tier,
      negated: p.negated, match: p.match, where: p.where,
      key: p.key, occurrences: p.occurrences,
      sentence: p.sentence,
      time: p.qualifiers.time, totality: p.qualifiers.totality,
    },
  }));
}

// ---------------------------------------------------------------- run
// RUN ONLY WHEN THIS FILE IS THE ENTRY POINT. Hand-building the URL to
// compare against was wrong on Windows in two ways at once: the drive letter
// needs the third slash and every separator needs flipping. pathToFileURL
// does both, and `done.mjs` imports `say.mjs` — so getting this wrong runs
// stage one's whole report in the middle of stage two.
// The guard on argv[1] is not defensive noise: under `node -e` and under a
// test that imports this module there IS no entry script, and pathToFileURL
// throws on undefined. Importing a module must never be able to crash.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  installFatalHandlers();
  const result = findPromises(ROOT, cfg);

  const missing = noSourcesIn(result.files, '.html/.js/.md', ROOT);
  if (missing && (result.skippedNonProduct || 0) > 0) {
    console.log(t('noCustomerFacingText'));
    const summary = summaryOfSay({
      reported: 0, rejected: 0, filteredOut: 0, unreadable: 0, textRead: 0,
    });
    const { prepare, resultExit } = await import('./snapshot.mjs');
    prepare(argv, {
      detector: 'say', root: ROOT, args: argv.slice(1), cfg,
      counts: {
        files: 0, sentences: 0, unknownLanguage: 0,
        promises: 0, sure: 0, edge: 0, rejected: 0,
      },
      findings: [],
      summary,
    });
    resultExit(0);
    halt(process.exitCode === 2 ? 2 : 0);
  }
  if (missing) {
    console.log(missing);

    // THE SAME DEFECT AS IN done.mjs, AND IT LIVED IN BOTH COMMANDS. The
    // sentence above says nothing was read; the exit code said the run was
    // fine. A build reads the number.
    const summary = summaryOf({}, { textRead: 0 });
    console.log('');
    console.log(t('summaryLine', summary.actionable, summary.explained,
      summary.notApplicable, summary.unreachable));
    console.log(t('summaryUnread'));
    halt(2);
  }

  let shown = result.promises;
  if (TIER !== 'all') shown = shown.filter(p => p.tier === TIER);
  if (AREA && AREA !== true) shown = shown.filter(p => p.area === AREA);

  const { prepare, diffHeader, resultExit } = await import('./snapshot.mjs');
  const sure = result.promises.filter(p => p.tier === 'sure');
  const edge = result.promises.filter(p => p.tier === 'edge');

  // THE FOUR NUMBERS FOR A COMMAND THAT JUDGES NOTHING. They were missing here
  // entirely on the successful path and present on the failing one, so a build
  // reading `summary.unreachable` from `say` got an object when something had
  // broken and `undefined` when everything had worked. See summaryOfSay for
  // what each of them counts and why `explained` is always zero.
  //
  // `filteredOut` is the promises `--tier` or `--area` set aside. They are
  // still promises; the reader asked for a subset. Counting them under
  // notApplicable is what stops those two flags removing items in silence —
  // the defect just fixed in supadrift's allow-lists, which is the same defect.
  const summary = summaryOfSay({
    reported: shown.length,
    rejected: result.rejected,
    filteredOut: result.promises.length - shown.length,
    unreadable: unreadableFiles().length,
    textRead: result.files,
  });

  const w = prepare(argv, {
    detector: 'say', root: ROOT, args: argv.slice(1), cfg,
    counts: {
      files: result.files, sentences: result.sentences, unknownLanguage: result.unknown,
      promises: result.promises.length, sure: sure.length, edge: edge.length,
      rejected: result.rejected,
    },
    findings: toFindings(shown),
    summary,
  });

  const lex = lexiconSize();
  /**
   * @param {import('./types.mjs').PromiseRecord[]} rows
   * @param {'lang' | 'area' | 'form'} key
   */
  const tally = (rows, key) => {
    /** @type {Map<string, number>} */
    const m = new Map();
    for (const r of rows) m.set(String(r[key]), (m.get(String(r[key])) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => k + '=' + v).join('  ');
  };

  console.log(t('sayTitle'));
  console.log(t('root') + ROOT);
  console.log(t('sayLexicon', lex.pl, lex.en, lex.de, lex.es, lex.edge));
  console.log(t('sayStats', result.files, result.sentences, result.unknown));
  console.log(t('sayCounts', result.promises.length, sure.length, edge.length));
  console.log(t('sayByLang', tally(result.promises, 'lang')));
  console.log(t('sayByArea', tally(result.promises, 'area')));
  console.log(t('sayByForm', tally(result.promises, 'form')));
  console.log(t('settings') + cfg.describe());
  diffHeader(w);
  console.log(t('sayTierHint'));
  console.log('');

  for (const f of w.toShow.slice(0, TOP)) {
    const meta = f.meta || {};
    const time = Array.isArray(meta.time) ? meta.time : [];
    const totality = Array.isArray(meta.totality) ? meta.totality : [];
    console.log('  ' + String(meta.tier ?? '').padEnd(5) + f.label);
    console.log('        ' + f.file + ':' + f.line + (meta.key ? '  key=' + meta.key : '') +
      (Number(meta.occurrences) > 1 ? '  x' + meta.occurrences : '') +
      (time.length ? '  time=' + time.join(',') : '') +
      (totality.length ? '  all=' + totality.join(',') : ''));
  }
  if (w.toShow.length > TOP) console.log('  ... and ' + (w.toShow.length - TOP) + ' more');

  // SAID LAST, so it is the line left on screen rather than something scrolled
  // past. Both of these subtract from the totals printed above, and a total
  // that is quietly short is the failure this whole tool is about.
  const skipped = unreadableFiles();
  if (skipped.length) {
    console.log('');
    console.log(t('unreadableFiles', skipped.length,
      skipped.slice(0, 5).map(u => u.rel + ' (' + u.code + ')').join(', ') +
      (skipped.length > 5 ? ', ...' : '')));
    console.log(t('unreadableHint'));
  }
  reportNonUtf8(p => p);

  // FOUR STATES, ONE LINE, BECAUSE A BUILD READS ONE NUMBER — and printed on
  // this path too, not only when the run had nothing to read.
  console.log('');
  console.log(t('summaryLine', summary.actionable, summary.explained,
    summary.notApplicable, summary.unreachable));
  if (summary.unreachableIs.couldNotBeRead > 0)
    console.log(t('summaryUnreadPartial', summary.unreachableIs.couldNotBeRead));

  // THE EXIT CODE GOES THROUGH THE SHARED RULE INSTEAD OF ITS OWN ARITHMETIC.
  // It was `w.newCount ? 1 : 0`, which is the same contract the rule states —
  // but written out a second time, so `--fail-on-state` did nothing here and
  // the 2 for "nothing actionable and something unread" was unreachable. The
  // help offers that flag for both commands.
  resultExit(exitCodeFor(summary, {
    newActionable: w.newCount,
    failOnState: argv.includes('--fail-on-state'),
  }));
}
