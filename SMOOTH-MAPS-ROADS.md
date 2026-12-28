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
2. **Street map** - smooth shores and land, building roofs, tree crowns, rounded road corners; zoomed out and close up.
3. **Ground roads** - each stretch between two crossings is open or closed.
4. **Elevated highways** - long bends in open country, with the curves that take them round mountains (`highwayDetours.js`).

## Decided
- The Blocks art style keeps the pixel maps.
- Roads keep the planet-wide lines; closed stretches make T-junctions, bends and lone roads. No free-form curved ground roads: lanes, trains, pavements and collisions assume straight ones.
- Countryside: mostly one main road for a long way, straight or turning, with few side roads. Cities: still mostly a grid, with gaps.
- No dead ends and no cut-off networks. Streets next to each other agree. Stretches that trains, subways, airports and highway ramps need stay open.
- Names and people stay; land on civilized streets changes, so phase 3 makes saves v36.

## Ideas for phase 3 (not tried)
- Decide in `world.js` (`roadAt`, `roadWidthAt`), which nearly everything asks. A crossing with no road across it is then no junction (`roadKind`).
- Plan one square between main roads at a time, seeded by the planet: that is local, the same from every street, and dead ends can be pruned inside it.
- `farLand.js`, `streetLook.js` (coast trimming), `subway.js` and `elevated.js` also ask `roadStart` or `roadWidth` without a place: check each.

## Kickoff prompt for phase 2
> G_Code, phase 2 of `01-Projects/g_code/SMOOTH-MAPS-ROADS.md`: the smooth 2D street map. Read that file and the "Smooth 2D maps" note in the project's CLAUDE.md first.
> In the Smooth art style the street map should look like the smooth 3D street from above: smooth shores and land (`game/streetTerrain.js`), building roofs, tree crowns, rounded road corners, and smooth
> territory, both zoomed out (`wholePicture`) and close up (`cellPicture`). Seams between cells must not show. Blocks keeps its pixel map. No world or road changes. Measure the time per frame before and after.
> Work on a branch from `feat/g-code-smooth-maps` (or from `feat/g-code` once it is merged). Do phase 2 only.
