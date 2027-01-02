# g_code — G_Code (story-sim prototype)

Project notes live next to this file: PROJECT.md, PRD.md, TASKS.md (PRD = direction). Folder was `genesis_code/` until 2026-10-25.

## What it does
- **G_Code** (called "Tier Realms" until 2026-10-25) is a single-page, browser-based "story simulation" prototype.
- The world has 6 nested layers: Street → Planet → Star System → Galaxy → Universe → Multiverse.
  You zoom into any tile to enter the layer below, or zoom out to the layer above.
- Each layer view is procedurally generated from a seed (its zoom path), so the same path always gives the same map, names and factions.
- Each view has 3 factions and 6 NPCs (40 on streets). NPCs wander, fight rival factions, and the game writes a narrative log ("The Story So Far").
- **The setting is the webnovel *Infinite Mana In The Apocalypse*** (since 2026-12-31, up to chapter 6189): its tier ladder, power systems, universe stack, races, smaller ladders and civilization names all live in one data file, `src/game/lore/infiniteMana.js` (how to update it: LORE.md). The default world is called **Osmontian**.
- Factions have random names and train one of the novel's **power systems** (The System, Cultivation, Bloodlines, Mana, Laws and Daos, Origin, Edicts, Extremity, Systems of Existence…) on the same tier scale.
  Each system has a **ceiling**: the highest layer its users perceive/explore. A faction may swear to a faction one layer up; about 1 in 6 NPCs has no faction.
- **Aren the Wanderer** (City Block level) lives his own life. The player watches, or possesses anyone (Aren too) and can Talk, Provoke, Challenge, Empower, Possess and Release other characters.
- Power uses the novel's 72-step ladder in 6 stages, Unawakened and F-Rank (weakest) to Essara and Megaversal. Ids (`f`, `epic`, `black-hole`…) stay in data and saves; the UI shows names. (Until 2026-12-31: a 30-step VS Battles style scale, `11-C` … `2-A`.)
- Purpose: a just-for-fun simulator. Every layer has a 3D view with its 2D pixel-art map as a minimap; see PRD.md for direction.

## Stack
- Vite `8.3.5` + plain JavaScript ES modules + CSS. No framework.
- Dev tools (dev dependencies only): Vitest `5.0.5`, ESLint `10.13` (`@eslint/js`, `globals`), Prettier `3.9.10`.
- Rendering: HTML `<canvas>` 2D (640×416, a 40×26 grid of 16px pixel-art tiles; sprites 16×24 stand into the tile above), `requestAnimationFrame` loop.
- No backend. Saves go to localStorage (+ Export/Import JSON). 3D: Three.js `0.186.1` (the only runtime dependency), loaded right after the page starts.

## Folder structure
```
g_code/
├─ index.html              # markup; loads src/main.js as a module
├─ public/                 # served as is: favicon.svg (realms nested round a lit world, in the Draftline ink, paper and blue), favicon-32.png and apple-touch-icon.png drawn from it
├─ src/
│  ├─ main.js              # entry point only: binds the UI, boots, starts the loops
│  ├─ game/                # rules and data. No DOM; everything here is unit-tested
│  │  ├─ world.js          # hashing, noise, map gen, names, mk(), tiers, duel(); space.js = 3D layout (street columns, biomes, plants, landscape, planet globe, discs, orbits, galaxy/universe shapes, bubbles, sky); pixelPatterns.js = tile (64×64) / sprite (16×24) pixel art as data
│  │  ├─ state.js          # the one shared `state` object + hero + lookups (currentView, characterAt, fullName…)
│  │  ├─ factions.js       # power systems + ceilings, factionsFor(), linkParents(), joinFactions()
│  │  ├─ territory.js      # which faction holds each tile: seats, reach, wobbly borders; territoryOf() caches per map; softBorders.js = tiles as areas with smooth borders
│  │  ├─ planetTypes.js    # planet atmospheres (8 types: colours, air, clouds, labels, flooding), sizes, city tiles
│  │  ├─ planetKinds.js    # which type a planet is and which tiles flood (split out so world.js can use it)
│  │  ├─ globeTerrain.js   # smooth planet ground: heightAt, painter (colours), globeGrid (mesh corners), globeTile (point → tile)
│  │  ├─ dayNight.js       # time of day → light, air colour, share of lit windows, clock text
│  │  ├─ tide.js           # the tide by the street's clock: height, wet sand line, name; which tiles feel it
│  │  ├─ waves.js          # the sea's waves: swells, breakers, run-up, how far land is; three/waves.js = the same sums as shader code
│  │  ├─ shoreline.js      # the sea's edge for the 2D map: shores, bared sand, glints
│  │  ├─ streetLook.js     # a street's look from its planet type + planet tile: biome, colours, sea/shore, boats
│  │  ├─ structures.js     # building lots → rectangles → 39 structure types (45 from Type II) as cubes; park fountains/lamps/benches
│  │  ├─ wilds.js          # camps on natural streets, written into the ground's tiles (`cell.camp`)
│  │  ├─ ruins.js          # ruins on natural streets as cubes; treeRoom.js = keeps trees out of everything built (`noTree`)
│  │  ├─ wildlife.js       # herds on natural streets: graze, wander, run from people; animals.js = their bodies, paces and biomes; birds.js = flocks and soaring birds
│  │  ├─ designs.js        # designed street buildings (office towers, hotels, flats, malls, concert halls, casinos, museums, cinemas, convention halls, stacked flats, garden towers): genes per lot, built through structures.js's builder
│  │  ├─ megaSites.js      # where the great works really stand, planet-wide: towers and world trees in big blocks' middles (megaBlockOf, addMegas paves them, megaSolidBoxes makes their feet solid), sea arcologies, island cities and sky citadels (openSites); megaSitesAround / megaSitesSteps for a street
│  │  ├─ skyline.js        # the great works past the drawn streets to the horizon, by civilization: towers to 10 km (forms and SLENDER), a district of high-rises, the railway (tunnels, viaducts, arches; GRADE), island city, ships, planes, trains, world tree, sky citadel, sky ring; ui/three/skyline.js draws and moves them
│  │  ├─ engineering.js    # how tall a building may be for its width, how far parts may reach; foundations.js = strips, rafts and piles under them
│  │  ├─ civilization.js   # Kardashev level per realm (top-down, inherited) or null = natural; labels and descriptions
│  │  ├─ planetCiv.js      # what a planet's civilization built: bases, ports, orbiters, ring, hover cities, warships
│  │  ├─ spaceCiv.js       # Dyson swarm/sphere, stations, traffic (system); ringworld, caged stars, fleets (galaxy); gates, lattice
│  │  ├─ roads.js          # road design from lanes: centre dashes, zebra crossings, kerbs, lamps, traffic lights, piers
│  │  ├─ roadPlan.js       # which side roads are there between main roads; trails.js = winding trails of natural planets; winding.js = the curves of both trails and country roads
│  │  ├─ countryRoads.js   # winding country roads: a curve for each way of the plan out of town; countryLand.js = their tiles, and which an airport or port cuts; curvedLanes.js = their lanes; windingBoxes.js = their asphalt and lines
│  │  ├─ traffic.js        # vehicles, lanes, signal cycle, following, turns; crowd.js = passers-by on sidewalks and crossings
│  │  ├─ subway.js         # subway lines under main roads, stations + openings, planet-wide train timetable, tunnel boxes
│  │  ├─ elevated.js       # monorails (north-south) and suspended trains (east-west) on pylons over roads, Type I+
│  │  ├─ highways.js       # elevated highways, decks, gantries, interchange land; interchange.js = stack ramps; highwayLanes.js = lanes along the way; highwayDetours.js = ways round mountains; highwayBends.js = long bends in open country; highwayAccess.js = ramps to the ground roads along the way; highwayTraffic.js = cars
│  │  ├─ skyTraffic.js     # flying cars, Type II+: sky lanes over a city's roads (second tier from Type III), free flights everywhere else
│  │  ├─ compass.js        # heading (0 N = −z, 90 E = +x), 16 point names, heading-tape marks
│  │  ├─ earthControls.js  # Google Earth's controls as numbers: which drag does what, two fingers, keys, glides, zoom limits
│  │  ├─ fields.js         # crop fields (2×2…10×14) on rural park land of civilized streets; fieldBoxes = 3D crop per tile
│  │  ├─ mapCamera.js      # which part of a map the 2D view shows: zoom, follow, tile under the pointer
│  │  ├─ viewRange.js      # which cells of a street its 3D view draws, and which in full
│  │  ├─ mountains.js      # horizon mountains: the planet's real ranges round a street as real 3D terrain out to the horizon under exponential haze; landforms (shapeAt: alpine, hills, plateau, volcano), snow line by latitude
│  │  ├─ mountainRoutes.js # level foot roads round mountains, winding climbs to summits (planned per range), streetLift, roadHeightAt, mountainStreet
│  │  ├─ cableCar.js       # cable cars over summits no road reaches (civilized planets): lines, stations, towers, ropes, cabins' timetable, boxes; ui/three/cableCar.js draws them
│  │  ├─ islands.js        # floating island shapes over planets (islandVoxels, planetIslands); skyIslands.js = the wide street-sky islands: shape, ring placement, dressing, describeSkyIsland; islandLand.js = their roads and zones, islandWinding.js = their winding country roads, islandLots.js = lots and buildings, islandLife.js = cars, people, herds by timetable; skyLift.js = each island's aerial tramway down to the ground, skyFerry.js = airships where no rope fits; ui/three/skyLinks.js draws both
│  │  ├─ airports.js       # planet-wide airport sites (fence, runway, 5° approach corridor), airportLand, LAYOUT, airportBoxes (terminal, tower, paint, lights); airTraffic.js = planes' timetable, gate scheduler, plane models
│  │  ├─ ports.js          # planet-wide sea port sites (quay, yard, basin, port waters), portLand, portBoxes (cranes, containers, tanks); berths.js = ships' timetable, tugs.js = the tugs' planned day, portWork.js = cargo, trucks, arms, gangway; shipTraffic.js = all of it afloat + ship models
│  │  ├─ portRoutes.js     # port highways: the straight road of 8 or 10 lanes from each airport's and port's gate to the nearest highway's road (portRoute, bestPortRoute)
│  │  ├─ portStations.js   # the station at each port highway's end: island, forecourt, a loop lane for each lane with two kerb stops (stationLoops, stationCell, stationBoxes)
│  │  ├─ venues.js         # stadiums, arenas and race tracks in some blocks' open middles, town and country (venuesIn, addVenues, venueBoxesIn, designVenue); blocks.js = what parks and venues share (realFrame, blockKinds, biggestRect); keepOut.js = the airports' and ports' ground they keep off
│  │  ├─ busStops.js       # bus stops and stations on the kerbs of the main roads (busStopsIn, addBusStops, busStopBoxes); traffic.js atBusStop stands buses there
│  │  ├─ roadside.js       # gas stations, stores, car washes, EV charging (town), motels and truck stops (country) beside the main roads, a car park in front (sitesIn, addRoadside, siteBoxes)
│  │  ├─ venueLife.js      # life at all three as pure functions of the clock: matches, races, fans, bus riders, customers (venueLife, stopLife, siteLife); ui/three/venueLife.js draws it
│  │  ├─ roundabouts.js    # roundabouts at some crossings of two-lane side streets (isRoundaboutSpot, ringOf): corners.js marks their tiles `round`, roads.js draws the island (roundaboutBoxes), traffic.js drives round the ring (ringPath, ringPose, ringAlong)
│  │  ├─ urbanParks.js     # parks in the open middles of town blocks: walkways, plaza and big fountain, lake, wood, playground, gazebo, flower beds, benches and lamps (addParks, parkPathBoxes, streetParkPieces)
│  │  ├─ seas.js          # which of a planet's water is the sea and which a lake
│  │  ├─ motion.js         # steps that take time (from, at, ticks, motion); paths.js = Dijkstra routes round buildings/water
│  │  ├─ behaviour.js      # activities with phases: idle, walk (wade/swim/climb out, row), run+breath, fight, fly (takeoff/cruise/land)
│  │  ├─ poses.js          # pitch, drop, twist and limb angles for each activity/step (3D figures)
│  │  ├─ figure.js         # 3D character figure parts, colours, limb swing, idle facing; rowboats on water
│  │  ├─ realms.js         # realm records + multiverses: keys, seeds, add/edit/delete, buildView(); manyHere/manyIn/forgetLeft = the many realms of a tile
│  │  ├─ subRealms.js      # how many realms a tile holds from the Galaxy up (each realm thousands to quintillions, BigInt), which one a step is (`k`), moving among them, numbers in words
│  │  ├─ search.js         # search index over seen/made realms, factions, places, characters, the story; ranked results. searchParts.js = every other thing in a realm by kind, with counts
│  │  ├─ story.js          # story chronicle: beats, memory per character, arcs (rivalry/alliance/ascent/journey), tension
│  │  ├─ narrator.js       # beats → chapters + prose (trait voices, callbacks, pacing); book.js keeps the pages
│  │  ├─ sim.js            # fight() and tick(): NPC movement, fights, flavour lines
│  │  ├─ steps.js          # runSteps(): long work in small pieces
│  │  ├─ zoom.js           # crossing(from, to): does one place lie inside the other, and through which tile (for the 3D camera)
│  │  ├─ actions.js        # player actions (zoom, move, talk…, addCustom); each returns a story line
│  │  ├─ lore.js           # the setting: reads lore/infiniteMana.js (the ONE data file of the novel), checkLore(), TIERS, BASE_TIERS, POWER, STACK, RACES, LADDERS, CIVILIZATIONS, tierNow (saves)
│  │  ├─ beyondMap.js      # the 19 layers past the Multiverse (3D: ui/three/beyond.js + beyondDetail.js): maps (genBeyond), the home chain (homeSteps), other Cosmoses (cosmosId), names; beyond.js = the frame round a multiverse; settings.js = the novel's places and factions in generated realms
│  │  ├─ oddities.js       # hidden realms, anomalies, Dyson spheres, cylinder habitats and band worlds on the space maps
│  │  ├─ lineage.js        # a generated character's race, smaller-ladder steps (`marks`) and Infinite Mana, from its own seeded stream
│  │  ├─ beyond.js         # the stack past the top layer: each multiverse's frame (Reality … THE Mountain … Megaverses), stackName, novelLevel
│  │  ├─ save.js           # save format v56 (+ story): snapshot() / restore() with full validation (v1–v55 load)
│  │  ├─ avatar.js         # the player's own character: its look (build, height, skin, hair, outfit, colours), checkLook, randomLook, outfit and hair pieces as data
│  │  ├─ play.js           # playing as that character: walkStep (real speeds, breath, turning, bumps, jumps, landings, swimming), flyStep, moveOf, when a flight leaves or enters a realm, the FPP/TPP camera
│  │  ├─ body.js           # that character's lifelike body: proportions (bodyOf) and plantedHip (the feet on the ground)
│  │  ├─ moves.js          # its poses as joint angles: idle and idle moves, walk/run/sprint by stride, jump, landings, bump, swim, hover, fly, six emotes; blend
│  │  ├─ custom.js         # player-made characters: checkCustom(), decorate(), esc()
│  │  └─ *.test.js         # Vitest tests next to each module
│  ├─ ui/                  # DOM only: reads `state`, calls game/ functions
│  │  ├─ canvas.js         # 2D map: draw loop, zoom, people, tileFromEvent(); streetMap.js = a whole street (blocks close by, one picture far out), streetLayers.js = the layers of one block, smoothStreet.js + smoothCell.js = its land in the Smooth style, smoothSea.js = its sea, mapPaint.js = what the smooth maps share, territoryLayer.js, mapTheme.js; realmMap.js = the smooth maps past the street (planetMap.js, spaceMaps.js); view3d.js = starts 3D, 2D map → minimap, 3D mouse; three/ = scene, tileAt() via userData.pick, characters, env, blocks, bodies (decorations, no pick), a builder per layer; pixelArt.js = patterns → cached canvases
│  │  ├─ panels.js         # breadcrumb, side card, dossier, tooltip, hint (innerHTML + esc)
│  │  ├─ hud.js            # floating panels: side-panel tabs, folding, --hud-top/--hud-bottom (saved per browser); the whole HUD starts hidden (corner button, H, a tap shows it)
│  │  ├─ input.js          # mouse, keyboard, pad; act() = run action → log → render
│  │  ├─ controls.js       # action buttons, tempo, Export/Import/New world
│  │  ├─ addDialog.js      # Add character dialog
│  │  ├─ playKeys.js       # playing as your character: P, WASD, arrows/drag look, Space, C, Shift, F, V, E, Esc, the wheel; the play strip (three/play.js moves it, three/avatar.js draws it)
│  │  ├─ meDialog.js       # the character maker (K): fields, Random, Default, Save; mePreview.js = its picture from the figure data
│  │  ├─ realmPanel.js     # Realm panel: multiverse switcher, add/edit/delete realms, shared realm dialog
│  │  ├─ search.js         # Search panel in the top strip ("/" opens it); clicking a result calls goTo(). moving.js = live traffic by kind, for search
│  │  ├─ outerStreets.js   # the land of a street, made by streetWorker.js
│  │  ├─ log.js            # the book: chapters, paragraphs, small notes (textContent); story.js = report()
│  │  ├─ compass.js        # heading tape under the top bar on the street (game/compass.js); click = face north
│  │  │                    # three/airTraffic.js, three/shipTraffic.js: planes and ships in 3D (instanced parts, live clock); streetLayers.js drawAirAndSea = the same from above
│  │  ├─ artStyle.js       # Art style switch (Smooth / Blocks) for planets and streets in the Theme panel, saved as g_code-planet-style
│  │  │                    # three/: toon.js (flat light, outlines), smoothPlanet.js (land, sea), smoothNature.js (trees, clouds, islands), smoothBuilt.js (cities, orbit), smoothStreet.js (street ground), smoothGiants.js, smoothPark.js (crops, lamps, benches, fountains), shapes.js (their building blocks), detail.js (close-up detail worked out in the shaders: asphalt, paving, grass, walls, bark, leaves, crops, hair, clothes, car paint), smoothFar.js (far land, horizon, far trees), smoothIslands.js (sky islands), islandFlats.js (their roads and fields), islandLife.js (their traffic, people, herds), fineEdges.js (smoothed edges); blockSea.js = the block style's water; wideStreet.js = the whole street's scene, street.js = drawing one cell, folk.js = passers-by and animals by cell
│  │  ├─ daytime.js        # the street's clock (runs on real time, stops at tempo 0); three/windows.js = lit windows in the shader, three/tide.js = the sea's level in the shaders
│  │  ├─ sights.js         # sky island viewer requests (I / Shift+I / Esc / Islands button); scene.js flies the camera
│  │  ├─ lore.js           # the novel as a reference: World tab (tiers, systems, stack, races, ladders, key ideas) and the Realm tab's Beyond this multiverse
│  │  ├─ theme.js          # Theme panel: palette + Auto/Light/Dark, saved as g_code-palette / g_code-mode
│  │  └─ dom.js            # $(id)
│  ├─ storage/persist.js   # localStorage autosave, boot/load, export, import, new world
│  ├─ styles/              # Draftline design system (see Conventions)
│  │  ├─ tokens.css        # 1:1 copy of arsenic_rf_project report.css lines 1-31: 8 palettes × light/dark
│  │  ├─ draftline-kit.css # 1:1 copy: page base + grid paper, .k, .toggle/.btn, theme panel, frame/strip/sheet, box, bars, #tip, .sel
│  │  └─ theme-swatches.css# palette previews (arsenic's inline styles moved to CSS)
│  └─ style.css            # G_Code layout on the kit: strip extras, map sheet, side column, dossier, log, dialog (BEM)
├─ prototype/tier-realms.html  # original single-file version, kept as reference (do not edit)
├─ eslint.config.js, .prettierrc.json, .prettierignore
├─ package.json            # scripts: dev, build, preview, test, lint, format, format:check
└─ CLAUDE.md, PROJECT.md, PRD.md, TASKS.md
```
- Dependency direction: `main → ui/storage → game`. `game/` never imports from `ui/` or `storage/`.
- Tracked in the vault repo (`vibe-vault`), branch `feat/g-code`. `.gitignore` covers `node_modules/` and `dist/`.

