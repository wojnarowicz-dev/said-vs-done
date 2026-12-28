---
name: check-promises
description: Check whether customer-facing promises in privacy policies, terms, and product copy are kept by the code. Use when reviewing retention, deletion, encryption, sharing, or reply-time claims in Polish, English, German, or Spanish.
---

# said-vs-done

Run this when a change touches customer-facing copy, or the code that is supposed to keep those sentences true. The tool reads promises. It does not guess: a promise it cannot check from the code it was given is reported as unchecked.

Needs Node 18 or newer. Run the bundled CLI from the plugin root. No package install step.

## Commands

Always non-interactive.

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/said-vs-done.mjs" say <text-dir>
node "${CLAUDE_PLUGIN_ROOT}/bin/said-vs-done.mjs" done <text-dir> --code <repo>
node "${CLAUDE_PLUGIN_ROOT}/bin/said-vs-done.mjs" done <text-dir> --code <repo> <repo>
node "${CLAUDE_PLUGIN_ROOT}/bin/said-vs-done.mjs" done <text-dir> --code <repo> --only no-witness
node "${CLAUDE_PLUGIN_ROOT}/bin/said-vs-done.mjs" done <text-dir> --code <repo> --tier all
node "${CLAUDE_PLUGIN_ROOT}/bin/said-vs-done.mjs" done <text-dir> --code <repo> --format json
node "${CLAUDE_PLUGIN_ROOT}/bin/said-vs-done.mjs" done <text-dir> --code <repo> --format sarif
node "${CLAUDE_PLUGIN_ROOT}/bin/said-vs-done.mjs" done <text-dir> --code <repo> --format github
node "${CLAUDE_PLUGIN_ROOT}/bin/said-vs-done.mjs" done <text-dir> --code <repo> --sarif said-vs-done.sarif
node "${CLAUDE_PLUGIN_ROOT}/bin/said-vs-done.mjs" done <text-dir> --code <repo> --json run.json
node "${CLAUDE_PLUGIN_ROOT}/bin/said-vs-done.mjs" diff previous.json current.json
node "${CLAUDE_PLUGIN_ROOT}/bin/said-vs-done.mjs" init --dry-run
```

The first path is where the sentences live. `--code` is every repository that holds the implementation. A run shown only the website reports missing machinery unless the other roots are named.

`--json <file>` writes a snapshot. A later run against the same file reports only new findings.

`--format json` prints the snapshot on stdout. `--format sarif` prints SARIF 2.1.0 on stdout. `--format github` prints GitHub workflow annotations. `--sarif <file>` writes that report to a file. `--quiet` suppresses the text report and keeps the exit code. SARIF results omit `covered` promises.

`--tier all` also judges impersonal sentences. Default `done` judges `sure` only.

## Exit codes

| code | meaning |
|---|---|
| `0` | ran, and nothing new is actionable |
| `1` | new promises nothing keeps (`--fail-on-state`: any at all) |
| `2` | nothing was actionable AND something could not be read |

Treat `2` as "could not check". `say` exits `1` when it extracts promises; that is a list, not an unkept promise.

## Verdicts

- `covered` — something in the searched code does it; a duration in the promise is present too
- `no-witness` — the machinery is in the searched code and nothing keeps the promise
- `elsewhere` — the machinery is not in the searched code
- `inspect` — a negated promise; read the listed sites

## Verify

1. Run `node "${CLAUDE_PLUGIN_ROOT}/bin/said-vs-done.mjs" done <text-dir> --code <repo>` and read the exit code.
2. Re-run with every implementation root on `--code`. A `no-witness` that becomes `covered` was a scope error.
3. For each `no-witness`, open the cited file and line. The citation must exist and must not be a comment, a vendored bundle, or the promise text itself.
4. If the promise carries a duration, confirm the number is in the witness, including the next line of a split SQL statement.
5. When a later step consumes the run, write `--json` or `--sarif` and confirm the file exists. The process exit code is still `0`, `1`, or `2`.
