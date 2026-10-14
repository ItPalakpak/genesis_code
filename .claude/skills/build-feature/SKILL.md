---
name: build-feature
description: Implement an approved plan in small verified slices. Use after /plan-feature has been approved, or when I say "build it", "implement this", or "go ahead".
argument-hint: [slice or feature]
---

Implement: $ARGUMENTS

Only start if there is an approved plan in this conversation or in the project's `TASKS.md`. If not, run `/plan-feature` first.

For each slice in the plan:
1. State the slice in one line.
2. Make the smallest change that completes it. Follow `.claude/rules/code-style.md` and match existing patterns.
3. Add or update tests (`.claude/rules/testing.md`).
4. Run the tests, linter, and build. Read the real output and fix failures. Never claim success without running them.
5. Commit with `/commit` once the slice is green.
6. Tick the slice off in the project's `TASKS.md`.

Stop and ask me if: the plan turns out to be wrong, a new dependency is needed, or a change would touch files outside the plan.

Finish with: what was built, how it was verified (commands + result), and the next slice.