## How to run
In PowerShell (first time: `npm install`):
```powershell
cd C:\Users\Acer\dev\vibe-vault\01-Projects\g_code; npm run dev
```
- Opens at http://localhost:5173 (Vite default). Claude's preview uses `g-code` in the vault's `.claude/launch.json` (port 5190).
- Opening `index.html` by double-click does **not** work (module script needs a server). The old prototype still opens that way.
- Controls: the HUD (top bar, story, side panel, minimap, control bar) starts hidden on every visit: the ☰ corner button (top left), `H`, or with a finger a tap on empty ground or the stars shows it; the button, `H`, `Esc` or another tap hides it. Clicking or tapping a character shows it on their dossier. A hint says so once per browser (`g_code-hud-hint`) · WASD / arrows or the on-screen pad to move · `Z` or double-click a tile to zoom in · `X` to zoom out · `[` / `]` the previous / next realm of the same tile (Realm panel: Others like it here) ·
  `P` play as your own character (3D: WASD walk, drag or arrows look, Space jump / up, C down, Shift run / fast, F or Space twice fly, V first / third person, E enter, wheel = camera distance, Esc or P stop) · `K` the character maker ·
  click a character to select · buttons on the right for actions · Tempo slider or keys `0`–`3` (0 = paused), `Esc` pauses and `Esc` again carries on at the last tempo (`game/tempo.js`; Esc first closes an open panel, dialog or the island viewer, then hides the HUD) · 3D view, every layer, as on Google Earth (since 2026-12-31, game/earthControls.js + ui/three/earthControls.js + ui/earthNav.js): drag pans (grabs the ground; on a planet turns the globe under the pointer), `Shift`/`Ctrl`/`⌘` + drag or the middle button tilts and turns, right-drag zooms (up = in), a drag let go while moving glides on; wheel zooms to the cursor and on into the next layer (or out of this one); fingers: drag, pinch, two turned round each other turn, two slid up or down tilt; double-click zooms in on the place and, at the nearest, enters the tile; right double-click zooms out and, at the furthest, leaves the realm; double-click a neighbouring street to walk across; keys `Shift`+arrows turn and tilt, `PageUp`/`PageDown` or `+`/`−` zoom (and at the limit go a layer in or out), `N` north, `R` north and straight down, `O` 2D/3D, `Space` stops the spin, `?` lists the controls in the story; buttons left of the minimap (HUD): compass needle (north), 2D/3D, +, −. Plain arrows / WASD still move the eye; after a drag the eye is the tile in the middle of the view (`lookFrom`) · the 2D minimap (bottom-right; top-right on phones) takes hover, click and double-click too · `F` or the Territory button shows/hides faction territory (2D only) · the compass under the top bar (street, 3D) shows where the camera faces; click it to face north · `U` or the Underground button shows the subway (street see-through in 3D, tunnels and trains on the 2D map) · `T` or the clock button skips to the next part of the day (streets only)

## Test / build
- **Tests:** `npm test` (Vitest, Node, no DOM; with the machine busy the long traffic tests hit their time limits). 1462 tests, nearly all in `src/game/*.test.js`: world gen + golden names, tiers, `duel`,
  `sim` (fight, tick), `actions` (zoom, talk, empower, possess, clicks, custom), save round trip + bad files, custom rules + `esc`.
  `ui/` and `storage/` have no unit tests (they need a DOM; only the shapes in three/smoothNature.js, smoothGiants.js and smoothPark.js have some); check them in the browser.
- **Build:** `npm run build` → `dist/`. Check it with `npm run preview` (Claude: `g-code-preview`, port 5191).
- **Lint/format:** `npm run lint` (ESLint, must be 0 problems) · `npm run format` / `npm run format:check` (Prettier).
- Manual check: the starting breadcrumb must read exactly
  `Osmontian ▸ Mardra Universe ▸ Exor Veil ▸ Exdrathu Expanse ▸ Veto Prime` (the top was "Drathu Multiverse" until 2026-12-31). If it changes, map/name generation changed.
  Also: log gets new lines, Z/X change layers, no console errors.

## Code map
| Piece | Where | What it does |
|---|---|---|
| `TIERS`, `tierLabel()`, `LAYERS`, `BASE` | world.js (from lore.js) | `{id,name,about,ch,shown,stage}` per tier, "Epic level", layer names, base tier per layer (setting's `layers[].base`) |
| `W`, `H`, `T` | world.js | grid width 40, height 26, tile size 16px |
| `hs()`, `rng()`, `noise()` | world.js | FNV-1a hash, seeded PRNG (mulberry32-style), 2D value noise |
| `gen(L, seed)`, `mk(L, key)`, `keyP()` | world.js | tile grid for layer `L`; a view (grid + 3 factions + 6 NPCs + name); seed key of a zoom path |
| `POWER_SYSTEMS`, `factionsFor`, `linkParents`, `joinFactions` | factions.js | the novel's systems with `from`/`ceiling` (ranks in the universe stack, `STACK`); joinFactions also rolls lineage; a realm's 3 factions (`n c m ps parent`); swear to the layer above (`buildView`); NPC membership + `ps` |
| `territory(view)`, `territoryOf`, `holderAt` | territory.js | `{owner, seats, share}`: owner per tile (-1 unclaimed), seat per faction, share of the map; cached on `view.g` |
| `planetType`, `tintPlanet`, `planetSize`, `planetCities` | planetTypes.js | type from the planet's realm key; tiles recoloured/relabelled (flooded on ocean worlds) in `buildView`; size scales the 3D globe; city tiles on bigger planets |
| `streetFrame`, `neighbourStreets`, `seaField` | world.js / realms.js / streetLook.js | where a street sits in its planet's layout; the streets round it (ring 1/2, with views); how far the sea reaches a planet-wide tile |
| `streetLook`, `dressStreet` | streetLook.js | look from (street key, planet type, planet tile kind), set as `view.look` in `buildView`; the map with sea/shore/park/canal changes |
| `streetStructures`, `parkFeatures` | structures.js | `{structures, tops}`: cubes `{x,y,z,s,mat,c}` per lot rectangle; `tops` = standing height per building tile |
| `powerOf(c)` | state.js | a character's system: own `ps`, else their faction's; null for the hero (Unbound) and unaligned custom characters |
| `duel(ta, tb, roll)` | world.js | winner rule `d + roll*3 - 1.5 > 0`; gap of 3+ is `big` |
| `state`, `hero`, `currentView()` | state.js | root (multiverse), multiverses, realms, path, views cache, view, controlled, selected, hover |
| `realmKey`, `seedKey`, `buildView` | realms.js | realm identity (`mv2:12,8/…`; original keeps bare keys), generation seed (`@gen` after re-add), view + edits |
| `addRealm`, `editRealm`, `deleteRealm`, `addMultiverse` | realms.js | player edits; `actions.js` wraps them for the UI (moves you out of an erased realm) |
| `fight()`, `tick(speed)` | sim.js | one fight; one world step (every 450 ms) returning story lines |
| `tell()`, `record()` | state.js / story.js | every event records a beat (ids + names + place) in `state.chronicle` |
| `zoomIn/Out`, `jumpTo`, `move`, `clickTile`, `talk`… | actions.js | player actions; return the line to log (`jumpTo` = path bar link) |
| `snapshot()` / `restore()` | save.js | state ↔ plain data (v3); `restore` throws `Save rejected: …` before changing anything |
| `checkCustom()`, `esc()` | custom.js | one rule set for the Add form and save loading; `esc` for text in innerHTML |
| `render()`, `dossier()` | ui/panels.js | strip Layer/Realm, path bar, side card (every 700 ms and after each action) |
| `boot`, `saveNow`, `importFile`… | storage/persist.js | load on start, autosave every 5 s + `pagehide`, Export/Import/New world |

## Conventions
- Readable names and small functions; Prettier formats (single quotes, 110 columns). Comments say why, not what.
- Save-format field names stay short (`t`, `st`, `f`, `rel`, `tx`) because they are in saved files; don't rename them.
- **Design system = Draftline** (why: ADR `02-Memory/decisions/0006-…`; source: `C:\Users\Acer\dev\ML Projects\arsenic_rf_project\assets\report.css`). Use only its tokens:
  `--paper --ink --muted --grid --accent --accent-ink --tile --ok --bad`, fonts `--display` (Archivo) / `--mono` (IBM Plex Mono).
  `tokens.css` and `draftline-kit.css` are verbatim copies, excluded from Prettier: re-copy from the source, don't edit.
- Theme: `data-palette` on `<html>` sets the hue, `data-theme` the mode. The pre-paint script in index.html must use the
  same storage keys as `THEME_KEYS` in ui/theme.js.
- Layer index `L` counts **down** (5 Multiverse … 0 Street; `L = 5 - path.length`). Determinism: map, names, factions and NPC stats come from seeded `rng`/`hs`. Fights, movement and flavour text use `Math.random()` (not reproducible).
- Styles: `src/style.css`, BEM names (`.dossier__name`, `.realm__card`, `.btn--primary`). Inline only for runtime values (bar width, swatch).
- New game rules go in `src/game/` with a test; `ui/` only displays and wires events. Shared state lives in `state` (state.js).

## Gotchas
- **Roundabouts (2027-01-02).** Only where corners.js makes a crossing big (all four corners BIG_R) and both roads are one lane each way; the
  ring fits in the open middle the curves leave (roundabouts.js ringOf). The rules still move vehicles along their lanes with the lights,
  as at any crossing; curveSpot draws them round the ring from zoneOf before the middle (onRing/ringSpot), ringAlong keeping them on their
  lanes' lines outside the ring so the crossings agree with the rules, and wayOf books that way. Two lanes each way would have a bus on the
  inner lane cut in front of the outer one's stop line and wait for ever: that is why wide roads have none.
- **Skyline and designed buildings (2027-01-02, Rex: endlessly random buildings, megastructures and future transport; no save change):**
  street lots also take 11 designed types (game/designs.js, merged into structures.js `T`), each built from genes picked off the lot's own
  stream (setbacks, cladding among FACADES, floor bands, fins, podium, one of the CROWNS), so no two come out alike; they build through the
  builder (`b.storeys`, `b.shaft`, `b.footing`, `b.front` is new) and structures.test.js checks them like every type. A lot is at most 5 wide,
  so on the street they top out near 35 storeys; anything taller stands in a block of its own (megaSites.js, below). game/skyline.js places, per street (seeded like the sky
  islands), things past the far land (`OUTSIDE`) and within 1500 blocks, on level land or open sea read from mountains.js `horizonGround`, clear of
  the sky islands (their sights) and of each other: a downtown of towers (`designTower`: height by level, TALLEST/SHORTEST in metres, the
  form from `formsFor`, the foot from `SLENDER`; too broad for any spot, it is built lower) among high-rise blocks; the railway (`railway`:
  of 30 chords the one with most relief; `levelLine`: the ground smoothed over 3 km, held to GRADE, over the sea 12 blocks clear; tunnels
  where ground stands 10 over the rails, portals at their ends; piers every 60 m, 120 m where taller than 40 blocks; an arch under a valley
  deeper than 60); the sea's island city, ship loop (`seaLoop`: every point and its beam over the sea) and sea train (`seaRun`); in the sky
  the giant airliner (banked for its turn: tan = v²/gr), flying trains, citadel and the orbital ring (a torus far below tilted 0.2 from
  upright, so its arc crosses the sky). Shapes are data (box, cyl, ball, torus, beam, nose, hull); ui/three/skyline.js merges them per part
  and colour (a few dozen meshes, 10k-150k triangles), in steps. Their fog is a third of the land's haze (else lost in it) and their glass,
  white and dark parts light floor by floor after dark (windowLight). Movers run on the street's clock (`moverAt`: loops go round, lines end
  to end with a pause out of sight, the sea train to and fro). The camera's far plane grows to the skyline's furthest point.
  **Real, not paintings (Rex, same day: "actually real in the urban cities or even rural"):** the towers, world trees, island cities,
  sea arcologies and citadels moved out of the per-street skyline into game/megaSites.js, in fixed places planet-wide. Towers and trees
  take the middle of a road block of 32 or 64 tiles (as venues do; numbered like them, so every cell sees the same): MARGIN 6 tiles from
  its roads, a square room, every 2 tiles of it dry, level and open (or, in a town, lots: `addMegas` turns those tiles to paving, so the
  tower takes their place); not a venue's block, and parks skip it (urbanParks.js). 1 in 6 town blocks get a tower (mostly skyscrapers,
  now and then an observation tower), 1 in 60 country blocks an observation tower, 1 in 160 a world tree. The block's room is the foot's
  limit, so a 64 block holds up to about 1.1 km; the kilometres-high arcology cones and hive towers stand on the open sea instead
  (`openSites`, one to a 520-tile square, with a clear sea circle as wide as their foot), as the real proposals did. A street sees the
  block sites within its window of the planet's land (`KNOWN`: past it they are not known the same from every street) and the sea and
  sky sites out to MEGA_REACH. ui/three/skyline.js draws them all with the same shapes near and far; solids.js takes their feet from
  `megaSolidBoxes` (boxes for box shapes, squares for square prisms, an octagon of two squares for round ones, boxes along legs and
  roots, up to 40 blocks high); the sky islands keep over them (`megaTopNear`, skyIslands.js `above`). The skyline proper keeps the railway,
  ships, planes, flying and sea trains and the sky ring (its railway and ships keep clear of the megas). Not yet: in search. Space: civOrbiters adds one `habitat` wheel from
  Type I (civSky.js), systemCiv a `habitat` ring round the sun from Type II (spaceCiv.js); both append their rolls, so older placements stay.
