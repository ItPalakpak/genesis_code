---
type: plan
status: active
created: 2026-12-27
project: "[[g_code]]"
tags: [project/g_code]
---

# Mountain roads (approved by Rex 2026-12-27)

Rex's photo: a trail ran straight up a mountain as near-vertical ramps. Instead, roads **spiral** up, **detour** round the
foot, or a **cable car** follows the terrain from one side to the other, with proper stations and support towers.

| Case | Result |
|---|---|
| Highway | Detour along the foot |
| Road or trail, with room to climb gently | Spiral or switchbacks up the mountain |
| Too steep, civilized planet | Cable car over the top to the other side |
| Too steep, natural planet | Trail detours along the foot |

## Phases (one session each)
1. **Done 2026-12-27:** route planner, trails and roads follow it (`src/game/mountainRoutes.js`, save v24, ADR [[0017-g-code-mountain-roads]]).
2. **Highways** detour round the foot instead of ending there.
3. **Cable car:** stations at both ends and stops on the way, towers on the ground, a cable that follows the slope; then moving
   cabins, the 2D map, search (`partSteps`) and walking round the towers (`makeSolids`).

## Prompt for phase 2
```
In 01-Projects/g_code, build phase 2 of MOUNTAIN-ROADS.md: highways go round the foot of a mountain instead of ending there.
Read CLAUDE.md (Highways, Street elevation, Mountain roads) and src/game/mountainRoutes.js first. Highways treat mountains as sea in
planetCoastalNetwork (src/game/highways.js, isMountainAt); see how the coastal parkway curves already go round coasts and reuse
that. Ramps, neighbouring streets' networks and traffic must still line up. Tests first, before/after screenshots, one commit.
Stop after this phase.
```

## Prompt for phase 3
```
In 01-Projects/g_code, build phase 3 of MOUNTAIN-ROADS.md: cable cars over mountains on civilized planets. Read CLAUDE.md (Mountain
roads, Nobody clips, Search) and src/game/mountainRoutes.js first. Good spots: the summits climbTo finds no climb for. Stations at both
feet on the foot road and at stops on the way, towers standing on the ground, a cable that follows the terrain and keeps clear of it and
the trees, moving cabins on the street's live clock (like trainsAt in subway.js). Also: 2D map, search, solids. Tests first,
screenshots, commit per slice.
```
