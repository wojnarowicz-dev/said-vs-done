# Changelog

All notable changes to this project are documented in this file.

## Unreleased

Changes on `main` after 0.3.0. No new version has been released yet.

* Invalid numeric HTML entities such as `&#12345678;` and `&#xFF000000F6;` no
  longer abort a scan with `RangeError: Invalid code point`. Decimal entities
  longer than 7 digits and hex entities longer than 6 digits stay as written,
  as do out-of-range values, lone surrogates, and `&#0;`. An unexpected
  internal error sets exit code 2 with a one-line ASCII message; the stack is
  printed only with `DEBUG=1` or `--debug`. The published `bin/` entry point
  loads `src/cli.mjs` dynamically so a missing module cannot escape as exit 1.
  Test fixtures, snapshots, `CHANGELOG*.md`, `CONTRIBUTING*.md`,
  `BREAKING_CHANGES*.md`, and `USERS.md` are excluded from customer-facing
  collection by default. `--include-tests` reads them again. When nothing
  customer-facing remains after filtering, the run prints
  `No customer-facing text found` and exits 0.

* Marketplace and Claude Code plugin directory polish: `action.yml` uses the
  Feather `check-square` / `blue` branding, `.pre-commit-hooks.yaml` exposes a
  Node hook that always runs, `.claude-plugin/plugin.json` describes the diff
  and claim check, and `README.md` opens with a zero-config command, a caught
  mismatch, and `uses: wojnarowicz-dev/said-vs-done@v0`.

* Optional `said-vs-done init` writes a least-privilege pull-request workflow
  at `.github/workflows/said-vs-done.yml`. `--dry-run` prints the YAML and
  writes nothing. An existing file is left unchanged unless `--force` is set.
  The Claude Code slash command `/said-vs-done-init` previews the workflow
  with the bundled CLI and writes the file only after confirmation. `init`
  never runs on install. `init --help` prints help and writes nothing. The
  generated workflow disables setup-node package-manager caching, and GitHub
  remote detection follows a linked worktree to the common git directory.

* Native Claude Code plugin install (`/plugin install wojnarowicz-dev/said-vs-done`):
  `.claude-plugin/plugin.json` matches the official manifest fields, and
  `commands/said-vs-done.md` plus `skills/check-promises/SKILL.md` run the
  bundled CLI with `node "${CLAUDE_PLUGIN_ROOT}/bin/said-vs-done.mjs"` and
  withhold "done" until unverified claims are resolved. The skill registers
  as `check-promises` so it does not share an invocation name with the
  slash command.
* `README.md` lists requirements, smoke-check commands, and a captured CLI
  run that exits 1. `CONTRIBUTING.md` names `npm test` as the local CI
  reproduce command.

* An empty `sarif-file` input no longer reports a false scan failure. The Action
  writes SARIF to a temporary file in `RUNNER_TEMP`, uses that report for the
  summary, annotations, and `findings_count`, then removes the temporary file.
  `sarif_ready` stays false, so SARIF upload still requires a named file.
* Step-summary table cells escape a literal backslash before other Markdown
  and HTML escapes, so a message containing `\` or `\*literal*` cannot break
  the table.
* SARIF `helpUri` values now point at per-rule anchors in `docs/reference.md`
  (`#rule-no-witness`, `#rule-inspect`, `#rule-elsewhere`, `#rule-covered`,
  and `#rule-promise`).
* Workflow Actions are pinned to commit SHAs: `actions/checkout` v6.1.0,
  `actions/setup-node` v6.5.0, and `github/codeql-action/upload-sarif` v4.39.7.

* GitHub Action step summaries, inline annotations, and optional SHA-pinned SARIF upload.
  The Action no longer prints raw SARIF JSON to the CI log. `--format github`
  emits workflow commands, `--quiet` / `-q` suppresses the text report, and
  SARIF rules now carry `helpUri`, `help`, and security metadata.
  `--quiet` also covers `--sarif` text runs. The Action lowercases `format`,
  keeps JSON stdout free of workflow commands, and uploads SARIF even when
  the scan step fails on findings. A failed scan removes any leftover SARIF
  file first, reports a failure in the step summary, and does not upload a
  stale report. An exit 2 run that still writes a fresh SARIF file reports
  that file and marks the scan incomplete. A partial read that still
  reports findings is also marked incomplete, even when the CLI exits 1.
  `done` now counts skipped unreadable pages in `couldNotBeRead`, the same
  way `say` already did.
  Step-summary table cells are escaped, and the table stops at 50 rows,
  with "1 more finding" or "N more findings" when rows are omitted.
* Supply-chain files: `SECURITY.md`, weekly Dependabot updates, and least-privilege
  workflow permissions with `persist-credentials: false` on checkout.

