---
type: prd
status: draft
created: 2026-10-25
project: "[[g_code]]"
---

# PRD — g_code (G_Code)

> Started from the prototype `tier-realms.html`. Answers from Rex on 2026-10-25.

## Problem
A just-for-fun simulator: watch stories write themselves across cosmic scales, where a character's power tier decides what they can do.

## Users
Rex, for fun and exploration. No outside users, no deadline.

## v1 scope (must have)
1. **Zoomable world (have):** 6 nested layers (Street, Planet, Star System, Galaxy, Universe, Multiverse), procedural and reproducible from the zoom path.
   Since 2026-12-27 the zoom is continuous: the wheel carries you through all six, like Google Earth (ADR [[0020-g-code-continuous-zoom]]).
2. **3D views for every layer (built 2026-10-26):** a 3D view mode (`V`) you can rotate and zoom. Street is a block city,
   Planet a spinning globe (smooth and cel-shaded since 2026-12-27, or blocks: Theme panel), Star System a sun with tilted orbits and far galaxies, Galaxy a round warped spiral with a
   halo, Universe a cosmic web, Multiverse bubble universes. Changed 2026-10-26 at Rex's request: Street is 3D too
   (it was "Street stays 2D"). The 2D map stays, now with Terraria-style 16×16 pixel art. See ADR [[0007-g-code-3d-views-over-the-2d-grid]].
   Space layers also carry decorations you can see but not enter (dead planets, comets, black holes, pulsars, quasars,
   folds, pocket dimensions, wormholes…), and every universe has its own 3D shape (amoeba, strip, warped box, ring, saddle).
   Streets sit in a biome with trees and land round the city; planets have trees, snow caps and clouds. Suns can't be entered.
   Since 2026-10-26: planets have an atmosphere type (8 kinds, colouring them in 2D and 3D) and a size; bigger ones carry
   block cities, and floating islands hang over them. A street follows its planet and the tile it sits on (an ocean tile is
   a sea street), and its building tiles hold varied structures (28 types). 3D characters are block figures that face
   where they walk. Streets are seamless windows onto one planet-wide layout, and the 3D street shows the real
   neighbouring streets round it out to the horizon. Since 2026-12-27 its buildings keep to realistic proportions and have foundations, and
   streets with no civilization have camps, ruins, herds and birds. Realms carry a civilization on the Kardashev scale (or none: natural),
   explained in the Realm tab and shown in the world (megacities and bases, orbital rings, Dyson spheres, star-gates…);
   above the street characters are map pins, since a person is too small to see at true scale.
3. **Add your own characters (new):** place a custom character in a chosen area, planet, universe or any other layer, with name, tier, stats, faction.
4. **Plain-language tiers (new):** show names like "Athlete" or "Superhuman" instead of codes like `10-A`.
5. **Characters, factions, story log, actions (have):** Talk, Provoke, Challenge, Empower, Possess, Release.
6. **Factions and power systems (built 2026-10-26):** every realm level has 3 random-named factions. Each trains a power
   system (Ki, Prana, Aura, Mana, Psionics, Cultivation, Divinity, Void) on the same tier scale; each system has a realm
   ceiling, the highest layer its users can perceive or explore. Factions can swear to a faction one layer up; characters
   can belong to no faction. The hero has no ceiling.

## Non-goals (not in v1)
- Accounts, backend, multiplayer, publishing online.
- Layers below Street.
- Physically accurate space simulation (looks, not physics).

## User stories
- As a player, I want to zoom from a multiverse down to a street so that I feel the scale of the world.
- As a player, I want to see every layer in 3D and rotate or zoom it so that the bigger layers feel real.
- As a player, I want to add my own character to a specific planet or universe so that I can drop them into the story.
- As a player, I want readable tier names so that I understand power without memorising codes.
- As a player, I want my world and characters to still be there when I reopen it.

## Success criteria
- Opens with no console errors. Zoom in/out works on all 6 layers.
- The same zoom path always rebuilds the same map.
- Every layer renders in 3D and stays smooth. Measured 2026-10-26 on Rex's laptop (production build): about 144 fps on every layer, p95 frame 7.1 ms.
- A custom character survives a page reload.

## Decisions (approved by Rex 2026-10-25)
- **Stack:** Vite + plain JavaScript modules + Three.js. Not React. Why: the app is mostly a canvas/3D scene;
  React adds little there and makes the render loop harder. Vite gives modules, a dev server and a build; Three.js is the
  well-known 3D library. Trade-off: no longer a single file you double-click; you run `npm run dev`.
  Rejected: staying single-file (3D + character editor would make one huge file).
- **Saving:** localStorage plus "Export / Import JSON" buttons. Why: the world is rebuilt from seeds, so we only save what
  changed (custom characters, relations, tiers, hero). That is small. A backend is overkill for a solo hobby project.
  Trade-off: clearing browser data wipes the save, hence the export button.
- **Tier names:** a new scale with plain names (list below). Codes kept internally for ordering.
- **Design:** Draftline, copied 1:1 from arsenic_rf_project (tokens, fonts, theme panel, layout kit). See ADR [[0006-g-code-draftline-redesign-and-module-split]].

## Tier scale (built in slice 2)
> Replaced on 2026-12-31: tiers, power systems and the universe stack now follow the webnovel *Infinite Mana In The Apocalypse* (see LORE.md). The table below is the old scale, kept for old saves (v49 and older).

30 steps. Codes follow VS Battles style; names are ours (some recalled from the wiki, UNVERIFIED; that no longer matters since these are our labels).

| Group | Steps |
|---|---|
| Microscopic | Microscopic · Insect · Small Animal (my own names for 11-C/B/A) |
| Human | Below Average Human · Human · Athlete |
| Superhuman | Street · Wall · Small Building |
| Urban | Building · City Block · Multi-City Block |
| Nuclear | Town · City · Mountain |
| Tectonic | Island · Country · Continent |
| Substellar | Moon · Planet · Large Planet |
| Stellar | Star · Solar System · Multi-Solar System |
| Galactic | Galaxy · Multi-Galaxy · Universe |
| Multiversal | Low Multiverse · Multiverse · High Multiverse |

Layer base tiers: Street = Street, Planet = Town, Star System = Moon, Galaxy = Star, Universe = Galaxy, Multiverse = Low Multiverse.


## Open questions
- Custom characters: answered 2026-10-25 — form with name, tier, stats, faction and a colour picker (built in slice 5).
