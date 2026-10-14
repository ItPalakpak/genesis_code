---
name: commit
description: Review staged and unstaged changes and create a clean git commit. Use when I say "commit", "save progress", or when a slice is finished and green.
disable-model-invocation: true
allowed-tools: Bash(git status) Bash(git diff *) Bash(git add *) Bash(git commit *) Bash(git log *)
---

Create a commit for the current work.

1. Run `git status` and `git diff` (staged and unstaged). Confirm there are no secrets, `.env` files, build output, or unrelated changes. If there are, stop and tell me.
2. Make sure the tests/linter passed for this change. If you have not run them in this session, run them first.
3. Stage only the files that belong to this change (`git add <files>`, not `git add -A` unless everything belongs).
4. Write the message per `.claude/rules/git-workflow.md`: `type: summary` (feat, fix, refactor, docs, test, chore), imperative, under 72 chars, with a short body if the reason is not obvious.
5. Commit. Do not push. Show me the resulting `git log -1 --stat`.
