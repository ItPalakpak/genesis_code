---
type: plan
status: active
created: 2026-12-29
project: "[[g_code]]"
tags: [project/g_code]
---

# Ocean: tides and waves

Plan approved by Rex 2026-12-29. Branch `feat/g-code-ocean`, worktree `.claude/worktrees/g-code-ocean`. One phase a session. Merge into `feat/g-code` only after phase 3 (done).

## Rules for all phases
- For show only: walking routes, rules and saves stay the same; nobody is stranded or drowned.
- The planet view keeps its still sea. Lava moves slowly with no tide, acid acts like water, frozen seas stay still. Ports and canals get small waves only.
- No new dependencies.

## Phases
1. **Tides and beaches (done 2026-12-29).** `game/tide.js`, `three/tide.js`, beaches in `streetTerrain.js`, wet sand, the tide by the clock. Notes: "Tides" in CLAUDE.md.
2. **Waves (Smooth) (done 2026-12-29).** `game/waves.js`, `three/waves.js`, `coastAt` in `streetTerrain.js`. Notes: "Waves" in CLAUDE.md. Rex still to check how smooth it runs in a normal window.
3. **Things on the water (done 2026-12-29).** `rideOn`, `floatAt`, `swayOf`, `portWork`'s `tide`. Notes: "Afloat" in CLAUDE.md. The branch may now go into `feat/g-code` when Rex says so.
4. **Blocks and the 2D map.** Tide, ripples and foam; no rolling swell in Blocks.

## Kickoff prompt: phase 4
> Work in `.claude/worktrees/g-code-ocean` (branch `feat/g-code-ocean`; if it has been merged, a new branch from `feat/g-code`). Read `01-Projects/g_code/CLAUDE.md` ("Tides", "Waves", "Afloat") and `OCEAN.md`, then build phase 4: the sea in Blocks and on the 2D map.
> Tide, ripples and foam, no rolling swell in Blocks. The tide range is 0 there today (`range`, wideStreet.js) and `sea` is null for ships: people, boats, ships and port work must follow the tide there too.
> The 2D map shows the tide at the shore (wet sand, foam); painted blocks are cached (`cellPicture`), so draw what moves over them. Keep its cost under ~1 ms a frame.
> Done = tests, lint, format, build, screenshots of both at high and low tide.
