// said-vs-done — getting client-facing text out of a project.
//
// This is the layer between the files and the dictionary. It answers one
// question: what would a customer actually READ, and where does it live?
//
// THREE SOURCES, because promises are written in three places and a tool that
// reads only one of them undercounts silently:
//
//   HTML          text nodes, plus the attributes a customer sees — <title>,
//                 meta descriptions. Legal pages keep their text right here.
//   translations  an i18n table is a JavaScript object of strings. This is
//                 where a promise made in four languages actually lives, and
//                 where the language of each string is stated by its key.
//   other code    strings hard-coded in scripts. The language is not declared,
//                 so it has to be guessed, and the guess is allowed to fail.
//
// WHAT IS NOT CLIENT-FACING, and every one of these was read as prose once:
//
//   * a CSS comment. "the rest of the page stays put" matched the
//     transmission pattern for "stays on your machine".
//   * the body of <script> and <style>. Selectors and keyframes are not copy.
//   * an HTML comment. This project documents its markup heavily; the comments
//     discuss the very sentences below them.
//
// All three are blanked out BEFORE anything else runs, and blanked with spaces
// rather than removed, so that every line number this file reports is the line
// in the file as saved.

import fs from 'node:fs';
import path from 'node:path';
import { readSource } from './input.mjs';
import { guessLanguage } from './promise.mjs';
import { errorCode } from './types.mjs';

const TEXT_FILE = /\.(html?|js|mjs|cjs|ts|mts|md|json)$/i;
const TRANSLATION_FILE = /(i18n|l10n|locale|messages|translations?)/i;

// The language codes a translation table names its sections with. Wider than
// the four the dictionary knows on purpose: a `fr` section read as French
// yields no promises, which is right, whereas a `fr` section left unlabelled
// gets guessed at and French guessed from function words comes out Spanish.
const LANG_CODE = /^(pl|en|de|es|fr|it|cs|sk|uk|ru|nl|pt)([-_][A-Za-z]{2})?$/i;

// ---------------------------------------------------------------- entities
//
// A short table, not a library. These are the entities that actually occur in
// this kind of copy; anything else is left as written, which is visible in the
// output rather than silently wrong.
const ENT = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  ndash: '–', mdash: '—', hellip: '…',
  laquo: '«', raquo: '»', bdquo: '„', ldquo: '“',
  rdquo: '”', sbquo: '‚', minus: '−', deg: '°',
};

/**
 * Unicode scalar values only. Lone surrogates, NUL, and anything outside
 * 1..0x10FFFF are left as written. Digit length is capped before parseInt
 * so an overlong entity cannot overflow to Infinity.
 * @param {number} cp
 * @returns {boolean}
 */
function isUnicodeScalar(cp) {
  return Number.isSafeInteger(cp) && cp >= 1 && cp <= 0x10FFFF && !(cp >= 0xD800 && cp <= 0xDFFF);
}

/**
 * Decode a numeric entity, or leave the original spelling when the value
 * is not a Unicode scalar.
 * @param {string} original
 * @param {number} cp
 * @returns {string}
 */
function decodeNumericEntity(original, cp) {
  return isUnicodeScalar(cp) ? String.fromCodePoint(cp) : original;
}

/**
 * @param {unknown} s
 * @returns {string}
 */
export const decode = s => String(s)
  .replace(/&#(\d{1,7});/g, (match, d) => decodeNumericEntity(match, Number.parseInt(d, 10)))
  .replace(/&#x([0-9a-f]{1,6});/gi, (match, h) => decodeNumericEntity(match, Number.parseInt(h, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => {
    const key = String(n).toLowerCase();
    return Object.prototype.hasOwnProperty.call(ENT, key)
      ? ENT[/** @type {keyof typeof ENT} */ (key)]
      : m;
  });

/**
 * Strip a UTF-8 BOM and fold CRLF so line numbers stay stable on Windows.
 * @param {string} src
 * @returns {string}
 */
