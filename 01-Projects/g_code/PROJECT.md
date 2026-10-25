---
type: project
status: active   # planning | active | paused | done
created: 2026-10-25
tags: [project, project/g_code]
---

# g_code — Tier Realms

**One-liner:** a just-for-fun browser simulator where you zoom through 6 nested, procedurally generated layers (Street → Multiverse) and characters on a power-tier scale fight, ally and generate a story log. For Rex only; no deadline.

## Stack
- Frontend: Vite 8.3.5 + plain JS modules + `<canvas>` 2D. Three.js for 3D later (approved).
- Tests: Vitest planned (slice 3)
- Backend: none
- Database: none. Approved: localStorage + Export/Import JSON
- Hosting/deploy: none — runs locally

## How to run
```powershell
cd C:\Users\Acer\dev\vibe-vault\01-Projects\g_code; npm install; npm run dev
```
- Build: `npm run build`, then `npm run preview`.
- Verified 2026-10-25 (slice 1): dev and built versions load with no console errors; starting map matches the prototype.
- No tests or linter yet.

## Links
- Code: `index.html` + `src/` (this folder); original prototype in `prototype/tier-realms.html`
- Code guide: `CLAUDE.md` (this folder)
- Repo: none (untracked folder inside the vault repo)
- Live URL: none
- Design/reference: tier scale `11-C` … `4-A` from the VS Battles wiki; to be renamed to plain names

## Decisions
- None recorded yet.

## Notes
- Code and notes merged into `g_code/` on 2026-10-25 (was `genesis_code/`).
- Folder name uses an underscore; the `/new-project` skill asks for kebab-case. Kept `g_code` as requested.
- What exists today:
  - 6 layers, each 40×26 tiles, seeded by its zoom path (same path = same map, names, factions).
  - 3 factions + 6 NPCs per view, with tier, 5 stats, trait, goal, home.
  - Player hero "Aren the Wanderer" (8-B). Actions: Talk, Provoke, Challenge, Empower +1 tier, Possess, Release.
  - Tempo slider, auto-fights between rivals, narrative log (last 40 lines).
- Known gaps (see `genesis_code/CLAUDE.md` → Gotchas): no save, no tests, inline styles break vault CSS rules,
  possession dropped on layer change, hover-only tooltip on mobile.
