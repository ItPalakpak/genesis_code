---
name: capture-decision
description: Record an architecture or product decision as an ADR note in 02-Memory/decisions. Use when we choose between approaches (framework, database, auth method, structure) or when I say "remember why we did this".
argument-hint: [decision title]
---

Record a decision: $ARGUMENTS

1. Look in `02-Memory/decisions/` for the highest existing number and use the next one (4 digits, e.g. `0003`).
2. Create `02-Memory/decisions/NNNN-kebab-title.md` from `0000-template.md`.
3. Fill in Context, Options considered, Decision, Consequences from this conversation. Use only what was actually discussed; do not invent options.
4. Set `project:` to the relevant project link and `status: accepted` if I confirmed it, otherwise `proposed`.
5. Add a one-line link to it in the project's `PROJECT.md` under "Decisions".
6. Show me the note and ask if the reasoning is accurate.
