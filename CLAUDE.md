# g_code — G_Code (story-sim prototype)

Project notes live next to this file: PROJECT.md, PRD.md, TASKS.md. Read PRD.md for where the project is heading.
(Folder was `genesis_code/` until 2026-10-25.)

## What it does
- **G_Code** (called "Tier Realms" until 2026-10-25) is a single-page, browser-based "story simulation" prototype.
- The world has 6 nested layers: Street → Planet → Star System → Galaxy → Universe → Multiverse.
  You zoom into any tile to enter the layer below, or zoom out to the layer above.
- Each layer view is procedurally generated from a seed (its zoom path), so the same path always gives the same map, names and factions.
- Each view has 3 factions and 6 NPCs. NPCs wander, fight rival factions, and the game writes a narrative log ("The Story So Far").
- The player controls **Aren the Wanderer** (City Block level) and can Talk, Provoke, Challenge, Empower, Possess and Release other characters.
- Power uses a 30-step tier scale, Microscopic (weakest) to High Multiverse. Codes (`11-C` … `2-A`, VS Battles style) stay in data; the UI shows names only.
- Purpose: a just-for-fun simulator. Planned: 3D views for Planet layer and up, and user-added characters (see PRD.md).

## Stack
- Vite `8.3.5` + Vitest `5.0.5` (dev dependencies only) + plain JavaScript ES modules + CSS. No framework.
- Rendering: HTML `<canvas>` 2D (640×416, a 40×26 grid of 16px tiles), `requestAnimationFrame` loop.
- No backend. Saves go to localStorage (+ Export/Import JSON). Planned (approved): Three.js for 3D views.

## Folder structure
```
g_code/
├─ index.html         # markup; loads src/main.js as a module
├─ src/
│  ├─ main.js         # game state, input, tick, draw, UI (imports world.js and style.css)
│  ├─ world.js        # pure functions + data: hashing, noise, map gen, names, mk(), tiers, duel()
│  ├─ world.test.js   # Vitest tests for world.js
│  ├─ save.js         # pure save format v1: snapshot() / restore() with full validation
│  ├─ save.test.js    # Vitest tests for save.js (round trip, v1 migration, bad files)
│  ├─ custom.js       # player-made characters: checkCustom(), decorate(), esc()
│  ├─ custom.test.js  # Vitest tests for custom.js
│  └─ style.css       # all CSS (tokens on :root)
├─ prototype/tier-realms.html  # original single-file version, kept as reference (do not edit)
├─ package.json       # scripts: dev, build, preview
├─ CLAUDE.md          # this file
├─ PROJECT.md         # summary, stack, links
├─ PRD.md             # scope and decisions
└─ TASKS.md           # backlog
```
- Not its own git repo. It sits untracked inside the vault repo (`vibe-vault`). `.gitignore` covers `node_modules/` and `dist/`.

## How to run
In PowerShell (first time: `npm install`):
```powershell
cd C:\Users\Acer\dev\vibe-vault\01-Projects\g_code; npm run dev
```
- Opens at http://localhost:5173 (Vite default). Claude's preview uses `g-code` in the vault's `.claude/launch.json` (port 5190).
- Opening `index.html` by double-click does **not** work (module script needs a server). The old prototype still opens that way.
- Controls: WASD / arrows or the on-screen pad to move · `Z` or double-click a tile to zoom in · `X` to zoom out ·
  click a character to select · buttons on the right for actions · Tempo slider 0–3 (0 = paused).

## Test / build
- **Tests:** `npm test` (Vitest, Node environment, no DOM). 55 tests. `world.test.js`: hashing, rng, noise, map gen,
  golden place names, `mk`, tier scale and layer bases, `duel` rules. `save.test.js`: round trip, custom characters, v1 saves, bad files. `custom.test.js`: form rules, `esc`.
  `main.js` has no tests (it touches the DOM on import).
- **Build:** `npm run build` → `dist/`. Check it with `npm run preview` (Claude: `g-code-preview`, port 5191).
- **Lint/format:** none configured. Code is hand-minified (dense one-liners).
- Manual check: the starting breadcrumb must read exactly
  `Drathu Multiverse ▸ Mardra Universe ▸ Exor Veil ▸ Exdrathu Expanse ▸ Veto Prime`. If it changes, map/name generation changed.
  Also: log gets new lines, Z/X change layers, no console errors.

