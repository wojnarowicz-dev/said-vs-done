<div align="center">

# said-vs-done

**Checks whether anything in your code keeps the promises your project makes.**

[![CI](https://github.com/wojnarowicz-dev/said-vs-done/actions/workflows/ci.yml/badge.svg)](https://github.com/wojnarowicz-dev/said-vs-done/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/said-vs-done.svg)](https://www.npmjs.com/package/said-vs-done)
[![MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

<sub>Claude Code plugin · MCP server · GitHub Action · Node.js 18+ · macOS, Linux, and Windows</sub>

[Quick start](#quick-start) · [GitHub Action](#github-action) · [Reference](docs/reference.md) · [Testing](docs/testing.md) · [Changelog](CHANGELOG.md)

![said-vs-done terminal demo](https://raw.githubusercontent.com/wojnarowicz-dev/said-vs-done/main/docs/demo.svg)

</div>

said-vs-done checks whether the code keeps the promises in your privacy policy, docs, and UI copy.

```bash
npx said-vs-done done . --code .
```

```yaml
steps:
  - uses: actions/checkout@v6
  - uses: wojnarowicz-dev/said-vs-done@v0
```

<!-- svd:clone-only reason="examples/hook is in the repository, not in the package" -->

Clone this repository to run the bundled example that catches a promise with no witness:

```bash
git clone https://github.com/wojnarowicz-dev/said-vs-done.git
cd said-vs-done
npx said-vs-done done examples/hook --code examples/hook
```

```
# said-vs-done / done: is there anything in the code that keeps them
text=examples/hook
promises(sure)=3   code files indexed=3

VERDICTS: covered=2  no-witness=1  inspect=0  elsewhere=0
settings: exclusions: 0 (config: examples/hook/.said-vs-done.json)

-> covered     something in the code does it, and where the promise carries a
                number the number is there too
   no-witness  the machinery IS in the searched code and nothing keeps the promise
   elsewhere   the machinery is not in the searched code; nothing here settles it
   inspect     a negated promise: absence proves nothing, so the places that
                could break it are listed instead

  covered    [en] deletion  We delete your reports after 90 days.
        index.html:4  why=witnessWithTheNumber  numbers=90
        -> hook/purge.sql:2
  covered    [en] response  We reply within a day.
        index.html:5  why=witness
        -> hook/mailer.js:2
        -> hook/mailer.js:4
        -> hook/mailer.js:5
  no-witness [en] encryption  We encrypt your files.
        index.html:6  why=venueButNothingDoesIt
        -> hook/vault.js:3

summary: actionable=1  explained=2  notApplicable=0  unreachable=0
```

exit 1. Two promises kept, one with no witness.

## Requirements

- Node.js 18+
- Zero runtime dependencies
- macOS, Linux, and Windows

## Quick start

```bash
# Check promises in this directory against the code
npx said-vs-done done . --code .
# Print SARIF 2.1.0 on stdout
npx said-vs-done done . --code . --format sarif
# CI: keep the exit code and hide the text report
npx said-vs-done done . --code . --quiet
# Print the installed version
npx said-vs-done --version
```

Use with Claude Code (v2.1.337+): `/plugin install wojnarowicz-dev/said-vs-done`

Smoke check after install: `npx said-vs-done --version`, then `npx said-vs-done done . --code .`.

This page describes 0.3.0. npm still serves 0.2.3; until 0.3.0 is published, install the current code with `npm install -D github:wojnarowicz-dev/said-vs-done`.

The first argument is where the sentences live. `--code` is where the code that should keep them lives.

<!-- svd:claim name=languages value=4 -->
<!-- svd:claim name=areas value=9 -->

Reads Polish, English, German and Spanish. Nine areas of commitment. Counted on Node.js 18: 9 areas. Reproduce with `npx said-vs-done done examples/hook --code examples/hook`.

It never guesses: a promise it cannot check from the code it was given is reported as unchecked, not as broken.

`--lang pl` switches every message to Polish. `--json <file>` writes a run snapshot. `--tier all` also judges impersonal sentences.

## GitHub Action

```yaml
name: Promise Drift Audit
on: [pull_request]
permissions: {}
jobs:
  said-vs-done:
    runs-on: ubuntu-24.04
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803 # v6.1.0
        with:
          persist-credentials: false
      - uses: wojnarowicz-dev/said-vs-done@v0
```

The default job writes a Markdown step summary and emits inline pull request annotations.

Optional: `said-vs-done init` writes `.github/workflows/said-vs-done.yml`. `--dry-run` prints the workflow and writes nothing. Claude Code: `/said-vs-done-init`.

<details>
<summary>Upload SARIF to code scanning</summary>

```yaml
name: Promise Drift Audit
on: [pull_request]
permissions: {}
jobs:
  said-vs-done:
    runs-on: ubuntu-24.04
    permissions:
      contents: read
      security-events: write
    steps:
      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803 # v6.1.0
        with:
          persist-credentials: false
      - uses: wojnarowicz-dev/said-vs-done@v0
        with:
          upload-sarif: 'true'
```

</details>

A minimal job can also run `npx said-vs-done done . --code .`. Exit 1 fails the job when a new promise has no witness. `--quiet` suppresses the text report and keeps the exit code.

## MCP

`said-vs-done` includes a built-in zero-dependency stdio MCP server (`--mcp` or `mcp`) exposing `said_vs_done_say` and `said_vs_done_done`:

```json
{
  "mcpServers": {
    "said-vs-done": {
      "command": "npx",
      "args": ["-y", "said-vs-done", "--mcp"]
    }
  }
}
```

## Exit codes

| code | meaning |
|---|---|
| `0` | ran, and nothing new is actionable |
| `1` | NEW promises nothing keeps (`--fail-on-state`: any at all) |
| `2` | nothing was actionable AND something could not be read |

`2` is the one that matters. A directory with no policy text, or no code to search against, used to exit `0` and tell the build everything was fine. A denied promise the tool cannot settle — "we never sell your data" — is counted as a question for a person and never sets an exit code.

## Documentation

- [docs/reference.md](docs/reference.md) — commands, verdicts, measurements, limitations
- [docs/testing.md](docs/testing.md) — test layers, known answers, CI coverage
- [CHANGELOG.md](CHANGELOG.md)

Related MIT tools: [odd-one-out](https://github.com/wojnarowicz-dev/odd-one-out), [looks-clean](https://github.com/wojnarowicz-dev/looks-clean), [supadrift](https://github.com/wojnarowicz-dev/supadrift).

MIT.
