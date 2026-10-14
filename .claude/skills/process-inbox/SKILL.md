---
name: process-inbox
description: Triage everything in 00-Inbox into the right place in the vault. Use when I say "process my inbox", "clean up the inbox", or "sort my notes".
disable-model-invocation: true
---

Triage `00-Inbox/`.

1. List every file in `00-Inbox/`. Read each one.
2. For each note decide ONE destination and propose it before moving anything:
   - belongs to a project → `01-Projects/<project>/` (or append to its `TASKS.md` / `PRD.md`)
   - a durable fact about me, my setup, or my preferences → `02-Memory/`
   - a reusable prompt → `03-Prompts/`
   - a dated thought or log → `04-Daily/`
   - dead or finished → `06-Archive/`
   - unclear → leave in inbox and ask me
3. Present the plan as a table: `note | summary | destination | why`. Wait for my OK (I may change rows).
4. After approval: move the files, add YAML frontmatter (`type`, `status`, `created`, `tags`) and `[[links]]` to related notes.
5. Never delete. Report what moved where and what is still in the inbox.
