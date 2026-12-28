---
type: plan
status: done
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
4. **3D** - done 2026-12-28. The whole street, full detail near the camera, simpler shapes far away. Nothing reloads when Aren crosses a cell's edge.
5. **Speed, full tests, notes** - done 2026-12-28. Next street 5.6 → 1.6 s, interchange 10 ms a frame (Smooth) and 16 (Blocks), 989 tests.

## Limits agreed with Rex
- Cars and passers-by move only round where you look.
- Making one whole street costs roughly 14-24 s of computing (an estimate from 49 cells): spread it over workers, the cells round Aren first.

## Open
- Rex to check in a normal browser window: smoothness while the land comes in, and in both art styles. Not checked on a phone or over an hour of play.
- Going from one street to the next is a still picture for 1.6-2 s (longer on a busy machine), no longer a freeze.
- A known traffic jam at the interchange of Ormaror Ward (TASKS.md).
- People more than a cell away from the one in sight walk straight through walls, unseen, until someone comes near; they are not drawn in 3D.
- The map is 240 pixels wide on the page. A way to enlarge it was not asked for; offer it.

The branch `feat/g-code-big-streets` is ready to merge into `feat/g-code` (a fast-forward) once Rex has looked at it.
