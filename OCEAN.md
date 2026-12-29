---
type: plan
status: active
created: 2026-12-29
project: "[[g_code]]"
tags: [project/g_code]
---

# Ocean: tides and waves

Plan approved by Rex 2026-12-29. Branch `feat/g-code-ocean`, worktree `.claude/worktrees/g-code-ocean`. One phase a session. Merge into `feat/g-code` only after phase 3: until then ships don't follow the water.

## Rules for all phases
- For show only: walking routes, rules and saves stay the same; nobody is stranded or drowned.
- The planet view keeps its still sea. Lava moves slowly with no tide, acid acts like water, frozen seas stay still. Ports and canals get small waves only.
- No new dependencies.

## Phases
1. **Tides and beaches (done 2026-12-29).** `game/tide.js`, `three/tide.js`, beaches in `streetTerrain.js`, wet sand, the tide by the clock. Notes: "Tides" in CLAUDE.md.
2. **Waves (Smooth) (done 2026-12-29).** `game/waves.js`, `three/waves.js`, `coastAt` in `streetTerrain.js`. Notes: "Waves" in CLAUDE.md. Rex still to check how smooth it runs in a normal window.
3. **Things on the water.** Rowboats, swimmers and ships rise and tilt with the waves; ships, tugs, cranes and gangway follow the tide (`SEA` in portWork.js is fixed today).
4. **Blocks and the 2D map.** Tide, ripples and foam; no rolling swell in Blocks.

## Kickoff prompt: phase 3
> Work in `.claude/worktrees/g-code-ocean` (branch `feat/g-code-ocean`). Read `01-Projects/g_code/CLAUDE.md` ("Tides", "Waves", "Ports at work") and `OCEAN.md`, then build phase 3: things on the water.
> Rowboats, swimmers and ships rise and tilt with the waves: ask `waveIn` (game/waves.js) with `coastAt` of the cell's terrain, in the scene's tiles, faded as the shader does (`LIE_DOWN`, three/waves.js).
> Ships, tugs, cranes' loads and the gangway follow the tide too (`SEA` in portWork.js is fixed today). A long hull takes the mean under it, so big ships barely move. The harbour tests must still pass.
> Smooth only: Blocks keeps a still sea until phase 4. Done = tests, lint, format, build, screenshots of a rower, a swimmer and a port at high and low tide. Then ask Rex about merging into `feat/g-code`.
