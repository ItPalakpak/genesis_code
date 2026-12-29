---
type: plan
status: done
created: 2026-12-29
project: "[[g_code]]"
tags: [project/g_code]
---

# Highway access: ramps between the elevated highways and the ground roads

Built 2026-12-29. How it works: CLAUDE.md, "Ways on and off the highways". It came to about one access per 1-1.3 km, as it keeps clear of interchanges, bends, coasts and train lines.

Goal (Rex, 2026-12-29): in towns and in the country, access roads let vehicles leave the highway for the ground and the other way round.

Today a vehicle changes level only at a stack interchange (at most one a city) and where a highway ends.

## What gets built
- An access: four one-lane ramps round a crossing with a side road. Each way gets one ramp down before the crossing and one up after it.
- About one access every 8 blocks of highway (600-1,000 m), the same in towns and in the country. Measured on 5 streets' land: it fits on 39 of 39 stretches in towns
  and 29 of 29 in the country. A side road is there on 38 and on 22; on the other 7 the ramps lead to the main road under the highway only.
- Same 20° slope as the ramps there are. The curves stay as they are.

## Steps (each runs and is tested)
1. **Places** (`highwayAccess.js`): one a stretch, from the planet's seed, so streets agree. Not near a stack, a highway's end, a bend, the sea, an airport or a port, and no monorail,
   suspended line or other highway across the ramps. Six-lane city decks go back to four lanes there.
2. **Ramps and land**: paths through `attachCoastalNode`'s way of joining lanes; lots beside the ramps cleared; decks, walls and piers drawn by the code that draws the others.
3. **Traffic**: down ramps wait for a gap, as the spirals' slip roads do. Up ramps are new: today a ramp's foot takes everyone on its lane (`upAt`); here some drivers turn off and the rest drive on.
4. **Check**: no overlaps, no jams in five minutes on town and country streets, both ways used; 2D map and 3D; time per frame; saves v38.

## Risks
- Step 3 touches the traffic rules that took the longest to get free of jams.
- Buildings right beside a highway give way to ramps: about 35 tiles each way from an access, a few tiles deep.
