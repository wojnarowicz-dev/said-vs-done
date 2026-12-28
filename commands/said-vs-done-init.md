---
description: Preview a least-privilege said-vs-done GitHub Actions workflow and write it only after confirmation
argument-hint: [--force]
allowed-tools: Bash(node:*), Read
---

Preview the GitHub Actions workflow for this repository, then write it only after the user confirms.

1. Run the bundled CLI. Do not download a package to start it.

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/said-vs-done.mjs" init --dry-run
```

2. Show the generated workflow preview to the user. The preview is the YAML printed on stdout.
3. Ask the user to confirm before any file is written.
4. Write `.github/workflows/said-vs-done.yml` only after the user confirms:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/said-vs-done.mjs" init
```

If that file already exists, ask whether to replace it. After the user confirms a replacement, run:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/said-vs-done.mjs" init --force
```

Do not write the workflow unless the user confirms. Do not run `init` as part of plugin install.

$ARGUMENTS
