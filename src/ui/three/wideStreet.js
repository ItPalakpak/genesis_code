// The street layer in 3D: one scene for the whole street (game/street.js, 11 × 11 cells) and some land past it, centred on its
// middle cell, so nothing is built again when the player walks from cell to cell. The cells round the camera are drawn in
// full; the others in simple shapes, in batches (game/viewRange.js). `later` keeps that so as the camera goes about, a little a frame.
import * as THREE from 'three';
import { W, H, NAMES, MIDDLE, plainBase, streetFrame } from '../../game/world.js';
import { GROUND, tileToWorld } from '../../game/space.js';
import { STREET_FIGURE_SIZE, onWater } from '../../game/figure.js';
import { gaze } from '../../game/state.js';
import { groundInSight } from '../../game/ground.js';
import { readyAround } from '../../game/street.js';
import { farLand } from '../../game/farLand.js';
import { planSkyLinks, skyFootprints } from '../../game/skyIslands.js';
import { isUnderFootprint } from '../../game/skyLift.js';
import { SHORE, rideOn, wavePace } from '../../game/waves.js';
import { farGround } from '../../game/farGround.js';
import { horizonTerrain, terrainHeightAt } from '../../game/mountains.js';
import { DAY_SECONDS, airColour, lightAt, litShare, sunDirection } from '../../game/dayNight.js';
import { NEAR_RINGS, FULL_RINGS, OUTER_HALF, batchOf, cellsRound, drawnCellAt, drawnCells, fullCells } from '../../game/viewRange.js'; // prettier-ignore
import { WAIT } from '../../game/steps.js';
import { isTidal, tideAt, tideRange, wetLine } from '../../game/tide.js';
import { stepDayTime, dayTime, clockDays } from '../daytime.js';
import { liveTraffic } from '../traffic.js';
import { airTrafficGroup } from './airTraffic.js';
import { cabinGroup } from './cableCar.js';
import { discard } from './discard.js';
import { daylight } from './env.js';
import { folkGroup } from './folk.js';
import { venueLifeGroup } from './venueLife.js';
import { shipTrafficGroup } from './shipTraffic.js';
import { skyGroup } from './sky.js';
import { skylineSteps } from './skyline.js';
import { farLandGroup, farStreets, fullStreet, horizonMesh, layFarStreet, layStreet, seeThrough, skyIslandGroup } from './street.js'; // prettier-ignore
import { vehicleGroup } from './traffic.js';
import { setTide } from './tide.js';
import { setWaves, waveHeight } from './waves.js';
import { setWindowLight } from './windows.js';

const UP = new THREE.Vector3(0, 1, 0);
const WARM_MS = 4; // of each frame, until everyone's ways about the street are worked out (game/solids.js warm)
const LOOK_EVERY = 200; // ms between looks for land made meanwhile
const CLOSE = 130; // tiles the camera looks: from further off full detail does not show, so it stays where it is
const ORIGIN = [MIDDLE * W, MIDDLE * H]; // the corner of the middle cell, in street tiles
const BOAT = { len: 0.6, beam: 0.4 }; // tiles of water a rowboat or a swimmer rests on

const idOf = ({ dx, dy }) => dx + ',' + dy;
const GIANT_ROOM = 12; // tiles: a giant tree's crown, and more, round what is kept clear

