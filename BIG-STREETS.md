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
4. **3D** - done 2026-12-28. The whole street, full detail near the camera, simpler shapes far away. Nothing reloads when Aren crosses a cell's edge.
5. **Speed, full tests, notes.**

## Limits agreed with Rex
- Cars and passers-by move only round where you look.
- Making one whole street costs roughly 14-24 s of computing (an estimate from 49 cells): spread it over workers, the cells round Aren first.

## Open after phase 4
- Going from one street to the next is still a build: a still picture for ~5 s, with a hitch of up to 1.6 s (planning the new street's land on the page).
- The ground people walk on is made ready 4 ms a frame, ~0.7 s of work a city block: whoever runs straight on for several blocks may outrun it (a hitch of ~40 ms, people there not out yet).
- Highway traffic is about half the work of a settled frame at an interchange (~5-10 ms); a known jam at Ormaror Ward (TASKS.md).
- Not checked: a normal browser window, a phone, memory after an hour of play.
- People more than a cell away from the one in sight walk straight through walls, unseen, until someone comes near; they are not drawn in 3D.
- The map is 240 pixels wide on the page. A way to enlarge it was not asked for; offer it.

## Kickoff prompt for phase 5
> Read 01-Projects/g_code/CLAUDE.md ("A street is 1.13 km²"), BIG-STREETS.md and ADR 0024. Do phase 5 on branch `feat/g-code-big-streets`: speed, full tests and notes. Ask me first how it ran in my own
> browser. Then measure where the time goes entering a street, going to the next street, and in a settled frame at an interchange (Ormaror Ward), in both art styles; list the biggest wins with what each
> costs, and get my OK before building. Check memory after walking through several streets. Run the tests split in parallel, with the preview closed. Finish with notes and whether the branch is ready to merge.
