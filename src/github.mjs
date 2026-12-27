// said-vs-done — GitHub Actions annotations, stdout summaries, and step summaries.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export function escapeData(value) {
  return String(value ?? '')
    .replace(/%/g, '%25')
    .replace(/\r/g, '%0D')
    .replace(/\n/g, '%0A');
}

export function escapeProperty(value) {
  return escapeData(value)
    .replace(/:/g, '%3A')
    .replace(/,/g, '%2C');
}

function resultsOf(doc) {
  return (doc && doc.runs && doc.runs[0] && Array.isArray(doc.runs[0].results))
    ? doc.runs[0].results
    : [];
}

function locationOf(result) {
  const loc = result && result.locations && result.locations[0] && result.locations[0].physicalLocation;
  const file = loc && loc.artifactLocation && loc.artifactLocation.uri ? loc.artifactLocation.uri : '';
  const line = loc && loc.region && loc.region.startLine ? loc.region.startLine : 1;
  return { file, line };
}

function commandFor(level) {
  if (level === 'error') return 'error';
  if (level === 'warning') return 'warning';
  if (level === 'note' || level === 'none') return 'notice';
  return 'warning';
}

const STEP_SUMMARY_ROW_CAP = 50;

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

export function formatGithub(doc) {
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

function readSarif(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mode = process.argv[2];
  const file = process.argv[3];
  const incomplete = process.argv[4] === 'incomplete';
  if (!mode || !file) {
    console.error('usage: node src/github.mjs <summary|markdown|annotations> <sarif-file> [incomplete]');
    process.exit(2);
  }
  const doc = readSarif(file);
  if (mode === 'summary') process.stdout.write(formatStdoutSummary(doc, { incomplete }));
  else if (mode === 'markdown') process.stdout.write(formatStepSummary(doc, { incomplete }));
  else if (mode === 'annotations') process.stdout.write(formatGithub(doc));
  else {
    console.error('unknown mode: ' + mode);
    process.exit(2);
  }
}
