# Testing

How this repository checks itself. The first screen of the project is the [README](../README.md). Commands, verdicts and measurements are in [reference.md](reference.md).

`npm test` runs every layer. Each layer keeps its own exit code:

| code | meaning |
|---|---|
| `0` | the layer ran and everything held |
| `1` | the layer ran and something is wrong |
| `2` | the layer could not reach its material, so it proves nothing |

## CI coverage

The green CI badge covers **14 of the 15 layers**, on Node 18, 20 and 22, on Ubuntu and Windows.

The remaining layer is `known-answers`. All three known answers need two private checkouts, so CI runs them, finds no material, and reports **exit 2 — neither a pass nor a failure**. Point the layer at the material with `SVD_WEB` and `SVD_APP` to get an exit of 0. In CI, treat 2 as a warning rather than a break: the job stays green, a `::warning::` annotation is raised, and the run summary names every known answer that could not be checked.

**On a fresh clone `npm test` exits 2, and that is not a failure.** The known answers need two private repositories, so that layer reports SKIP and the runner exits 2 to say "could not check" rather than 0 for "checked, fine" — the other layers still pass and are self-contained.

The numbers above are checked by `test/readme.mjs` against a real run of `known-answers` with its material pointed at a path that does not exist, which is the state CI is in.

## Layers

Each catches something none of the others can.

<!-- svd:claim name=testLayers value=15 -->

| layer | what only it can catch |
|---|---|
| `npm run golden` | a change that leaves every count identical while shifting what each finding **is** |
| `npm run known-answers` | the three hand-traced answers silently dropping out of the contract |
| `npm run resilience` | a damaged input producing a quiet zero instead of a complaint |
| `npm run amplify` | output that does not depend on the input — a golden test passes on a hard-wired answer |
| `npm run lexicon` | a hole in one language-area cell, invisible in every total |
| `npm run negative` | a widening that gains a promise by also gaining a false one |
| `npm run scope` | an unstated scope printing as a finding |
| `npm run evidence` | a verdict whose citation is a comment, a bundle, or a line that does not exist |
| `npm run lang-check` | half a translation, which no fingerprint covers |
| `npm run summary` | the four numbers missing from one command of two, or from one path of two |
| `npm run sarif` | SARIF 2.1.0 output drifting from the schema or the CLI |
| `npm run cli` | GitHub annotations, quiet mode, Action summaries, or packaging drifting from the CLI |
| `npm run mcp` | the stdio MCP server drifting from JSON-RPC 2.0 |
| `npm run plugin` | the Claude Code plugin manifest, slash command, or install docs drifting from the package |
| `npm run readme` | the README and these docs drifting away from what they describe |

`npm test` runs all fifteen.

## The known answers

Three, traced by hand, kept as a contract in `test/known-answers.mjs`:

1. **the 90-day deletion promise is `covered`, by the second repository.**
   Not merely covered — the evidence must come from a `.sql` migration. Covered
   on the strength of website code would be right by accident.
2. **"never leaves your computer" is `elsewhere`, not `no-witness`.** The
   negative image of the first: there the tool must find what is there, here it
   must refuse to pronounce on what is not.
3. **a withdrawn "reply within a day" promise must NOT appear.** Removed from
   the site in a real commit. This is the only answer that checks the tool reads
   the **current** state — without it, a run against a stale build directory
   would look identical to a correct one.

Answer 3 carries its own liveness test. "Found nothing" is also what a broken
collector says, so the suite fails unless response promises are being collected
at all.

The two private checkouts stay outside this repository. Their paths are overridable with `SVD_WEB` and `SVD_APP`. Defaults are sibling directories of this clone, never absolute paths that would carry one machine's account name into a public repository.

## The README gate

<!-- svd:claim name=fixture.promises value=21 -->
<!-- svd:claim name=fixture.sure value=16 -->
<!-- svd:claim name=fixture.edge value=5 -->
<!-- svd:claim name=fixture.covered value=11 -->

A tool that checks whether a project's sentences are backed by its code, and
cannot be pointed at its own documentation, has not understood its own premise.

Every tagged number in the README and in these docs is re-derived from the
running tool by `test/readme.mjs`. The fixture project in `test/fixtures/`
yields **21 promises — 16 `sure`, 5 `edge` — of which 11 are `covered`** when
both fixture roots are given. Every command shown is executed. Every flag,
file and verdict named here must exist.

The prose is not checked; no test can tell whether an explanation is honest.
What is checked is that the numbers, commands, flags and file names are real —
and every documentation lie this project has told so far has been one of those.
