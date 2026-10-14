---
name: daily-note
description: Create today's daily note and plan the day from open project tasks. Use when I say "start my day", "daily note", "what should I work on", or "plan today".
disable-model-invocation: true
---

Start the day.

1. Create `04-Daily/YYYY-MM-DD.md` from `05-Templates/daily-note.md` using today's real date (skip creation if it exists).
2. Read the `TASKS.md` of every project in `01-Projects/` with status `active`, plus yesterday's daily note (its "Next" line).
3. Fill in the note's "Focus" section with at most 3 priorities, in order, each tied to a project and a concrete first action.
4. Add any blockers or open questions you noticed.
5. Show me the plan in 8 lines or fewer and ask if I want to start on priority 1.
