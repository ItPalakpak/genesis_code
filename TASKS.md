---
type: tasks
status: active
project: "[[g_code]]"
---

# Tasks

## Next
- [ ] Slice 2: plain-language tier names + extended scale (Galactic, Multiversal) + re-align layer base tiers

## Backlog
- [ ] Slice 3: add Vitest; tests for `hs`, `rng`, `noise`, `gen` (same seed → same map) and `fight` tier logic
- [ ] Slice 4: save to localStorage + Export/Import JSON
- [ ] Slice 5: "Add character" form — place a custom character at the current layer and tile
- [ ] Slice 6: Three.js 3D Planet view (sphere coloured from the Planet layer map), toggle 2D/3D
- [ ] Slice 7: 3D Star System view (sun, planets on orbits, asteroid belt)
- [ ] Slice 8: 3D Galaxy and Universe views (spiral stars, clusters, filaments)
- [ ] Slice 9: 3D Multiverse view (universe bubbles)
- [ ] Fix: keep a possessed character after changing layers (today `enter()` resets control to the hero)
- [ ] Decide: `Z` key zooms into the hovered tile, not the hero's tile, when the mouse rests on the canvas
- [ ] Touch support: tap-to-inspect instead of hover tooltip
- [ ] Replace `innerHTML` with safe DOM building before slice 5 (custom names are user input)
- [ ] Put `g_code/` under git

## Blocked / waiting
- [ ] Custom character fields (form only, or colour/sprite too?) — needed before slice 5, see [[PRD]]

## Done
- [x] Slice 1: ported to Vite 8.3.5 (`index.html`, `src/main.js`, `src/world.js`, `src/style.css`); prototype kept in `prototype/` (2026-10-25)
- [x] Approved: Vite + Three.js stack, localStorage saves, extended tier scale (2026-10-25)
- [x] Project scaffolded
- [x] Explored prototype and wrote `CLAUDE.md`
- [x] Verified prototype loads with no console errors (2026-10-25)
- [x] Answered PRD open questions; merged `genesis_code/` into `g_code/` (2026-10-25)
