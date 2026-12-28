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
2. **Life on it.** One view for the whole street instead of one per cell.
3. **2D map.** The whole street, zoom in to today's detail, follow Aren.
4. **3D.** The whole street; today's full detail near the camera, simpler shapes far away. No reload when Aren crosses a cell's edge.
5. **Speed, full tests, notes.**

## Limits agreed with Rex
- Cars and passers-by move only round where you look.
- Making one whole street costs roughly 14-24 s of computing (an estimate from 49 cells): spread it over workers, the cells round Aren first.

## Open after phase 1
- Crossing a cell's edge rebuilds the 3D view (a cut of a second or two). Phases 2 and 4 remove it.
- Every cell has 10 people of its own for now. Phase 2 replaces them with about 40 for the street; saves must keep the middle cell's 10.

## Kickoff prompt for phase 2
> Read 01-Projects/g_code/CLAUDE.md ("A street is 1.13 km²"), BIG-STREETS.md and ADR 0024. Do phase 2 on branch `feat/g-code-big-streets`: one view for the whole
> 440 × 286 street. Characters get street-wide places; walking, `findPath` (replace its linear open list, it is far too slow for 126,000 tiles), fights, flying, search,
> territory and saves work across cells. Keep the per-cell ground, solids and obstacles and make them only when someone comes near. About 40 people a street, the middle cell's 10 kept
> as they are in saves. Plan first and get my OK. Run the tests split in parallel, with the preview closed.
