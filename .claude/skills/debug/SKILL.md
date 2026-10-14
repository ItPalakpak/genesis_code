---
name: debug
description: Systematically debug an error, failing test, or unexpected behavior. Use when I paste an error message, stack trace, or say something "is broken", "does not work", or "throws an error".
argument-hint: [error or symptom]
---

Debug: $ARGUMENTS

Work like a scientist, not a guesser:

1. **Reproduce.** Get the exact error and the exact steps or command that trigger it. If you cannot reproduce it, say so and ask for what is missing.
2. **Read the evidence.** Read the full stack trace/log. Identify the failing line and the file it points to. Read that code and its callers.
3. **Hypotheses.** List 2-3 likely causes, ranked. For each, say what check would confirm or rule it out.
4. **Test the top hypothesis** with the cheapest check (a log line, a small script, a targeted test). Do not change code at random.
5. **Fix the root cause**, not the symptom. Keep the change minimal.
6. **Prove it.** Add a test that fails before the fix and passes after. Re-run the original reproduction and the full test suite.
7. **Report:** root cause in one sentence, the fix, the proof (commands + output), and whether this belongs in `02-Memory/lessons-learned.md`. If yes, add one line there.

If three attempts fail, stop and summarize what you have ruled out and what you would try next.
