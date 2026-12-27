<div align="center">

# said-vs-done

**Checks whether anything in your code keeps the promises your project makes.**

[![CI](https://github.com/wojnarowicz-dev/said-vs-done/actions/workflows/ci.yml/badge.svg)](https://github.com/wojnarowicz-dev/said-vs-done/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/said-vs-done.svg)](https://www.npmjs.com/package/said-vs-done)
[![MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

<sub>Claude Code plugin · MCP server · GitHub Action · Node 18+ · Linux and Windows</sub>

[Quick start](#quick-start) · [Reference](docs/reference.md) · [Testing](docs/testing.md) · [Changelog](CHANGELOG.md)

![said-vs-done terminal demo](https://raw.githubusercontent.com/wojnarowicz-dev/said-vs-done/main/docs/demo.svg)

</div>

Reads the promises a project makes to its customers and checks whether anything in the code keeps them.

A privacy policy is a sentence. The code is the fact. **Said against done.**

The example in `examples/hook/` is generic open-source code, isolated from any other project:

| Said | Done | Verdict |
|---|---|---|
| We delete your reports after 90 days. | `purge.sql` deletes rows older than 90 days | `covered` |
| We reply within a day. | `mailer.js` sends the reply | `covered` |
| We encrypt your files. | `vault.js` imports `crypto` and never encrypts | `no-witness` |

It never guesses: a promise it cannot check from the code it was given is reported as unchecked, not as broken.

<!-- svd:claim name=languages value=4 -->
<!-- svd:claim name=areas value=9 -->

Zero runtime dependencies. Node 18 or newer. Reads Polish, English, German and Spanish. Nine areas of commitment.

## Quick start

Clone this repository, then run the example:

```bash
npx said-vs-done done examples/hook --code examples/hook
```

This page describes 0.3.0. npm still serves 0.2.3; until 0.3.0 is published, install the current code in your project with `npm install -D github:wojnarowicz-dev/said-vs-done` and the command above will use it.

```
# said-vs-done / done: is there anything in the code that keeps them
text=examples/hook
code : examples/hook   (3 files)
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

Two kept, one broken. Against your own tree:

```bash
npx said-vs-done done . --code .
```

The first argument is where the sentences live. `--code` is where the code that should keep them lives. They are often the same directory; on a project split across repositories, `--code` takes several paths.

`npx said-vs-done` runs from the registry with nothing to install. Node 18 or newer. To keep a global binary:

```bash
npm i -g said-vs-done
```

Stage one lists the promises. Stage two checks them against the code:

```bash
npx said-vs-done say examples/hook
npx said-vs-done done examples/hook --code examples/hook --only no-witness
```

`--lang pl` switches every message to Polish. `--json <file>` writes a run snapshot; run against the same file again and only what is **new** is shown. `--tier all` also judges impersonal sentences.

## GitHub Action

```yaml
name: Promise Drift Audit
on: [pull_request]

permissions:
  contents: read
  security-events: write

jobs:
  said-vs-done:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: wojnarowicz-dev/said-vs-done@main
        with:
          command: done
          path: docs
          code: src
          format: sarif
          sarif-file: said-vs-done.sarif
          fail-on-findings: true
      - uses: github/codeql-action/upload-sarif@v4
        if: always()
        with:
          sarif_file: said-vs-done.sarif
          category: said-vs-done
```

A minimal job can also run `npx said-vs-done done . --code .`. Exit 1 fails the job when a new promise has no witness.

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
