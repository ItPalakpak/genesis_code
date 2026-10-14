---
name: code-review
description: Review code or the current git diff for bugs, security issues, and maintainability. Use when I ask for a review, "check my code", "is this good", or before merging a branch.
argument-hint: [file, folder, or "diff"]
allowed-tools: Read Grep Glob Bash(git diff *) Bash(git status) Bash(git log *)
---

Review: $ARGUMENTS (default: the uncommitted changes from `git diff`, plus staged changes)

Read-only. Do not modify files.

Check, in this priority order:
1. **Correctness:** logic errors, off-by-one, null/undefined cases, race conditions, broken edge cases.
2. **Security:** per `.claude/rules/security.md` (input validation, auth checks, secrets, injection, unsafe dependencies).
3. **Tests:** are the new behaviors covered? Any weakened or skipped tests?
4. **Maintainability:** unclear naming, duplicated logic, functions doing too much, dead code, missing error handling.
5. **Consistency:** deviations from the project's existing patterns and `.claude/rules/code-style.md`.

Output format:
- **Verdict:** ship / ship after fixes / needs rework (one line).
- **Must fix** (bugs and security): `file:line` — problem — suggested fix.
- **Should fix** (maintainability): same format.
- **Nice to have:** at most 3 bullets.
- **What is good:** one or two bullets so I know what to keep doing.

Be specific and honest. Do not pad the list; if there is nothing wrong, say so.
