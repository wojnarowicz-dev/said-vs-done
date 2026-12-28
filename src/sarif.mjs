// said-vs-done — SARIF 2.1.0 output builder (zero external dependencies).
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { isRecord } from './types.mjs';

const require = createRequire(import.meta.url);
const PKG = require('../package.json');

export const SARIF_SCHEMA = 'https://raw.githubusercontent.com/oasis-tcs/sarif-spec/main/sarif-2.1/schema/sarif-schema-2.1.0.json';
export const INFO_URI = 'https://github.com/wojnarowicz-dev/said-vs-done';

const LEVEL_BY_RULE = {
  'no-witness': 'error',
  inspect: 'warning',
  covered: 'note',
  elsewhere: 'note',
};

const HELP_URI = INFO_URI + '/blob/main/docs/reference.md';

const HELP_ANCHOR_BY_RULE = {
  'no-witness': 'rule-no-witness',
  inspect: 'rule-inspect',
  elsewhere: 'rule-elsewhere',
  covered: 'rule-covered',
  promise: 'rule-promise',
};

/** @param {unknown} ruleId @returns {string} */
function helpUriFor(ruleId) {
  const raw = String(ruleId || '').replace(/^said-vs-done\//, '');
  const table = /** @type {Record<string, string>} */ (HELP_ANCHOR_BY_RULE);
  const anchor = table[raw] || 'rule-promise';
  return HELP_URI + '#' + anchor;
}

const DESC_BY_RULE = {
  'no-witness': {
    name: 'PromiseWithoutWitness',
    short: 'User-facing promise has no supporting witness in the scanned code.',
    full: 'A concrete promise found in user-facing documentation, UI, or legal copy has no matching implementation witness in the scanned repositories.',
    securitySeverity: '7.5',
    tags: ['security', 'compliance', 'documentation-drift', 'promise'],
  },
  inspect: {
    name: 'PromiseNeedsInspection',
    short: 'User-facing promise has partial evidence and requires manual verification.',
    full: 'A promise found in user-facing copy matched an area in code, but specific numbers or guarantees could not be verified mechanically.',
    securitySeverity: '4.0',
    tags: ['security', 'compliance', 'manual-review', 'promise'],
  },
  covered: {
    name: 'PromiseCovered',
    short: 'User-facing promise is backed by a witness in code.',
    full: 'A promise found in user-facing copy has a matching implementation witness in the scanned code.',
    securitySeverity: '0.0',
    tags: ['compliance', 'promise'],
  },
  elsewhere: {
    name: 'PromiseElsewhere',
    short: 'User-facing promise falls outside the scanned repository scope.',
    full: 'A promise found in user-facing copy refers to a system or policy outside the scanned code roots.',
    securitySeverity: '1.0',
    tags: ['compliance', 'scope', 'promise'],
  },
};

/** @param {{ name: string, full: string }} desc */
function ruleHelp(desc) {
  return {
    text: desc.full,
    markdown: '**' + desc.name + '.** ' + desc.full,
  };
}

/**
 * @param {string} ruleId
 * @param {string} file
 * @param {number} line
 * @param {string | undefined} anchor
 * @returns {string}
 */
function fingerprintOf(ruleId, file, line, anchor) {
  return crypto.createHash('sha256')
    .update([ruleId, file, String(line || 1), anchor || ''].join('\x1f'))
    .digest('hex')
    .slice(0, 16);
}

/**
 * @param {string} filePath
 * @param {string} rootDir
 * @param {string} baseDir
 * @returns {string}
 */
function toRelativeUri(filePath, rootDir, baseDir) {
  if (!filePath) return '';
  const abs = path.isAbsolute(filePath)
    ? filePath
    : path.resolve(rootDir || process.cwd(), filePath);
  const rel = path.relative(baseDir || process.cwd(), abs);
  return rel.split(path.sep).join('/');
}

/**
 * @param {unknown} [snapshot]
 * @param {{ version?: string, baseDir?: string, includeCovered?: boolean }} [opts]
 */
export function buildSarif(snapshot = {}, opts = {}) {
  const snap = isRecord(snapshot) ? snapshot : {};
  const version = opts.version || PKG.version;
  const detector = typeof snap.detector === 'string' && snap.detector ? snap.detector : 'done';
  const rootDir = typeof snap.root === 'string' && snap.root ? path.resolve(snap.root) : process.cwd();
  const baseDir = opts.baseDir ? path.resolve(opts.baseDir) : process.cwd();
  const rawFindings = Array.isArray(snap.findings) ? snap.findings.filter(isRecord) : [];
  const findings = opts.includeCovered
    ? rawFindings
    : rawFindings.filter((f) => f.rule !== 'covered');

  /** @type {{ id: string, level: string, name: string, short: string, full: string, securitySeverity: string, tags: string[] }[]} */
  const usedRules = [];
  /** @type {Map<string, number>} */
  const ruleIndexById = new Map();
  const levelByRule = /** @type {Record<string, string>} */ (LEVEL_BY_RULE);
  const descByRule = /** @type {Record<string, { name: string, short: string, full: string, securitySeverity: string, tags: string[] }>} */ (DESC_BY_RULE);

  const results = findings.map((f) => {
    const rawRule = typeof f.rule === 'string' && f.rule ? f.rule : 'promise';
    const ruleId = 'said-vs-done/' + rawRule;
    const level = levelByRule[rawRule] || 'note';
    if (!ruleIndexById.has(ruleId)) {
      const desc = descByRule[rawRule] || {
        name: rawRule.replace(/[^a-zA-Z0-9_]/g, '_'),
        short: 'Promise extracted by said-vs-done (' + rawRule + ').',
        full: 'User-facing promise or compliance claim reported by said-vs-done under category ' + rawRule + '.',
        securitySeverity: '3.0',
        tags: ['compliance', 'promise'],
      };
      ruleIndexById.set(ruleId, usedRules.length);
      usedRules.push({ id: ruleId, level, ...desc });
    }
    const line = Math.max(1, Number(f.line) || 1);
    const uri = toRelativeUri(typeof f.file === 'string' ? f.file : '', rootDir, baseDir);
    const anchor = typeof f.anchor === 'string' ? f.anchor : '';
    const msg = (typeof f.label === 'string' && f.label)
      ? f.label
      : (detector + '/' + rawRule + (anchor ? ': ' + anchor : ''));
    /** @type {{ ruleId: string, ruleIndex: number | undefined, level: string, message: { text: string }, partialFingerprints: { saidVsDoneKey: string }, locations?: { physicalLocation: { artifactLocation: { uri: string }, region: { startLine: number } } }[] }} */
    const entry = {
      ruleId,
      ruleIndex: ruleIndexById.get(ruleId),
      level,
      message: { text: msg },
      partialFingerprints: {
        saidVsDoneKey: (typeof f.id === 'string' && f.id) ? f.id : fingerprintOf(ruleId, uri, line, anchor),
      },
    };
    if (uri) {
      entry.locations = [{
        physicalLocation: {
          artifactLocation: { uri },
          region: { startLine: line },
        },
      }];
    }
    return entry;
  });

  return {
    $schema: SARIF_SCHEMA,
    version: '2.1.0',
    runs: [{
      tool: {
        driver: {
          name: 'said-vs-done',
          version,
          informationUri: INFO_URI,
          rules: usedRules.map((r) => ({
            id: r.id,
            name: r.name,
            shortDescription: { text: r.short },
            fullDescription: { text: r.full },
            helpUri: helpUriFor(r.id),
            help: ruleHelp(r),
            defaultConfiguration: { level: r.level },
            properties: {
              'security-severity': r.securitySeverity,
              tags: r.tags,
              precision: 'high',
            },
          })),
        },
      },
      results,
    }],
  };
}
