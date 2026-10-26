---
type: decision
status: accepted
created: 2026-10-26
project: "[[g_code]]"
tags: [decision, project/g_code]
---

# 0010 — G_Code: city transport as planet-wide layers by civilization level

## Context
Rex asked for living streets: road traffic with a real traffic system, more people, subways, monorails and hanging
trains, highway interchanges like a photo of a cloverleaf, and flying cars, each at a fitting civilization level.
Streets are 40×26 windows onto one planet-wide layout, and the 3D view draws the streets round the current one.

## Options considered
1. **Per-street, made-up transport** — easy, but lines and trains would stop or jump at every street edge. Rejected.
2. **Everything placed from planet-wide coordinates** (roads, lines, stations, interchanges, timetables) — chosen:
   neighbouring streets agree, and a train leaving one street is the one arriving at the next.
3. **Saved vehicles and passers-by** — rejected: they are ambience, rebuilt from the street on every visit.
4. **Ring roads at the street edge** (vehicles wrap round) — tried first and dropped: with "don't block the box" it
   gridlocked after ~3 minutes. Vehicles now leave at the edge and come back where there is room.

## Decision
- By level: Type 0 = road traffic + signals, crowd, subway; Type I adds monorails, suspended trains and elevated
  highways with cloverleaf interchanges (land round them cleared to park, save v11); Type II adds flying cars in sky
  lanes over the roads; Type III a second sky tier. Natural streets get none of it.
- Rules live in `game/` with tests (traffic, crowd, subway, elevated, highways, highwayTraffic, skyTraffic);
  `ui/traffic.js` keeps one live state per street on real time (paused at tempo 0); 3D uses instanced meshes.
- Heights keep layers apart: subway below the ground columns, rail and highway decks above lamps and trucks,
  north-south and east-west at different heights, sky lanes over the tallest buildings only above roads.
- Streets got 10 generated NPCs (save v10); the first 6 are unchanged.

## Consequences
- More moving parts per street; simulation measured at under 0.1 ms a frame. Render frame rate still to be measured
  on a visible window.
- Transport is drawn on the current street only; neighbouring streets show the surroundings without it.
- Any change to these layouts must keep planet-wide placement, or streets stop joining up.
