---
type: decision
status: accepted
created: 2026-10-26
project: "[[g_code]]"
tags: [decision, project/g_code]
---

# 0009 — G_Code: civilizations on the Kardashev scale, rolled top-down, many realms natural

## Context
Rex asked for civilization levels based on the Kardashev scale, with realms that show them: advanced tech, hovering
and moving constructs, ships as big as planets, military bases and advanced cities on proper planet geography. Then:
not every realm should follow the scale (some are just natural), and every realm should say what its level means.
In the same request: characters from the Planet layer up at the street's true proportions.

## Options considered
1. **A level for every realm** (Type 0 as the default) — simple, but every realm then looks inhabited. Rejected after
   Rex's follow-up: many realms must be natural.
2. **Independent level per realm** — a Type I planet could sit in a natural galaxy next to a Type III one; nothing
   connects them. Rejected: a galactic civilization fills its galaxy.
3. **Top-down roll with inheritance and a "natural" state** — chosen.
4. **Characters above the street at true scale** — invisible (a person is about a millionth of a planet). Rex chose map
   pins (ring, beacon, head, label) over a street-sized figure that would still be taller than mountains.

## Decision
- `game/civilization.js`: each realm rolls the level it is big enough to host (planet: Type 0 or I, system II,
  galaxy III, universe IV, multiverse V; rarer the higher), or nothing. A realm takes the highest level of itself and
  its ancestors; with none anywhere it is natural (`null`). Streets share their planet's level.
- Levels IV and V are the common extensions of Kardashev's 0–III. "Omniverse" has no layer in the game, so it is not rated.
- What each layer shows (scenery has no pick; ground sites pick their tile):
  - Street: Type II+ arcologies, sky-bridges, landing pads (hover car), holo towers, hovering blocks, maglev (pod);
    Type III+ drops cottages and windmills; natural planets' streets are wild land and dirt trails.
  - Planet: cities by level, bases and spaceports (I+), satellites (I+), stations, orbital ring, elevators, hovering
    cities (II+), planet-length warships and a shield (III+), escorts (IV+); natural planets build nothing.
  - System: Dyson swarm, stations, traffic (II+), partial Dyson sphere (III+). Galaxy: ringworld, caged stars, fleets
    (III+). Universe: star-gates and ships (IV+). Multiverse: a lattice between bubbles (V).
- The Realm tab shows the level and a sentence on what it means, or "No civilization · natural".
- All from realm keys: nothing new is saved. Save v9 only marks that natural streets' maps changed.

## Consequences
- Easier: one rule (`civLevel`) drives every layer; each layer's look stays in its own builder.
- Harder: the level is not tied to factions or character tiers yet (a Type IV universe can hold Town-level people).
- Measured 2026-10-26, 1920×1080 buffer, Type IV realms: Street 136 fps, Planet 142, System 144, Galaxy 143, Universe 144.
- Revisit: link civilization to factions and story; give natural streets something besides trails (camps, ruins).
