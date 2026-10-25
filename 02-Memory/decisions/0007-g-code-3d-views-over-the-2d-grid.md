---
type: decision
status: accepted
created: 2026-10-26
project: "[[g_code]]"
tags: [decision, project/g_code]
---

# 0007 — G_Code: 3D views drawn from the unchanged 2D grid, with Terraria-style pixel art

## Context
Rex asked for the realm view as a 3D world: "a 3D pixelated world for world levels" and "a real 3D solar system,
galaxy to the multiverse" that you can rotate and zoom. Later: "Terraria level" pixel resolution, solar systems that
are not flat (orbits at different angles, other galaxies and suns in the background), and galaxies that are not flat
or rectangular (a visible round edge, other galaxies behind).
The game itself (movement, fights, story, saves, realm edits, search) runs on a 40×26 tile grid per layer.
The PRD said "Street stays 2D"; this request changed that.

## Options considered
1. **Fake 3D on the existing 2D canvas** — no new dependency, but no real rotation and hard to maintain. Rejected in the plan.
2. **Three.js render layer over the unchanged grid** — real rotate/zoom; the game rules and save format stay as they are.
   Costs a ~590 kB (≈149 kB gzip) dependency. Three.js was already pre-approved in the PRD.
3. **Planet as flat block terrain vs a block globe** — both offered; Rex approved the globe.
4. **Pixel look by drawing small and scaling up vs full-resolution drawing with 16×16 nearest-filtered textures** —
   started with the first, switched to the second in slice 1b because scaling up blurred the texture detail away.
5. **Stripes fix: change `hs()` everywhere vs mix the hash only inside `noise()`** — changing `hs()` would rename every
   place and character; mixing only in `noise()` fixes the maps and keeps every name.

## Decision
- 3D is a **view mode** (`V`), not a new game model. Each layer has a builder in `src/ui/three/`
  (street, planet, system, galaxy, universe, multiverse) that turns the grid into objects and returns
  `stand(x, y)`, `size`, `look` and an optional `update(seconds)`.
- Every clickable object carries `userData.pick(hit) → tile`, so click, hover and double-click reuse the 2D actions
  (`clickTile`, `zoomIn`). Invisible floors (warped in the Galaxy) keep every tile enterable.
- All maths that decides where things go is pure and unit-tested in `game/space.js`: heights, globe, discs, tilted orbits,
  galaxy shape (round edge, warp, bulge, halo), web, bubbles, sky places.
- Pixel art is data (`game/pixelPatterns.js`, tested) painted by `ui/pixelArt.js`, shared by the 2D map and the 3D blocks.
- Three.js loads on the first switch to 3D (dynamic import), so the 2D game starts at ~75 kB.
- `noise()` mixes its lattice hash with murmur3's finaliser; save version 5 marks the new terrain (v4 still loads).
  A map fingerprint test now fails whenever `gen()` output changes.

## Consequences
- Easier: new 3D looks never touch game rules or saves; a layer's look is one file plus tested maths.
- Easier: the 2D map stays the fallback, and players who never press `V` never download Three.js.
- Harder: 3D objects that move (orbiting planets) only look like they move; the game still thinks in tiles.
  Characters stand on their tile's spot, not on the moving planet.
- Harder: the browser pane can't unit-test WebGL; UI checks are manual or scripted in the browser.
- Measured 2026-10-26 on Rex's laptop, production build, 1031×670 canvas: about 144 fps (the screen's limit) on
  every layer, p95 frame 7.1 ms; JS heap flat (44 → 49 MB) after 10 round trips Street ↔ Multiverse. GPU memory not measured.
- Revisit: touch controls on a real phone (UNVERIFIED); the build warns about the 3D chunk being over 500 kB.
