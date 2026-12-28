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
3. **Ground roads and natural trails** - gaps in the grid, long lone roads, and real curves (see below). Likely more than one session: plan it in slices first.
4. **Elevated highways** - long bends in open country, with the curves that take them round mountains (`highwayDetours.js`).

## Decided
- The Blocks art style keeps the pixel maps.
- Roads keep the planet-wide lines; closed stretches make T-junctions, bends and lone roads.
- **Curves on every kind of road (Rex, 2026-12-28), replacing "no curved ground roads":** not just highways. Ground roads and natural roads (trails) get curves and curved junctions too: T, cross and L, and U and S bends.
- Countryside: mostly one main road for a long way, straight or turning, with few side roads. Cities: still mostly a grid, with gaps.
- No dead ends and no cut-off networks. Streets next to each other agree. Stretches that trains, subways, airports and highway ramps need stay open.
- Names and people stay; land on civilized streets changes, so phase 3 makes saves v36.

## Ideas for phase 3 (not tried)
- Curves are the hard part: lanes, pavements, crossings, lights, crowd, `solids.js`, trains over roads and lots all take a road as straight tiles. First work out how a road off the grid line is stored, then who asks.
- Trails on natural streets have no cars, kerbs or lights: the cheapest place to try U and S bends first.
- The smooth street map already rounds the corners of trails (`paintPaved`, ui/smoothCell.js); the 3D view does not yet.
- Decide in `world.js` (`roadAt`, `roadWidthAt`), which nearly everything asks. A crossing with no road across it is then no junction (`roadKind`).
- Plan one square between main roads at a time, seeded by the planet: that is local, the same from every street, and dead ends can be pruned inside it.
- `farLand.js`, `streetLook.js` (coast trimming), `subway.js` and `elevated.js` also ask `roadStart` or `roadWidth` without a place: check each.

## Kickoff prompt for phase 3
> G_Code, phase 3 of `01-Projects/g_code/SMOOTH-MAPS-ROADS.md`: irregular ground roads and trails. Read that file and the notes on roads, traffic and "Smooth 2D maps" in the project's CLAUDE.md first.
> Wanted: gaps in the grid, in the country often one lone road for a long way, and on ground roads as well as natural trails real curves: T, cross and L junctions, U and S bends. No dead ends, no cut-off networks,
> neighbouring streets agree, names and people stay, saves become v36. Curves touch nearly everything that knows roads, so run /plan-feature first: split it into slices and wait for my OK.
> Work on a branch from `feat/g-code-smooth-maps` (or from `feat/g-code` once it is merged).
