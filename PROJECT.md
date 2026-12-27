---
type: project
status: active   # planning | active | paused | done
created: 2026-10-25
tags: [project, project/g_code]
---

# g_code — G_Code

**One-liner:** a just-for-fun browser simulator where you zoom through 6 nested, procedurally generated layers (Street → Multiverse) and characters on a power-tier scale fight, ally and generate a story log. For Rex only; no deadline.

## Stack
- Frontend: Vite 8.3.5 + plain JS modules + `<canvas>` 2D pixel art + Three.js 0.186.1 3D views (`V`).
- Design: Draftline (tokens, Archivo + IBM Plex Mono, 8 palettes × Auto/Light/Dark), copied from arsenic_rf_project
- Tests: Vitest 5.0.5 (`npm test`) · Lint: ESLint 10 (`npm run lint`) · Format: Prettier 3 (`npm run format`)
- Backend: none
- Database: none. Saves in browser localStorage + Export/Import JSON (slice 4)
- Hosting/deploy: none — runs locally

## How to run
```powershell
cd C:\Users\Acer\dev\vibe-vault\01-Projects\g_code; npm install; npm run dev
```
- Build: `npm run build`, then `npm run preview`.
- Verified 2026-10-25 (slice 1): dev and built versions load with no console errors; starting map matches the prototype.
- Checks: `npm test` (73 passing), `npm run lint`, `npm run format:check` (2026-10-25).

## Links
- Code: `index.html` + `src/` (this folder); original prototype in `prototype/tier-realms.html`
- Code guide: `CLAUDE.md` (this folder)
- Repo: vault repo, branch `feat/g-code` (not pushed)
- Live URL: none
- Design/reference: tier codes follow the VS Battles wiki style; UI shows plain names (slice 2)

## Decisions
- [[0006-g-code-draftline-redesign-and-module-split]] — Draftline design system 1:1 from arsenic_rf_project; code split into game/ui/storage with ESLint + Prettier.
- [[0007-g-code-3d-views-over-the-2d-grid]] — 3D view mode (Three.js, lazy-loaded) drawn from the unchanged grid; pixel art as data; noise hash fix (save v5).
- [[0018-g-code-smooth-planet-style]] — planets smooth and cel-shaded, with Blocks as a switch.
- [[0021-g-code-realistic-buildings]] — one set of engineering rules for every building, with foundations.
- [[0022-g-code-life-on-natural-streets]] — camps, ruins, herds and birds where there is no civilization.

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
