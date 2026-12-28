---
type: plan
status: active
created: 2026-12-28
project: "[[g_code]]"
tags: [project/g_code]
---

# Smooth 2D maps and irregular roads

Goal (Rex, 2026-12-28): the 2D map is the 2D version of the 3D view of each realm, with smooth edges, not boxy. Roads as in real life:
an incomplete grid, in places only a highway or road for miles, straight through or with turns.

## Phases (one a session; Rex checks each before the next)
1. **Maps, Planet to Multiverse** - done 2026-12-28, branch `feat/g-code-smooth-maps`.
2. **Street map** - done 2026-12-28, same branch. Smooth shores and land, building roofs, tree crowns, rounded road corners; zoomed out and close up.
3. **Ground roads and natural trails** - done 2026-12-28, same branch. How it works: CLAUDE.md, "Roads with gaps and bends" and "Trails wind".
4. **Elevated highways** - long bends in open country, with the curves that take them round mountains (`highwayDetours.js`).

## Decided
- The Blocks art style keeps the pixel maps.
- Roads keep the planet-wide lines; closed stretches make T-junctions, bends and lone roads.
- **Curves on every kind of road (Rex, 2026-12-28), replacing "no curved ground roads":** not just highways. Ground roads and natural roads (trails) get curves and curved junctions too: T, cross and L, and U and S bends.
- Countryside: mostly one main road for a long way, straight or turning, with few side roads. Cities: still mostly a grid, with gaps.
- No dead ends and no cut-off networks. Streets next to each other agree. Stretches that trains, subways, airports and highway ramps need stay open.
- Names and people stay; land on civilized streets changes, so phase 3 makes saves v36.

## Limits of phase 3
- Ground roads still run along the planet's lines and turn in curves of 1.5 to 3 tiles (up to 9 m; wider on wide roads). S and U shapes are made of such bends, not of one long sweep. Only trails sweep freely.
- Long sweeping ground roads would need lanes, pavements, passers-by, lots and `solids.js` to follow a curve instead of straight tiles.
- Main roads stay a grid (every 600 to 1,000 m), as highways and trains run on them.

## Kickoff prompt for phase 4
> G_Code, phase 4 of `01-Projects/g_code/SMOOTH-MAPS-ROADS.md`: long bends for elevated highways in open country. Read that file and the notes on highways, detours and "Roads with gaps and bends" in the project's
> CLAUDE.md first. Reuse the curves that take highways round mountains (`highwayDetours.js`). Check first how a bend fits with interchanges, piers and the main road below, and show me a short plan before building.
> Work on a branch from `feat/g-code-smooth-maps` (or from `feat/g-code` once it is merged). Do phase 4 only.
