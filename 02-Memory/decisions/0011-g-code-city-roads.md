---
type: decision
status: accepted
created: 2026-11-01
project: "[[g_code]]"
tags: [decision, project/g_code]
---

# 0011 — G_Code: wider roads and six-lane highways in city streets

## Context
Rex asked that in urban areas 2-lane roads become 4 lanes and 4-lane roads 6, for ground roads and elevated
highways, with no vehicles phasing through each other and no pop-ins. Streets are 40×26 windows onto one
planet-wide layout, so every street must agree on where a road is wider.

## Options considered
1. **City = the street's own civilization level** — rejected: civ comes from the realm path, so two neighbouring
   streets could disagree and roads would jump in width at a seam.
2. **City = the planet's city clusters at civ 1 (`cityStreetAt`)** — chosen: depends on the planet alone, the same
   on every street and civ level; interchanges already sit just outside these clusters.
3. **Widen a road anywhere along a block** — rejected: lanes would start or end mid-block. Ground roads change width
   only inside a junction box, so a lane that ends there turns.

## Decision
- Ground roads: one lane more each side in city streets, centre line unchanged (`roadWidthAt`, save v18).
- Highways: a third lane each way through whole city streets, kept 50 tiles from any highway crossing (interchanges
  and their signs stay as they were) and clear of coastal stem ends. It leaves and rejoins the outer lane by 8-tile
  connectors that never cross a street seam; the deck widens over the same 8 tiles. Spans are worked out from 26
  streets each way, so a street never cuts a span short differently from its neighbour.
- Connectors are traffic paths (`hw.links`), not drawn ramps; neighbours keep them in the traffic network.

## Consequences
- Only some city streets get six-lane highways (cities are small and often next to an interchange).
- Coastal parkways never get a third lane. Searches found six-lane spans only on east-west highways so far (north-south ones can get them; none seen).
- Cars on a connector when you walk into the next street are dropped (as ramp cars already were).