// The cells of the street in the scene. `land`: their views as they are made (ui/outerStreets.js); `changed()`: called
// when what is drawn has changed.
function cellsOf(world, land, scenery, changed) {
  const { civ, seed, look, road, groundAt } = scenery;
  const cells = drawnCells().filter((cell) => land.has(idOf(cell)));
  const batches = Map.groupBy(cells, batchOf);
  const full = new Map(); // cell id → { group, ground }, drawn in full
  const far = new Map(); // batch → { group, ids (of the cells in it) }
  const [laid, laidFar] = [new Map(), new Map()];
  let from = null; // the cell the camera is over
  let isUnder = false; // the underground view is on
  const stale = new Set(); // cells drawn in full that are to be drawn again (keepOff)

  // What the smooth ground of the cell drawn in full at a spot answers (game/streetTerrain.js).
  function askGround(what, x, y, tide) {
    const [dx, dy] = [Math.floor(x / W), Math.floor(y / H)];
    return full.get(dx + ',' + dy)?.ground?.[what](x - dx * W, y - dy * H, tide);
  }
  const isHere = (cell) => land.has(idOf(cell));
  function laidFull(cell) {
    const id = idOf(cell);
    if (!laid.has(id)) laid.set(id, layStreet({ view: land.need(id), ...cell }, civ, scenery.keepOff));
    return laid.get(id);
  }
  function simple(cell) {
    const id = idOf(cell);
    if (!laidFar.has(id))
      laidFar.set(id, layFarStreet({ view: land.need(id), ...cell }, civ, scenery.keepOff));
    return laidFar.get(id);
  }
  const besideOf = (some) => {
    const own = new Set(some.map(idOf));
    const round = new Map(some.flatMap((cell) => cellsRound(cell, 1)).map((cell) => [idOf(cell), cell]));
    return [...round.values()].filter((cell) => isHere(cell) && !own.has(idOf(cell)));
  };

  function put(into, id, unit) {
    if (into.has(id)) discard(into.get(id).group);
    into.delete(id);
    if (!unit) return;
    into.set(id, unit);
    world.add(unit.group);
    if (isUnder) seeThrough(unit.group, true);
  }

  // A cell in full; those round it that will be in full too are laid first, so the ground meets.
  function* drawFull(cell) {
    const beside = { full: [], far: [] };
    for (const { dx, dy } of besideOf([cell])) {
      const at = { dx: dx - cell.dx, dy: dy - cell.dy };
      const known = laid.get(idOf({ dx, dy }));
      if (known) beside.full.push({ ...known, ...at });
      else if (land.view(idOf({ dx, dy }))) beside.far.push({ ...simple({ dx, dy }), ...at });
      yield;
    }
    const unit = yield* fullStreet({ ...laidFull(cell), dx: 0, dy: 0 }, beside, cell, scenery);
    unit.group.position.set(cell.dx * W, 0, cell.dy * H);
    unit.group.userData.cell = cell;
    return unit;
  }

  // A batch with the cells `some` of it, and coarse land where the others will be. `isFull(id)`: drawn in full, so left out.
  function* drawBatch(batch, some, isFull) {
    const shown = some.filter((cell) => !isFull(idOf(cell)));
    const ids = new Set(shown.map(idOf));
    const missing = batches.get(batch).filter((cell) => !ids.has(idOf(cell)) && !isFull(idOf(cell)));
    const group = new THREE.Group();
    const streets = [],
      beside = [];
    for (const [cells, into] of [
      [shown, streets],
      [besideOf(shown).filter((cell) => land.view(idOf(cell))), beside],
    ])
      // prettier-ignore
      for (const cell of cells) {
        into.push(simple(cell));
        yield;
      }
    if (streets.length) group.add((yield* farStreets(streets, beside, scenery)).group);
    yield;
    if (missing.length)
      group.add(yield* farLandGroup(farLand(seed, look, civ, null, { road, groundAt, only: missing }), scenery)); // prettier-ignore
    return { group, ids, isWhole: !missing.length };
  }

  // Draws `wanted` in full instead of what is now, and puts it all in at once.
  function* change(wanted) {
    const ids = new Set(wanted.map(idOf));
    const added = wanted.filter((cell) => !full.has(idOf(cell)));
    const dropped = [...full.keys()].filter((id) => !ids.has(id));
    for (const cell of added) {
      laidFull(cell);
      yield;
    }
    const units = new Map();
    for (const cell of added) {
      units.set(idOf(cell), yield* drawFull(cell));
      yield;
    }
    const redrawn = new Map();
    const touched = new Set(added.concat(cells.filter((cell) => dropped.includes(idOf(cell)))).map(batchOf));
    for (const batch of touched) {
      const now = far.get(batch);
      const some = batches.get(batch).filter((cell) => now?.isWhole || now?.ids.has(idOf(cell)) || full.has(idOf(cell))); // prettier-ignore
      redrawn.set(batch, yield* drawBatch(batch, some, (id) => ids.has(id)));
      yield;
    }
    for (const id of dropped) {
      put(full, id, null);
      laid.delete(id);
    }
    for (const [id, unit] of units) put(full, id, unit);
    for (const [batch, unit] of redrawn) put(far, batch, unit);
    changed();
  }

  // The batch nearest to the camera that is not whole and whose land, and that round it, is made.
  function nextBatch() {
    const near = ([cell]) => Math.hypot((cell.dx - from.dx) * W, (cell.dy - from.dy) * H);
    const waiting = [...batches].filter(([batch]) => !far.get(batch)?.isWhole).sort((a, b) => near(a[1]) - near(b[1])); // prettier-ignore
    const isMade = ([, some]) => [...some, ...besideOf(some)].every((cell) => land.view(idOf(cell)));
    return { isDone: !waiting.length, batch: (land.isBroken ? waiting[0] : waiting.find(isMade))?.[0] };
  }

  return {
    // What the player sees on arriving at cell `at`: full detail round them, simple shapes round that, coarse land for the rest.
    *arrive(at) {
      from = at;
      const [inner, near] = [FULL_RINGS, NEAR_RINGS].map((rings) => cellsRound(at, rings).filter(isHere));
      for (const cell of near) {
        land.need(idOf(cell));
        yield;
      }
      const ids = new Set(near.map(idOf));
      yield* change(inner);
      for (const batch of batches.keys()) {
        const some = batches.get(batch).filter((cell) => ids.has(idOf(cell)));
        put(far, batch, yield* drawBatch(batch, some, (id) => full.has(id)));
        yield;
      }
    },
    // Never ends: full detail follows the camera first, then the batches still missing are drawn.
    *keepUp() {
      while (true) {
        if (stale.size) {
          for (const id of [...stale]) {
            stale.delete(id);
            const cell = full.get(id)?.group.userData.cell;
            if (!cell) continue;
            laidFull(cell);
            yield;
            put(full, id, yield* drawFull(cell));
            yield;
          }
          changed();
          continue;
        }
        const now = cells.filter((cell) => full.has(idOf(cell)));
        const wanted = fullCells(from, now).filter(isHere);
        const isNew = wanted.length !== now.length || wanted.some((cell) => !full.has(idOf(cell)));
        if (isNew && (land.isBroken || wanted.every((cell) => land.view(idOf(cell))))) {
          yield* change(wanted);
          continue;
        }
        const { batch } = nextBatch();
        if (batch) {
          put(far, batch, yield* drawBatch(batch, batches.get(batch), (id) => full.has(id)));
          changed();
          continue;
        }
        const until = performance.now() + LOOK_EVERY;
        const seen = from;
        while (performance.now() < until && from === seen) yield WAIT;
      }
    },
    // Keeps plants and park things out of what the sky lifts and sky ports take of the ground (game/skyIslands.js
    // skyFootprints), which is known once the islands are planned: the cells under them are laid and drawn again.
    keepOff(rects) {
      if (!rects.length) return;
      scenery.keepOff = (x, z, reach) => isUnderFootprint(rects, x, z, reach);
      const under = (cell) =>
        rects.some((r) => {
          const reach = r.half + r.wide + GIANT_ROOM;
          return Math.abs(r.x - cell.dx * W) < W / 2 + reach && Math.abs(r.z - cell.dy * H) < H / 2 + reach;
        });
      for (const cell of cells.filter(under)) {
        const id = idOf(cell);
        laid.delete(id);
        laidFar.delete(id);
        if (full.has(id)) stale.add(id);
        const batch = far.get(batchOf(cell));
        if (batch) batch.isWhole = false;
      }
    },
    lookFrom(cell) {
      if (idOf(cell) !== idOf(from)) from = cell;
    },
    underground(on) {
      isUnder = on;
      seeThrough(world, on);
    },
    // Where feet are at a spot of the smooth ground (tiles of the middle cell); null on anything built and far off.
    walkAt: (x, y, tide) => askGround('walkAt', x, y, tide) ?? null,
    isBared: (x, y, tide) => askGround('isBared', x, y, tide) ?? false,
    floatAt: (x, y, tide) => askGround('floatAt', x, y, tide) ?? 0,
    // How high the waves stand there; 0 far off, where no cell is drawn in full, and in blocks, whose sea does not roll.
    waveAt(x, y) {
      const [dx, dy] = [Math.floor(x / W), Math.floor(y / H)];
      const ground = full.get(dx + ',' + dy)?.ground;
      if (!ground) return 0;
      const [i, j] = [Math.floor(x) - dx * W, Math.floor(y) - dy * H];
      const t = ground.tileAt(i, j);
      if (!t.water) return 0;
      const corners = [0, 1, 2, 3].map((k) => ground.coastAt(i + (k % 2), j + (k >> 1)));
      return waveHeight(x - W / 2, y - H / 2, corners, !ground.hasShore(t));
    },
    ids: new Set(cells.map(idOf)),
  };
}

