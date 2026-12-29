---
type: plan
status: done
created: 2026-12-29
project: "[[g_code]]"
tags: [project/g_code]
---

# Wider roads and winding country roads

Goal (Rex, 2026-12-29):
- Outskirts of cities get winding roads and highways of 2-4 lanes, with a few intersections, always joined to the main roads.
- Roads and highways get 6, 8 or 10 lanes where they fit, 12 at most (6 each way) in the most crowded cities.

Already done from the same request: sea ports only on the sea, small ferry harbours on lakes, sky island corners like the ground's.

## Today
| Road | Country | Town and suburb | City |
|---|---|---|---|
| Side street | 2 | 2 | 4 |
| Main road | 4 | 4 | 6 |
| Elevated highway | 4 | 4 | 6 on some stretches |

Country roads bend only at right angles, in curves of up to 9 m. Only highways and natural trails sweep. (Before phase 2.)

## Proposed
| Road | Country | Suburb and small town | City | Heart of a large city |
|---|---|---|---|---|
| Winding country road (built) | 2, some 4 | - | - | - |
| Side street | 2 | 2 | 4 | 4 |
| Main road (built) | 4 | 6 | 8 | 10, and 12 on the busiest |
| Elevated highway (built) | 4 | 6 | 8 | 10, and 12 on the busiest |

- A road gains or loses at most one lane each way at a junction, so 12 lanes narrow to 4 over several blocks. A lane that ends there must turn.
- Roads of 8 lanes and more get a raised divider in the middle, where people crossing can wait for the next green.
- The shortest block is 16 tiles (48 m). Beside a 12-lane road about 8 tiles are left for buildings, so 12 lanes are kept to few roads.

## Phases (one a session; Rex checks each before the next)
1. **Ground roads, 2-12 lanes.** Done 2026-12-29; how it works: CLAUDE.md, "Main roads of 4 to 12 lanes". The divider became a 6 m island, as people cannot get over 12 lanes in one green; light times stayed as they were. `roadWidthAt` (world.js) gives the width from how built up the land is, in place of the fixed `CITY_EXTRA`. Then what assumes 4 or 6 lanes: lanes and turns
   (traffic.js), pavement lines and crossing times (crowd.js), dividers and lane lines (roads.js), corners, lots, ramp feet, pylons and piers on the middle line. Tests: streets agree at seams, no jam in five minutes, nobody hit.
2. **Winding country roads.** Long curves like the natural trails' (trails.js), 2 or 4 lanes, from one main road to another, a few T-junctions and crossings on the way, no dead ends. In open
   country they replace the right-angled side roads. Cars follow the curve as they do on a highway bend, on the ground, and hand over to normal traffic at the junctions.
   Done 2026-12-29; how it works: CLAUDE.md, "Winding country roads". The road plan still says which junctions are joined; each way between two of them became one curve, straight for the first 14 tiles at both ends.
   Before → after: right-angled bends out of town on 16 streets 119 → 34; vehicles standing over a minute at 24 country places, ten minutes, two seeds: 379 → 377; standing over 200 s at the end 2 → 4 (of about 4,600); mean speed
   1.24 → 1.20 tiles/s; the first 25 cells of a street 0.75 → 0.96 s; a step of traffic 0.99 → 1.15 ms with 8% more vehicles.
3. **Elevated highways, 6-12 lanes.** The third-lane connectors (`citySpans`) made general: a lane is added or dropped one at a time. Interchanges and access ramps stay as they are, off the outer lane, so
   highways narrow to 4-6 lanes there, as they do today.
   Done 2026-12-29; how it works: CLAUDE.md, "Highways of 4 to 12 lanes". Better than planned: access ramps stay beside a wide deck, off its outermost lane, and highways that cross inside a city stay wide. Only interchanges, ends and bends are plain.
   Before → after on 24 places, nine runs each: vehicles on highways standing over a minute 5 → 3, on roads 510 → 604 (0.4 more a run, give or take 0.3; none stood 200 s); mean speed on highways 4.86 → 5.56 tiles/s, on roads
   1.14 → 1.14; up the ramps 1,380 → 1,505, down 2,672 → 1,984, with 15% fewer ramps there (a ramp needs a stretch where no lane begins or ends); a step of highway traffic 2.7 → 3.0 ms with 11% more vehicles; a street's 25 cells 0.88 → 0.87 s.
   To look at: Thuto Prime, street 26,6, cell 6,10 (Orzel Row, 12 lanes) and street 26,7, cell 6,3 (ramps beside 12 lanes) and 6,6 (12 lanes become 10); Dravedra Terra, street 3,10, cells 3,6 to 4,6 (8 to 12 lanes).

Phase 3 was the last: the plan is done.

## Risks
- Phase 1: long crossings and more turning lanes are what locked traffic up before. Light times grow with the width.
- Phase 2 is the largest: today every ground lane is a straight row of tiles. Making them all curve would touch every part of traffic, so only the new country roads use curved lanes.
- Every phase changes the land, so each bumps the save version. People and names stay.

## Kickoff prompt for a phase
> In 01-Projects/g_code, branch feat/g-code-seas-and-lanes: read CLAUDE.md and ROAD-LANES.md, then build phase N only. Measure jams and seams on real streets before and after. Leave the next phase for a new session.
