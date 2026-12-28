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
3. **2D map** - done 2026-12-28. The whole street, zoom in to today's detail, follows who you control.
4. **3D.** The whole street; today's full detail near the camera, simpler shapes far away. No reload when Aren crosses a cell's edge.
5. **Speed, full tests, notes.**

## Limits agreed with Rex
- Cars and passers-by move only round where you look.
- Making one whole street costs roughly 14-24 s of computing (an estimate from 49 cells): spread it over workers, the cells round Aren first.

## Open after phase 3
- Crossing a cell's edge rebuilds the 3D view (~0.9 s pause) and starts the traffic round it again. Phase 4 removes it.
- People more than a cell away from the one in sight walk straight through walls, unseen, until someone comes near. Far out the map shows them as dots; close by only people near the block in sight.
- The map is 240 pixels wide on the page: enough to find your way, small for a whole street. A way to enlarge it was not asked for; offer it.

## Kickoff prompt for phase 4
> Read 01-Projects/g_code/CLAUDE.md ("A street is 1.13 km²"), BIG-STREETS.md and ADR 0024. Do phase 4 on branch `feat/g-code-big-streets`: 3D draws the whole 440 × 286
> street, today's full detail near the camera and simpler shapes far away, and crossing a block's edge no longer reloads anything (today: ~0.9 s, `lookAt` changes `state.view`, scene.js rebuilds).
> Keep the scene in street tiles with blocks that come, go and change detail a little a frame; live traffic, crowd and people must carry on across the edge too. Measure the pause at an edge,
> frame time and memory before and after. Show me screenshots near and far, both art styles. Plan first and get my OK. Run the tests split in parallel, with the preview closed.
