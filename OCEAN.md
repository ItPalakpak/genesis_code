---
type: plan
status: done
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
4. **Blocks and the 2D map (done 2026-12-29).** `three/blockSea.js`, `game/shoreline.js`, `drawSea`. Notes: "The sea in Blocks and on the map" in CLAUDE.md.

All phases are done. Merged into `feat/g-code` at Rex's word (2026-12-29). Left: Rex's check in a normal window.

`feat/g-code` (smooth 2D maps, roads with gaps and bends, highway access) was merged into this branch on 2026-12-29 and the sea fitted to the smooth street map (`ui/smoothSea.js`).