* **Three false alarms no longer fire** (#10).
  * Plural "answers" after "questions and" is read as a noun, not as a
    promise to reply. "We answer questions" is still a promise to reply.
  * A storage promise about a Dependabot delay or cooldown is covered when
    the same number is the value of the `cooldown` setting in
    `.github/dependabot.yml`, including an inline cooldown mapping. A
    different delay, a nearby YAML number, or a `delay` in an unrelated
    workflow file does not cover it.
  * A past-tense removal such as "we have removed this field" is covered
    when the named top-level `package.json` field is gone, and reported when
    it is still there.
* Review edge cases in those checks, each with its own test:
  * The removed field can be named in backticks in the Markdown source, or
    in the heading above the sentence, in backticks or Markdown emphasis.
    An article in a heading is not taken as the field name, and a lone code
    span in the nearest heading counts only when that heading is about a
    field or a removal.
  * An unrelated backtick earlier in the paragraph no longer hides the
    heading that names the field.
  * Headings are read from the text root when the code lives elsewhere.
  * An unrelated past deletion is not covered by a missing package key, and
    a nested package key does not keep a removed top-level field present.
  * A removed CLI option or `--verbose` flag is not checked as a
    `package.json` key. A removal whose field name cannot be found stays a
    `no-witness` finding.
  * An unreadable `package.json` is reported as `elsewhere`, not as a
    completed removal. A readable manifest that still holds the field is
    still reported when a sibling `package.json` cannot be parsed.
* **The GitHub Action step no longer executes its own comments** (#7).
  Backticks inside the double-quoted `node -e` program in `action.yml` made
  bash run `done` and `say` as commands. The backticks are gone, a test runs
  the step script under bash, and a new `action` workflow runs the composite
  action in CI on Ubuntu and Windows.

* An npm release workflow (#4). A published GitHub Release runs `npm test`
  and publishes with Trusted Publishing (OIDC) and provenance, with no stored
  npm token. Prereleases are skipped, and the release tag, read from the
  release payload, must match the version in `package.json`.
* A Claude Code plugin (#4): `.claude-plugin/plugin.json`,
  `.claude-plugin/marketplace.json`, and the agent skill
  `skills/said-vs-done/SKILL.md`.
* Contributor rules and issue forms (#8): `CONTRIBUTING.md`, a bug form, a
  "False alarm or missed case" form, and a pull request template.

* `README.md` opens with a centered header, a one-sentence pitch, the
  terminal demo, and working install steps (#6). It notes that the page
  describes 0.3.0 while npm still serves 0.2.3, and shows
  `npm install -D github:wojnarowicz-dev/said-vs-done` until 0.3.0 is
  published.
* The GitHub Action examples in `README.md` and `docs/reference.md` use
  `wojnarowicz-dev/said-vs-done@main` instead of `@v0.3.0` (#6).
* The SARIF upload step in `README.md` and `docs/reference.md` uses
  `github/codeql-action/upload-sarif@v4` instead of `@v3`, with
  `category: said-vs-done`.
* The reference example in `docs/reference.md` describes a notes app (#5).
* Remaining Polish comments in `src/collect.mjs`, `src/config.mjs` and the
  test fixtures are in English (#9).
* The known-answer layer and the isolation check no longer name private
  corpus checkouts (#4). The default sibling checkouts are `svd-web` and
  `svd-app`, and the isolation check looks for generic email, secret and
  private-path patterns across the repository.

## 0.3.0 — 2026-12-20

Documentation and packaging. The tool and the exit codes are unchanged.

* `README.md` opens with the problem, CI/npm/MIT badges, a one-command
  `npx said-vs-done` start, and a dark-terminal demo of a real run.
* The long notes moved to `docs/reference.md`. Testing, known answers and CI
  coverage moved to `docs/testing.md`. Nothing those pages described was dropped.
* The grey known-answers badge and the private-corpus explanation left the top
  of the README.

* The four "What changed" sections that used to open `README.md` now live here,
  so the first screen of the README is the pitch, a runnable command, and a
  real three-promise run.
* `README.md` leads with the CI badge, a zero-runtime-dependencies line, an
  `npx` one-liner, a copy-paste GitHub Actions snippet, the `0 / 1 / 2` exit
  table, and links to the other MIT tools.
* CI runs `npm test` on Node 18, 20 and 22, on Ubuntu and Windows.
* Keywords added: `spec-checking`, `docs-vs-code`, `traceability`,
  `zero-dependency`, `cli`.

## 0.2.3

**`say` carries the `summary` field on every path, including the successful
one.** It carried it only on the early exit, when nothing had been read — so a
build reading `summary.unreachable` from `say` got an object when something had
broken and `undefined` when everything had worked. The field was present where
it was least needed and absent where the run had something to report, which is
the reverse of what it was added for. 0.2.0 gave a reason for that — "a key
that says nothing cannot be told from one somebody forgot" — and the reason was
wrong: the cure for a key that says nothing is to make it say something.

What the four numbers mean for a command that opens no code:

| | |
|---|---|
| `actionable` | promises this run reports. Each one is work: somebody has to run `done` against it. `say` already exited 1 on three promises, so the number agrees with the code it was already returning. |
| `explained` | **always zero**, and not because nothing fell into it. `say` does not read code, so nothing here can be explained by anything — that is the whole of what `done` is for. |
| `notApplicable` | sentences the dictionaries were run over which commit nobody to anything, plus promises `--tier` or `--area` set aside. |
| `unreachable` | files that could not be read, and the case where nothing was read at all. |

**Sentences whose language could not be named are deliberately NOT among those
four.** Measured on the pinned web corpus: 27,088 sentences read and 14,675
unnamed — 35% of the material. Folding those into `unreachable` would make one
number mean "a third of your text" in `say` and "a file I could not open" in
`done`, which is exactly the drift this field exists to stop. They keep their
own line in the report.

**`--tier` and `--area` no longer remove promises silently.** A filtered
promise is still a promise; it is counted under `notApplicable`, so
`actionable + notApplicable` does not shrink when you narrow the view.

**`say` honours `--fail-on-state` and can return 2.** Its exit code went
through its own arithmetic — `newCount ? 1 : 0` — which is the shared rule
written out a second time, so the flag did nothing there and the code for
"nothing actionable and something unread" was unreachable.

An eleventh layer asks both commands, on both paths, for the four numbers on
screen and in the JSON, and checks that the two agree.

## 0.2.2

Nothing about what the tool does, and nothing about any exit code. Three
checks that could not go red now can.

* **The README gate measured in the clone.** Every command on this page is run
  from the repository, where `test/fixtures/` exists; the package ships `bin`,
  `src`, this page and the licence. So three examples pointed at something no
  reader has, the layer ran them happily, and there was no input at which it
  would have said otherwise. It now asks whether the PATH an example names is
  one the reader will have.
* **The `npx` line on this page had never been run.**
* **The page named four languages and only their COUNT was checked.** Swap
  German for French and the claim `languages = 4` still passes, while the page
  offers a language this build cannot read. And the gate never asked the other
  question either: whether the code can read the four it names. A fifth entry
  in `LANGUAGES` with no negation table, no compiled matcher and no stopword
  list used to pass every check in the repository. Thirteen tables now
  register themselves, four of them saying in words why they cover two
  languages rather than four — and a table the register has never heard of is
  red.

## 0.2.1

Nothing about what the tool does, or about any exit code it returns. This is
the layer that asks whether the tool fails loudly, and measuring it found that
it was passing over two things of its own:

* **Four expected phrases could never print.** They had been green for as long
  as they existed, carried by a live phrase beside them — `speaks` counted a
  scenario as having spoken if ANY entry matched. `outside UTF-8` appears
  nowhere in this tool's source at all. Every expectation is now a group: all
  groups must be satisfied, and any spelling inside one satisfies it, so a
  deliberate alternative (`EPERM` on Windows, `EACCES` elsewhere) still looks
  like one and a dead phrase does not.
* **A stack trace was not a crash.** The state came off the exit code alone,
  and an uncaught exception in Node exits 1 — an ordinary failure by that
  rule. With a throw injected after the output had been written, the layer
  printed `0 CRASH` and exited 0 over four dead runs. A stack trace in the
  output is now a crash whatever the code says.

If you only run the tool, this release changes nothing for you.

## 0.2.0

**If you run this in CI, read this line: the exit codes moved.** `2` now means
*nothing was actionable AND something could not be read* — no policy text
found, or no code to search against. Both `say` and `done` used to exit `0`
there, printing a careful sentence saying nothing had been read and then
telling the build everything was fine. If your job treats any non-zero code as
failure, nothing changes for you. If it distinguishes them, `2` is now
reachable on a run that previously returned `0`.

**And `1` is now differential.** It used to fire whenever any promise came back
`no-witness`; it now fires on NEW ones. A project with eight known unkept
promises was red every day, and a build that is red every day teaches people to
switch the tool off. `--fail-on-state` restores the old contract for anyone
who wants it.

**A question is not a failure to look.** A denied promise — "we never sell your
data" — gets the verdict `inspect`, because no absence of code proves it. That
is counted as `unreachable`, and it NEVER sets an exit code. It is the normal
state of healthy material: 5 of them on matomo, 9 on joplin, 19 on the author's
own. The JSON says which is which:

```json
"summary": {
  "actionable": 0, "explained": 27, "notApplicable": 10, "unreachable": 5,
  "unreachableIs": { "aQuestionForAPerson": 5, "couldNotBeRead": 0 }
}
```

Everything else:

* Every `done` run now carries that `summary` field, on screen and in the
  JSON. `say` does not: it reports promises, not verdicts, and a key that says
  nothing cannot be told from one somebody forgot. *(That reasoning was wrong,
  and 0.2.3 above says why.)*
* The package page names the four languages of the text this tool reads. It
  named none of them, so nobody searching for a tool that reads their German
  privacy policy could find it.