export function normalizeSource(src) {
  const text = src.charCodeAt(0) === 0xFEFF ? src.slice(1) : src;
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

/**
 * POSIX relative path: forward slashes, no leading `./`.
 * @param {string} rel
 * @returns {string}
 */
export function posixRel(rel) {
  return String(rel).replace(/\\/g, '/').replace(/^\.\//, '');
}

/**
 * @param {string} src
 * @param {RegExp} re
 * @returns {string}
 */
const blank = (src, re) => src.replace(re, m => m.replace(/[^\n]/g, ' '));

/**
 * @param {string} src
 * @returns {{ line: number, text: string, where: string }[]}
 */
export function htmlUnits(src) {
  let s = blank(src, /<!--[\s\S]*?-->/g);
  s = blank(s, /<script\b[^>]*>[\s\S]*?<\/script>/gi);
  s = blank(s, /<style\b[^>]*>[\s\S]*?<\/style>/gi);

  /** @type {{ line: number, text: string, where: string }[]} */
  const out = [];
  /** @param {number} i */
  const lineAt = i => s.slice(0, i).split('\n').length;

  for (const m of s.matchAll(/<meta[^>]+name=["'](?:description|og:description)["'][^>]*content=["']([^"']+)["']/gi))
    out.push({ line: lineAt(m.index ?? 0), text: decode(m[1]), where: 'meta' });
  for (const m of s.matchAll(/<meta[^>]+content=["']([^"']+)["'][^>]*name=["'](?:description|og:description)["']/gi))
    out.push({ line: lineAt(m.index ?? 0), text: decode(m[1]), where: 'meta' });
  for (const m of s.matchAll(/<title>([^<]+)<\/title>/gi))
    out.push({ line: lineAt(m.index ?? 0), text: decode(m[1]), where: 'title' });

  // TEXT NODES. A tag becomes NUL, and NUL is the split point — deliberately a
  // character that cannot occur in HTML source. A space would not do: the split
  // would then fall at every word, every fragment would be under the length
  // floor below, and a file full of promises would yield a total of zero.
  //
  // Written as an escape rather than as the byte itself. A literal NUL in a
  // source file makes the file binary to grep and to half the tools that would
  // ever read it — including this project's own collector, were it ever pointed
  // at itself.
  const NUL = String.fromCharCode(0);
  s = s.replace(/<[^>]*>/g, NUL);
  let line = 1;
  for (const chunk of s.split(NUL)) {
    const t = decode(chunk).replace(/\s+/g, ' ').trim();
    if (t.length >= 12) out.push({ line, text: t, where: 'text' });
    line += (chunk.match(/\n/g) || []).length;
  }
  return out;
}

/** @param {string} src @returns {string | null} */
export const htmlLanguage = src => (src.match(/<html[^>]+lang=["']([a-z]{2})/i) || [])[1] || null;

// ---------------------------------------------------------------- JavaScript strings
//
// A SCANNER, NOT A REGULAR EXPRESSION, and the difference is not stylistic.
// Values in a translation table carry apostrophes ("Jeśli konto o tym adresie
// istnieje"), escaped quotes, inline HTML, and they are concatenated with `+`
// across several lines. Every regular expression tried against that file cut a
// value at the first apostrophe inside it and handed the dictionary half a
// sentence — which changes what is found without changing any count enough to
// notice.
//
// It also tracks which top-level language key it is inside, because that is
// where the language of a translated string is actually stated. Guessing it
// from the text would be a second-best answer to a question the file answers.
/**
 * @param {string} src
 * @returns {{ key: string | null, line: number, text: string, lang: string | null }[]}
 */
export function jsStrings(src) {
  /** @type {{ key: string | null, line: number, text: string, lang: string | null }[]} */
  const out = [];
  let i = 0, line = 1, depth = 0;
  /** @type {string | null} */
  let lang = null, langDepth = -1;
  /** @type {string | null} */
  let pendingKey = null, pendingLine = 0;

  const readString = () => {
    const q = src[i];
    let v = '';
    i++;
    while (i < src.length) {
      const c = src[i];
      if (c === '\\') {
        const n = src[i + 1];
        v += n === 'n' ? '\n' : n === 't' ? ' ' : n === undefined ? '' : n;
        if (n === '\n') line++;
        i += 2;
        continue;
      }
      if (c === q) { i++; break; }
      if (c === '\n') line++;
      v += c; i++;
    }
    return v;
  };

  while (i < src.length) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') line++; i++; }
      i += 2; continue;
    }
    if (c === '{') { depth++; i++; continue; }
    if (c === '}') { if (depth === langDepth) { lang = null; langDepth = -1; } depth--; i++; continue; }

    if (c === '"' || c === "'" || c === '`') {
      const startLine = line;
      let v = readString();
      for (;;) {                                   // '...' + '...' + ...
        const m = src.slice(i, i + 200).match(/^\s*\+\s*(["'`])/);
        if (!m) break;
        i += m[0].length - 1;
        line += (m[0].match(/\n/g) || []).length;
        v += readString();
      }
      if (pendingKey) { out.push({ key: pendingKey, line: pendingLine || startLine, text: v, lang }); pendingKey = null; }
      continue;
    }

    const idm = src.slice(i).match(/^([A-Za-z_$][\w$]*)\s*:/);
    if (idm) {
      const name = idm[1];
      if (!name) { i++; continue; }
      i += idm[0].length;
      if (/^(pl|en|de|es|fr|it|cs|sk|uk|ru|nl|pt)$/.test(name) && lang === null &&
        /^\s*\{/.test(src.slice(i, i + 40))) {
        lang = name; langDepth = depth + 1;
      }
      pendingKey = name; pendingLine = line;
      continue;
    }
    i++;
  }
  return out;
}

// ---------------------------------------------------------------- JSON
//
// THE FORMAT THIS TOOL COULD NOT READ, AND THE MEASUREMENT THAT FOUND IT.
// Pointed at Matomo, the collector reported nothing and exited as though the
// question had been settled. Matomo's PRIVACY.md really does hold no promises —
// it is administrator documentation. What the run never said is that Matomo
// keeps its customer-facing copy in 66 `lang/en.json` files: 5590 strings,
// 5058 sentences, among them "We will not share it with anyone else or use it
// for any other purpose." Not one of them was opened.
//
// That is the tool's own silent zero — a confident count produced by a file
// filter, not by an absence of promises — and it is the same failure the
// unreadable-file list was added to prevent.
//
// A SCANNER RATHER THAN JSON.parse, for one reason: LINE NUMBERS. A parsed
// object has no positions, and a finding that cannot say which line it came
// from cannot be checked by the person reading the report. The scanner also
// survives the trailing commas and comments that real translation files
// accumulate, where JSON.parse would throw and take the whole file with it.
/**
 * @param {string} src
 * @returns {{ key: string | null, line: number, text: string, lang: string | null }[]}
 */
export function jsonStrings(src) {
  /** @type {{ key: string | null, line: number, text: string, lang: string | null }[]} */
  const out = [];
  let i = 0, line = 1, depth = 0;
  /** @type {string | null} */
  let lang = null, langDepth = -1;
  /** @type {string | null} */
  let pendingKey = null, pendingLine = 0;

  const readString = () => {
    let v = '';
    i++;                                        // past the opening quote
    while (i < src.length) {
      const c = src[i];
      if (c === '\\') {
        const n = src[i + 1];
        if (n === 'u') {
          const hex = src.slice(i + 2, i + 6);
          v += /^[0-9a-fA-F]{4}$/.test(hex) ? String.fromCharCode(parseInt(hex, 16)) : '';
          i += 6;
          continue;
        }
        v += n === 'n' ? '\n' : n === 't' ? ' ' : n === undefined ? '' : n;
        i += 2;
        continue;
      }
      if (c === '"') { i++; break; }
      if (c === '\n') line++;                   // invalid JSON, common in the wild
      v += c; i++;
    }
    return v;
  };

  while (i < src.length) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === '{' || c === '[') { depth++; i++; continue; }
    if (c === '}' || c === ']') {
      if (depth === langDepth) { lang = null; langDepth = -1; }
      depth--; pendingKey = null; i++; continue;
    }
    if (c === ',') { pendingKey = null; i++; continue; }
    if (c !== '"') { i++; continue; }

    const startLine = line;
    const value = readString();

    // IN JSON THE KEY IS A STRING TOO, which is the whole reason the JavaScript
    // scanner cannot be reused here: it recognises a key by an unquoted
    // identifier before a colon, sees two quoted strings instead, and emits
    // neither. What follows the closing quote decides which this one was.
    if (/^\s*:/.test(src.slice(i, i + 40))) {
      pendingKey = value;
      pendingLine = startLine;
      if (LANG_CODE.test(value) && lang === null && /^\s*:\s*\{/.test(src.slice(i, i + 60))) {
        lang = value.slice(0, 2).toLowerCase();
        langDepth = depth + 1;
      }
      continue;
    }
    out.push({ key: pendingKey, line: pendingLine || startLine, text: value, lang });
  }
  return out;
}

// THE LANGUAGE OF A TRANSLATION FILE IS USUALLY IN ITS PATH, not in its
// contents: `plugins/CoreHome/lang/en.json` says English before a single
// string is read. Guessing it from the text instead would be a second-best
// answer to a question the path has already answered.
const JSON_LANG_PATH =
  /(?:^|\/)[_.]?(?:lang|langs|locales?|i18n|l10n|translations?|messages)\/([A-Za-z]{2}(?:[-_][A-Za-z]{2})?)(?:\/|\.json$)|(?:^|\/)([A-Za-z]{2}(?:[-_][A-Za-z]{2})?)\.json$/;

/** @param {string} rel @returns {string | null} */
export function jsonLanguage(rel) {
  const m = JSON_LANG_PATH.exec(rel);
  const code = m && (m[1] || m[2]);
  return code && LANG_CODE.test(code) ? code.slice(0, 2).toLowerCase() : null;
}

// ---------------------------------------------------------------- sentences
/** @param {unknown} s @returns {string} */
export const stripTags = s => decode(String(s).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

// THE DASH AND THE MIDDLE DOT ARE SENTENCE BREAKS HERE. Polish marketing copy
// joins independent clauses with " — " and " · " far more often than with a
// full stop, and treating a whole paragraph as one sentence would put a verb
// and a negation from different clauses into the same negation window.
/** @param {string} text @returns {string[]} */
export function sentences(text) {
  return stripTags(text)
    .split(/(?<=[.!?])\s+(?=[A-ZĄĆĘŁŃÓŚŹŻÄÖÜÁÉÍÓÚÑ„"«])|\s+[—–]\s+|\s+·\s+|;\s+/)
    .map(s => s.trim())
    .filter(s => s.length >= 12 && s.length <= 400);
}

// ---------------------------------------------------------------- walking
/**
 * @param {string} root
 * @param {import('./types.mjs').Config | null | undefined} cfg
 * @returns {string[]}
 */
export function textFiles(root, cfg) {
  /** @type {string[]} */
  const acc = [];
  /** @param {string} dir */
  const walk = (dir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.isSymbolicLink()) continue;
      const p = path.join(dir, e.name);
      // MATCH RELATIVE TO THE SCAN ROOT. Absolute paths made `**/test/**`
      // skip every file when the caller pointed the tool at a directory that
      // itself lived under `test/` — including this repository's own fixtures.
      const rel = posixRel(path.relative(root, p));
      if (cfg && cfg.isExcluded(rel)) continue;
      if (e.isDirectory()) { walk(p); continue; }
      if (TEXT_FILE.test(e.name)) acc.push(p);
    }
  };
  walk(root);
  acc.sort((a, b) => {
    const left = posixRel(a);
    const right = posixRel(b);
    return left < right ? -1 : left > right ? 1 : 0;
  });
  return acc;
}

/**
 * How many readable text files the default non-product filter removed.
 * Build output, lockfiles, and user excludes do not count: those are not
 * the fixture/changelog filter, and a tree that holds only those paths is
 * still an unread scan.
 * @param {string} root
 * @param {import('./types.mjs').Config | null | undefined} cfg
 * @returns {number}
 */
export function countSkippedNonProduct(root, cfg) {
  if (!cfg || typeof cfg.skipsNonProduct !== 'function') return 0;
  const skipsNonProduct = cfg.skipsNonProduct;
  let skipped = 0;
  /** @param {string} dir */
  const walk = (dir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.isSymbolicLink()) continue;
      const p = path.join(dir, e.name);
      const rel = posixRel(path.relative(root, p));
      if (e.isDirectory()) {
        if (cfg.isExcluded(rel) && !skipsNonProduct(rel)) continue;
        walk(p);
        continue;
      }
      if (TEXT_FILE.test(e.name) && skipsNonProduct(rel)) skipped++;
    }
  };
  walk(root);
  return skipped;
}

/**
 * Every unit of client-facing text under `root`, with its file, line and
 * language. A unit is one string as the project stores it; splitting into
 * sentences happens after, so a caller that wants the whole paragraph can have
 * it.
 */
// A FILE THAT COULD NOT BE READ IS NOT A FILE WITH NO PROMISES IN IT.
//
// `catch { continue; }` here was a silent zero of the purest kind: a page whose
// permissions denied reading contributed nothing, the totals went down, and no
// line of output said a file had been skipped. The resilience suite classified
// that run as SILENT, which is the one outcome this tool is not allowed to
// produce — "you promise less than you thought" is a comforting answer, and
// nobody double-checks a comforting answer.
//
// The read is still not fatal: one unreadable file must not stop a scan of four
// hundred. It is remembered and said out loud at the end of the run.
/** @type {import('./types.mjs').UnreadableFile[]} */
const unreadable = [];

/** @returns {import('./types.mjs').UnreadableFile[]} */
export function unreadableFiles() {
  return unreadable.slice();
}

/**
 * @param {string} root
 * @param {import('./types.mjs').Config | null | undefined} cfg
 * @returns {import('./types.mjs').Collected}
 */
export function collect(root, cfg) {
  const files = textFiles(root, cfg);
  /** @type {import('./types.mjs').TextUnit[]} */
  const units = [];

  for (const f of files) {
    const rel = posixRel(path.relative(root, f));
    let src;
    try {
      src = readSource(f);
    } catch (err) {
      if (!unreadable.some(u => u.file === f)) unreadable.push({ file: f, rel, code: errorCode(err) });
      continue;
    }
    src = normalizeSource(src);

    if (/\.html?$/i.test(f)) {
      const pageLang = htmlLanguage(src);
      for (const u of htmlUnits(src)) units.push({ file: rel, ...u, lang: pageLang, key: null });
    } else if (/\.md$/i.test(f)) {
      let line = 1;
      for (const para of src.split(/\n\s*\n/)) {
        const t = para.replace(/[#*_`>|-]/g, ' ').replace(/\s+/g, ' ').trim();
        if (t.length >= 12) units.push({ file: rel, line, text: t, lang: null, key: null, where: 'md' });
        line += (para.match(/\n/g) || []).length + 2;
      }
    } else if (/\.json$/i.test(f)) {
      // A .json file is a translation table when its path says so; anything
      // else is a data file that happens to contain prose, and it gets the
      // higher floor for the same reason a hard-coded string does.
      const pathLang = jsonLanguage(rel);
      const table = pathLang !== null || TRANSLATION_FILE.test(rel);
      for (const u of jsonStrings(src)) {
        const long = table ? u.text.length >= 12 : (u.text.length >= 25 && /\s/.test(u.text.trim()));
        if (long)
          units.push({
            file: rel, line: u.line, text: u.text,
            lang: u.lang || pathLang, key: u.key, where: table ? 'i18n' : 'json',
          });
      }
    } else if (TRANSLATION_FILE.test(rel)) {
      for (const u of jsStrings(src))
        units.push({ file: rel, line: u.line, text: u.text, lang: u.lang, key: u.key, where: 'i18n' });
    } else {
      // A string hard-coded in an ordinary script. THE LENGTH FLOOR IS HIGHER
      // HERE on purpose: short literals in code are selectors, class names,
      // event names and keys — never sentences addressed to a customer.
      for (const u of jsStrings(src))
        if (u.text.length >= 25 && /\s/.test(u.text.trim()))
          units.push({ file: rel, line: u.line, text: u.text, lang: null, key: u.key, where: 'code' });
    }
  }

  return { root, files: files.length, skippedNonProduct: countSkippedNonProduct(root, cfg), units };
}

/**
 * Sentences ready for the dictionary: language resolved, one row per sentence.
 * `lang === null` rows are counted and kept, never silently dropped — a
 * sentence whose language could not be established is a sentence nothing was
 * asked about, and that has to be visible in the totals.
 */
/**
 * @param {import('./types.mjs').Collected} collected
 * @returns {{ rows: import('./types.mjs').SentenceRow[], unknown: number }}
 */
export function sentenceRows(collected) {
  /** @type {import('./types.mjs').SentenceRow[]} */
  const rows = [];
  let unknown = 0;
  for (const u of collected.units) {
    for (const s of sentences(u.text)) {
      const lang = u.lang || guessLanguage(s);
      if (!lang) { unknown++; continue; }
      rows.push({ file: u.file, line: u.line, key: u.key, where: u.where, lang, sentence: s });
    }
  }
  return { rows, unknown };
}
