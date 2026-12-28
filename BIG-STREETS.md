---
type: plan
status: active
created: 2026-12-28
project: "[[g_code]]"
tags: [project/g_code]
---

# Streets of 1.13 km²

Goal (Rex, 2026-12-28): each street is 1-2 km², fully rendered in 2D and 3D, all of it walkable. Every street has its own land.
Size: 11 × 11 cells of 40 × 26 tiles = 440 × 286 tiles = 1,320 × 858 m. How the land works: CLAUDE.md, "A street is 1.13 km²".

## Phases (one a session; Rex checks each before the next)
1. **Big land** - done 2026-12-28. The layout, saves v33, walking from cell to cell.
2. **Life on it** - done 2026-12-28. 40 people on one street-wide ground; what is drawn is still one cell at a time.
3. **2D map.** The whole street, zoom in to today's detail, follow Aren.
4. **3D.** The whole street; today's full detail near the camera, simpler shapes far away. No reload when Aren crosses a cell's edge.
5. **Speed, full tests, notes.**

## Limits agreed with Rex
- Cars and passers-by move only round where you look.
- Making one whole street costs roughly 14-24 s of computing (an estimate from 49 cells): spread it over workers, the cells round Aren first.

## Open after phase 2
- Crossing a cell's edge rebuilds the 3D view (~0.9 s pause) and starts the traffic round it again. Phase 4 removes it.
- People more than a cell away from the one in sight walk straight through walls, unseen, until someone comes near. Phase 3 will show them on the map: decide how.

## Kickoff prompt for phase 3
> Read 01-Projects/g_code/CLAUDE.md ("A street is 1.13 km²"), BIG-STREETS.md and ADR 0024. Do phase 3 on branch `feat/g-code-big-streets`: the 2D map shows the whole
> 440 × 286 street, zooms in to today's detail and follows Aren. Draw each cell once into its own canvas (roads, water, buildings) and only the cells on screen; far out use a small
> picture of the whole street that fills in as the worker makes the cells. Hover, clicks, territory, traffic and people must go by street tiles at every zoom. Show me screenshots of the
> whole street and of full zoom. Plan first and get my OK. Run the tests split in parallel, with the preview closed.
