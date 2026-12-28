# Contributing

Thank you for helping. This page is how to report a problem and how to send a change.

## Report a false alarm or a missed case

Open a [False alarm or missed case](https://github.com/wojnarowicz-dev/said-vs-done/issues/new?template=false-alarm.yml) issue. Include a **minimal public example**: the smallest sentences and code that still show the problem, the command you ran, and the output you got.

Issues are public. Use a small example instead of private code. Do not paste keys or connection strings.

For a crash, a wrong exit code, or instructions that do not work, use [Something broke](https://github.com/wojnarowicz-dev/said-vs-done/issues/new?template=bug.yml).

## Run the tests

Clone this repository. Node 18 or newer is required. The project has zero dependencies, so there is nothing to install.

```bash
git clone https://github.com/wojnarowicz-dev/said-vs-done.git
cd said-vs-done
npm test
```

CI runs `npm test` on Ubuntu and Windows.

On a fresh clone, `npm test` exits `2` when the `known-answers` layer is skipped. That layer needs private checkouts that a public clone does not have. Exit `2` means the layer could not reach its material; it is not a failure of the other layers. If every layer can run, `npm test` exits `0`.

## Verifying your change

Reproduce full CI locally with `npm test`.

## Send a change

1. Write a failing test first.
2. Fix the code so that test passes.
3. Open a single-subject pull request on its own branch.

A fix for a false alarm must keep a test for a real adjacent case, so the same change cannot hide a genuine finding.

Open an issue before a large change, so the approach can be agreed before the work starts.

By contributing, you agree that your work is licensed under the [MIT License](LICENSE).
