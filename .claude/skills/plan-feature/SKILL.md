---
name: plan-feature
description: Produce a short implementation plan before writing code for a feature, refactor, or non-trivial change. Use whenever a task touches more than one file or the approach is not obvious. Plans only; does not edit code.
argument-hint: [feature description]
allowed-tools: Read Grep Glob
---

Plan this change: $ARGUMENTS

Do not edit any files in this step.

1. Read the relevant project notes (`PROJECT.md`, `PRD.md`, `TASKS.md`) and `02-Memory/lessons-learned.md`.
2. Explore the existing code that this touches. Note the patterns already in use.
3. Output a plan with exactly these sections:
   - **Goal** (one sentence)
   - **Approach** (the chosen design and the main reason; mention one rejected alternative if it matters)
   - **Steps** (numbered, small, each ending in something I can run or see)
   - **Files** to create or change
   - **Risks / unknowns** (and how we will check them)
   - **How we will verify** (exact commands or manual checks)
4. Keep it under 40 lines. End by asking: "Approve this plan, or what should change?" Then stop and wait.