## Code map (`world.js` = first 8 rows, `main.js` = the rest)
| Piece | What it does |
|---|---|
| `TIERS`, `tierLabel()`, `LAYERS`, `BASE` | `{code,name}` per tier, display text ("Town level"), layer names, base tier index per layer `[6,12,18,21,24,27]` |
| `W`, `H`, `T` | grid width 40, height 26, tile size 16px |
| `hs()` | FNV-1a string hash (seed source) |
| `rng()` | seeded PRNG (mulberry32-style) |
| `noise()` | 2D value noise with smoothstep |
| `P`, `NAMES` | tile palettes and tile labels |
| `gen(L, seed)` | builds the tile grid for layer `L` (0 = Street … 5 = Multiverse) |
| `mk(L, key)` | builds a view: grid + 3 factions + 6 NPCs + place name |
| `path`, `views`, `view()` | zoom path stack; views cached by path key (`keyP` in world.js) |
| `snapshot()` / `restore()` | save.js: state ↔ plain data (v2); `restore` throws `Save rejected: …` before changing anything |
| `checkCustom()`, `esc()` | custom.js: one rule set for the Add character form and save loading; `esc` for any text put in innerHTML |
| `openAdd`, `#add-form` submit | main.js: Add character dialog; places the character on the controlled character's tile |
| `boot`, `saveNow`, `load` | main.js: load save on start, autosave every 5 s + on `pagehide`, Export/Import/New world buttons |
| `enter`, `zin`, `zout` | change layer |
| `duel(ta, tb, roll)` | winner rule (in world.js): `d + roll*3 - 1.5 > 0`; gap of 3+ is `big` |
| `fight(a, b)` | calls `duel` with `Math.random()`, moves the loser, returns story text |
| `tick()` | every 450ms: NPC movement, fights, ambient flavour lines |
| `draw()` | canvas render each frame |
| `ui()` / `sheet()` | breadcrumb, side card, character dossier (refreshes every 700ms) |

## Conventions (as found)
- Very short names (`V`, `hv`, `ctrl`, `sel`, `fr`, `$`) and compressed one-line functions.
- CSS colour tokens on `:root` (`--bg`, `--fg`, `--pn`, `--bd`, `--ac`, `--mu`) with a dark-mode override and `data-theme` switch.
- Layer index `L` counts **down**: 5 = Multiverse at the top, 0 = Street at the bottom. `L = 5 - path.length`.
- Determinism: map, names, factions and NPC stats come from seeded `rng`/`hs`. Fights, movement and flavour text use `Math.random()` (not reproducible).
- Styles live in `src/style.css`. Only runtime values stay inline: stat bar width and faction colour in `sheet()`.
  New classes use BEM-ish names (`.bar__label`, `.card__rule`, `.btns--spaced`).
- `world.js` must stay pure (no DOM, no shared mutable state) so it can be unit-tested. Put new game rules there and test them. Game state (`V`, `path`, `ctrl`, `sel`, …)
  lives in `main.js` as module-level `let`s.

## Gotchas
- **Starts at the Planet layer, not the top.** `path` is pre-filled with 4 steps. Their hard-coded `n` labels (galaxy cluster, star, planet) don't match the real tiles
  (cosmic void, nebula, deep space). Never shown; `restore` recomputes `n` from the maps.
- **Zoom-in target is the hovered tile** (`hv`) if the mouse is over the canvas, otherwise the controlled character's tile.
  Pressing `Z` with the mouse resting somewhere else dives into that spot.
- **Entering any layer resets control to the hero** and puts the hero at the centre (20,13). A possessed NPC is dropped.
- **Saves (key `g_code.tier-realms.save`, kept from the old name so saves survive):** format v2 stores the path, hero x/y/tier/stats,
  per visited view each NPC's x/y/tier/stats/rel/move target (matched by list index), and a separate `custom` list per view
  (name, colour, faction + numbers). v1 saves still load. Not saved: possession, `hurt`, the log.
- **Changing world generation breaks old saves silently** (NPCs matched by index). Bump `SAVE_VERSION` when `mk`/`gen` output changes.
- A save that fails to load is copied to `…save.broken` and a new story starts. "New world" sets `saveOff` before reloading,
  otherwise the `pagehide` autosave would write the old world straight back.
- **Hero is shared across all views** (one object), so the hero's tier and stats carry between layers; NPCs do not.
- Faction `-1` (the hero and "Independent" custom characters) is a rival to everyone, including other `-1`s.
- Custom characters live in `V.npcs` after the 6 generated ones (flag `custom:1`). Max 6 per view.
- Hover/click finds only the **first** character on a tile; a new character stacks on the controller's tile until it wanders off.
- Game keys are ignored while the Add character dialog is open (else typing W/A/S/D/Z/X moves or zooms).
- NPCs with relation `<= -2` hunt the **currently controlled** character, not always the hero.
- `Empower` caps at the last tier (High Multiverse) and stats at 99. Relation is clamped to −3…+3.
- Street (L=0) is the deepest layer; zooming in there only logs a message.
- Each layer's NPCs start at its `BASE` tier + 0–2 (Planet: Town–Mountain, Multiverse: Low Multiverse–Multiverse).
  The hero stays City Block level everywhere, so the card says "Tiny at this scale" from the Planet layer up.
- Canvas name labels are drawn above the tile with no clamping: a selected character in row 0 or near the right edge gets its label cut off.
- `innerHTML` is used for the card, tooltip and breadcrumb. Every character text field goes through `esc()` there;
  any new text you add to those strings must too (the log and canvas use textContent/fillText and are safe).
- Canvas colours are hard-coded in `P`, so dark/light theme only affects the page chrome, not the map.
- Mobile: hover tooltip and double-click zoom need a mouse. The pad and Zoom buttons work on touch.
  UNVERIFIED: not tested on a real phone.

## Working rules for this folder
- Build in the slices listed in TASKS.md; ask before adding any dependency beyond Vite, Three.js and Vitest.
- Small edits only; do not un-minify or reformat whole files unasked.
- After a change, run the dev server, check the breadcrumb and the console, and stop the server when done.
