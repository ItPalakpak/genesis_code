---
type: plan
status: done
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
2. **Done 2026-12-27:** highways detour round the foot instead of ending there (`src/game/highwayDetours.js`, save v25). About 1 in 5 mountain
   gaps has no way round (another highway's end, the sea or a pole in the way) and still ends in a ramp down.
3. **Done 2026-12-27:** cable cars over summits no road reaches, on civilized planets (`src/game/cableCar.js`, save v26). On six test
   planets 7 of 17 of those summits have a line that fits; the others keep the foot road only (too steep, or no straight way from foot to foot).
