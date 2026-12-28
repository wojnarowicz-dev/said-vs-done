// said-vs-done — GitHub Actions annotations, stdout summaries, and step summaries.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { halt } from './fatal.mjs';

/** @param {unknown} value @returns {string} */
export function escapeData(value) {
  return String(value ?? '')
    .replace(/%/g, '%25')
    .replace(/\r/g, '%0D')
    .replace(/\n/g, '%0A');
}

/** @param {unknown} value @returns {string} */
export function escapeProperty(value) {
  return escapeData(value)
    .replace(/:/g, '%3A')
    .replace(/,/g, '%2C');
}

/**
 * @param {unknown} doc
 * @returns {import('./types.mjs').SarifResult[]}
 */
function resultsOf(doc) {
  if (!doc || typeof doc !== 'object' || !('runs' in doc) || !Array.isArray(doc.runs)) return [];
  const run = doc.runs[0];
  if (!run || typeof run !== 'object' || !('results' in run) || !Array.isArray(run.results)) return [];
  return /** @type {import('./types.mjs').SarifResult[]} */ (run.results);
}

/**
 * @param {import('./types.mjs').SarifResult} result
 * @returns {{ file: string, line: number }}
 */
function locationOf(result) {
  const loc = result && result.locations && result.locations[0] && result.locations[0].physicalLocation;
  const file = loc && loc.artifactLocation && loc.artifactLocation.uri ? loc.artifactLocation.uri : '';
  const line = loc && loc.region && loc.region.startLine ? loc.region.startLine : 1;
  return { file, line };
}

/** @param {string | undefined} level @returns {'error' | 'warning' | 'notice'} */
function commandFor(level) {
  if (level === 'error') return 'error';
  if (level === 'warning') return 'warning';
  if (level === 'note' || level === 'none') return 'notice';
  return 'warning';
}

const STEP_SUMMARY_ROW_CAP = 50;

/** @param {unknown} value @returns {string} */
function markdownCell(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/`/g, '\\`')
    .replace(/\|/g, '\\|')
    .replace(/\*/g, '\\*')
    .replace(/_/g, '\\_')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/\r?\n/g, ' ');
}

/**
 * @param {unknown} doc
 * @returns {string}
 */
export function formatGithub(doc) {
  /** @type {string[]} */
  const lines = [];
  for (const result of resultsOf(doc)) {
    const { file, line } = locationOf(result);
    const props = [];
    if (file) props.push('file=' + escapeProperty(file));
    props.push('line=' + escapeProperty(String(line)));
    const message = '[' + (result.ruleId || 'said-vs-done') + '] ' + ((result.message && result.message.text) || '');
    lines.push('::' + commandFor(result.level) + ' ' + props.join(',') + '::' + escapeData(message));
  }
  return lines.length ? lines.join('\n') + '\n' : '';
}

/**
 * @param {unknown} doc
 * @param {{ incomplete?: boolean }} [opts]
 * @returns {string}
 */
export function formatStdoutSummary(doc, { incomplete = false } = {}) {
  const results = resultsOf(doc);
  if (!results.length) {
    return incomplete
      ? 'said-vs-done: scan incomplete; some input could not be read\n'
      : 'said-vs-done: 0 findings, pass\n';
  }
  const errors = results.filter((r) => r.level === 'error').length;
  const warnings = results.filter((r) => r.level === 'warning').length;
  const notes = results.length - errors - warnings;
  const noun = results.length === 1 ? 'finding' : 'findings';
  let out = 'said-vs-done: ' + results.length + ' ' + noun + ' (' +
    errors + ' error, ' + warnings + ' warning, ' + notes + ' note)\n';
  if (incomplete) out += 'said-vs-done: scan incomplete; some input could not be read\n';
  return out;
}

/**
 * @param {unknown} doc
 * @param {{ incomplete?: boolean }} [opts]
 * @returns {string}
 */
export function formatStepSummary(doc, { incomplete = false } = {}) {
  const results = resultsOf(doc);
  let out = '## said-vs-done\n\n';
  if (!results.length) {
    out += incomplete
      ? 'Scan incomplete. Some input could not be read.\n'
      : 'Pass: 0 findings.\n';
    return out;
  }
  out += '| Rule | Severity | Location | Message |\n|---|---|---|---|\n';
  const shown = results.slice(0, STEP_SUMMARY_ROW_CAP);
  for (const result of shown) {
    const { file, line } = locationOf(result);
    const location = file ? file + ':' + line : '';
    out += '| ' + markdownCell(result.ruleId) +
      ' | ' + markdownCell(result.level) +
      ' | ' + markdownCell(location) +
      ' | ' + markdownCell(result.message && result.message.text) +
      ' |\n';
  }
  if (results.length > STEP_SUMMARY_ROW_CAP) {
    const extra = results.length - STEP_SUMMARY_ROW_CAP;
    out += '\n...and ' + extra + ' more finding' + (extra === 1 ? '' : 's') + '\n';
  }
  if (incomplete) out += '\nScan incomplete. Some input could not be read.\n';
  return out;
}

/**
 * @param {string} file
 * @returns {unknown}
 */
function readSarif(file) {
  /** @type {unknown} */
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  return parsed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mode = process.argv[2];
  const file = process.argv[3];
  const incomplete = process.argv[4] === 'incomplete';
  if (!mode || !file) {
    console.error('usage: node src/github.mjs <summary|markdown|annotations> <sarif-file> [incomplete]');
    halt(2);
  }
  const doc = readSarif(file);
  if (mode === 'summary') process.stdout.write(formatStdoutSummary(doc, { incomplete }));
  else if (mode === 'markdown') process.stdout.write(formatStepSummary(doc, { incomplete }));
  else if (mode === 'annotations') process.stdout.write(formatGithub(doc));
  else {
    console.error('unknown mode: ' + mode);
    halt(2);
  }
}
