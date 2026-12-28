---
type: plan
status: done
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
4. **Elevated highways** - done 2026-12-28, same branch: long bends in open country (`highwayBends.js`). How it works: CLAUDE.md, "Highways bend".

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

## Limits of phase 4
- A highway still follows its line across the planet; a bend leaves it by up to 114 m and comes back. The ground road below stays straight.
- No bends in or beside towns, at interchanges, or near a highway's end.

All four phases are on the branch `feat/g-code-smooth-maps`, ready to merge into `feat/g-code` once Rex has looked at them.
