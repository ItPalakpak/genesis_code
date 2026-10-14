---
name: session-log
description: Write an end-of-session log into today's daily note and update the project's TASKS.md. Use at the end of a coding session, when I say "wrap up", "log this", or "end session".
disable-model-invocation: true
---

Wrap up this session.

1. Find or create `04-Daily/YYYY-MM-DD.md` for today (use `05-Templates/daily-note.md` if creating). Use today's real date.
2. Append a `## Session` section with:
   - **Project:** `[[project-name]]`
   - **Goal:** what we set out to do
   - **Done:** bullets of what actually shipped (with commit hashes if any)
   - **Decisions:** non-obvious choices and why (link ADRs if created)
   - **Problems / open questions:** anything unresolved
   - **Next:** the single most important next step, with the exact command or file to start from
3. Update the project's `TASKS.md`: move finished items to Done, keep one clear "Next" item.
4. If we learned something reusable, add one line to `02-Memory/lessons-learned.md`.
5. Show me the log you wrote, in full, so I can correct it.

Do not invent accomplishments. If something was started but not finished, say so.