// ctx.landOf(offsets) starts making the cells of the street (ui/outerStreets.js), nearest first; ctx.civ is the planet's
// civilization level; ctx.artStyle 'smooth' or 'blocks' (ui/artStyle.js); ctx.changed() is called when `later` has changed the scene.
// It yields between its parts, so it can be built over many frames (game/steps.js); it returns the layer.
export function* streetSteps(view, _key, { landOf, civ, artStyle, changed }) {
  const { street } = view;
  const inSight = () => ({ dx: street.sight.i - MIDDLE, dy: street.sight.j - MIDDLE });
  const land = landOf(drawnCells(inSight()));
  const middle = land.need('0,0');
  yield;
  const { look, seed } = middle;
  const isSmooth = artStyle === 'smooth';
  const style = { smooth: isSmooth, outlines: true };
  const road = middle.g.find((c) => c.n === NAMES.road && !c.winding)?.c;
  const scenery = { seed, look, civ, road, isSmooth, groundAt: isSmooth ? farGround(seed) : null };
  const world = new THREE.Group();
  const cells = cellsOf(world, land, scenery, changed);
  yield* cells.arrive(inSight());
  yield;
  const beyond = farLand(seed, look, civ, cells.ids, scenery);
  yield;
  world.add(yield* farLandGroup(beyond, scenery));
  yield;
  const terrain = horizonTerrain(seed, look, scenery.groundAt, OUTER_HALF);
  yield;
  if (terrain) world.add(horizonMesh(terrain, isSmooth));
  yield;
  const islands = yield* skyIslandGroup(seed, look, civ, terrainHeightAt(seed), isSmooth);
  cells.keepOff(skyFootprints(yield* planSkyLinks(seed, look, civ, terrainHeightAt(seed)))); // planned already: no tree in a station
  yield;
  const skyline = yield* skylineSteps(seed, look, civ, isSmooth, islands.sights); // towers, railway, ships, planes… to the horizon
  world.add(skyline.group);
  yield;
  const light = daylight();
  const range = tideRange(plainBase(streetFrame(seed).base), look.liquid);
  let tide = 0;
  const washes = range ? SHORE.runUp * wavePace(look.liquid).high : 0; // the waves wet the sand above the tide's line
  const moveSea = (camera) => {
    setTide((tide = tideAt(clockDays(), range)), wetLine(clockDays(), range) + washes);
    setWaves(clockDays() * DAY_SECONDS, look.liquid, camera);
  };
  moveSea();
  const walkAt = (x, y) => cells.walkAt(x, y, tide);
  // How the waves carry someone in the water at a spot: rideOn's answer, or null where they stand on something.
  const ride = (x, y) => {
    const free = cells.floatAt(x, y, tide);
    if (!free) return null;
    const { rise, east, south } = rideOn(cells.waveAt, { x, y, ...BOAT });
    return { rise: rise * free, east: east * free, south: south * free };
  };
  const middleOf = ({ origin: [ox, oy] }) => new THREE.Vector3(ox - ORIGIN[0], 0, oy - ORIGIN[1]);
  const walkAtOf = ({ origin: [ox, oy] }) => (x, y) => walkAt(x + ox - ORIGIN[0], y + oy - ORIGIN[1]); // prettier-ignore
  const folk = folkGroup(middleOf, walkAtOf, isSmooth);
  const venueLife = venueLifeGroup(middleOf, isSmooth); // matches, races, bus riders, customers (game/venueLife.js)
  world.add(light, islands.group, vehicleGroup(ORIGIN, style), skyGroup(ORIGIN, style), folk, venueLife);
  world.add(airTrafficGroup(seed, civ, H, style)); // planes landing, taxiing, parked and taking off
  world.add(shipTrafficGroup(seed, civ, H, style, { tide: () => tide, waveAt: cells.waveAt })); // ships coming in, alongside and going out, with their tugs
  yield;
  world.add(cabinGroup(seed, civ, H, GROUND, style));
  yield;
  liveTraffic(); // sets off
  yield;

  const footing = groundInSight({ street, origin: ORIGIN });
  const stand = (x, y) => {
    const { x: px, z } = tileToWorld(x, y);
    const at = new THREE.Vector3(px, footing.standing(x, y) ?? GROUND, z);
    const cell = footing.cell(x, y);
    if (!onWater(cell)) return { at, up: UP, water: false };
    if (isTidal(cell)) at.y = walkAt(x + 0.5, y + 0.5) ?? at.y + tide;
    return { at, up: UP, water: !cells.isBared(x + 0.5, y + 0.5, tide) }; // on sand the tide has left, people stand
  };
  const daySky = '#' + new THREE.Color(look.sky).getHexString();
  const { x, y } = gaze();
  const start = stand(x - ORIGIN[0], y - ORIGIN[1]).at;
  return {
    world,
    later: cells.keepUp(), // full detail and the land still missing, a little a frame (scene.js)
    // Day and night (game/dayNight.js): the sun, the sky light and the windows. `eye`: the middle of what is in front of the camera, which looks `away` tiles far from `camera`.
    update(_dt, eye, away, camera) {
      if (away < CLOSE) cells.lookFrom(drawnCellAt(eye.x + W / 2, eye.z + H / 2));
      const { i, j } = street.sight;
      if (street.ground.need(i, j).solids.warm(WARM_MS)) readyAround(street, WARM_MS, gaze());
      folk.update();
      venueLife.update();
      skyline.update();
      for (const isle of islands.sights) {
        const near = Math.hypot(camera.x - isle.x, camera.z - isle.z) < isle.reach * 1.4 && Math.abs(camera.y - isle.y) < isle.reach; // prettier-ignore
        isle.detail?.(near); // an island drawn in full only close up
      }
      const time = stepDayTime();
      moveSea(camera);
      const now = lightAt(time);
      light.userData.setLight(now, sunDirection(time));
      setWindowLight(1 - now, litShare(time, civ));
    },
    air: () => airColour(daySky, dayTime(), look.oceanMode === 'underwater'),
    underground: cells.underground,
    sights: islands.sights,
    // How high the far land stands at (x, z) blocks from the street's middle, past the cells drawn in full, or null
    // (no planet round it): for someone walking or flying out there (ui/three/play.js).
    terrainAt: terrainHeightAt(seed),
    // Where tile (x, y) of the cell in sight is, and which way is up there.
    stand(x, y) {
      const { dx, dy } = inSight();
      return stand(x + dx * W, y + dy * H);
    },
    // What people need to be drawn: they stand on street tiles, `origin` being the scene's.
    people: {
      origin: ORIGIN,
      stand,
      solids: footing,
      walkAt: isSmooth ? walkAt : null,
      ride: isSmooth ? ride : null,
    },
    // The tile a click gives, as seen from the cell in sight: `pick` answers in the tiles of the cell or batch hit.
    pick(hit, pick) {
      let unit = hit.object;
      while (unit && !unit.userData.cell) unit = unit.parent;
      const point = unit ? hit.point.clone().sub(unit.position) : hit.point;
      const tile = pick({ ...hit, point });
      if (!tile) return null;
      const [base, more, sight] = [unit?.userData.cell, tile.street, inSight()];
      const [dx, dy] = ['dx', 'dy'].map((k) => (base?.[k] ?? 0) + (more?.[k] ?? 0) - sight[k]);
      return { x: tile.x, y: tile.y, ...(dx || dy ? { street: { dx, dy } } : {}) };
    },
    size: STREET_FIGURE_SIZE, // true scale: a 1.75 m person next to 3 m storeys
    look: {
      background: look.sky,
      // air that thickens with distance, like real haze: half at 300 tiles, sky colour by ~800, before the terrain's edge
      // (game/mountains.js TERRAIN.outer)
      haze: 0.0028,
      hazeOut: 0.0016, // thinner with the camera pulled right back, or the ground itself would fade; still sky at the edge
      // the wide sky islands hang up to ~2000 out, and the island viewer looks across them; the skyline's tallest further
      far: Math.max(3600, Math.ceil(skyline.top + 400)),
      // on the player, up with the ground they stand on (a mountain street's terraces)
      camera: [start.x, start.y + 24, start.z + 30],
      target: start.toArray(),
      edges: isSmooth ? 'filter' : null, // see fineEdges.js
      distance: [8, 300], // far enough back to see most of the street
      maxPolar: Math.PI * 0.47, // never look from under the ground
      maxPolarOut: Math.PI * 0.3, // pulled right back, look from over the mountains and islands, not from inside one
      spin: 0,
    },
  };
}
