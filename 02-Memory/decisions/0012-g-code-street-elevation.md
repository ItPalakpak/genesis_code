---
type: decision
status: accepted
created: 2026-11-02
project: "[[g_code]]"
tags: [decision, project/g_code]
---

# 0012 — G_Code: mountain streets rise with one planet-wide ground height

## Context
Rex wanted mountains fixed in place: a street at a mountain's foot must show the foot, and a far mountain must stay
where it is. Streets had no ground height at all, and the horizon terrain was flattened under the drawn streets, so
the mountain moved its flattened window with the viewer. A planet tile is only 40 × 26 street tiles (120 m × 78 m),
so a tall mountain on it is steep: half of all tile-to-tile steps on mountain streets are a block (45°) or more.

## Options considered
1. **Keep streets flat, only draw mountains past them** — rejected: the foot moves with you; what Rex reported.
2. **Lower every mountain to walkable slopes (~38–57 blocks)** — rejected by Rex: keep mountains tall.
3. **One height (`groundLift`) for the horizon terrain and the streets; towns stop at 50 blocks** — chosen.

## Decision
- `groundLift` (game/mountains.js): planet-wide, from mountain tiles only (hills stay level), ramping 12 tiles in
  from a mountain tile's border. Streets take it in whole-block terraces (`streetLift`), building lots levelled to
  their lowest tile; the terrain runs just under the drawn streets and is the ground past them.
- Towns stop at 50 blocks (Rex's choice): above it buildings and roads become mountainside (`climbLimits`).
  Below it roads ramp on a smooth height (`roadLift`, drawn as tilted decks); a road steeper than 50% between
  tiles becomes a stone stairway on the same line. Ponds and canals on slopes become mountainside.
- Highways, elevated lines and subways end at a mountain's foot, as at a coast (mountains count as sea for them).
- Flying cars fly level; a lane stretch where the ground comes within 3 blocks is walled off and cars turn off at
  the crossing before it (they go round); free flyers take only lines that clear every mountain.
- Walkers: climbing costs more; a step of 3+ blocks is a cliff they go round (flyers cross).

## Consequences
- Steep mountain streets break into pockets: in a test over 12 mountain streets only 12 of 144 random routes exist.
  People there mostly stay put; flyers are free. Accepted with tall mountains.
- Few roads survive on mountains (most climbs pass 50% somewhere), so mountain towns are buildings and stairways.
- Save v21: older saves move anyone standing where a tree now grows to the nearest free tile.
- Not done: tunnels through mountains, switchback roads, the hero climbing cliffs.
