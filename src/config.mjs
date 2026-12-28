// said-vs-done — exclusions and mutes.
//
// TAKEN FROM odd-one-out, not rewritten. The two tools share this layer
// verbatim on purpose: a second implementation of it would be a second place
// to fix, and the difference between the tools is in what they MEASURE, not
// in how they read a flag or write a run to disk.
//
// TWO DIFFERENT THINGS, deliberately kept apart:
//
//   exclude  — what NOT TO READ. It affects the population, so it also changes
//              the pattern: excluding tests can raise or lower conventionality.
//   mute     — what NOT TO SHOW. The site is read and counted towards the
//              population, it just does not reach the report or the ranking.
//
// Confusing the two corrupts results silently: a mute implemented as an
// exclusion removes the site from the population and weakens the very rule that
// caught it.
//
// A default list is built in so the tool works with no configuration. An
// `.said-vs-done.json` file in the scanned directory (or one given via --config)
// adds to it; `"exclude"` replaces the defaults only when
// `"excludeDefaults": false` is given.
import fs from 'node:fs';
import path from 'node:path';
import { t } from './lang.mjs';
import { hasFlag, valueOf } from './args.mjs';
import { errorMessage, isRecord } from './types.mjs';

export const DEFAULT_EXCLUDE = [
  '**/build/**', '**/target/**', '**/out/**', '**/dist/**',
  '**/node_modules/**', '**/.git/**', '**/.idea/**',
  '**/generated/**', '**/coverage/**',
  // A BUILD OUTPUT IS THE SAME PROMISE COUNTED TWICE. The first project this was
  // run against kept a compiled copy of the whole site under out/production/ —
  // and a copy of that copy inside itself. Without these the run counted every
  // sentence five times and the total claimed far more promises than were ever
  // written. '**/out/**' above catches that one; these are the other shapes the
  // same mistake takes.
  '**/main_extracted/**', '**/vendor/**', '**/*.min.js', '**/*.bundle.js',
  // ONCE .json IS READ, THESE ARE PROSE. A lock file is a hundred thousand
  // strings of versions and hashes; a compiler config is machine settings; and
  // this tool's own run snapshots hold every promise it has ever found,
  // verbatim, so a second run over the same directory would read its own output
  // back in and count each promise twice. That last one is not hypothetical —
  // it is the build-output mistake above, wearing the tool's own name.
  '**/package-lock.json', '**/composer.lock', '**/*.lock.json',
  '**/tsconfig*.json', '**/.said-vs-done/**', '**/.said-vs-done.json',
];

// TEST FIXTURES AND CONTRIBUTOR PROSE ARE NOT WHAT A CUSTOMER READS.
// On one formatter repository, 375 of 382 extracted "promises" came from
// mdtest fixtures. CHANGELOG and CONTRIBUTING talk to contributors. Snapshots
// are recorded output. `--include-tests` puts this list back when a scan
// really is about those files.
export const NON_PRODUCT_EXCLUDE = [
  '**/mdtest/**', '**/fixtures/**', '**/__fixtures__/**', '**/__snapshots__/**',
  '**/test/**', '**/tests/**', '**/__tests__/**',
  '**/*.snap', '**/CHANGELOG*.md', '**/CONTRIBUTING*.md',
  '**/BREAKING_CHANGES*.md', '**/USERS.md',
];

const NON_PRODUCT_SEGMENT = /(^|\/)(mdtest|fixtures?|__fixtures__|__snapshots__|__tests__|tests?)(\/|$)/i;
const SNAP_FILE = /\.snap$/i;
const CONTRIBUTOR_DOC = /^(changelog|contributing|breaking_changes).*\.md$/i;
const USERS_DOC = /^users\.md$/i;

/**
 * @param {string} p
 * @returns {string}
 */
export function normalizeMatchPath(p) {
  return String(p).replace(/\\/g, '/').replace(/^\.\//, '');
}

/**
 * Customer-facing collection skips fixtures, snapshots, and contributor prose.
 * Matching is case-insensitive on POSIX-normalized paths. README.md and docs/
 * stay in the scan.
 * @param {string} p
 * @returns {boolean}
 */
export function isNonProductPath(p) {
  const s = normalizeMatchPath(p);
  if (NON_PRODUCT_SEGMENT.test(s) || SNAP_FILE.test(s)) return true;
  const base = s.split('/').pop() || '';
  return CONTRIBUTOR_DOC.test(base) || USERS_DOC.test(base);
}

export const CONFIG_NAME = '.said-vs-done.json';

// A minimal pattern matcher: ** (any segments), * (within one segment).
// Deliberately no library — this is a dozen lines, and every dependency in a
// tool meant to survive `npm i -g` has a cost.
const META = '.+^${}()|[]\\';
/** @param {string} pattern @returns {RegExp} */
function toRegExp(pattern) {
  let out = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === undefined) continue;
    if (c === '*') {
      if (pattern[i + 1] === '*') {
        i++;
        if (pattern[i + 1] === '/') { i++; out += '(?:.*/)?'; }  // **/ = zero or more segments
        else out += '.*';
      } else {
        out += '[^/]*';                                          // * = within a single segment
      }
    } else if (META.includes(c)) {
      out += '\\' + c;
    } else {
      out += c;
    }
  }
  return new RegExp('^' + out + '$');
}

