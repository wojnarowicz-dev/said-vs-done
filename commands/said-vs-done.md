---
description: Run said-vs-done on the repo or diff, verify claims against the code, and resolve unverified claims before declaring work done
argument-hint: [text-dir] [--code repo]
allowed-tools: Bash(node:*), Read, Grep, Glob
---

Run `node "${CLAUDE_PLUGIN_ROOT}/bin/said-vs-done.mjs"` against this repository and the current diff.

1. Find the directories that hold customer-facing promises (docs, pages, UI copy) and the code that should keep them. If `$ARGUMENTS` names paths, use those. Otherwise start with `node "${CLAUDE_PLUGIN_ROOT}/bin/said-vs-done.mjs" done . --code .` and add every implementation root to `--code`.
2. Run the check. Read the exit code: `0` means nothing new is actionable, `1` means a new promise has no witness, `2` means the run could not read its material.
3. For each finding, open the cited file and line. Verify the claim against the actual code changes in the working tree or diff. A citation that is a comment, a vendored bundle, or the promise text itself does not keep the promise.
4. Resolve every unverified claim: keep it in code, correct the promise text, or record why the searched code cannot settle it.
5. Re-run `node "${CLAUDE_PLUGIN_ROOT}/bin/said-vs-done.mjs"` after those edits. Do not declare the work done while any claim remains unverified.

$ARGUMENTS
