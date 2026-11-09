# Vibe Vault — Operating Manual

This folder is both an Obsidian vault (my notes and memory) and the working home for Claude Code.
Keep this file under ~100 lines. Detailed rules live in `.claude/rules/`; reusable workflows live in `.claude/skills/`.

## Who I am and how we work
@02-Memory/about-me.md
@02-Memory/preferences.md
@02-Memory/tech-stack.md

## Vault map
- `00-Inbox/`    raw captures, half-ideas, pasted links. Triage with `/process-inbox`.
- `01-Projects/` one folder per project. Copy `_template/` to start. Each has PROJECT.md, PRD.md, TASKS.md.
- `02-Memory/`   durable memory: about-me, preferences, tech-stack, lessons-learned, `decisions/` (ADRs).
- `03-Prompts/`  prompt library I paste or adapt.
- `04-Daily/`    daily notes and session logs (`YYYY-MM-DD.md`).
- `05-Templates/` Obsidian templates (Templater/core Templates plugin).
- `06-Archive/`  finished or dead projects. Never delete, move here instead.

## Core workflow (do not skip steps)
1. **Plan before code.** For anything bigger than a one-file fix, run `/plan-feature` and get my OK on the plan.
2. **Small steps.** Build in slices that each run and can be verified. Commit after each working slice.
3. **Verify.** Run the tests/linter/build yourself and report the real output. Never claim "should work".
4. **Log.** End each session with `/session-log`. Record non-obvious choices with `/capture-decision`.
5. **Learn.** When I correct you or we hit a bug worth remembering, add one line to `02-Memory/lessons-learned.md`.

## Hard rules
- Never delete files or notes. Move to `06-Archive/` or ask first.
- Never touch `.env*`, secrets, credentials, or `~/.ssh`. Never print or commit secrets.
- Never run destructive commands (`rm -rf`, `git reset --hard`, `git push --force`, DROP/TRUNCATE) without asking first.
- Do not install new dependencies without telling me what and why.
- Do not rewrite or reformat code unrelated to the task.
- If a request is ambiguous or risky, ask one short question before acting.
- If you are unsure of a fact, API, or version, check the docs or say you are unsure. Do not guess.

## Note conventions (Obsidian)
- Plain Markdown, `[[wikilinks]]` between notes, YAML frontmatter with `type`, `status`, `created`, `tags`.
- File names: kebab-case for code and project files; `YYYY-MM-DD` for dated notes; ADRs `NNNN-title.md`.
- Tags: `#project/<name>`, `#decision`, `#lesson`, `#idea`, `#todo`.
- Link new notes to their project: add `project: [[<project>]]` in frontmatter.

## Communication style
- Lead with the answer or the result, then the detail. Short paragraphs, bullets for lists.
- When you finish a task, say what changed, how you verified it, and what is next. No recaps of obvious steps.
- When you make an assumption, state it in one line.

## Where rules and skills are
- Rules: `.claude/rules/` (code-style, git-workflow, security, testing)
- Skills: `/new-project /plan-feature /build-feature /debug /code-review /write-tests /commit /session-log /capture-decision /process-inbox /daily-note`

## gstack
- Use the `/browse` skill from gstack for all web browsing.
- Never use `mcp__claude-in-chrome__*` tools.
