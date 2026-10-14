---
type: prompts
status: active
tags: [prompts]
---

# Prompt library

Skills cover the repeatable workflows (`/plan-feature`, `/debug`, etc.). These are for one-off situations. Replace the `[brackets]`.

## Starting
**Kickoff a new idea**
> I want to build [idea] for [who]. Before writing code, interview me with up to 5 questions, then propose a v1 scope of at most 3 features and a simple stack. Do not write code yet.

**Resume work after a break**
> Read today's and yesterday's daily notes and the project's TASKS.md. Tell me where we left off, the single next step, and any risk you see. Then wait.

## Building
**Smallest vertical slice**
> Build the smallest end-to-end slice of [feature]: one screen/endpoint, real data flow, no polish. Tell me how to run it and what to click to verify.

**Add a feature to existing code**
> Add [feature]. First read the code that this touches and tell me which existing patterns you will follow. Then plan, wait for my OK, and implement in small verified steps.

**Make it match the design**
> Here is the reference [image/description]. Match layout, spacing and typography as closely as you can using the project's existing styling approach. List anything you could not match.

## Fixing
**Error with context**
> I get this error when I [action]: [paste full error]. Relevant file: [path]. Do not change code yet: give me your top 3 hypotheses and the cheapest check for each.

**It worked yesterday**
> This stopped working. Compare against the last working commit with `git log` and `git diff`, and tell me what changed that could explain it.

**Stuck loop breaker**
> We have tried three fixes and it is still broken. Stop. Summarize what we ruled out, what we still do not know, and propose a different angle (or the smallest experiment to learn more).

## Quality
**Pre-merge check**
> Review my current diff like a strict senior engineer. List must-fix bugs and security issues first, then maintainability. Be specific with file and line.

**Explain it to me**
> Explain how [file/feature] works as if I am new to it: the flow in 5 steps, the key files, and the 3 things most likely to break. Keep it under 20 lines.

**Simplify**
> This works but feels too complicated. Propose a simpler version that keeps the behavior, show what gets deleted, and prove behavior is unchanged with tests.

## Learning
**Teach while building**
> As you build, add a one-sentence "why" for each non-obvious decision so I learn the pattern, but do not lecture.

**Quiz me**
> Based on what we built today, ask me 5 questions to check I understand it. Give answers after I reply.

## Meta
**Improve my setup**
> Look at `CLAUDE.md`, `.claude/rules/` and `02-Memory/lessons-learned.md`. Suggest at most 5 concrete edits that would have prevented mistakes we have made. Do not apply them until I approve.
