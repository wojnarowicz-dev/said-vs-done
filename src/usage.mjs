// said-vs-done — the help screen.
//
// A SEPARATE FILE, because help is the only output a person reads BEFORE
// deciding whether to run the tool a second time, and it is the output most
// likely to bypass the dictionary and ship in the author's own language.
import { t } from './lang.mjs';
import { halt } from './fatal.mjs';

/**
 * @param {Record<string, import('./types.mjs').CommandSpec>} COMMANDS
 * @param {number} [code]
 * @returns {never}
 */
export function help(COMMANDS, code = 0) {
  const w = code === 0 ? console.log : console.error;

  w(t('helpTagline'));
  w('');
  w(t('helpPrinciple'));
  w('');
  w(t('helpUsage'));
  w('  said-vs-done <command> [arguments]');
  w('');
  w(t('helpLangSec'));
  w(t('helpLangEn'));
  w(t('helpLangPl'));
  w('');
  w(t('helpCommands'));
  for (const [name, c] of Object.entries(COMMANDS)) {
    w('  ' + name.padEnd(5) + c.arg);
    w('        ' + t(c.descKey));
    if (c.options) w(t('helpOptions', c.options));
  }
  w('');
  w(t('helpExamples'));
  w('  npx said-vs-done say  ./src/web');
  w('  npx said-vs-done done ./src/web --code . ../TheProgram');
  w('  npx said-vs-done done ./src/web --code . ../TheProgram --only no-witness');
  w('  npx said-vs-done diff old.json new.json');
  w('  npx said-vs-done init --dry-run');
  w('');
  // THE EXIT CODES BELONG IN THE HELP, not only in a README nobody opens when
  // wiring a build. `2` is the one that matters, and the distinction under it
  // is the one this tool needs: a question it cannot answer is not a failure
  // to look.
  w(t('helpFormatSec'));
  w('  --format <text|json|sarif|github>  ' + t('helpFormatOpt'));
  w('  --sarif <file>                     ' + t('helpSarifOpt'));
  w('  --quiet, -q                        ' + t('helpQuietOpt'));
  w('  --mcp (mcp)                        ' + t('helpMcpOpt'));
  w('  --debug                            ' + t('helpDebugOpt'));
  w('  --include-tests                    ' + t('helpIncludeTestsOpt'));
  w('');
  w(t('usageExitTitle'));
  w(t('usageExit0'));
  w(t('usageExit1'));
  w(t('usageExit2'));
  w(t('usageExit2b'));
  w(t('usageExit2c'));
  w(t('usageExit2d'));
  w(t('usageExit2e'));
  w('');
  w(t('helpScopeWarn'));

  halt(code);
}
