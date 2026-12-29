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
2. **Waves (Smooth).** Several swells of different size and direction; near land they turn to the shore, rise, break into foam, run up the sand and slide back. Then a speed check.
3. **Things on the water.** Rowboats, swimmers and ships rise and tilt with the waves; ships, tugs, cranes and gangway follow the tide (`SEA` in portWork.js is fixed today).
4. **Blocks and the 2D map.** Tide, ripples and foam; no rolling swell in Blocks.

## Kickoff prompt: phase 2
> Work in `.claude/worktrees/g-code-ocean` (branch `feat/g-code-ocean`). Read `01-Projects/g_code/CLAUDE.md` ("Tides") and `OCEAN.md`, then build phase 2: waves in the Smooth style.
> Put the wave formula in `src/game/waves.js` with tests (phase 3 needs the same heights for boats), and mirror it in `waterMaterial` (toon.js).
> Test first for cracks: open water is one square a tile, shores are 4 × 4, far cells coarser, so moving corners may not meet. Fade waves with distance.
> Keep the mesh; draw small ripples in the shader. Stop waves at tempo 0. Done = tests, lint, format, build, screenshots at high and low tide, and frame times against phase 1 in a visible window.