- **Close-up detail in the smooth style (2027-01-02, Rex: "enhance everything", anime-like yet realistic; no save change):** ui/three/detail.js
  adds shader code after the colour is read (`withDetail`; a shape's own onBeforeCompile runs first), from where each point is in the world
  (`vDWorld`), in its own shape (`vDLocal`), how far its face looks up (`vDUp`) and an instance's box size and place. No new shapes, textures
  or draws. Every fine pattern goes through `dSeen(at, size)`, which fades it out where a pixel covers more than it, so far streets keep their
  flat colours and nothing shimmers (the LOD). What has it: the ground (broad warm and dark patches, tufts and specks), asphalt (grain, patches,
  worn spots, thin cracks; `streetSurface`: road-grey `road`/`plaza`/`asphalt` boxes), sidewalks and plazas (60 cm slabs, `KERB_COLOUR`,
  `PLAZA_COLOUR`), walls with windows (smoothBuilt.js `detail`: glass darker at its foot with a streak, sills, brick courses, a dark foot,
  a pale cornice, a parapet and gravel on the roof; `shops`, boxes standing on their lot from two storeys up: big darker ground-floor windows
  under a striped awning in one of five colours), plain plaster and stone walls and roof tiles (`wallMaterial`), leaves (bright top, cooler
  underside, clusters), bark (streaks, dark foot), petals, crops (dark foot, bright tips, each a shade of its own), people (the shine ring on
  hair, strands, a collar, a seam with buttons, a belt, boot soles; the face texture: an iris in rings, two shines, lashes, a nose) and car
  paint (a gloss band). Light (env.js): the sun a little warm, the light from below a little blue, so shade reads cool.
  Tests (detail.test.js) check which kinds get which detail and that each has its own program; not checked in a real browser.
- **Playing as your own character (2027-01-01, Rex; saves v56, game/avatar.js, game/play.js, ui/three/play.js):** `state.me` = { look, cam } is saved (`me`); older saves get `newMe()`.
  `state.playing` is not. The maker (K, ui/meDialog.js) checks with `checkLook`, the same rules the save uses; the name is the only text, always textContent.
  - P (3D only) puts the figure in: on a street on the eye's tile, elsewhere where the camera looks. While playing scene.js skips its own camera
    (no earth drags or glides, no follow/lookAlong, no controls.update, controls disabled, `wheelLimits` null) and play.js sets the camera each frame;
    ui/playKeys.js hears P, WASD, the arrows, Space, C, Shift, F, V, E and Esc in the capture phase before earthNav and input.js (Z, X, H, T… still work).
    Possession is let go. The camera's near limit is 0.08 on a street while playing (0.5 otherwise).
  - Street: the ground is the smooth style's drawn ground where there is one (`people.walkAt`; without it the player sank into smooth hills,
    Rex's screenshot 2027-01-02), else the tile's standing height (`solids.standing` → `stand`, roofs included; water 0.9 blocks deep), plus
    the kerb; past the drawn cells `terrainAt` (wideStreet, mountains.js terrainHeightAt). Over a sky island, not below it: `sights[].surfaceAt`
    (skyIslands.js `islandGround`: the land as drawn, smooth between cells, and building roofs, so their sides are walls) and its tree trunks
    (`trunkAt`). An island is drawn in full (its trees as on the street, plantGroup, smooth style) while the camera is within 1.4 × its reach
    (`sights[].detail`, wideStreet update), with the simple far trees otherwise.
    A rise over `WALK.step` is a wall. The tile under the character becomes the eye (`lookFrom`), so cells load round it. Flying speed grows with the height;
    past `STREET_SKY` (900 blocks) over the ground it zooms out to the planet.
  - Globe: Space flies away from the planet and C toward it (`flyStep`'s `upward`); coming down within a quarter of the figure's height of the ground enters the tile under (`globeTile`); past `look.distance[1]` it zooms out. Space maps
    and past the Multiverse: always flying, out past `look.distance[1]` from `look.target`, E enters the nearest tile (`thingsOn`, or every tile on solid maps)
    within 1.4 × `look.distance[0]`. A refused way in or out (a sun, the Megaverses' top) turns the character back and waits 1.5 s.
  - Arriving (`play.arrived`, from scene.js `show`): a way in onto a street while flying starts 160 blocks up; a way out starts over the tile just left, looking at it;
    a way in to a space map starts between its camera and target. While playing the arrival flight is skipped.
  - ui/three/play.test.js drives play.js through a street, a globe and a space map with the game's actions, the story and the DOM stubbed out.
  - Lifelike body and moves (Rex, 2027-01-01, no save change): ui/three/avatar.js is its own rig (body.js proportions, capsules and balls on hip,
    spine, chest, neck, head, shoulder/elbow/wrist, hip/knee/ankle joints, a face) in both art styles, easing toward moves.js poses (EASE 12/s);
    `plantedHip` keeps the lower foot on the ground for every grounded pose. In first person the head is hidden, the body seen looking down.
    Rules (play.js WALK, metres as blocks): walk 1.5, run (Shift) 4.5, sprint (W twice) 7.5 m/s with 8 s of breath (back in 4); speed up 8 and
    stop 11 m/s²; little control in the air; jump 3.3 m/s (half a metre); falls land soft from 2.8 m/s, on one hand from 6.5 m/s. The body turns
    toward where it goes (10 rad/s); the camera follows where the player looks. Blocked (`streetBlock`, at the body's front): what solids.js
    says it touches there (ground.js `touches`: trunks, fountains, railings, benches, exactly, not whole tiles), private ground past its edge,
    characters (by name) and traffic or passers-by (`state.busy`) within 0.42 of their tile's middle; walls are a rise over `WALK.step`. (Until
    2027-01-02 whole blocked tiles and the walkers' routes (`way`) counted, so trees a step to the side were invisible walls.)
    Camera (2027-01-02): first person is never lifted (it was put on roofs beside walls); third person keeps clear of the ground, roofs and
    solids between the head and itself (`keepClear`: in at once, out at 3 heights a second); in first person an emote is watched from 2.3 heights
    in front; switching swings the camera over 0.35 s.
    Running (≥ 2.6 m/s) head first into one stops you short (`bump`, a note every 2.5 s). Water tiles (`stand().water`) are 0.9 blocks deep:
    swimming with the head out, climbing out onto the side. Emotes 1–6 (wave, dance, cheer, bow, sit, clap) on the ground; moving ends them.
    The maker shows the body in 3D (three/avatarPreview.js) once Three.js has loaded, the flat picture (mePreview.js) before.
  - Not checked in a real browser: the figure, its moves, the camera, the maker and the strip. Touch can look round (drag) but not walk yet.
- **Every tile holds many realms (2027-01-01, Rex; saves v55, game/subRealms.js):** from the Galaxy up a map's tile stands for a region. How many
  realms a whole realm holds is not fixed by its level (Rex): each realm, up to THE Megaverses, rolls its own size from its seed (`sizeOf`, log-uniform
  10^3 to 10^19: a few thousand to about ten quintillion), and `heldBy` shares it out over its tiles by kind (`WEIGHTS`: stars and clusters hold more than
  empty space, the medium past the Multiverse none), 1 at the least. Nothing is stored: a step's `k` (a whole number as text, BigInt-sized) says which one
  it is, none = the first, the realm the tile always held, so every key, save and map from before stays.
  Keys and seeds write it `x,y§k` (`stepKey`, world.js; before any '@gen'); `parseKey`, `beyondName` and the save's KEY read it. Only steps onto a map from
  the Galaxy up may carry it (`holdsMany`; a planet's or street's step never). Star systems' planets and planets' streets are still one realm a tile.
  - Moving among them (actions.js `browse` ±1, `browseRandom`, `browseTo` a number from 1; Realm panel "Others like it here", keys `[` and `]`): the last
    step's `k` changes; at a multiverse's top it is its tile in the Reality round it (`cosmosAt`, a Cosmos `c…` with `k` in its last step). The realm left
    behind is forgotten with everything inside it (`forgetLeft`: views, and a Cosmos record with nothing left), unless Aren or the player is there or it has
    characters the player made, so a billion visits never fill the memory or the save. Going back builds the same place again from its key.
  - Whoever compares steps must compare `k` too (`isHeroHere`, zoom.js `sameTile`, beyondMap `sameSteps`); whoever copies a step field by field must take `k`
    (`bareStep` in actions.js, `bare` in save.js, `withTileNames`). A realm record on a sibling (`k`) never repaints its tile (`decorate`).
  - Star systems (Rex: at most 100 stars and planets round one giant star): the four first orbits keep their planets (`gen`, same draws), `moreBodies` adds
    the rest from a stream of its own (`seed + ':bodies'`, 1 to `MAX_BODIES` 100, median ~19): each on its own tile with no body round it, off the belt;
    up to 3 are smaller stars (`COMPANION`, 'sun' tiles), which orbit in 3D like the planets (ui/three/system.js). No street or planet below changed.
  - Not checked in a real browser: the Realm panel's new card and the 3D/2D views of the new realms.
- **Google Earth controls (2026-12-31, Rex):** the orbit controls keep only the wheel, the limits and the spin (`mouseButtons`/`touches` null); every drag is earthControls.js. Pan grabs the point first pressed and keeps it under the pointer (flat: on the level plane through it, clamped to `boundsOf` in scene.js: the street's ground, or a map out to 0.7 × its furthest; a globe: on the sphere through the ground in the middle, turning the camera round the centre). Keys and buttons play out over ~0.1 s (`pending`). A globe has no tilt or north (always north up; O says so). After a drag, glide or key zoom `eyeFromView` sets `state.eye` and marks it followed, so `followEye`/`lookAlong` do not move the camera for it. No save change. Not checked in a real browser or on a phone.
- **Venues, bus stops, roadside stops and open port gates (2026-12-31, Rex; saves v53):** real land of civilized planets only.
  - Stadiums, arenas, race tracks (venues.js): a block of the plain grid whose open rectangle (`blockKinds` 'grass', `KEEP_OFF` 2) fits one (`VENUE_SIZES`) gets one on a roll of its number (`ONE_IN` town 5, country 4), not within `FROM_STACK` of a highway crossing out of town, on dry level land (`isDryLand`, `landAt` 0) and off airports, ports and their roads (keepOut.js, which ports.js fills). urbanParks.js gives such a block no park. `addVenues` (after addParks) paves its tiles (`cell.venue`, private) only where all of them in that cell are plain; boxes (`venueBoxesIn`, in streetRoads and the far cells) are drawn by the cell their middle is in, only on its own venue tiles. `designVenue` is axis-aligned so the sky islands use it too (park cells, `VENUE_ONE_IN` 4, `dressed.venues`). Sky lifts' bottom stations keep off venues and roadside stops.
  - Bus stops (busStops.js): one per kerb of every main road each `BUS_EVERY` 90 tiles where a bay fits `CLEAR` 16 from any crossing road; 1 in 4 a station (8 tiles, canopy, hall, kiosk). The lot tiles behind are paved (`cell.busStop`). traffic.js `lane.busStops` / `atBusStop`: a bus stands 6-14 s (station 12-26), `v.atStop` meanwhile; nobody else stops. A stop over a low deck or a ramp's way is not paved or drawn, but buses still stop.
  - Roadside (roadside.js): a try each `SITE_EVERY` 200 tiles of a main road's kerb; kind by town or country (`IN_TOWN`, `OUT_OF_TOWN`, else the smaller ones), needing lots or open land on the planet's layout all the way back. The first `FRONT` 4 rows are a car park (`CAR_PARK`) with two ways in and out near its ends (other tiles `noGate`, parking.js), so traffic drives in, parks and leaves; the rest paved (`cell.site`). `CLEAR` 30 from any crossing road: nearer, cars pulling out where the highway's ramps come down left drivers on the ramps standing over 90 s (highwayAccess and wideHighways jam tests); so most sites are out of town, where side roads have gaps. Trucks at a truck stop are boxes.
  - Life (venueLife.js, ui/three/venueLife.js): pure functions of the street's clock, drawn for the cells whose folk are out: a 4-4-2 match after a wandering ball, eight race cars (`trackPoint`), fans to the gates, people waiting at stops and getting off and on a bus with `v.atStop`, customers between bays and doors, a car through the car wash. Fans in the stands are boxes. Not checked in a real browser.
    Everyone walking faces the way they go (Rex, 2026-12-31): players and the referee by where they were `LOOK` 0.25 s ago (`matchAt` gives the pitch at any time), watching the ball when they hardly move; keepers face the pitch;
    bus riders face where they walk, also while crossing the bay, and those waiting face the road (`toRoad` from `stopPoint`; before, on north-south roads they faced along it).
  - Port gates (portStations.js `entranceBoxes`, `entranceGap`): an arch over the station's whole width at its far end, two booths and guards; the airport's fence and the port's landward fence leave that width open, the airport's gate posts went.
  - No kerb on port paving (Rex, 2027-01-02, screenshot): a street's edge tile whose neighbour across the edge is no road and one of the two is port, airport or station ground (`cell.port`/`cell.airport`) notes that side in `cell.pavedBeyond` (roads.js `markPavedBeyond`, run in realms.js buildView after widenCorners); `kindOf` sees no road past it, so no sidewalk and street lamps along the grid road the port paved over. In `streetRoads` a road running into an `endsRoad` tile (a station's mouth, an airport car park) or into port ground gets no kerb across its end. No save change.
- **Parks, lamps and benches, buildings by roads (2026-12-31, Rex's screenshots, saves v50):** `isBuildable` (world.js) lets a building stand only within `ALONG_ROAD` 9 (country) or
  `TOWN_ALONG_ROAD` 12 (town) of a grid road that is there (`isByRoad`), or beside a winding road; the middles of big town blocks are open land. `urbanParks.js` designs a park for each block
  of the plain road grid in a town whose open rectangle (`biggestRect` of `streetLayout` 'grass' kept 1 tile off anything else; lone puddles stay as water) is at least `PARK_LEAST` 12:
  seeded by the block's planet-wide number and laid out in tiles from the block's corner, so every cell and street agrees. Styles: loop, eight, meander, radial. Ways in run on straight to a road
  where one is within `TO_ROAD` 16 over open land. `addParks` (streetGround, before addFields) writes `cell.park` (path, plaza, lake, grove, bed, play, deck, lawn) on plain open tiles only;
  walkways are level lawn (`tex` grass) with concrete strips drawn over them (`parkPathBoxes`, in streetRoads' boxes, so both maps and both styles have them); a lake is unlabelled water (a
  labelled one is the sea's). The fountain, playground and gazebo are structures (`streetParkPieces`, with the ruins in streetStructures) kept inside one cell; a piece needs all its tiles plain.
  Benches and lamps are `cell.parkThing` along the walkways (benches turned to face them, lamps across), round the plaza and by the lake; `parkFeatures` lists only those, the camps and
  `blockFountains` (none in a park's block). Plants: `PARK_ROLL` in streetPlants (a wood thick with trees, a lawn mostly open, a bed all flowers). Fields keep off park tiles.
- **Nothing grows into the sky links (2026-12-31):** `planSkyLinks` (skyIslands.js) plans the islands and each one's lift or ferry once a street (kept for two streets) for both styles;
  `skyFootprints` gives what they take of the ground as turned rectangles (`liftFootprints`, `ferryFootprints`, `isUnderFootprint`). On the island no crown reaches into the top station or the
  pad (`isNearLink` in dressSkyIsland). On the drawn streets wideStreet.js `keepOff` lays and draws again the cells under a bottom station once the islands are planned, without the plants
  (crown and giant reach) and park things there (`keptOff` in street.js layStreet / layFarStreet). Crops are not cleared.
- **The novel (2026-12-31, saves v52):** everything G_Code takes from *Infinite Mana In The Apocalypse* is in `src/game/lore/infiniteMana.js`, and only there; `lore.js` checks it on load (`checkLore`, throws with every problem) and lore.test.js runs the same check.
  - The six zoom layers play six levels of the novel's **universe stack** (Street = a street of a World, Planet = World, Star System = Realm, Galaxy, Universe, Multiverse = Cosmos). Levels between layers (Galactic and Universal Filaments) are lore only; the 19 past the Cosmos (Reality, the Dimensions, the Havens, the Omniverse … THE Mountain, the Megaverses) are layers you zoom out into (below).
- **Past the Multiverse (2026-12-31, game/beyondMap.js):** layers 6 (Reality) to 24 (THE Megaverses); `LAYERS`, `BASE` and `LAYER_RANK` have 25 entries, but 0–5 stay the played layers (`TOP_LAYER`). Zooming out of a multiverse's top goes to `state.root = '^' + stack`
  with the path down to it (`homeSteps(stack)`, 19 steps; `STEPS_TO_COSMOS`); the possessed are let go there. The Megaverses are the top: no further. In a Reality, another tile is another Cosmos: a multiverse with id `c…` (`cosmosId`), kept in `state.cosmoses` (saved).
  - Maps: Voronoi realms round centres set by each level's `look.motif` (infiniteMana.js), the medium between them `closed`, the middle tile always a realm (Z with nothing pointed at enters there), one `secret` realm (hidden, enterable) on 7 in 10, 1-2 anomalies (`closed`).
  - Detail per level (ui/three/beyondDetail.js, by level id, not motif): the novel's own sights and the real ideas each echoes (bubble universes and their collision rings, the Randall-Sundrum brane world, dark matter's lensing ring, true 4D hypercubes, Ginnungagap's fire and frost…). Decoration only: no clicks; each level builds in under 60 ms.
  - Drawing: ui/three/beyond.js (one builder for all 19, by motif: the sea, strata, Boundary rings, the Wheel, the threads, Ginnungagap's fire and frost, THE Mountain's 13 terraces…) and ui/beyondMap.js for the 2D map. A new level only needs its `look` in the data file; a new motif needs both drawings and `MOTIFS` in lore.js.
  - Aren never leaves his multiverse (`hero.at`), so search, the wanderer and saves keep him there. Realms past the Multiverse can be named and described, not added or erased.
- **Oddities in space (2026-12-31, game/oddities.js, saves v52):** on empty tiles only (deep space, nebulae, voids, membranes), more than 9.5 tiles from a map's middle, so no realm and no starting tile moves. Hidden realms (`secret`: a hidden world, star, cluster or universe) are entered as usual;
  anomalies (black holes, white holes, wormholes, magnetars, cosmic strings, time rifts, tears between universes…) are `closed`. Galaxies: Dyson spheres (enterable stars; inside, `view.from === 'dyson'` cages the sun). Star systems: cylinder habitats (`habitatOf`: station, colony or giant, some twinned, some with mirrors; closed)
  and band worlds: a ring of land round the sun as wide as an orbit or close in (`bandWorldOf`, its tiles `band world`, closed), and bands round some planets (`planetBandOf`). Our own takes on O'Neill cylinders and ringworlds, named in G_Code's words.
  Drawn by ui/three/oddities.js and ui/oddityMap.js; search finds them by tile name. Every map from Star System up changed (fingerprints in world.test.js).
  - Tiers, systems, races and ladders are referenced by **id**. A system's range (`from`/`ceiling`) and a race's (`from`/`upTo`) are stack ids; `systemsFor(L)` = systems whose range holds the layer's level. Ask `levelPhrase(rank)` for "the Wheel of Existence" / "THE Mountain".
  - Lineage (`race`, `marks`, `infinite`) is rolled in `joinFactions` from the `lr` stream, so names, places, stats and faction draws stay; it is never saved. Factions' names changed with the new systems (`fx` draws pick from a longer list).
  - Don't rename an id in the data file: saves keep ids. To take a tier out, add it to `renamed`; a saved id that is gone falls to the nearest saved tier below it that is still there.
  - Civilization levels stay 0-5 (what is built goes by the number); only their words come from the setting (`civLabel` = "Type II · Realm Power · stellar civilization").
- **Winding country roads (2026-12-29, phase 2 of ROAD-LANES.md, saves v43):** real land only, out of town, civilized planets. Which junctions are joined still comes from `roadPlan.js`; every way out of town, from one junction to the
  next, becomes one curve between the same two (`windAll`, `winder` in countryRoads.js), so nothing ends or is cut off. A way that finds no room for a curve goes; if the rest needs it, it stays as it was (short straight links, a few bends by towns).
  - At both ends the first `STUB` 14 tiles are the grid's own straight road, so junctions, lights, corners, crossings, turns and ramps know nothing new. A stretch of the plan is a `PART`: whole, or only its start or end. `isRoadOpen` = whole;
    ask `hasArm` (or `armsAt`) whether a road leaves a junction, `roadWidthAt` how wide it is at a place, `windingRoads` / `windingAt` for the curves themselves.
  - 2 lanes, or 4 where both ends are main roads or full crossings (`isWide`): whoever is on a lane that ends can turn off. No bend under 16 tiles (48 m): tighter, two buses that meet would touch.
  - Seeded and laid out in the square's own tiles, so streets agree. Sea and mountains go by the planet's own land cells (`isDryLand`, also past a window's edge), lakes by `isWet`. Never ask airports, ports or highways in world.js: they ask it for roads.
  - An airport or port cuts a road whole, junction to junction (`isCut`, countryLand.js). Where two streets plan an airport differently they differ here too (6 of 500 roads near a shared edge).
  - Tiles: `n` road, `winding`, `endsRoad`, `tex` park and the lawn's colour, as the asphalt is drawn over them in turned strips (windingBoxes.js) for 3D, far land and both maps. Looking for the street's asphalt colour, skip `winding` cells.
    No pavement there: passers-by turn round where the straight part ends.
  - Traffic: each lane of a curve is a lane of its own (`axis: 'curve'`, a line of points, no junctions). `lane.on` = where a lane goes on into the next; ask `goingOn`. `onNext` sees those past the joint, `runAhead`, `leadsOn`, `nextJunction` and `route`
    know of it; `isFed` = nobody comes in there from off the map. A heading is no longer always along an axis: take `halfSizes(dir, len, width)`.
  - A highway's end never comes down over a junction a winding road starts at (`isWindingOff`, highways.js), and such a road counts as leading somewhere.
  - `detour` (all streets): a driver whose turn stays full drives straight on where that is free, and where the road ends turns off from any lane. Without it a ring of full streets locked for good.
  - Before and after in numbers: ROAD-LANES.md. A first visit to a street takes ~0.2 s longer (the curves are fitted once per square, ~50 ms a street, more for the highways' plan, which asks for roads far round).
- **Highways of 4 to 12 lanes (2026-12-29, phase 3 of ROAD-LANES.md, saves v44):** real land only; small planets keep `citySpans` (4, and 6 in a city). `deckLanes` (highwayLanes.js) plans each highway: what the land wants
  (`lanesWanted`, world.js: as a main road there, 2-6 a way), plain where `isPlainDeck` says so (near its ends, near a crossing that may be an interchange). A cell's edge has a number of lanes; between two edges it changes by one at most, over
  `LANE_TAPER` 8 tiles in the cell's middle. So no taper crosses an edge, and all of it follows from places within a few cells: ask the land there, never the list of interchanges, which two streets may see differently.
  - `road.spans` (`spansIn`): one [a, b] per further lane, tapers included; one inside another is the next lane out (`laneOf`). Ask `deckHalfAt(spans, along)` for the deck's half width, never `MAIN_HALF`. `LANES` names the lanes from the middle out, `LANE` gives their places.
  - Each further lane leaves the one beside it by a `links` diverge and ends in a merge into it, as the third always did.
  - Access ramps leave from the outermost lane there (`rampPts`), where no taper lies along them, and run further out where the deck is wider than the road below. Interchanges, highway ends, bends and detours are on plain decks only.
  - Highways cross inside a city without an interchange, so both stay wide there. A deck of the next street that reaches over this one is in `hw.roads` with `isBeside`: it counts for the land, the solids and the map, but has no lanes, piers or lamps here.
  - Piers stay on the middle line, 1.5 m thick on an island (`ISLAND_PIER`).
  - Drivers (`changeLane`, highwayTraffic.js; three lanes a way or more): out to an exit they mean to take (`nextExit`, decided once, up to 100 tiles ahead over the seams), in from a lane that ends within `LANE_ENDS` 60, else to where there is more
    room. `aside` / `leaves` as on the ground, but by tiles driven, so it always ends in the same cell; `thoseOn` counts them in both lanes.
  - Fewer vehicles a lane on wide decks (`densityOn`): six full lanes cannot fit onto the two they come from and lead to, and queues at every lane's end were the result.
  - `byPath`: while a network steps, vehicles are sorted by path; whoever changes a vehicle's path outside `stepVehicle` must `join` it.
- **Main roads of 4 to 12 lanes (2026-12-29, phase 1 of ROAD-LANES.md, saves v42):** real land only; small planets keep 4, and 6 in a city. `mainWidth` (world.js): 4 lanes in the country, 6 in towns and suburbs, 8, 10 and 12 by how
  many cells deep in a city (`BY_DEPTH`), one step a junction, never wider than the place wants. Side streets are as before.
  - Widths in tiles: 4, 6, 8, 10, 12, 14. From 8 up the two middle tiles are an island (`medianOf`, `isMedian` on roads, kinds and cells): 6 (no island) and 8 both have six lanes. Nobody drives there; people wait there.
  - A road changes width only where a road crosses on both sides (`isFullCrossing`), so whoever is on a lane that ends can turn off. Within `STACK_ROOM` of two highways crossing out of town it is plain: interchange ramps only know that.
  - Where the arms differ each half of the junction is as wide as its own arm (`roadWidthAt`), so kerbs and corners fit. Drivers see one box, the widest (`wholeBox`, traffic.js). The crossing runs straight over from the outer
    corner (`corner.lag`, `big` below 0 next to the box); people change to the pavement's other line half-way (`lineThere`, `changeLine`).
  - Turns: kerb lane into kerb lane, middle into middle (`turnRank`); into the next lane where theirs is full (`nextLane`) or a ramp comes down soon (`isJoinedSoon`). Ask `turnFor`: it looks at every lane that leads on.
  - `changeLane`: with three lanes a way or more, between junctions, only with a gap in both lanes. The rules move it at once; `v.aside` is how far off it is still drawn, and until that is 0 it
    also counts in the lane it `leaves`, for those there and for itself.
  - People need `secondsOver` (at `HURRY` 0.6 tiles/s) of red to set off, to the far kerb or the island. A turning vehicle's box has `parts`, its real outline: people and a bus waited for each other's square for good.
  - Two long left-turners: only one side is held for (`lettingIn`, the longest waiting first), and nobody holds the others while their own way is full. Car parks are pavement to drivers (`isOnRoad`).
  - Railways: pylons stand in the middle of wider roads (`inMiddle`), stations have a footbridge to the kerb (`wing.out`), subway platforms reach the pavements (`s.out`). Ramps prefer crossings where the road keeps its width (`isEven`).
  - Jams on 24 real places over 4 minutes: vehicles standing over a minute 455 before, 120 after; mean speed 1.01 → 1.06 tiles/s. One run says little: a small change flips single places. Compare totals, and ramps over several seeds.
  - Known limit: a junction cut by a cell's edge has no crossing for people (as before; more often now that roads are wide).
- **Roads with gaps and bends (2026-12-28, phase 3 of SMOOTH-MAPS-ROADS.md, ADR 0026, saves v36):** real land only (`isWindow`); a small planet keeps the full grid, so tests on `small: true` don't see any of this.
  - `roadPlan.js` plans each square between main roads (8 × 8 blocks): a few long ways through it (straight, S, U) stay, the rest is taken out way by way, most of it in the country, about 15% in
    towns. Out of town what stays winds since v43 (above). Nothing ends in a field or is cut off (tests). Ask `roadWidthAt(index, axis, u, base)`: 0 = a gap. `roadAt` / `roadKind` with a planet know about gaps; WITHOUT one they give the plain grid. Main roads
    and the side roads under suspended trains are always open.
  - `isBendAt`: a road only turns there. No lights (`junctionOffset` null, always green), no crossings, kerbs round one middle; every lane keeps its own radius (`bendRadius`, `plan.radius`). A plan copied field by
    field must take `radius` along. A corner the SEA makes of a crossing is no bend: it keeps its lights and the tighter kerb (`OUTER_R`).
  - `trimRoadStubs` looks on round bends (`deadPastBend`). Sky lanes run only over roads without a gap (`runsThrough`). `lettingIn`: drivers on a busy road stop for someone who has waited 1.5 cycles at the side.
  - Outside towns buildings stand only along roads (`isBuildable`); the rest is open land and fields.
  - Built-up land (`townMap`, `isInTown`; 2026-12-29) is wider than the cities and towns that get wide roads and interchanges (`windowCities`): suburbs 3 cells round a city, 3 cells each way
    from a town's middle, and a town on 60% of map tiles. About 26% of the land on the test planet; it was 5.5%, and with the rule above the towns seemed to have emptied. The crowd is 1.5 times as big there.
- **Highways bend (2026-12-28, phase 4 of SMOOTH-MAPS-ROADS.md, highwayBends.js):** real land only, in open country. A highway is cut into slots (300 tiles north-south, 320 east-west), each with at most one
  bend: a wide S out by 18-38 tiles, a straight beside the old line, an S back. `planetCoastalNetwork` cuts the stem there (`bends`, terms with mode 'detour' and `isBend`) and joins the parts as it does round
  mountains, so decks, piers, cars and cleared land need nothing more. The ground main road below stays straight.
  - `isOpen` picks the place and must say the same from every street (land, sea, towns, highway lines); `isFree` (ramps, airports, ports, other decks) may differ and only says no. Mixing them made streets disagree
    on up to 14% of the bends near their shared edge; now 1 in 143. A curve must stay shorter than the 200 x 130 tiles traffic runs on, or it has no cars.
- **Ways on and off the highways (2026-12-29, highwayAccess.js, plan in HIGHWAY-ACCESS.md):** real land only, in towns and in the country. At most one access from one main road to the next (about one per
  1-1.3 km of highway), round a crossing with a side road where there is one: each way has a ramp down before it and one up after it, one lane, 20°. `accessRamps` is the shape, `accessesOn` picks the place;
  `net.accesses` → `accessRampsIn` puts them in a street's tiles for the land, the lanes and the drawing (`part: 'access'`; each ramp is drawn by the cell its foot is on).
  - As with bends, `isGround` picks and must say the same from every street; `isFree` only says no. About 1 in 10 near a street's edge still differs, where the next street plans an interchange or a highway's end otherwise.
  - Down: as a helix's slip road ('merge'); after 8 s without a gap drivers on the ground hold back (`letDown` → `traffic.holds`). Up: `link.isAside`: the road goes on beside the ramp, so no `upAt`; about a third turn
    off (`turnsUp`; half since wide roads), and where the ramp is full they drive on. They join the deck's outermost lane. No subway stairs under a low ramp (`STAIR_ROOM`).
  - A highway along the edge between two cells is on both cells' lists. `shareOut` (linkHighways) lets only the cell its middle line is on run it: with both, a driver leaving waited for ever for a gap beside the queue
    behind them, on the other copy (166-186 s seen, also before there were accesses).
  - Rex's rule: always four ramps, two on each side, each on the right of the way it is for, leading the way its traffic drives, from that way's outer lane to the ground lane of the same way (a test checks all of it).
  - One way down and one up a side stays (Rex, 2026-12-29, after taking a way up for one facing back): arrows on each ramp (`pushArrow`, `rampArrows` on the 2D map), EXIT where one leaves the deck, SKYWAY ENTRANCE at the ground.
  - A cell must know of every ramp at a deck it draws, also one just past its edge (`BY_DECK`), or it closes the deck's wall over the ramp's mouth (6 of 72 ramps had that). 'a ramp joins up' tests it.
  - Where a ramp comes down onto the road (Rex, 2026-12-31, a screenshot: a step over the road, another grey, a cut across the lane): a slip road's asphalt on the ground is the city road's grey (`SLIP_GREY`),
    flush with the road (`FLUSH`, under its paint) wherever its middle line is over a road tile and `SLIP_TOP` over the land beside it, sloping between the two within a piece (`slipTop`); the first piece wholly on
    the road is drawn too (`besideSlip`, `cover`; clearUnderHighways skips it), so the ramp ends inside the road. 'a ramp meets the road below' tests it.
  - Nobody walks on a ramp's low end (Rex, 2026-12-29): tiles under less than `WALK_ROOM` carry `rampWay` (closed in obstacles.js and crowd.js); the pavement line runs round behind the ramp (`wayAround`, `line.around`), and
    drivers on ramps see people (`ground.people`). At interchanges' slip roads and highway ends passers-by turn back instead.
- **Big corners and stop lines (2026-12-29, Rex: long vehicles turned awkwardly, cars stood on crossings):** sizes in cornerShape.js, land in corners.js (`widenCorners`, real land only). A junction has 12 m curves (`BIG_R` 4) at all its
  corners or none (then each `WIDE_R` 2 that can, else `CORNER_R` 1); about 90% have them. Corner tiles are open ground with `cell.corner`; ponds' edges are filled in and car parks keep off. Ask `roadCorners(...).r` for a corner's size.
  - Corners meet their roads (Rex, 2026-12-31): `widenCorners` asks `stubTest` (roads.js, the same test `trimRoadStubs` makes, also of the next street's tiles) so
    a road taken back to its junction is no arm and its tiles are free; corner points come from each arm's sides just past the box (`across`/`down`), the box's own
    (`boxAcross`/`boxDown`) only where there is no arm and for the crossings. A bend between roads of two widths has an elliptic outer kerb (`rx`, `rz`).
  - Every corner where roads meet has the 12 m curve (Rex, 2026-12-30): an L with crossings (one corner, the other arms cut) is big too; only an arm shorter than
    `BIG_R` or land that is taken (a ramp's arm, a winding road's end, a car park) still drops a junction to `WIDE_R`. Sky islands: `BIG_R` at every corner, the lots make room.
    Highway ramps that turn off or onto a road or a highway (a coastal T's left turns `T_TURN`, its right and compact turns) turn on `RAMP_CURVE` (`BIG_R` + half a ramp) at the least.
  - L bends follow the 12 m curve too (Rex, 2026-12-29): `widenCorners` gives a bend's inner corner `BIG_R` where its land has the room (`corner.isBend`, no crossings, so no
    stripes), else it keeps `CORNER_R`; the bend's own tiles carry `bendR`, which the outer kerb and the middle line (roads.js) and every lane's radius (`bendRadius`,
    traffic.js) go round. Sky islands: `roundCorners` gives a bend `BIG_R` where the block has the room. Highway L elbows (a corner at the coast, an end that turns onto
    a cross-road) keep their middle line at `ELBOW_R` (= `BIG_R` + half the deck) at the least, so the deck's inner edge is never tighter than 12 m.
  - At a big junction the crossing lies `BIG_CROSS` 2 tiles back on each arm (road tiles carry `big`, their distance from the box), and stop lines (`stopLine(j)`), lights and piers with it. Held up past the line, a car rolls on off the crossing (`PAST_IT`).
  - People: `onRing` / `onFlat` (crowd.js) bend the pavement's lines round the curve and back to the crossing; `stretch` keeps their pace. A city road also has lines for its OTHER width, which run in the road: only lines that meet at a
    real corner count (`nextCorner`, `isInRoad`), or people walk through the middle of junctions.
  - Held up until late, a driver steers into the turn only where nobody stands (`someoneOnCurve`): it comes over sideways onto the curve, and did so onto someone beside it.
  - Turning through a junction (Rex, 2026-12-31: no stopping mid-box to decide, no sidestep, no clipping): every driver books its whole way before the line (`bookBox`, `wayOf`;
    others keep out of booked ways, `claimOf` in `nearBoxes`), then drives it in one go on one curve (`plan.go`, `isCommitted`, `roomRound`, `pathClear`). A turner that
    stops stays on its curve (`curveSpot`); side-by-side turns are concentric (`over`); long vehicles' tails are checked; whoever ends up in a turner's way backs off
    (`backsOff`) or drives on out of it. Ramp landers book too (`IN_BOX_WAIT`, `meetsBooked`, `inBookedWay`). Left turners in a steady stream are let through
    (`lettingIn`, sticky `plan.letting`). Outcomes are chaotic: a small change moves which test street jams, so run all the jam tests after any change here.
  - `curveSpot`: `kerb` and `sweep` (radius driven) on plan and `turned`; a plan copied field by field must take them along. Long vehicles keep both axles on the curve, slow down for it (`turnSpeed`), stay on it when they have to
    stop, and leave the line only when the whole turn is free; after 5 s of green those coming the other way let a left-turner go (`lettingIn`): without that, whole streets locked up. `turned.lag` = catching up along the curve.
  - Everyone stops 1 m before the zebra's stripes; setting off needs `SPARE` room past the junction. Only people out on the road hold up a turn (`isOnRoad`): counting those on the pavement jammed a street.
- **Port highways (2026-12-30, Rex: sea ports and airports get 8 to 10 lane highways, one way in and the other out, joined to the highways round them; portRoutes.js, saves v47):** real land only.
  - Each airport and sea port has one: a side road of the grid, straight from its gate inland to the first main road with an elevated highway over it (east-west: every main road; north-south: every 16th road),
    at most `LONGEST` 720 tiles. 12 tiles wide (10 lanes and the island) where it starts in built-up land (`isInTown`, a city), else 10 (8 lanes). Never a main road (their own widths and the decks over them), never under a suspended railway.
  - Airports: the entrance road is that road (`entranceOf`: nearest the car park's middle, its whole width in the car park's). Ports: from the middle of the yard's back, else along the coast from one of its ends (`routeOut`).
    A port or airport that no such road can reach is not built, nor one whose road would cross another's ground (`crossesRoute`). Five planets: airports 294 → 298, ports 75 → 58 (full 21 → 20; most of those lost are short and lake ports on narrow land).
  - The land under it is the planet's own cell (`landKindAt`, also past a window's edge), so every window that sees the port plans the same road.
  - world.js: `stretchWidth` gives its stretches the width (`portRoadAt`), `planOf` keeps them open and straight (`isKept` per stretch; winding roads go round them). Airports and ports plan on the roads as they are without port
    roads (`withPlainRoads`), and world.js keeps what it works out either way apart (`modeOf`): the roads widen for the ports, the ports must not see that. ports.js hands world.js the routes (`usePortRoutes`), so world.js still asks neither.
  - **Stations (2026-12-30, Rex: as in the real world, a station in each port that vehicles may only drive into, drop off or pick up, and turn round; portStations.js):** the road's first `STATION_DEPTH` 34
    tiles from the gate are the port's or airport's station (`port`/`airport` 'station' cells, paved; the forecourt `private`, the island public; the mouth row `endsRoad`). The two ways split round a 6-tile island
    (the hall, glass sides, a canopy over each kerb, a sign): each lane of the way in swings out over `SPLAY` 12 tiles to `LANE_GAP` 1.5 apart (a bus beside a car on the turn), runs along the kerb, turns round
    the island's far end on its own half circle and comes back to the way out's lane that mirrors its own (`stationLoops`). traffic.js lays them as curved lanes (`stationLanes`, curvedLanes.js; only where the
    whole loop is in the traffic's area) with two `stops`: drop off near the far end, pick up after the turn; `atKerb` stands a vehicle 4-10 s at each (`DWELL`). Nobody drives on into the port.
    A port road must be at least STATION_DEPTH + 12 long (`AFTER_STATION`): five planets, airports 298 → 245, ports 58 → 51 (full ones 20 → 19). Airports on small planets keep their old entrance road.
    One test street: 91 vehicles round the station in 4 minutes. Sky lifts already have a station at each end (skyLift.js), with no road traffic yet.
  - The highway: its access (highwayAccess.js) goes to the port road's crossing where it fits (`isPort` first); in 3 sample planets 13 of 67 got it there, 45 of 67 meet a deck at all (the rest meet the highway's road where it has
    no deck, mostly by the coast), the others have an access within 300 tiles along the main road. Type 0 planets have no highways: the road meets the main road.
  - Known limits: world.js does not know a planet's civilization, so on Type II+ (no airports) an airport's road is still wide; at a highway road whose arms differ in width the narrow half of the box has the island of the other road (as for main roads).
- **Highway ends come down on real roads (2026-12-29, Rex's photo of one on a stub by the sea):** 71 of 196 ends landed on a road that led nowhere, many on one paved just for them. `boulevardPlan` now takes a crossing only
  where the cross-road goes on (`leadsSomewhere`: roads that stop short taken away, as `trimRoadStubs` does), one end a crossing (`landings`). An end that finds none looks along the whole highway (`lookOn`), then the highway
  ends one stretch sooner, before its bend or detour; an interchange that leaves no room for a landing goes, and all is planned again (so ask `planetInterchanges`, never `pickInterchanges`, outside the planning). 1 of 149 still
  ends badly (Thuto Prime, street 29,18): why is not known.
- **Highway lamps and end dividers (2026-12-29):** `pushLamp` (highwayBoxes) puts posts every `LAMP_EVERY` 8 tiles on the divider, on curves, end ramps and access ramps, none under a deck close above. Kind 'lamp' in `LAMP_GLASS` is lit after
  dark in both styles (rails.js). An end ramp's `divider` is its middle line, from the highway's own divider down to the junction. Interchange ramps have no lamps of their own.
- **Trails wind (2026-12-28, trails.js):** natural land has no grid: curves between points, the same from every street, in the planet's own tiles. A trail is soft ground (`isSoft`); its edge is the curve of `trailAt`,
  not the tiles' corners. Cells carry `isWild` (no kerbs). Along the old grid one tile stays clear (`withoutRoads`, `noTree`): without it thick woods fall into pockets nobody gets
  out of. After a change here measure the largest joined piece of land (91% on the toxic test world, 75% with the old grid).
- **Lakes and ponds (2026-12-28, Rex: far too many):** `isWet` (world.js) puts broad lakes with bent shores and a few small ponds on about 1-2% of dry land (`LAKES`, `PONDS`; Rex, 2026-12-29); it was 16-17%, then 4-5%. The sea is separate.
  The hollows that used to be ponds are meadows (`noTree` from `gen`): without them the woods are nearly solid. Subway entrances need a road over their hall (`isUnderRoad`), or it stuck out of a pond.
- **Smooth 2D maps (2026-12-28, phases 1 and 2 of SMOOTH-MAPS-ROADS.md):** in the Smooth style; in Blocks every map is still tiles. Planet to Multiverse: `drawRealm` paints a picture per
  `view.g`, 8 ms a frame (a generator: `yield` in anything new and long), over a blurred sketch. It takes the 3D view's data and its seed (`realmKey`). Anything enterable is drawn on its own tile, at most 0.3 off its
  middle, so clicks go by tiles. The coast follows `softBorders`, bent between tile middles only. Planets stay on their tile; in 3D they move. People are dots there. Territory comes from `claims`, not the tiles.
  Streets: ui/smoothCell.js paints a cell in two pictures from what the 3D view draws (streetTerrain, structures, plants, road boxes): `ground`, and `over` (roofs, crowns, shadows) reaching `MARGIN` 2 tiles past
  its edges. All grounds are drawn before any `over`, or seams show. A cell needs its 8 neighbours for its shores and colours: painted without them it is painted again (`isWhole`). ui/smoothStreet.js runs the
  painting, 6 ms a frame, cells in sight first, and fills two pictures of the whole street. A new round building goes in `ROUND_KINDS`, a new plant kind in `CROWNS` (else a round crown).
  Settled cost 1-3 ms a frame (Blocks 1-1.5), up to 7 while filling in; time it without reading the canvas back, which makes it ~10 times slower. People close up are still pixel sprites.
- **Starts at the Planet layer, not the top.** `path` is pre-filled with 4 steps. Their hard-coded `n` labels (galaxy cluster, star, planet) don't match the real tiles
  (cosmic void, nebula, deep space). Never shown; `restore` recomputes `n` from the maps.
- **Zoom-in target is the hovered tile** (`state.hover`) if the mouse is over the canvas, otherwise the controlled character's tile.
  Pressing `Z` with the mouse resting somewhere else dives into that spot.
- **Realm panel** acts on `state.picked` (last clicked map tile, cleared on every layer change) or the controlled tile.
  Its buttons are static markup + textContent, refreshed through `onRender` hooks (no innerHTML, no circular import).
- **Story:** UI actions go through `report(line)` (ui/story.js): new beats are narrated, else the line shows as a note (refusals).
- **Path bar links** are rebuilt only when the path changes (render runs every 700 ms; replacing the buttons mid-click drops the click).
- **Aren goes his own way (2026-12-28, game/wanderer.js):** `state.controlled` is null while the player possesses nobody; then the view is about `state.eye` (WASD moves it).
  Ask `gaze()` for either, never `state.controlled.x`. `hero.at` = the realm he is in; `characters()` lists him only there (`isHeroHere`). Every 200-500 ticks he moves on (up, down, or to the next street;
  never another multiverse), also unwatched; that builds no realm. `hero.awake` false = he still needs a place to stand (`settleHero`). Possessed, he comes along through the layers; an NPC is dropped.
  Talk, Provoke and Challenge need someone possessed. Free, he has no marker, label or colour of his own: search finds him.
- **Hybrid world:** generated realms need no storage; `state.realms[key]` only exists for a realm the player named, described,
  added on a tile (`kind`, `gen`) or erased (`deleted`). Erasing removes the realm's views and every record below it.
  The original multiverse keeps bare keys (`root`, `12,8`…) so old saves and the starting path stay identical.
- **Saves (key `g_code.tier-realms.save`, kept from the old name so saves survive):** v55 adds `k` on path, hero and Cosmos steps and `§k` in keys (which of a tile's many realms), made after star systems got up to 100 bodies; v54 = v53 fields, made after mountains' feet began to wind; v53 = v52 fields, made after mountains got real landforms and venues, bus stops and roadside stops took land; v52 adds `tiers` (the ladder's ids the tier numbers count on; read by id, so a ladder that grows or loses a tier keeps everyone's level; v51 and older go through the setting's `legacy` codes); v51 = v50 fields, made after corners kept off trimmed roads and met narrow arms; v50 = v49 fields, made after buildings stood only along roads and town blocks got parks; v49 = v48 fields, made after every corner got the 12 m curve; v48 = v47 fields, made after port highways got stations at their gates; v47 = v46 fields, made after ports and airports got port highways; v46 = v45 fields, made after fountains became 1 to 3 a street block; v45 = v44 fields, made after L bends got the 12 m curve; v44 = v43 fields, made after highways grew to up to 12 lanes; v43 = v42 fields, made after country roads began to wind; v42 = v41 fields, made after main roads grew to up to 12 lanes; v41 = v40 fields, made after lakes lost their sea ports; v40 = v39 fields, made after corners grew to 12 m; v39 = v38 fields, made after street corners got wider; v38 = v37 fields, made after highways got access ramps; v37 = v36 fields, made after towns grew and lakes shrank; v36 = v35 fields, made after roads got gaps and trails began to wind; v35 adds `hero.at` and `eye` (older saves: Aren is where the player was); v34 = a street's 40 people and the hero on street tiles (0-439, 0-285); older streets' 10 go to the middle cell; v33 = v32 fields, made after a street became 11 × 11 cells (a path's last step and a view's key may name one); v32 = v31 fields, made after highway corners and T-junctions became wider; v31 = v30 fields, made after plants near ramps moved; v30 = v29 fields, made after natural streets got ruins and trees kept clear of buildings; v29 = v28 fields, made after natural streets got camps; v28 = v27 fields, made after interchange spirals became twice as wide; v27 = v26 fields, made after plants kept clear of the highways; v26 = v25 fields, made after cable cars cleared their way over mountains; v25 = v24 fields, made after highways went round mountains; v24 = v23 fields, made after mountain roads went round the foot or up in climbs; v23 = v22 fields, made after coasts, biomes and ocean-world cities agreed across streets; v21 = v20 fields, made after mountain streets rose in terraces with towns stopping at 50 blocks (older saves move anyone now in a tree to a free tile); v20 = v19 fields, made after lava/acid turned solid and frozen seas walkable (anyone saved in lava or acid is moved to the nearest safe tile on load); v19 = v18 fields, made after streets grew big/giant trees, new plant kinds and crop fields; v18 = v17 fields, made after city streets' roads got a lane more each side; v17 = v16 fields, made after some lots became car parks; v16 = v15 fields, made after road stubs were trimmed to grass verges; v15 = v14 fields, made after east-west highways went to every 8th road (more interchanges); v14 = v13 fields, made after road blocks became 16/32/64 tiles at random with every 8th road a main road; v13 = v12 fields, made after interchanges became stacks with cleared land; v12 = v11 fields, made after every second road became a 4-lane main road; v11 = v10 fields, made after lots round highway interchanges (Type I+) became park; v10 = v9 fields, made after streets got 10 NPCs (`npcCount`; a v9 street's 6 keep their state, the 4 new ones start fresh); v9 = v8 fields, made after natural planets' streets became wild land; v8 = v7 fields, made after roads became two lanes wide; v7 = v6 fields, made after streets became one seamless planet-wide layout (every street's ground changed); v6 = v5 fields, made after streets started following their planet (a v5 save's characters on an ocean-tile street may now stand on water); v5 = v4 fields, made after the 2026-10-26 terrain fix; v4 adds `story` (chronicle + pages); v3 adds `root`, `multiverses`, `realms`; v2 stores the path, hero x/y/tier/stats,
  per visited view each NPC's x/y/tier/stats/rel/move target (matched by list index), and a separate `custom` list per view
  (name, colour, faction + numbers). v1–v3 load (they begin a new Chapter I). Not saved: possession, `hurt`, notes.
- **Changing world generation breaks old saves silently** (NPCs matched by index). Bump `SAVE_VERSION` when `mk`/`gen` output changes; the map fingerprint test in world.test.js fails when it does.
- An unreadable save is kept as `…save.broken`. "New world" sets `saveOff` first, or `pagehide` would re-save the old world.
- The hero is one object shared by all views (tier and stats carry between layers).
- **Factions (2026-10-26):** names, systems, parents and membership come from their own seeded streams (`fx`, `fl`, `fm`). `mk()` still makes
  the old faction draws and throws them away, so NPC names, places and stats (and old saves) are unchanged; don't remove that loop.
  A faction only trains a system whose ceiling reaches its layer, and only swears to a patron of its own system or one whose ceiling is at least as high.
  Unaligned generated NPCs have `f = -1` and a grey `col`. Territory (2D map) comes from `view.seed`: seats + reach + noisy borders;
  suns and erased tiles are never held; the canvas paints it once per `view.g` into its own canvas (repainted on theme change). Ceilings don't limit the hero (Rex's choice: Aren stays free to explore). Nothing new is saved.
- Faction `-1` (hero, Independents) is everyone's rival; NPCs with relation ≤ −2 hunt the currently controlled character (nobody while the player only watches).
- Custom characters sit in `state.view.npcs` after the generated ones (6, or 40 on streets) (`custom:1`, max 6). Hover/click finds only the first character on a tile.
- Game keys pause while a dialog is open or a text field has focus (`isTyping` in ui/dom.js). Closing a panel must blur
  focus inside it, or keys stay paused. Search covers only seen/made realms (the world is ~infinite); names repeat, so results show the tile. Each visited view's
  factions, places and things (searchParts.js `partSteps`) are listed once in idle time (`indexPlaces`, steps of ~4 ms, ~25 ms a street).
  A new kind of thing in a realm must be added to `partSteps` too (road furniture: `part()` in roads.js), or search won't find it.
  Things are one result per kind and realm (count + tile nearest the middle). Sky islands, traffic, animals and birds are only found on the street you
  are on (`sightNames`, `movingThings`). `goTo` in the realm you are in moves the controlled character without a new arrival.
- **Who the player holds (2026-12-26):** `held(c)` in sim.js = the controlled character only (since 2026-12-28 not the hero): the sim never moves them, only
  heals them and lands a flight they were taken over in (`takeOver`, `rest`). `fight()` leaves flyers in the air. Hunters stop beside
  their prey (someone running can't start a fight). control.test.js covers the action buttons, with a random-order test on every layer.
- **Real scale on the street:** 1 block = one 3 m storey; a street figure is 1.75 m (`STREET_FIGURE_SIZE` ≈ 0.39 of the planet-layer
  figure). Side streets are 6 m (two lanes), main roads 12 m (four, double yellow line in the middle), sidewalks 1 m × 15 cm,
  lamps 7.5 m. In a boat a figure sits (`SEAT`: hips on the bench, legs turned forward), in 3D and on neighbours' figures.
  An outer lane with water beside it is a concrete bridge deck (`BRIDGE_DECK`) on concrete piers with a steel railing (no wood).
  Everything that follows roads takes the road's own width (`line.width`, `roadAt(...).width`), never a fixed 2.
- **Civilization (ADR [[0009-g-code-kardashev-civilizations]]):** `civLevel(root, path, realms)` → 0–5 or null (natural); always pass
  `state.realms` / `world.realms`: a realm record's `civ` ('natural' or 0–5, set in the Add/Edit realm dialog) replaces whatever
  comes from above, and realms inside build on it. Changing it drops the cached views of that realm and everything inside
  (`editRealm` returns true; `editRealmAt` rebuilds the view you stand in). The street ground cache is keyed by civ too.
- **Nobody clips (2026-12-26):** `game/solids.js` lists everything solid on a street from the boxes the 3D view draws (~20 ms a street,
  cached per map). `spot(i)` = where to stand on a tile, `route(i, j)` = the way to the next tile or null (railing, fence, wall, corner),
  `canPass` = the quick yes/no for `findPath`, `touches`, `kerbAt`, `skyAt` (flyers clear roofs and treetops), `openSky` (take-off, landing).
  A new kind of thing on the street must be added to `makeSolids` too, or people walk through it. `sim.js stepTo` stores the way on `c.step`;
  `stepHeight` climbs before a bank's edge and drops after it; `c.spot` is where someone rests (neither is saved). `setBack` keeps plants, lamps
  and benches off the pavement, in the drawing and the list. Room to walk is made, not faked: `plantPlacer` grows flowers in one corner of their
  tile and trims leaves hanging at head height over the next tile, `fieldTile` (fields.js) leaves lanes between crop rows; the 3D view and the
  list both use them. Leaves and crops (`soft`) are only brushed on the way out of a spot shut in on every side. A roof step with walls in the way
  is a leap (`way.over`), refused under an overhang. `warm(ms)` works the ways out a few ms a frame after arriving (else a ~80 ms hitch);
  Passers-by use the same list (`bumps`, `freeSide`, `isShut`). Not covered: flyers against sky traffic.
  Measured in the pane while visible: frame work the same as before the clipping work.
- **Flyers landing (2026-11-02):** a flyer due to land over a taken tile flies on toward the nearest landable tile within 8
  (`hoverAside`, over people and trees); before, a boxed-in flyer near a corner could hover for good. Builders get
  `ctx = { around, civ }` from scene.js. From the Planet layer up characters are map pins (`usesPin`). Natural streets: `wildStreet`
  (lots → wild land, roads → trails, no road furniture). Advanced street kinds come from `structureTypesFor(civ)`.
- **Movement (2026-10-26):** characters stay on whole tiles (rules, saves), but `startStep` records the step and the views draw
  them part-way along it using `ui/clock.js` (`worldTime` = state.frame + share of the 450 ms tick). Paces: walk 2, run 1, fly 1,
  swim 3 ticks a tile. Activities live in `c.act` (not saved: a reload starts everyone idle; tx/ty keep a destination). Fights take
  a few ticks (`startFight` → `settleFights`); losers run, winners recover. Flyers: Mana/Psionics/Cultivation/Divinity/Void, on
  streets only. Half the characters swim, the rest row (`swims`). Destinations keep the heading and avoid the last 4 places left
  (`goalScore`, `remember`): no pacing to and fro. Shore: a 1-tick stop at the edge (`act.hold` 'edge'), wade in upright to the waist
  then lean into the swim, stand up before climbing out, then 2 ticks shaking off; rowers sit down into / stand up out of the boat.
- **3D characters are block figures** (game/figure.js): they face the way they walk, never the camera; clicks hit any part (`cast.bodies()`).
  Galaxy/Universe/Multiverse have no lights, so the figures' group carries its own hemisphere light there.
  Anyone on a water tile (`onWater`: canal, sea, planet ocean whose `liquidOf` is 'water') rides a rowboat: in 3D when `stand()` returns `water`, in 2D a pixel boat.
- **Liquids (2026-11-02):** `PLANET_TYPES[t].liquid` (volcanic 'lava', toxic 'acid', ice 'ice'; others water). `tintPlanet`
  tags planet ocean tiles, `tagLiquid` (streetGround) tags street canals and sea (`cell.liquid`; a frozen sea takes the
  ice colour and is drawn as ice). `liquidOf(cell)` in world.js. Lava and acid are in `obstacles()` (no walking, wading,
  boats or starting there; flyers cross and never land on them); ice is walked on (`tileCost` 1, no boat). Open lava/acid
  sea streets get 6 rock islets (`addRockIslets`), else nobody could stand anywhere; `clearSpot` searches the whole map.
- **Smooth planets (2026-12-27, ADR [[0018-g-code-smooth-planet-style]]):** the default planet style; Blocks is the switch in the Theme panel
  (`artStyle` in the builder's ctx, `restyle` in scene.js keeps the camera). `globeTerrain` runs one surface through every tile's
  `planetHeight` (Catmull-Rom, each curve kept between its two tiles, so no steps at tile edges); only rows by the poles are evened out, so
  anything standing on a planet takes `topOf(x, y)`, never `globeSurface`. Built-on tiles are level. `DETAIL` must stay even (corners at tile centres).
  Clicks hit `touchSurface`, a coarse mesh never drawn (hovering the drawn one cost 17 ms); drawn surfaces and outlines have an empty `raycast`.
  Trees come from one list (`forest`) for both styles; `toonBoxes` stands in for `blockSet`; `inToon` converts civSky's lit parts.
  Edges get several samples a pixel only here (`look.edges: 'samples'`): never turn on the canvas's `antialias`, it slows streets (9.7 → 16.8 ms a frame).
  New shader changes on a toon material need their own `customProgramCacheKey`, or three.js reuses another's shader.
- **Smooth streets (2026-12-27, ADR 0019):** "Art style" in the Theme panel now covers planets and streets (`artStyle` in the builder's ctx).
  `game/streetTerrain.js` makes one surface over the street and both rings from natural tiles only (`isSoft`: park, sand, water, not paved): level land stays
  level, terraces slope between tile middles (every middle keeps its height, so `solids.js` and all rules are unchanged), banks lie inside the
  water's tile. Built tiles have no say; the ground meets them with a wall. `three/smoothStreet.js` draws it, plus a coarse mesh for clicks.
  In 3D, feet come from `walkAt(x, y)` (null on anything built). Every plant has a rounded shape (`SHAPES` in three/smoothNature.js; a new
  kind needs one too, a test checks). Trees use `plantStand` + `crownFit` (solids.js): the crown is lifted or drawn in until it clears people's heads;
  low plants must stay within 1.5 cubes of their middle. Crystals glow (unlit, their sides shaded in the shape). Giants: `giantPieces`
  (space.js) is the one layout, which `giantVoxels` turns into cubes and three/smoothGiants.js into rounded shapes. Crops and park things:
  three/smoothPark.js; each crop box names its `shape` (fields.js) and the shape stays inside the box, park things inside their cubes (tests check).
  Lamps glow after dark (`lampLight`, windows.js). Past the rings
  (three/smoothFar.js): `farGround` (game/) gives far land the streets' own colours and coastline, drawn as one blended sheet that also runs
  under the mountains; the horizon mesh's level parts dip under it. Ring 2 and the outer streets grow simple trees (`farTrees`, boxes in Blocks); they thin out with `farKeep`. Sky islands
  (three/smoothIslands.js) use `dressSkyIsland`'s `ground` and each box's `part`; their city windows light up through `towerMaterial`'s `lit`. Vehicles: three/fleet.js draws many of one model in either style (cars, trains, planes, ships, flying cars, cabins); three/smoothVehicles.js turns a
  model's boxes into rounded shapes, each box naming its `shape` in the game's data (a new name needs an entry in `SHAPES`, a test checks). They
  keep to the room of their boxes, so gaps in traffic stay true. Headlights glow after dark.
  Roads and all other built boxes: three/joinedBoxes.js stands in for `blockSet` and serves `boxMeshes` (`{ smooth, outlines }`, rails.js). It joins
  one-tile pieces end to end (`joinBoxes`), uses one road grey, and outlines only what has some body (`isLined`: no paint, posts, ground or turned
  curve pieces). In `toonBoxes` a box without a tile has no `pick`, so clicks pass through highway decks as in blocks.
  Buildings: `mergeCubes` (game/) turns a structure's cubes into few boxes (same outside; closed-in hollows are filled), drawn by
  three/smoothBuildings.js through `toonBoxes`; `windows(name)` there picks each material's window strips (`towerMaterial`). Rules still use the cubes.
  Far cells draw only their larger parts (`farBuildings`, street.js). A click gives the tile under the pointer. A box's outline vanishes while the camera is inside it.
  People: `three/people.js` gives a person's parts, materials and colours in either style (`personParts(smooth)`), for the characters
  (characters.js), the crowd and the neighbours' people (`peopleMeshes`, one InstancedMesh per part). The rounded shapes and boats
  (three/smoothFigure.js) hang from the same joints as `FIGURE_PARTS` and stay within the block figure's width (tests check), so poses and rules are
  unchanged. The face is a painted patch (`role: 'face'`); the hairstyle comes from the name (`hairstyleOf`). Only your own street's people have outlines.
  Edges use FXAA (`look.edges: 'filter'`, ~1 ms); planets keep `'samples'`. Cost at 1920×1080, drawing only (Smooth / Blocks): highway junction 11 / 14–20 ms, station street 9 / 10–13, wild street 7 / 10.
  Snow and ice use `groundTone` (toon.js), or level ground burns out to white. Outlines darken by night (`lineMaterial`).
  Entering a street: the views round it are kept for a while (`passingView`, realms.js; dropped on any realm edit), as are their people's places
  (solids.js) and ramp pieces are looked up by square (highways.js), so walking next door takes about half the time. The smooth ground adds ~0.5 s.
  On steep wild slopes about 1 step in 200 brushes a bush or trunk at the next tile's edge (a test keeps it under 1 in 100).
- **A street is 1.13 km² (2026-12-28, ADR [[0024-g-code-big-streets]], plan in BIG-STREETS.md; all 5 phases done):** a planet tile = one street of `SPAN` 11 × 11 land cells of 40 × 26 tiles
  (440 × 286 tiles, 1,320 × 858 m). `state.view` is ONE cell, the one in sight (`view.g` is 40 × 26); the people, the rules and both views are the whole street's (below).
  - A path's last step may carry the cell: `{ x, y, i, j }`, i and j 0-10; none = the middle one (`MIDDLE`), where the street's first 10 people live. `placeKey` (remembered land: `…/12,13~3,4`) names a
    cell, `realmKey` the street (name, civ, edits). `homeStep` turns a step past the edge into one of the next street. The hero walks off a street's edge into the next (`walkOn`, actions.js).
  - `view.seed` is the land's (`planet~x,y/col,row`), never the realm key: use it for anything drawn or laid on a street. The base `planet~x,y` is a **window**: the land the street at (x, y) plans
    over, 40 columns × 35 rows of cells round it. Old planet-wide code runs on it unchanged: `gen(1, base)` gives its land map, columns count modulo 40, rows planet-wide.
    So never write `Math.floor(gy / H)` or `H * H` for a row: use `cellRow`, `rowCount`, `groundTop`, `groundEnd`, `topRow` (world.js).
  - Streets must agree on shared land: seed by `plainBase(base)` or `landName(seed)`, never by the base or seed itself. The sweep found 368 streets with edges 100% the same.
  - Land kinds follow the planet map with wandering borders and some mixing (`landKind`); a tile the player made anew is part of the map (`windowBase`'s `!x,y=kind`), with coasts to the land round it.
  - Cities: a planet's city tile is a whole city street, plus small towns (`windowCities`). At most one airport and one port a street, about 1 in 3 may have one (`oneToATile`).
    Planet search no longer lists them, as they are found only from the street. Mountain climbs are planned a quarter of a street at a time (`piecesOf`): a whole range took up to 20 s.
  - **People and rules, street-wide (phase 2, 2026-12-28):** `makeStreet` (street.js) is what `state.views` holds for a street: 40 `npcs`, `fac`, `ground`, `cells` (made on demand). Every cell view
    shares its `npcs`, `fac` and `street`, and has its corner in `origin`. **Characters stand on street tiles** (`c.x` 0-439, `c.y` 0-285); `state.hover`, `state.picked`, clicks, `characterAt` and
    `view.g` go by the cell in sight. Convert with `originOf(view)` / `tileOf(c)`. Never index `view.g` with a character's place: ask `groundOf(view)` (ground.js: `cost`, `cell`, `way`, `canPass`,
    `place`, `isBlocked`…), which works the same for one map and for a street.
  - A cell is walked on only once it is ready (`ground.need` at once, `prepare` in pieces). `readyAround` gets the 8 round the cell in sight ready, 4 ms a frame. People there are `awake`; the others
    `strollFar` (sim.js): straight on, no walls, a hunter straight at the hero, until they reach ready land and `wake` gives them a free tile. They are not drawn.
  - `lookAt(c)` turns the view to the cell of the controlled character. Nothing is rebuilt (phase 4, below).
  - `findPath` looks 24 tiles round the straight line; ways over 12 tiles are kept (`routeTo`), and with no way it waits 5 ticks. A tick: ~0.5 ms, 2 ms with all forty near, 26 ms with all forty hunting.
  - Search lists each made cell; the worker makes all 121 (`restOfStreet`, ui/outerStreets.js). Territory is asked tile by tile over the street (`seatsOf`, `holderAt`).
  - Leaving a street forgets its land (`forget`), not its people. Scenery of the next street shows no people any more.
  - solids.js must not import state.js or realms.js: the import circle broke the worker. A view carries its own `civ`.
  - **2D map (phase 3, 2026-12-28):** `mapCamera` zooms from the whole street (1.45 px a tile) to 16 px and keeps the controlled character in the middle; wheel over the map or its + / − (`zoomMap`,
    remembered as g_code-map-zoom). From `DETAIL` 5 px a tile the blocks on screen are drawn: each block's tiles and roads are painted once (`cellPicture`, 30 kept), what moves is drawn over them. Further
    out one picture (4 px a tile) stands in, land colours first, filled in as the worker makes blocks. People: dots below `SPRITES` 7 px, everyone on the street; figures above, only those `awake`.
    The street is drawn in street tiles under one transform; a layer in streetLayers.js draws one block in its own tiles. Dots, banners and boxes have a fixed size on the page (`perPixel`).
    Cost: 1 ms a frame far out, 3 ms close by. Double-click on the map goes to that tile (`goOnStreet`); sending someone where the ground is not ready is refused.
  - **3D (phase 4, 2026-12-28):** one scene for the whole street (`three/wideStreet.js`), centred on its middle cell (`ORIGIN`), so walking from cell to cell builds nothing again: scene.js rebuilds only when
    `sceneOf(view)` (the street) changes. `game/viewRange.js` sets what is drawn: the street and `MARGIN` cells past it, 15 × 17. Two levels of detail, both drawn by street.js: `fullStreet` (the cell half-way between the camera and
    what it looks at, and the 8 round it, `FULL_RINGS`; one group a cell, in its own tiles) and `farStreets` (batches of 3 × 3 cells: ground, the larger parts of the real buildings in their colours,
    `farBuildings`, trees, transport). A batch not drawn yet shows coarse far land. `keepUp` (the layer's `later`) follows the camera: it builds the new full cells and the batches without them, then swaps
    all at once (`change`). It never ends; `yield WAIT` when there is nothing to do. `fullCells` keeps detail one ring longer than it gives it, so an edge walked to and fro changes nothing.
  - Drawing builders must work a cell in its own tiles (dx, dy 0) and keep each step under ~10 ms (`LATER_MS`): a long step is a hitch while someone plays. Free what you replace with `discard`.
  - An interchange is drawn by the cell its middle is on (`drawsCrossing`), never by whoever comes first.
  - Clicks: `userData.pick` answers in the tiles of the cell or batch hit; `layer.pick` turns that into tiles of the cell in sight. People are drawn from street tiles through `layer.people`.
  - The camera goes along with who you control (`follow`, scene.js), keeping angle and distance; after a jump (possess, far double-click) it moves there unless they are in sight.
  - Live traffic (`ui/traffic.js`) goes by the tiles of `live.view` (`live.origin`), which lags `state.view` for some frames after an edge while the next cell's area is made in steps (`areaSteps`); the cars
    carry over. Passers-by, animals and birds are kept per cell (`live.folk`): the cell in sight and the 8 round it, until you are `BEHIND` 90 tiles past; `three/folk.js` draws them.
    It steps once a FRAME (`frameTime`), not once in some ms: in a slow frame the callers used to make it step several times, which made slow frames slower.
  - Blocks: a block mesh has two draw groups, sides and top (`blockShape`), not BoxGeometry's six.
  - Going to another STREET is still a build: its picture stays up while it is made (`goAcross`), `SLICE_MS` 40 a frame.
  - **Speed (phase 5, 2026-12-28).** Measured in the browser pane at 1280 × 960, where scripts run ~1.6 times slower than in Node, on a quiet machine:
    next street 5.6 → 1.6 s (longest hitch 1.6 → 0.2 s; ~4.6 s while another program was busy); a block's edge 73 ms at most by the interchange (phase 4; 2.8 s before); settled frames by the
    interchange 10 ms in Smooth, 16 ms in Blocks. Running 110 tiles at three times running pace through a city: 6 frames over 50 ms, the worst 89.
    What did it, none of it changing a result (hashes of maps, routes and traffic were the same before and after): `trimRoadStubs` remembers its neighbours' ground and its junctions, `cityStretch` is
    kept per planet (making a city block 113 → 20 ms); `wayRound` tests a spot once and `isClear` lists no points (who can pass where in a wild block: 2.3 → 0.34 s); a vehicle's body is
    kept until it moves (`bodyOf`); a block's solids are made in steps (`solidsWithin`).
  - In the inner loops of solids.js, roads.js and highwayTraffic.js write plain loops, no arrays or closures per call: garbage collection was 40% of the time there. Check a speed change there by hashing results before and after.
  - Memory: the lowest reading after each of ~17 streets walked through lay between 340 and 1,120 MB, with no steady growth. What is planned for a street is kept for good, ~1 MB each.
  - `small: true` tests keep one-cell streets; street.test.js lives on real ones.
  - Known limit: highways, airports and interchanges are planned per window, so seen from the next street something far off may differ.
  - A base with no `~` is a small planet of one cell to a tile, as before 2026-12-28. Tests that replay an exact old street use it (`small: true` in the world); new tests should use real land.
- **Wide street view (2026-12-28, ADR [[0023-g-code-wide-street-view]]):** the first step to the whole street in 3D; what stands of it: `ui/outerStreets.js` has a worker (`streetWorker.js`) make the land of a
  street, nearest first; the layer's `later` steps draw it for about a third of the time once you have arrived. Camera: out to 300; on the way the haze thins (`hazeOut`) and the lowest angle rises
  (`maxPolarOut`), or it would end up inside a mountain. Sky islands hang past the drawn land (`OUTSIDE`).
- **Planets and streets (2026-10-26):** a planet's type and size come from its realm key; a street's look from its planet's type and the
  planet tile it sits on (`streetSetting` in realms.js regenerates the parent planet map to read that tile). Ocean tiles → sea streets.
  Tile labels (`cell.label`, e.g. 'lava sea') show in the hint; `cell.n` stays the kind. Floating islands, clouds and sky islands carry
  no `pick`, so clicks pass through them. Building tiles are a stone plaza at `GROUND` with structure cubes on top; `stand()` uses `tops`.
- **Vegetation (2026-11-01):** `BIOMES[b].trees` / `.small` (look.small) list 17 tree kinds and 8 small ones; `WALK_THROUGH`
  (flowers, grasses, ferns, reeds…) never block. `streetPlants`: ~12% of trees with open park round their canopy grow
  2–4× (`size`); 0–2 giants per street (`giant`, `giantVoxels`, `GIANT_CUBE` 0.5, 7–22 blocks, under free flyers at 26) only
  where every tile under the canopy is open park inside the map. A trunk wider than its tile has `foot` 1: obstacles block
  the 3×3 and nothing else grows there. Fields (`addFields` in streetGround, civ ≠ null, not in a city street, biome crops
  in `CROPS_BY_BIOME`) keep `n` = park with `crop`/`cropDir`/label; plants and park features skip them. Islands get the same
  plants, big trees, giants (big islands) and up to 3 fields. Volcanic streets now grow `deadtree`. ~4k plant cubes per street.
- **Camps (2026-12-27, `game/wilds.js`):** `addCamp` (streetGround, civ null) puts one on about 1 street in 3, if it finds 5×5 tiles of open level park, as near a trail
  as it can: fire in the middle, 2-4 tents facing it, 2 logs, 1-2 crates. Tiles carry `camp: { kind, turn, cloth? }`, label 'camp' and `noPlant`. `parkFeatures` lists
  them with the lamps and benches, so drawing, `makeSolids`, `obstacles` and search need nothing more: a new thing needs cubes in `featureCubes`, a shape in
  three/smoothPark.js (inside those cubes, tested), a name in `FEATURE_NAMES`, and a place in `SOLID_FEATURES` if people walk round it. Nobody lives in them.
- **Ruins (2026-12-27, `game/ruins.js`):** `addRuin` (wilds.js, after the camp) puts a hall, columns, an arch or a stone circle on about 1 natural street in 4, on level park clear of trails.
  The corner tile carries `ruin: { kind, turned, stone }`; `streetRuins` turns it into cubes and `streetStructures` returns it with the buildings, so drawing, solids, search and
  foundations need nothing more. Tests hold every piece to `standing()`. `fullTiles` = tiles a person can't fit on (obstacles.js); no open tile may be shut in (test).
- **Wildlife (2026-12-27, `game/wildlife.js`):** 0-3 herds on a natural street, by biome (`FAUNA`, animals.js), on the street's live clock like the crowd (ui/traffic.js `live.wildlife`): scenery, not
  clickable, not saved, own street only, so herds appear and vanish as you walk next door. An animal goes from tile to tile only where its whole length can walk and turn
  (`landFor`; tests check nose to tail), one to a tile; `state.busy` keeps characters off their tiles. Within `shy` tiles of a person it runs (`wayOut` looks 5 steps ahead) and takes its herd along.
  A body is a list of boxes from `fourLegged`; three/wildlife.js draws them plain or rounded. A new kind needs a body, its ways and a biome, and must stay under a tile long. Cost ~0.01 ms a frame.
- **Birds (2026-12-27, `game/birds.js`):** beside the herds (`live.birds`), by biome (`SKIES`): flocks peck on open ground, take off together when a person comes within 3.2 tiles (or an animal within 0.8),
  circle and settle elsewhere; soaring birds never land. They keep above `solids.skyAt` and go straight up or down only over tiles with nothing overhead (`isOpen`), so none meets a tree (test).
  three/wildlife.js draws both herds and birds (`creatureMeshes`). The 2D map shows them bigger than life (streetLayers.js `drawWildlife`), a flying bird with its shadow. Cost < 0.01 ms a frame.
- **Plants never meet anything built (2026-12-27, Rex's screenshot of crowns through a monorail):** `clearOfTrees` (treeRoom.js, last in buildView) marks `noTree` within a crown's reach of
  elevated lines and their trains, stations, ramps, lamps, lights and subway entrances (`clearUnderHighways` sees to the main decks), and along an edge with a road or lot across it. Beside
  buildings `plantStand` grows a smaller tree (`BY_A_WALL`) standing back from the wall, and `crownFit` stops its crown at `toWall`. No tree grows where a road and a building leave no room
  (`isSqueezed`, space.js). three/treeRoom.test.js checks both styles on real streets: a new kind of structure must be added there and to `clearOfTrees`.
  Ramps are cleared along their paths (`hw.ramps`, which every street knows), never from the neighbours' finished boxes: that doubled the time near an interchange.
  Speed of all the work of 2026-12-27 after ADR 0020 (alternating runs against the version before it): preparing a street 5-20% longer; drawing the same (Smooth 5-9 ms at 1920×1080,
  up to 25% fewer triangles in a city). Compare cold with cold: a street the save stands on is cached and builds in a fraction of the time.
- **Buildings stand up (2026-12-27, ADR [[0021-g-code-realistic-buildings]]):** every structure type builds through the rules in `game/engineering.js`: heights come
  from `b.storeys(system, want, width, crown)` (never a bare `between`), tall blocks from `b.shaft` (corner columns, a belt every 4 storeys), and walls
  meet the ground with `b.footing` (stone course, door toward a road). `fits` gets the lot with its pavement taken off (sides in halves, 0.5 to 5).
  `structures.test.js` builds every type on every lot it fits and checks with `standing()` (testStructures.js): at most 7× as tall as wide, nothing
  loose, nothing over 2.5 blocks from a support. A new type is covered by it once it is in `T` or `ADVANCED`. The limits are the game's own, on the careful side.
  Cubes past the lot are left out (0.25 allowed above head height). `headroom` on building tiles (`clearUnderHighways`) keeps buildings under decks;
  where nothing fits the lot stays open. Nothing hovers any more: `hoverBlock` stands on a core. Radio masts are free-standing: lots have no room for guy wires.
  `foundationBoxes` (own street only, shown in the underground view) keeps piles off `dugTiles` (subway.js) and leaves station stairs open.
  Small parts are drawn a little proud of walls in both styles (`proudBy`), or they flicker.
- **Mountains (2026-11-02):** `withPeaks(g, seed)` (space.js, in buildView for planets) gives each mountain tile `h`
  6–13 by how many mountains surround it (range interiors highest, small wobble); `planetHeight` uses it, so standing,
  pins and trees agree. planet.js narrows layers above 6 by `peakShape` (own uneven pace per tile, tip 25%) and leans
  the summit off centre (`lean`), snow from layer 10. Street horizon (`horizonTerrain`, game/mountains.js; third design, after Rex's
  screenshots): real 3D terrain at true planet positions, a polar grid (96 rings 90→1100 tiles, finer near, 320
  segments) drawn as one flat-shaded lit mesh (`terrainMesh`, street.js). Height = blended mountain field (mountain
  tiles by `h`, hills 0.3; 0 on every other tile, rising over 12 tiles in from a border with flat land, so nothing the
  far land lays on flat tiles meets a slope; triangles wound to face up, a test checks) ^1.2 × ridged noise (`ridges`, planet-wide, ^1.6) × 160 blocks max, flat at 0.5 under the
  drawn streets (`DRAWN`, ramping up over 60 tiles past them), 1.9 on land / 0.9 on sea past them, so mountains rise
  out of the far land (farLand.js mountain/hill cells are now flat). Colours: flats by planet tile (sea, sand, woods,
  ice past the poles); forest to a ragged tree line (40), rock above and on steep faces, snow over 62 (none in
  deserts; volcanic/desert bare rock). Streets use exponential haze (`look.haze` 0.0028 → `FogExp2`; ~14% at the drawn
  edge, half at 300, sky by ~800) and `look.far` 1200 (scene.js `camera.far`, default 400). The fog-end cut, the
  panorama and the plain ring are gone. ~55 ms per street to build the terrain.
- **Real landforms (2026-12-31, asked by Rex: "mountains like in real life"):** `groundLift` is now `shapeAt(base, gx, gy).h`
  (mountains.js). Height is limited by how far a point lies in from level land (`deepField`: chamfer distance on a sample grid,
  8 × 6.5 tiles on windows, x wraps, the window's top and bottom rows count as level like `inside`), so slopes are as gentle as
  the range is wide: on the wide land half the ground rises < 0.7 blocks a tile (was 2.4), the steepest ~2.5 (was 15). `room`
  (the range's deepest point within 200 tiles) makes narrow ranges lower and steeper-footed. Four landforms by a slow noise
  (`slow`: read off a cached planet-wide grid, scale/16 apart; `CUTS` 0.46/0.56): alpine (foothills, `softRidges` with
  rounded crests, rise length × `steep` noise 0.45–1.55), hills (≤ 44, rolling), plateau (escarpment `cliff` 44 tiles, level
  top 30–70 in 10-block steps, needs `room`), and volcanoes (`volcanoesOf`: a 400-tile lattice, half the points, where
  `deep` ≥ 50, cone radius in 8-tile steps and height in 4-block steps so windows agree, ≥ 1.15 × the land round it, `h ≤ r`;
  crater 8% of r). Small planets use quarter sizes (`SIZES.small`). Colours: snow line by latitude (`snowLine(coldAt)`, 78 at
  the equator → 26 at a pole), ice cap 26 over it on any slope (`ICE`), tree line 22 under it, volcano ash, dark crater (lava
  colour on volcanic worlds), plateau tops meadow. Streets (`mountainStreet`): 'snowfield', 'ice cap', 'scree' (steep, above
  the tree line), 'volcanic ash', 'crater'/'lava crust' cells; towns stand above `URBAN_MAX` only on level high ground below the
  snow (5 × 5 tiles at one lift), their roads 'lane'. Climbs: `summitsOf` takes points within `REACH − 4` of the foot, ≥ 6 high,
  a plateau top counting 25 more; `climbTo` is A* now (tiles and height steps to go) with ground read lazily, so planning stays
  as fast as before (p50 ~30 ms a range) though climbs are longer. Fewer cable cars: roads reach most summits. Horizon terrain
  ~+10 ms a street. Not changed: the planet globe's mountain columns (planet.js). Walkers (crowd.js `clear`) may always step
  away from a vehicle they touch (`movesAway`): one pressed against the nose of a car stopped over a crossing left car and walker
  waiting for each other for good (seen in the Kadra Ward jam test once the mountains changed the traffic's dice).
- **Mountain roads drawn as roads (2027-01-01, asked by Rex with screenshots: straight foot trails, climbs like stairs):** a mountain's
  foot winds (`wavyFoot`, mountains.js: `inside` less a slow noise of up to 10 tiles on windows, 4 on small planets, inward only), so the
  foot road and where the slopes start curve with it. `mountainStreet`: a natural planet's foot trail is trodden ground (no `endsRoad`)
  like its other trails; climbs and a town's foot road are `ribbon` cells: soft ground (streetTerrain `isSoft`, coloured `lawn`) at
  the road's height, with the road drawn over it by `mountainRoadBoxes` (game/mountainRoads.js) in the smooth style only: climbs along
  their tiles' middles rounded by corner cutting (`smoothLine`, Chaikin × 2), pitched pieces 0.9 wide at the climb's heights (grade ≤ 0.5);
  the smooth ground under a climb tile is the road's surface within `ROAD_STRIP` 0.45 of its middle line (from the middle out to each
  edge the climb goes on by: `climbIn` arms, streetTerrain.js) and the plain land at the tile's sides, so the slopes meet it with no step;
  the town foot road along the foot band's middle (`footLines`: marching squares at `inside` = FOOT / 2), asphalt 2 wide with edge
  lines and dashes as country roads; natural climbs a dirt trail. The block style keeps the tilted tile decks. The map
  (smoothCell) draws the same pieces flat; traffic's lanes leave `ribbon` cells out (`buildLanes`), so bits of mountain road
  on a grid line are no stubs cars spawn on. ~2 ms a street. Town grid roads on slopes are still stairs; highway detours unchanged
  (their curves, radius 8, are already wider than a highway elbow).
- **Street elevation (2026-11-02, ADR [[0012-g-code-street-elevation]]):** `groundLift` (mountains.js) is one
  planet-wide ground height from mountain tiles only (hills level), used by the horizon terrain and the streets.
  `streetLift` = whole-block terraces per street tile; street.js `liftedBlocks` raises everything on a tile, lots are
  levelled to their lowest tile (`levelLots`), columns get soil under them, the camera starts at the centre's lift.
  **Mountain roads (2026-12-27, ADR [[0017-g-code-mountain-roads]], game/mountainRoutes.js):** no road or trail goes straight up. The outer
  `FOOT` 2 tiles of every range are level (`mountainField`) and carry a foot road; every grid road ends there. `climbTo` winds a one-tile
  road to each main summit: a shortest path over (tile, way in, height), at most `ROAD_GRADE` 0.5 a tile, within `BAND` 3 blocks of the
  ground, corners level, a tile of ground between its legs. Planned per range when someone first comes near (`climbAt`, 30-170 ms), the
  same from every street. Summits too steep or too deep in a range get none (about 1 in 3). `mountainStreet` (streetGround) lays them: 'trail' on
  natural streets, 'mountain road' in towns, both `endsRoad`; other grid roads become mountainside (natural) or 'stairs' (towns); above
  `URBAN_MAX` 50 no buildings or stairs. Water on slopes goes. Cars stay on the grid roads and turn round at the foot. Road heights
  (`roadHeightAt`, `.corners`) are 0 everywhere but on climbs. Elevated lines and subways (`planLineSpan` RISING) end at mountain feet.
  **Highway detours (2026-12-27, game/highwayDetours.js):** mountains still count as sea in `planetCoastalNetwork`, so a highway's stem ends at the
  foot; then `wayRound` finds a shortest path (A* on a 20-tile lattice along the highway's line, curves of radius `TURN_R` 8) back onto the same
  highway past the mountain. It is planned after the shore links and leaves them alone (cutting one made a 'corner' junction that jams), keeps
  `DETOUR_CLEAR` 4 tiles off mountains, sea, stacks, airports and other decks, and crosses a highway only straight across at the other
  level. Its straights are parkways, its curves `sCurves` with `dirA`/`dirB`; both terms get mode 'detour'. ~11 of 14 mountain gaps on six
  test planets get one (0.15-0.5 s a planet, once); the rest still end in a ramp down. No pier stands on a lower deck (`passesOver`).
  **Cable cars (2026-12-27, game/cableCar.js):** one to each summit `climbTo` finds no road for (`layClimbs` → `bare`), on civilized planets only, where a
  line fits: straight over the top, foot road to foot road, trying 18 lines beside the summit and rope slopes from 1 to 3 blocks a tile, gentlest
  first. Stations: both feet (on lift towers over the foot road, as high as the rope needs, ≤ `TALLEST` 24), the summit, and one more every
  ~45 tiles. `supportsOf` puts a tower wherever the rope would come within `CLEAR` of the ground or span more than 14 tiles; where a road stops
  one standing, the towers beside it grow. `cabinsAt(line, t)` runs on the street's live clock (dwell 4 s, one every ~14 s). `cableLand` clears the
  way under it (streetGround); `cableCarBoxes` feeds the 3D view, the horizon and `makeSolids`; flying cars count the ropes as ground
  (`highGround`). Planned per range, ~0.1-0.6 s once. Decoration and landmark only: nobody can ride yet. Sky: lanes level, walled where ground comes within `CLEARANCE` 3 (`highGround` grid, `canGoOn`):
  cars turn off before a wall; since 2026-12-29 lanes end with the city, before any mountain. Flights only on clear ways. Walking: `stepRise`, `CLIFF` 3, climb cost 0.5.
  Steep mountain streets break into pockets (accepted with tall mountains). Far land skips mountain cells.
- **Sky islands (2026-11-04; land and life by the ground's rules since 2026-12-28, ADR [[0025-g-code-sky-island-land]]):** radius 300–600 blocks, depth as the old small ones
  (top 48–96; raised over mountains via `terrainHeightAt` so the point clears them by 12). Gaps: 10–55 blocks past the outermost drawn streets,
  60–120 between neighbours, so only ~2–3 fit round a city. Fog off on them; street `look.far` 3600.
  - `islandLand.js` plans it in cells of `CELL` 16 blocks (the ground's shortest block, so roads fall on cell edges; node (a, b) = corner north-west of cell (a, b)): roads from the ground's own table,
    on `isLevel` cells only (flat, all 8 neighbours too, so never by the rim), dead ends pruned, one connected network; then city / suburb / town / park / field / woods / meadow / pond (`PONDS`: the deepest 1.5% of every island, the ground's 1-2%). Natural: trails.
  - `islandLots.js`: lots along roads behind the pavement, buildings by `storeysFor`, `TALLEST` by civ, `STYLES` = colours by biome (a new biome needs one). `dressSkyIsland` turns it all into `boxes` + `flats`.
  - Corners (Rex, 2026-12-29): the ground's sizes (cornerShape.js). `roundCorners` gives a junction `BIG_R` at all corners, `WIDE_R` where a built-up block would have less than `ROW_LEAST` left for buildings, a bend `CORNER_R`.
    Radii are on nodes (`corners[dir]` = the quarter right of arm dir) and cells (north-west first). Lots, farms, fields, lamps and walkers keep off the curve (`isOffCorners`, tested); a flat with `points` is a fan from its first point.
    A turning car's curve is as wide as the kerb's, up to `REACH`; raise it or `READY` and cars roll back to keep their beat (tested).
  - Irregular roads (Rex, 2026-12-29), the ground's rules: `withGaps` takes side streets out a straight run at a time (`GAPS`: 60% in the country, 15% in towns), never main roads or the ways between towns,
    never leaving a dead end, a cut-off part or a built-up cell without a street. Then `windRoads`: a straight run (junction to junction) swings aside in one curve (`windRun`, islandWinding.js: S, U or wave,
    countryRoads.js's `STUB` straight at both ends, `MIN_RADIUS`, `CLEAR.road` from other roads, only over level dry open land where it has left the line). Pieces keep their cells and nodes; `road.wind` and
    `land.bend(x, z)` move whatever lies on the old line onto the curve (asphalt and paint in 1-block pieces, cars in `carAt`, walkers in `walkerAt`), so the timetable stays as it was (a car on a curve just goes
    a little faster). `cell.bent[n]`: that edge's road has left it (no inset there); trees, woods, farms and crop rows keep off (`isOnWinding`). Islands take ~1.5-2× as long to plan (~40-190 ms).
  - `flats` (three/islandFlats.js): fields, pavement, asphalt, paint at the SAME height, one mesh per level, kept apart by polygonOffset. Raising them instead flickers from afar.
  - `islandLife.js`: a timetable, nothing is stepped. A car takes one `BEAT` a cell, east-west on the beat, north-south half a beat later; `wayOn` gives every lane one lane to go on into and no left turn across
    traffic. People walk round their own block and never cross. Tests check: no two vehicles touch, nobody on a road or in a wall. Change a pace, lane or bend and re-run them.
  - three/islandLife.js draws it: traffic within 650 blocks and only from above, people and animals within 130. `tick(dt, camera)`.
  - Ways to the ground (Rex, 2026-12-30), civilized worlds only, planned in `dressSkyIsland` when skyIslandGroup passes the street (`sky`: seed, groundAt, isles):
    **sky lift** (skyLift.js) first: a straight way from the side of a road over open level cells (no town, hill, pond or other road) to a rim cell (`use` 'lift'), its top station
    reaching `OVERHANG` past the rim, the rope turned up to 45° off the way's axis; the bottom station on open, dry, level land beside a planet road (`streetLayout`), in the
    far land (FAR_STREETS) or, failing that, on open ground of the drawn streets with the rope 70 over any building; slopes 0.2–2.6 blocks a tile (1.2 tried first), the rope clear of the ground and every island.
    Two cabins shuttle (jig-back) on their own rope, 12 s at each end (`liftCabinsAt`). Else a **sky ferry** (skyFerry.js): a pad of two berths on the open cell beside a road nearest the city, one on the
    ground nearest it (far land by a road, drawn streets' open land, any open land, or afloat on the sea, `mode`), two airships up to over the island, across, down at a slant, and down (`ferryShipsAt`).
    `isOnLiftWay` keeps trees, woods and crops off the way. ~0–450 ms a street for all its islands (the ground reads are cached per street, `groundReader`). Tests: skyLift.test.js.
  - ~10–19k boxes, ≤ 3,500 trees, 30–75 ms to plan an island. Viewer: `I`/`Shift+I`/`Esc` (`ui/sights.js` → scene.js `goToSight`); the wheel goes down to 6 blocks over the ground (`keepOver`).
- **Airports and sea ports (2026-11-04):** both are laid out once per planet (like highways) and every street takes its
  slice: `airportLand` / `portLand` (in streetGround, after addFields) turn the tiles into park cells with a `tex`
  override (asphalt, concrete, rock; `noPlant`), so roads, traffic and crowd ignore them; `airportBoxes` / `portBoxes`
  cut one cached box list to the street (`sliceToStreet`). Subway and elevated lines end at both fences
  (`planLineSpan` ctx `airports`/`ports`); far land paints them with no strips. Save v22.
  Airports: Type 0 and I only (`hasAirports`; Type II+ sky lanes would cross the approach). Fence 360 × 120 round a
  900 m runway, between highways (8 tiles from an east-west deck, 35 from a north-south one), ≤ 30% reclaimed sea,
  no city or mountain under it; planes land from the side with ≥ 120 tiles to the next highway on a 5° glide (London
  City style) over a 245-tile corridor where buildings become 'approach zone' grass; no mountains within 400 tiles
  of either end; ~35% of planets have one (the starting planet one). Planes: 6 gates, a runway movement every 60 s
  (landings even slots), a scheduler gives each take-off the first odd slot whose pushback/taxi touches nobody
  (`schedule(dir)`, footprints + 1 tile); 12° climb-out; remote stands and a freighter stay parked.
  Ports: any civilized level (`hasPorts`). A straight quay on the planet-tile edge between 4 (east-west) or 6
  (north-south) coast streets and the sea; yard one street deep (apron, container yard with 3 ship-to-shore cranes,
  tank farm, ferry/cruise terminal), basin one street deep with 60 m breakwater arms; port waters (open sea out to 4
  basin depths and a street past each end) are kept clear of islets, rowboats and sea cities (`isPortBasin` → oceanMode
  'open'). Where no full port fits, a short one (2026-11-04): 2 streets east-west / 4 north-south, a cargo berth
  (2 cranes; barges, ferries) and a ferry berth, no tank farm; berths 5 tiles in from the ends. Ports on ~35% of
  planets (full ones ~12%; the starting planet has two full). Each berth lists its `visitors` in turn (portLayout). Ships: 3 berths, one vessel each
  per 18 min, each berth its own in/out lanes 36 tiles apart, a wide turn (R 18) ending 20 out (past the breakwaters),
  crabbed alongside by 2 tugs; the last berth is mirrored so end berths swing away from their breakwater.
  **Ports at work (2026-12-29, Rex's screenshots of tugs inside hulls and cranes in the air):** all pure functions of time, one import direction: ports → berths → tugs → shipTraffic → portWork.
  - `tugs.js`: two pairs with a home on the breakwaters' outer faces, one for ships in, one for ships out. `makePlan` books the fixed work first, then finds each way there clear of every ship and tug
    (40-150 ms, once per size and lie of port). Change a speed, lane, berth or vessel size and re-run shipTraffic.test.js: with no clear way it throws. `besideShip` = where a tug pushes.
  - `portWork.js`: cranes take a container ship's upper boxes off and load others, or empty a barge; trucks go round warehouse → cranes → warehouse; tanker arms; gangway with people. Heights are from the quay (`SEA` = the water).
    The `worked` BAYS lie under `portLayout().cranes`: move one, move the other. Tests: nothing meets a crane, stack, truck or box.
  - A crane's boom hangs under its cross beams (`CRANE`), so trolley and load pass between the legs. Far cells draw the port's larger boxes too (`farBuildings`), or hooks would hang from nothing.
  - Known limit: ships still appear and vanish at the edge of the port's waters, 4 cells out.
  Cost: ~0.04 ms a frame to work out a port.
  **Seas and lakes (2026-12-29, Rex's screenshot of a sea port in a lake; seas.js):** `ocean` tiles on the planet's map are the sea only in its widest body of water and any at least half as wide; the rest are lakes.
  Full and short ports stand on the sea; a lake gets size 'lake' at most: one berth for a 48 m `lakeferry`, no tugs (one berth leaves them no clear way), cranes, containers or tanks, so `yard.container` may be null.
  A cell's body of water is that of the map tile it takes its land from (`sourceTile`), so all streets agree. Old small planets don't tell them apart.
  Entrance road (2026-11-05): `entranceOf` picks the north-south grid road meeting the car park's south side nearest its middle, over
  buildable land down to the next east-west road (a site with none is rejected). `airportLand` keeps it as public road through the fence
  (a gap with gate posts) and on to that junction; car-park cells carry `endsRoad`, so `trimRoadStubs` leaves it. Other roads still stop at the fence.
  Private premises (2026-11-04, Rex's screenshot of crowds on a runway): cells inside fences carry `private` (all but
  the airport terminal and car park and the port's ferry terminal; harbour and port waters too). `obstacles()` blocks
  them (walking, paths, landing flyers, starting spots), the sidewalk crowd keeps off them (crowd.js walkable/segment),
  the hero gets `PRIVATE_NOTE` (shown at most every 4 s). `settle(view)` (buildView and restore) moves characters
  off private tiles, or marks them `away` where a street is all private (runway band, basin): kept in `view.npcs` so
  saves match, skipped by `characters()`, the sim, neighbour figures and search. Not saved. Authorized personnel:
  ground crew (`crew`, at parked planes and a wing walker at pushback) and dock workers (static, in portFittings).
  The hero is still placed on private ground when arriving on an all-private street (nowhere else to stand).
- **Seamless streets and horizon (2026-10-26):** a street is a 40×26 window onto one planet-wide layout (`streetFrame` in world.js:
  roads via `roadAt`/`roadLane`/`roadStart(index, 'x'|'y')`: blocks of 16, 32 or 64 tiles in a seeded shuffle of 48 roads per
  1600 tiles, the same on every planet (since 2026-10-30, save v14); every 8th road is a 4-lane main road (one tile wider each
  side), the rest 2-lane side streets, so many streets have no road at all; noise wrapping east-west at 1600 tiles). Tests pick
  streets by road with `streetThrough(i, j)` (game/testStreets.js), never fixed street keys. North-south highways run over every 16th
  road (3 round the planet), east-west ones over every 8th (3: rows 147, 339, 643; the planet is 676 rows), and only crossings on
  a city's edge become interchanges (~2 in 3 Type I planets, up to 4 each; road/planet has none, tests use p181/p89/p0).
  Elevated lines: monorail on north-south roads 8 mod 16, suspended on east-west roads 4 mod 16 (`ELEVATED_AT`, in subway.js).
  Rail lines at coasts: `game/coastalLine.js` `planLineSpan` (dry stretch planet-wide, terminals inland, crossovers, shuttles)
  is shared by the monorail, suspended line and subway; subway tunnels run `startK`..`endK` with end walls and buffer stops; coastlines come from the planet's ocean tiles (`seaField`).
  Keys ending in '@gen' keep their own layout. The 3D street draws `neighbourStreets` round it: ring 1 in full (plain-block standing
  characters), ring 2 as one plain block per tile, all in one block set; the hills ring only fills gaps (poles, erased).
  Neighbour views are built but never stored in `state.views`. Past the far land the horizon terrain carries on into the haze.
  Neighbour blocks pick `{x, y, street: {dx, dy}}`: hover names the street, double-click runs `goToStreet` (actions.js; lands on
  that tile), a single click does nothing and Z ignores them.
- **Traffic (2026-10-26):** `game/traffic.js` runs vehicles on civilized streets (none when natural/trails): right-hand lanes from
  `roadKind`, a 30 s signal cycle per junction (`junctionOffset` in roads.js, planet-wide so neighbours agree), gaps, red/amber stops,
  no box blocking, turns, stops for people. Lanes don't wrap: vehicles leave at the edge (`off`) and come back in where there is room.
  Since 2026-10-30 road traffic runs over the street + two rings of neighbours (`regionOf(view, near, 2)`, 200 × 130; `origin` = the street's
  top-left in it; `streetSpot`, `handOver`, `takeFromGround` and people work in street tiles); walking next door keeps the
  shared cars (`carryOver`). Roads never stop short in a block: `trimRoadStubs` (in buildView, looking into neighbours'
  `streetGround`) turns a dead-end run back to its junction into a grass 'verge' (save v16; ~300 ms more per street entry).
  Car parks (`game/parking.js`, in `streetGround`): ~1 in 6 lots facing a road, road tiles labelled 'car park' (pavement
  to walkers), bays two tiles deep with the car's nose at the front tile's middle, gates onto the kerb-side lane. Cars/taxis/vans/motorbikes park (20–90 s), pull out at a gate and drive a `route`
  (BFS over `traffic.turns`, re-planned each junction) to another car park; parked cars are off the lanes (`onRoad`).
  `ui/traffic.js` keeps one live traffic + crowd per street view for both 2D and 3D (real seconds, paused at tempo 0; not saved).
  No pop-ins (2026-10-31): road and flying traffic come and go only at the 5 × 5 area's edge; a car driving off parks in a
  free outer-ring bay (`goOff`); helix feet wait for room (≤ 10 s, `handOver` → null = full, false = off its map); nothing
  spawns at up-ramp feet. Highways: one network over the area (`linkHighways`/`stepHighways`/`carryHighways`): cars wait at a
  seam and move to the matching lane next door; only lanes starting at the outer edge refill; `v.offset` places each car.
  People (2026-10-31): one character per tile (`tileTaken`; `state.busy` = tiles under vehicles' stopping-distance boxes and
  walkers); landing/take-off flyers keep their tile; walkers keep right (`KEEP`), keep 0.15 / 0.22 (characters) / 0.3
  following, step aside (`dodge`), use corners one at a time (`ZONE`), wait to cross 0.4 back; turning vehicles wait while
  anyone is on the stretch their body will cover (`peopleAlong`). Stress-tested: 0 overlaps / 0 contacts.
  **Passers-by never vanish (2026-12-29, Rex; before, 355 of 432 did within a minute, at the edges of cells):** there is no `off` any more.
  - `joinCrowds([{ crowd, origin }])` links the cells that are out; at an edge `wayOver` finds the very same spot on the next cell's pavement and the person moves to its `people` (`p.crowd` = where they are, `p.home` = where
    they began, whose figures draw them). With no way on they turn back. Ask `wayAhead` what lies ahead: 'stub' = pavement that ends at water, a bush or a fence, where they turn round (`isEnd`).
  - `PAUSES` / `CHAT`: about 1 in 12 stands about at any time (phone, look round, stretch, two talking), beside the lots, never near a corner, crossing, gate, ramp or edge (`standAside`). Poses: poses.js.
  - Facing (Rex, 2026-12-31: no sidesteps, no moonwalks): `turnCrowd` (called by ui/traffic.js each step) turns `p.face` to the way someone really goes, judged from where they are drawn over `GAIT` 0.3 s,
    so they face round a big corner and aside to the spot where they stand about (before, they stepped there backwards: about 1 in 60 walking frames were a moonwalk); standing, waiting or held up
    they face their line (or `pause.face`). Jumps (a step to the next cell's tiles, `WAIT_BACK`) don't count (`LEAP`). Turns swing at `STEP_RATE` 9 rad/s. 'turnCrowd' test.
  - ui/traffic.js: cells over `CLOSE` 14 tiles away step every 0.1 s; those left behind rest in `resting` and carry on when you come back. All still go when you leave the street.
  - Aren walks out of sight (`IN_SIGHT` 36 tiles) before he leaves a street you are looking at.
  - crowdStays.test.js counts everyone at every step over nine cells.
  Crowd (`game/crowd.js`, 24/32/40 for Type 0/I/II+): walks sidewalk lines 1/6 tile in from each road, picks a way at block corners,
  waits at the kerb until the crossed road has red with 6 s to spare, never walks on water or off the map across a road. Drivers stop for it.
  No gridlock (2026-12-27): nobody enters a junction box without room past it, straight on or turning (`exitFull`); after a whole signal
  cycle of that a driver turns off another way (`detour`); of two side by side turning into one lane the front one lands further on
  (`turnSpot`); a driver whose turn is held up waits for it in the box when straight on is full; cars stop short of the walkers' line
  (`STOP_LINE`); people coming off the road don't queue for the corner's `ZONE`, can always go back to the kerb, and turn back after
  `GIVE_UP` even where they could still dodge. The 'traffic jams' tests run real streets with highways and crowd. Ramp cars use
  `Math.random`, so try several seeds when measuring.
  Nobody is placed where they could only cross roads (`isTrapped`: pavement ending at water both ways), and a driver off a ramp turns
  from the lane on that side when it has a turn (`rampPlan`), so nobody cuts across the ramp beside theirs.
- **Subway (2026-10-26):** `game/subway.js`, civilized streets only. Lines under every 2nd north-south road and every 3rd east-west road
  (planet-wide, so they run on into neighbours); north-south one level down (floor −1.6), east-west below (−3.3): everything is under
  y = 0, the bottom of the ground columns, so nothing shows from above. Stations every 24/30 tiles, centred mid-block; openings
  (an entrance + up to 2 glass skylights per side) only on park/coast tiles beside the platform: those tiles' ground columns, plants and
  park features are left out (`open` in street.js). East-west shafts never pass through a north-south box.
  Entrances (2026-11-04, Rex's photo of a ~75° one-tile stair): 4 opened tiles in the platform row (`ENTRANCE_LEN`, as near the
  station end as fits, `e.from`), glass canopy, low walls, lit sign post; 30° stairs (`STAIR_ANGLE`, `entranceFlights`) to a
  ticket hall (`HALL`, floor 0.1–1.4, inside the ground columns, under the entrance row + road, 6 tiles) with fare gates and
  ticket machines; then stairs + an up escalator at 30° to the platform (roof cut over it, concrete shaft on east-west lines).
  Platforms: tiled walls with a line-colour band, name signs, lights, benches, centre pillars. Open-ground runs are tried
  first, then runs mixing park/coast and building tiles (`e.indoor`: those stay closed; a street-end building tile gets a
  facade sign + small canopy over the sidewalk instead of the open canopy). Entrance, hall and lower flight must stay on
  the street's own tiles. Real Type I streets: ~64% of stations get one, every station fully inside its street; the rest
  are cut by the street edge (the neighbour's half is drawn without a subway). Characters still walk over opened tiles. Trains follow one
  timetable from planet-wide places (7 s run, 5 s dwell, cosine start/stop) on the street's live clock. Underground view (`ui/underground.js`):
  `layer.underground(on)` makes every material not under a `keepSolid` group faint (opacity 0.07, no depth write) and lifts the tunnel roofs.
- **Elevated railways (2026-10-26):** `game/elevated.js`, Type I+ only, on the roads the subway leaves out (odd north-south roads:
  monorail riding twin beams at 7.8–9.2 m, cars to 12 m; every third east-west road one past the subway's: suspended cars hanging
  14.1–17 m under beams at 17.4 m, above the monorail where they cross). Pylons (48 cm) stand on the centre line every 4 tiles, never in a junction or on a crossing (a bus each side
  still fits); stations are 24 m covered decks over the road edges (kept inside the kerb strip, so off the buildings), halfway
  between subway stations. Trains use subway.js `trainsAt` (any line with `spacing`, `stationAt`, `trainLen`, `phase`). 3D drawing
  for both railways is shared in `ui/three/rails.js` (`boxMeshes`, `railTrains`). No stairs up to the elevated stations yet.
- **Ramps across streets (2026-11-05, Rex's report of vanishing and clipping ramp cars):** every street near an interchange lists its ramps, so one
  ramp has several copies. `linkHighways` makes one street's simulation run each (`ownRamps`: first copy that leads somewhere; others get `canon`, drivers are handed over
  via `seamTo`), and `joinDeadEnds` gives paths ending with nothing further an `onto` lane (ramp past a street's edge, parkway cut at a T). `stepHighways` gives every street
  the road traffic, so neighbours' feet close the lanes under them and take and land cars (`shiftedLink`). Nobody is seeded on a ramp; only lanes starting on a street's edge refill.
  Drivers roll onto an up-ramp from up to 1.2 tiles short of its foot (`TAKE_UP_FROM`), same type and colour. 3D highway meshes (`vehicleMeshes`) refill from the live list each frame.
- **Roads that are cut off (2026-12-27):** nobody makes a U-turn. `goesOn` (traffic.js) = whether a lane leads off the map or up a ramp without
  ever turning round (`deadJunctions`, worked out once, again when a ramp closes road); drivers, routes, car-park gates and seeding all use it, so they
  turn left or right before a dead end. Highways likewise: `markDeadEnds` marks paths `cut`, drivers on them leave by an exit. Two long
  left-turners never enter one box face to face (`facingLeft`). Road density 1/10: at 1/7 the interchange street locked up within five minutes.
- **Curves at junctions (2026-12-27):** `roadCorners` (roads.js) lists the block corners where two roads meet; `addCorner` cuts them to `CORNER_R` 1 tile
  (all that fits: buildings stand half a tile back), in the shared road boxes, so 3D, 2D and `solids.js` agree. Past a street's edge `kindOf` asks the road
  grid, so kerbs, crossings and lights at a seam are there too. People walk `CORNER_IN` further in there (`roundCorner`, crowd.js); drivers turning right
  don't cut the corner while anyone stands on the asphalt inside the curve (`someoneOffKerb`; making them wait locked both up). A road that only turns (an L) has its outer side rounded too (`addOuterCorner`, `OUTER_R` 2).
  Where a highway's end ramp comes down at a junction it runs level for its last `LEVEL_END` 2 tiles (`T.levelEnd`; about 1 in 16 has no room), and the
  tiles beside the junction carry `rampArm`: an arm of that junction for kerbs, corners and lights (`kindOf`), closed to people. Only real grid roads
  are paved there. Its foot is half a tile into the crossing road, at that road's city width. Side by side, vehicles turn onto a ramp one at a time (`rampTurnTaken`).
  Ramps slide across a lane over `JOIN` 4-5 tiles at T-junctions and 4 at interchanges (`exitLen`, `joinLen`, with `TAPER`), never a kink. The rules still move vehicles along straight lanes and turn them at one point:
  only the drawn place follows the arc (`curveSpot`, `easeDrawn` → `v.drawn`; draw with `drawnSpot`, never `streetSpot`).
- **Highway junctions don't lock up (2026-12-27):** a vehicle's two axles follow its path (`highwaySpot`, `AXLE`; pass `len` and, past a path's ends,
  `branch` / `tail`): turned about its middle, a bus's tail swung into the next lane, whose driver waited for it. Nobody waits for the one beside them
  (`isBeside`); on a ramp or turning onto one (`isTurning`) drivers look along their own way (`clearRound`), not straight ahead into the oncoming lane;
  `lane.feeds` lets a merging driver see those about to cross a seam. Corner lanes have `bend`. After `LET_IN_AFTER` 6 s without a gap a joining driver is let in
  (`placesToHold`), or a steady stream shuts a ramp for good. Tested over 52 coastal junctions on 8 planets.
- **Interchanges over several streets (2026-12-27):** one street draws an interchange's ramps, others its decks, so both test against everything near:
  `hw.around` (every main deck within 60 tiles, full length) and all `hw.ramps`, drawn here or not. Never test only what this street draws.
  A crossing becomes an interchange only where both highways run on `THROUGH` tiles past it (before, 43 of 72 had a highway cut off short of it).
  Spirals (Rex, 2026-12-27: twice the radius, one smooth curve): helix radius 5, curve in 8, and the exit leaves 50° early so the slip road
  sweeps into the road with no S-bend. Two ramps splitting stay level until their decks are `apart`, or one's wall sinks into the other's deck;
  a ramp that carries on from another is not beside it (`onRampPiece`), or both lose their walls at the joint. Slip roads stop at the city road.
  `clearUnderHighways` runs last in buildView and flags tiles from the drawn boxes: `headroom`, `noTree`, `noPlant`, `noFeature`; kerbs, lamps, plants and
  big trees obey it. Main-road piers stand on the double yellow line. Bridges are asphalt on a concrete slab.
- **Elevated lines over cut roads (2026-11-05):** beams, stations and trains all follow the planet-wide plan (`planLineSpan`), also over a beach or trimmed road, so no train runs past its beams.
- **Day and night (2026-12-26):** streets only; starts at 14:00 (the old fixed light), 480 s a day, not saved. `buildStreet`'s `update` sets the
  lights and `air()` gives scene.js the sky/haze colour. Brick (`NAMES.bld`) and `glass` block sides get an emissive window mask
  (`windowPixels`); the shader hashes each pane's place against the lit share, so no extra meshes. Glass in `LAMP_GLASS` is a lamp: always lit after dark.
  Uniforms are shared by all layers, so `rebuild()` turns them off first. Natural streets light only their campfires.
- **Tides (2026-12-29, `game/tide.js`; phase 1 of OCEAN.md):** two highs a day, 12.42 h apart, by `clockDays()` (daytime.js: days run on, so highs come later each day; first high 17:00).
  For show only: rules, paths, solids and saves don't know of it. `tideRange` 0.3-0.45 blocks by planet; 0 for lava and ice. `isTidal(cell)` = sea and harbour, never canals.
  - The meshes never change: `setTide` moves shared uniforms. The water's `bed` attribute is (bed height, share of the tide felt), the ground's colours carry that share as a fourth number
    (`groundMaterial` darkens sand below `wetLine`). `tidalIn` blends the share across a tile, so a canal slopes into the sea. Smooth planets leave the share out: still sea.
  - Beaches: where sand meets the sea, `beachBed` (streetTerrain.js) is gentle between `TIDE_MAX` above and below the middle, all inside the water's tile. Raise `TIDE_MAX` and `BEACH` together. Other shores keep their steep banks.
  - In 3D ask `walkAt(x, y, tide)`; `stand()` says `water: false` on sand the tide has left, so people stand and walk there instead of rowing or swimming (the rules still call it water).
  - Blocks and the 2D map: "The sea in Blocks and on the map" below. Building a beach cell's ground takes ~15% longer (41 → 47 ms, in steps).
- **Waves (2026-12-29, `game/waves.js`; phase 2 of OCEAN.md, Smooth only):** four swells out at sea; from `SHORE.reach` 6 tiles off land they turn to it, rise, break and run up the beach. For show only.
  - `three/waves.js` writes the shader from the numbers in game/waves.js; the sums themselves stand in both, so change them together. Time is `clockDays()`, so tempo 0 stops the sea; `LOOP` 240 s repeats without a jump.
  - No cracks: a height is worked out at a tile's four corners and blended (`waveIn`), so fine and coarse tiles share their edge. Never move the water by a sum at the vertex itself. An open tile is drawn as two
    triangles: pass `isSquare`. `waveHeight` (three/waves.js) is the height as drawn, fading included: within 0.007 blocks of the picture.
  - The mesh carries `coast`, `open` (at the four corners) and `inTile` in bytes, from `terrain.coastAt`. Bridges count as land there (far streets know of none), which keeps waves under decks: 1 + `TIDE_MAX` + the highest wave stays below 1.8.
  - `openness`: sea 1, port waters 0.5, harbour 0.15, canals and ice 0 (glints only). Lava: a quarter of the speed, lower (`PACE`). The waves lie down 70-130 tiles from the camera and at the edge of the drawn land.
  - Foam, bands and glints are painted per dot in the shader and fade before they get finer than the screen. Drawing costs ~1 ms more at 1920×1080 with sea all over; preparing a cell's ground 12-23% longer, steps under 10 ms.
- **Afloat (2026-12-29; phase 3 of OCEAN.md, Smooth only):** `rideOn` (waves.js) gives how high a hull lies and how it slopes: the mean and the slope of the water under it, so a long ship hardly moves.
  - People: `layer.people.ride(x, y)`, null where they stand on something; `floatAt` (streetTerrain.js) lets them down gently in the shallows. Only the drawn figure and boat move (`e.drawn`); `e.at` stays on still water,
    as the camera follows it (`placeOf`) and would bob.
  - Ships and tugs: `swayOf` (three/shipTraffic.js), on top of the tide. Within `SLACK` 3 tiles of its berth a ship is held by its lines and only follows the tide, or the cranes would miss. What a ship carries has its `berth` and
    takes the same sway. The waves are known only where cells are drawn in full: ships further off lie level.
  - `portWork(p, base, t, tide)`: loads, hooks, loading arms and the gangway's end follow the ship. Tests run the cranes at the highest and lowest tide. The 2D map leaves `tide` out.
  - Cost: ~0.35 ms a frame with 40 people in the water and 14 vessels.
- **The sea in Blocks and on the map (2026-12-29; phase 4 of OCEAN.md):**
  - Blocks: water is one flat sheet (`three/blockSea.js`) between the block columns, not cubes; frozen seas stay cubes. Every street in Blocks so makes a `streetTerrain` too, asked only for its water (`sea` in street.js);
    `ground` stays null, so people take the tile's height plus the tide. No rolling, no bared sand: the banks are walls. `BLOCK_WAVES` (three/waves.js) draws ripples in the blocks' own pixels and foam in squares of 1/16 tile.
    The tide fades out over the last 30 tiles of the drawn land, past which the block sea stands still.
  - 2D map, from `DETAIL` on; zoomed further out the picture stands still. Both styles show the same beach edge as 3D (`waterlineAt`), breakers by the same waves (`crestFrom`) and glints; someone on bared sand stands (`isBared`, shoreline.js).
    Blocks: `drawSea` (streetLayers.js) goes over the kept cell pictures, tile side by tile side. Smooth: `ui/smoothSea.js`. smoothCell.js leaves the sea's shore tiles out of `ground` (only what never falls dry is painted there,
    against seams) and returns them as `shores`; `drawShores` paints them again when the tide has moved `STEP`, one cell a frame; breakers are lines of equal distance from the land (`contour`), cut into stretches by when their wave comes.
  - Cost: map 0.1-0.4 ms a frame, in Smooth for each cell with a coast; the sheet 6 ms a cell, 42 ms for 9 far cells, steps under 5 ms.
- **Coasts and biomes across streets (2026-12-26):** `addCoast` follows the planet's coastline on sea streets, `blendBiomes` mixes park/sand colours
  9 tiles in from a different biome. Both work in planet-wide tiles; terrain.test.js checks real neighbouring streets.
- **Highways (2026-10-26):** `game/highways.js`, Type I+. Over every 8th north-south road (deck top 6.6 = 19.8 m) and every 6th
  east-west road (8.4 = 25.2 m), both main roads: 4 lanes (2 each way, median barrier, lane dashes, edge lines, asphalt on a
  concrete slab), widening to 6 inside an interchange (merging lanes). Hammerhead piers on the centre line clear of junctions;
  noise barriers along the approaches; sign gantries (CITY / EXIT) and a VMS before each exit (`signs`, painted on canvases in 3D).
- **City roads and highways (2026-11-01, ADR [[0011-g-code-city-roads]]):** a city = a planet city cluster at civ 1
  (`cityStreetAt` in world.js; same for every civ, so the layout depends on the planet alone). There side streets have 4 lanes
  and main roads 6 (`roadWidthAt`/`roadStartAt`, `cityBase(frame)`; centre lines unchanged, width changes only inside a junction
  box; save v18). Highways get a third lane each way (`which: 'third'`, at `LANE.merge`) through city streets: `citySpans` in
  highways.js (small planets only since 2026-12-29) = whole city streets minus 50 tiles (`CITY_CLEAR`) round any highway crossing and `NODE_REACH` from stem ends,
  scanned 26 streets each way so every street agrees; tapers (8 tiles, `LANE_TAPER`) start 5 tiles in from a seam (`CITY_IN`,
  drivers plan exits 4 tiles ahead) and never cross one. Connectors (`hw.links`, kind 'ramp', `city: true`, main speed) are a
  diverge off the outer lane and a merge back; they are not in `hw.ramps` (not drawn as ramps). Neighbours in the traffic
  network use `mainLanesOf(hw)` (keeps the connectors, re-pointed at the lane copies); third lanes that start mid-street
  (`fromLink`) never refill. Deck: `road.spans` → `deckHalfAt`. Coastal parkways have no third lane.
- **Stack interchange (2026-10-26):** `game/interchange.js` (after Rex's multi-level interchange sheet). Per way in: a trunk off the
  outer lane at 30 tiles splits into a right turn (quarter turn to the crossing highway's merging lane; 35° round a branch
  spirals down a helix in the corner park to the ground road below, where `handOver` gives the vehicle to street traffic) and a
  left flyover (out right, then over the middle in an X: north-south ones at 11.5, east-west at 10). Ramps stay level while on a
  main deck and reach the target level before joining, so no deck sits on a deck; tests check every pair of ramps and decks.
  Grades: right turns 10%, helixes ~10%, flyovers ~35% (streets are small). `interchangeLand` (buildView, save v13) clears lots
  within 30 tiles and every street but the two highway main roads within 23. Elevated lines are kept out of interchanges
  (monorail on north-south roads 3 and 5 of every 8, suspended on east-west road 3 of every 6); the east-west subway moved to
  roads 1 of every 3.
- **Flying cars (2026-10-26; free out of town 2026-12-29):** `game/skyTraffic.js`, Type II+. **Over a city** (`isTown`: `cityStreetAt` with the realm's civ, less its port) only lanes over every 2nd road: north-south at 13.5
  (40.5 m, over the top flyovers), east-west at 15.5, a second tier 4 higher from Type III; keep right, ≥ 6 tiles apart. A turning car hovers over the crossing while it climbs/drops (3 blocks/s) and reserves a
  zone there (a car only turns when its zone is clear). A lane covers `[from, from + length]` of its road, the stretch that is city; `fromEdge` / `toEdge` = it goes on past the area's edge.
  **Anywhere else** no lanes: a flight (`v.free`: `way`, a point a tile) is one curve in any direction, cruising at 26-34 (`FREE_FROM`). It is planned whole (`launch`) and begun only if it is off the ground, cities, lots and
  crane tops and clear of every other flight all the way; else the car asks again every 0.5 s, waiting at its lane's end. `to` = the lane it joins, null = off the area. Nobody crosses a city off the lanes.
  Tests check that no two vehicles' boxes ever touch and nobody jumps. ADR [[0010-g-code-city-transport]].
- **Obstacles and trees (2026-10-26):** `game/obstacles.js`: trees, bushes, cacti and fountains are solid (`tileCost` Infinity,
  hero `move` refused, flyers pass); only dressed streets (`view.look`) have them, so bare test maps stay open. Bushes, cacti and
  fountains (`lowObstacles`) also keep the sidewalk crowd off; bushes/cacti never grow beside a road. `clearSpot` keeps the hero
  (`enter`) and generated NPCs (`buildView`) from starting inside one. Plants and park features are placed from `view.seed` in
  3D too, so drawing and rules agree. `plantLook(kind, seed)`: size 0.8–1.3 (bushes 0.75–1.1), 5 leaf shades, 12% of oaks and
  bushes in autumn colours, blossom pinks, 3 barks.
- **Far land (2026-10-30):** `game/farLand.js` fills every street round the drawn ones (and missing near ones past a pole)
  out to 7 × 10 streets (280/260 tiles; the horizon terrain carries on past it) with coarse cells (4 × 6.5 tiles) from the planet map, an
  ice cap past the poles, and road / highway (coastal-network stems) / elevated strips over flat dry land, so nothing is cut
  at the drawn edge. Across the outermost streets whole buildings thin out (`farKeep`: all at their inner edge, ~1% at the outer). The old
  14-tile landscape ring is only used off-planet (`farLand` returns []). Not done: ring-2 trains still vanish at street edges.
- **Horizon (2026-10-26):** `ui/three/horizon.js` draws the neighbours' elevated railways (trains on the shared timetable,
  `line.offset`) and highways + interchanges (cars on lanes and ramps, from the shared network) over ring 1
  (full detail) and ring 2 (structure only), as one instanced set moved out by each street's offset. Each interchange is drawn
  once (`crossingKey`, `skip`); with neighbours drawn the current street's main decks stop at its edges (`past: 0`). `buildStreet`
  lists `around(1)` / `around(2)` once. A street now builds in ~0.26 s (horizon ~0.13 s): 292 meshes, 140k instances.
- **Block textures (2026-10-26, 64×64 since 2026-10-30):** `TILE` is 64 (was 32, before that 16): bevelled bricks, four-pane windows with frames, lintels and sills, gravel
  roofs with vents and skylights, asphalt aggregate and tar patches, pavement layers on road sides, grass blades, pebbles, wood
  furrows, reflecting glass, brushed metal, bevelled stone. Patterns lay out on the 32-grid via `u(n)` (`U` = 2) while lines (mortar, cracks, frames) stay 1 px, so the extra size is extra detail; speck counts scale with `AREA`.
  The 2D map draws tiles at its own 16 px (`drawImage(..., T, T)`); sprites stay 16×24.
- **Height bands (2026-10-26):** things that cross over junctions keep their own bands, bottom to top: monorail (elevated.js `BANDS`),
  suspended railway, north-south highway, east-west highway, flyovers (east-west then north-south), north-south sky lane,
  east-west sky lane. A test in elevated.test.js
  checks every crossing pair (with a truck on a deck, a bus in the sky); change one height and re-run it.
- **Speed (2026-10-26):** all street simulation (roads, crowd, highway, sky) costs < 0.1 ms a frame. Render fps NOT measured: the
  browser pane throttles frames (8 fps seen while hidden); measure in a normal browser window.
  Drawing cost can be measured in the pane (2026-12-27): own renderer, render + `readPixels` in a loop, take the median. A real street 9.7 ms,
  a smooth planet 5.1 ms, a block planet 4.1 ms (1920×1080, AMD Radeon graphics; drawing only, no game or page work).
- **Suns can't be entered** (`canEnter`). 3D clicks: `userData.solid` swallows, `userData.pick` gives a tile, anything else passes through.
- Hunters (relation ≤ −2) run at the controlled character until they win, or lose decisively (`endHunt`, relation back to −1); a close loss keeps the hunt on.
- `Empower` caps at the last tier (High Multiverse) and stats at 99. Relation is clamped to −3…+3. Street (L=0) is the deepest layer.
- Each layer's NPCs start at its `BASE` tier + 0–2; the hero stays City Block level, so from Planet up the card says "Tiny at this scale".
- `innerHTML` is used for the card, tooltip and breadcrumb. Every character text field goes through `esc()` there;
  any new text you add to those strings must too (the log and canvas use textContent/fillText and are safe).
- Map tiles/sprites use game colours; canvas labels and selection use theme ink/paper/accent (refreshed on `THEME_EVENT`).
- Layout (ADR [[0008-g-code-full-window-realm-view]]): the map fills the window (`.stage`; the page never scrolls) and the UI
  floats over it: top bar (G_Code | Layer | Realm | Search, Theme + path), story panel (left), side panel (right; tabs Character
  = dossier + actions, Realm, World), control bar (bottom, hint above). `ui/hud.js` runs tabs/folding and sets `--hud-top` /
  `--hud-bottom`. All of it starts hidden (`body[data-hud-hidden]`, set in index.html so nothing flashes): CSS hides it with
  `visibility`, not `display`, so the sizes and `--hud-top`/`--hud-bottom` stay right; hiding blurs focus inside and closes Search/Theme.
  A mouse click on empty ground never toggles the HUD (orders and the Realm panel use it); a finger tap does, 300 ms late so a double tap only zooms. Phones (≤760px): side panel = bottom sheet with a Story tab. Always opens in 3D (no V key or 3D button since 2026-10-30): the 2D map
  `#c` becomes a minimap when `body[data-minimap]` is set; if Three.js fails to load it stays full-size and the hidden `v3` retry button shows. Element ids are unchanged. Checked at 1366×768 and 375px: no scroll, every control reachable.
- Mobile: tooltip and double-click zoom need a mouse; pad and Zoom buttons work on touch. UNVERIFIED on a real phone.

## Zooming between layers (2026-12-27, ADR 0020)
- The game changes layer at once (`actions.js`); only the 3D view takes its time. scene.js `leave` → `leaveFrame` → `arrive`: the camera flies
  at the tile, the last frame is kept as a picture over the canvas, the next layer is built behind it, the picture fades, the camera settles.
  Only one layer is loaded at a time. Camera places and the picture: `three/crossing.js`; which way and which tile: `game/zoom.js`.
- Seams (`three/veil.js`): an overlay above the picture, painted once per crossing and moved by CSS: clouds in the planet type's cloud colour over a
  street, the glow of a planet's air or of the tile's colour in space, a bubble skin round a universe. `veilFor` picks by the inner realm's depth.
- Wheel (`ui/wheel.js`): scrolling in shrinks the view round the thing under the pointer (`zoomOnto`), so it stays there; the controls' own zoom
  slid past things further off. ~3 notches past a limit cross (`wheelPush`); a layer takes ~30 notches in, ~15 out. Enters only things
  (`thingsOn`: planets, stars, clusters, filaments; any tile of a planet or multiverse), the nearest within 12% of the view's height. `glideIn` / `glideOut`
  tell the story nothing; `arrive()` does after 2 s of rest. `Z` / `X` tell it at once, as before.
- `wheelLimits()` is null while crossing, flying or in the island viewer. The game's view changes a frame before the scene notices: check `builtFor`.
- No crossing (a plain cut) to a neighbouring street, another multiverse, or with the system's "reduce motion" on.
- While leaving, the old layer stands still and takes no clicks: `state.view` is already the new one, so its characters and cars are gone.
- A layer may give `focus(x, y)` when the thing on a tile moves (planets on orbits). `look.globe` makes the camera fly round, not through.
- Streets are built in steps (`streetSteps` in street.js, `runSteps` in game/steps.js), ~25 ms of them a frame behind the picture (`buildOn`); a plain cut
  runs them all at once. Put a `yield` round anything new that takes over ~50 ms. The build starts over if the player goes on or changes the art style.
- `holdTraffic`: a street's traffic waits while the 3D view is on its way there, or the minimap would make all 24 neighbours in one go. The wheel
  makes them in spare moments while it closes in on a planet's tile (`readyStreets`).
- Measured in the browser pane (dev server): longest freeze entering a street 0.17-0.22 s (was 1.4-2.0), a crossing ~2 s, 3-5 s into a new street.
  The pane caps frames near 31 fps, so check smoothness in a normal browser window. UNVERIFIED there, as is "reduce motion".

## Working rules for this folder
- Build in the slices listed in TASKS.md; ask before adding any dependency not already in package.json (Three.js is pre-approved).
- Before saying done: `npm test`, `npm run lint`, `npm run format:check`, `npm run build`, then the dev server (breadcrumb + console); stop it when done.
