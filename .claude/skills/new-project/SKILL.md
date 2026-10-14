---
name: new-project
description: Start a new project in the vault. Use when I say "new project", "start a project", or describe an app idea I want to build. Interviews me briefly, then scaffolds the project folder with PROJECT.md, PRD.md and TASKS.md.
argument-hint: [project-name]
disable-model-invocation: true
---

Start a new project: $ARGUMENTS

1. If no name was given, ask for one short kebab-case name. Otherwise use it.
2. Read `02-Memory/tech-stack.md` and `02-Memory/preferences.md` for defaults.
3. Ask me at most 5 short questions in ONE message (skip any I already answered):
   - What does it do, and for whom? (one sentence)
   - What are the 3 must-have features for v1?
   - What is explicitly out of scope for v1?
   - Any stack constraints beyond my defaults?
   - What does "done" look like, and any deadline?
4. Copy `01-Projects/_template/` to `01-Projects/<name>/`.
5. Fill in:
   - `PROJECT.md`: summary, stack, status `planning`, links, how to run (leave as TODO until built).
   - `PRD.md`: problem, users, v1 scope, non-goals, user stories, success criteria.
   - `TASKS.md`: a first backlog of small, ordered slices (each one runnable and verifiable). Put the first slice under "Next".
6. Do NOT write application code yet. Show me a 5-line summary and ask whether to run `/plan-feature` on slice 1.