/**
 * @param {string[]} [argv]
 * @param {string} [root]
 * @returns {import('./types.mjs').Config}
 */
export function loadConfig(argv = [], root = process.cwd()) {
  const explicit = valueOf(argv, 'config');

  /** @type {string | null} */
  let file = explicit;
  if (!file) {
    for (const dir of [root, process.cwd()]) {
      try {
        const p = path.join(dir, CONFIG_NAME);
        if (fs.existsSync(p)) { file = p; break; }
      } catch { /* directory may not exist */ }
    }
  }

  /** @type {unknown} */
  let parsed = {};
  if (file) {
    try {
      parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      console.error(t('configUnreadable', file, errorMessage(err)));
      console.error(t('configFallback'));
      parsed = {};
      file = null;
    }
  }

  const raw = isRecord(parsed) ? parsed : {};
  const useDefaults = raw.excludeDefaults !== false;
  const extraExclude = Array.isArray(raw.exclude)
    ? raw.exclude.filter((p) => typeof p === 'string')
    : [];
  const includeTests = hasFlag(argv, 'include-tests');
  const applyNonProduct = useDefaults && !includeTests;
  const defaults = useDefaults
    ? [...DEFAULT_EXCLUDE, ...(includeTests ? [] : NON_PRODUCT_EXCLUDE)]
    : [];
  const exclude = [...defaults, ...extraExclude];
  const regexes = exclude.map(toRegExp);

  // mute: a list of finding ids, or objects {id, reason}
  /** @type {Map<string, string>} */
  const mute = new Map();
  const muteList = Array.isArray(raw.mute) ? raw.mute : [];
  for (const m of muteList) {
    if (typeof m === 'string') mute.set(m, '');
    else if (isRecord(m) && typeof m.id === 'string') {
      mute.set(m.id, typeof m.reason === 'string' ? m.reason : '');
    }
  }

  /** @param {unknown} p */
  const norm = p => String(p).replace(/\\/g, '/');
  /** @type {Map<string, string[] | null>} */
  const fileLinesCache = new Map();   // pathArg -> file lines (or null if unreadable)

  return {
    file,
    exclude,
    mute,
    /** whether to skip this path while READING */
    /** @param {string} p */
    isExcluded(p) {
      const s = normalizeMatchPath(p);
      if (applyNonProduct && isNonProductPath(s)) return true;
      return regexes.some(r => r.test(s));
    },
    /** whether this path was dropped by the default non-product filter */
    /** @param {string} p */
    skipsNonProduct(p) {
      return applyNonProduct && isNonProductPath(p);
    },
    /** whether a finding with this id is hidden IN THE REPORT (population stays) */
    /** @param {string} id */
    isMuted(id) {
      return mute.has(id);
    },
    /**
     * Muting with a COMMENT in the code: `<!-- said-vs-done: ok — reason -->`.
     *
     * A mute file is good for bulk decisions, but it forces you to jump between
     * the code and the configuration, and it records a fingerprint that cannot
     * be read in place. A comment stands where the decision was made and travels
     * with the code through moves and merges.
     *
     * We look at the finding's own line and the line ABOVE it — both forms are
     * natural:
     *     <p>We reply within a day.</p>  <!-- said-vs-done: ok — not a promise -->
     *     <!-- said-vs-done: ok — as above -->
     *     <p>We reply within a day.</p>
     */
    /**
     * @param {string} absFile
     * @param {number} line
     * @returns {string | null}
     */
    mutedByComment(absFile, line) {
      if (!absFile || !line) return null;
      let lines = fileLinesCache.get(absFile);
      if (lines === undefined) {
        try { lines = fs.readFileSync(absFile, 'utf8').split(/\r?\n/); }
        catch { lines = null; }
        fileLinesCache.set(absFile, lines);
      }
      if (!lines) return null;
      for (const nr of [line - 1, line - 2]) {
        const content = lines[nr];
        if (!content) continue;
        const m = content.match(/said-vs-done:\s*ok\b[ \t]*[—:-]?[ \t]*(.*)$/i);
        if (m) return (m[1] || '').replace(/\s*(\*\/|-->)\s*$/, '').trim() || t('noReason');
      }
      return null;
    },
    /** @param {string} id @returns {string} */
    muteReason(id) {
      return mute.get(id) || '';
    },
    describe() {
      return t('exclusions', exclude.length) +
        (this.file ? ' (config: ' + norm(this.file) + ')' : t('defaults')) +
        (mute.size ? t('mutes', mute.size) : '');
    },
  };
}
