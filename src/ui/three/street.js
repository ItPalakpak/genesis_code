// How a cell of a street is drawn in 3D, in full or from afar; wideStreet.js puts the cells together. Every tile is a column of unit blocks with pixel-art faces. The street's look (its planet and
// tile, game/streetLook.js) decides its trees, the land or sea round the city, the colour of the sky, boats on the
// water and the floating islands hanging far off in the sky. Building tiles carry structures (game/structures.js)
// on a paved plaza instead of plain towers.
import * as THREE from 'three';
import { NAMES, W, H } from '../../game/world.js';
import {
  GROUND,
  WALK_THROUGH,
  streetColumns,
  streetHeight,
  tileToWorld,
  plantLook,
  giantSize,
} from '../../game/space.js';
import { streetStructures, parkFeatures, featureCubes } from '../../game/structures.js';
import { fieldTile } from '../../game/fields.js';
import { streetRoads, BRIDGE_DECK } from '../../game/roads.js';
import { windingBoxes } from '../../game/windingBoxes.js';
import { crownFit, groundHeights, grownPlants, plantPlacer, plantStand, setBack } from '../../game/solids.js';
import {
  planSkyLinks,
  dressSkyIsland,
  describeSkyIsland,
  groundNear,
  islandGround,
} from '../../game/skyIslands.js';
import { SOIL, tileVariant } from '../../game/pixelPatterns.js';
import { streetTerrain } from '../../game/streetTerrain.js';
import { blockSet, addPlant } from './blocks.js';
import { blockSea } from './blockSea.js';
import { smoothStreetGround } from './smoothStreet.js';
import { smoothSkyIsland } from './smoothIslands.js';
import { flatsGroup } from './islandFlats.js';
import { islandLifeGroup } from './islandLife.js';
import { skyLinkGroup } from './skyLinks.js';
import { farSheet, farTrees, smoothHorizon } from './smoothFar.js';
import { crownOf, plantGroup } from './smoothNature.js';
import { giantGroup } from './smoothGiants.js';
import { cropGroup, featureGroup } from './smoothPark.js';
import { buildingGroup, windowsOf, proudBy } from './smoothBuildings.js';
import { joinedBoxes, tileUnder } from './joinedBoxes.js';
import { joinBoxes, mergeCubes } from '../../game/mergeCubes.js';
import { toon } from './toon.js';
import { PLAZA_COLOUR } from './detail.js';
import { signalGroup } from './traffic.js';
import { subwayGroup } from './subway.js';
import { streetSubway, dugTiles } from '../../game/subway.js';
import { foundationBoxes } from '../../game/foundations.js';
import { transportGroup } from './horizon.js';
import { boxMeshes } from './rails.js';
import { hasWaves } from '../../game/waves.js';
import { farKeep } from '../../game/farLand.js';
import { parkPathBoxes } from '../../game/urbanParks.js';
import { venueBoxesIn } from '../../game/venues.js';
import { levelLots } from '../../game/mountains.js';
import { streetLift, roadHeightAt } from '../../game/mountainRoutes.js';
import { parkingBoxes } from '../../game/parking.js';
import { airportBoxes } from '../../game/airports.js';
import { portBoxes } from '../../game/ports.js';
import { stationFootprints } from '../../game/elevated.js';
import { mountainRoadBoxes } from '../../game/mountainRoads.js';

const PLANT_CUBE = 1 / 3; // plant cubes are a third of a tile, so a tree fits on its tile
const PLAZA = ['stone', PLAZA_COLOUR]; // the paving under every structure
const DECK = { ...BRIDGE_DECK, thick: 0.2, asphalt: 0.05 }; // a bridge lane: 60 cm, asphalt on a concrete slab

// Trees, bushes and flowers on the park tiles, standing on top of each tile's column, each at its own size
// (plantLook, times a big tree's `size`; a giant has its own cubes). Placed from the map's own seed, as
// game/obstacles.js does, so characters walk round exactly these.
function addPlants(blocks, view, seed, { plants, groundOf }) {
  for (const plant of plants) {
    const p = tileToWorld(plant.x, plant.y);
    const ground = streetHeight(view.g[plant.y * W + plant.x], plant.x, plant.y, seed);
    const plantSeed = view.seed + ':' + plant.x + ',' + plant.y;
    const placed = plantPlacer(plant, plantSeed, view.g, groundOf);
    const place = (x, y, z, m, part) => {
      const at = placed({ x, y, z, part });
      return (
        at && m.makeScale(at.s, at.s, at.s).setPosition(p.x + at.x, ground + at.y + at.s / 2, p.z + at.z)
      );
    };
    addPlant(blocks, plant.kind, plantSeed, place, { x: plant.x, y: plant.y }, plant.giant);
  }
}

const AS_IT_IS = { across: 1, lift: 0 };
// The tile a click on something of a laid street picks (see offsetBlocks).
const pickTile = ({ dx, dy }, x, y) => ({ x, y, ...(dx || dy ? { street: { dx, dy } } : {}) });

// A street's rounded plants, for smoothNature.js plantGroup and smoothGiants.js giantGroup: each as big as its block plant and standing where it does,
// a tree's crown clear of the people walking past. Low plants keep inside their own tile as they are.
function smoothPlants(street, heightAt) {
  const { view, plants, groundOf, dx, dy } = street;
  return plants.map((plant) => {
    const seed = view.seed + ':' + plant.x + ',' + plant.y;
    const stand = plantStand(plant, seed, view.g, groundOf);
    const own = groundOf[plant.y * W + plant.x];
    const [x, y] = [dx * W + plant.x + 0.5 + stand.dx, dy * H + plant.y + 0.5 + stand.dz];
    const foot = heightAt(x, y) ?? own;
    const { s } = stand;
    return {
      kind: plant.kind,
      seed,
      small: stand.small,
      giant: plant.giant && { ...stand, sunk: own - foot },
      fit:
        stand.small || plant.giant || plant.kind === 'bush'
          ? AS_IT_IS
          : crownFit(stand, crownOf(plant.kind), own - foot),
      matrix: new THREE.Matrix4().makeScale(s, s, s).setPosition(x - W / 2, foot, y - H / 2),
      tile: pickTile(street, plant.x, plant.y),
    };
  });
}

// What stands on a laid street's natural ground besides the ground itself: plants, giants, crops and park things, in
// rounded shapes. Outlined only on the street itself: from here the neighbours' lines would hardly show, and they
// cost as much again as the shapes.
function smoothPark(streets, ground, look, outlines) {
  const plants = streets.flatMap((street) => smoothPlants(street, ground.heightAt));
  const [giants, others] = [plants.filter((p) => p.giant), plants.filter((p) => !p.giant)];
  const crops = [],
    features = [];
  for (const street of streets) {
    const { view, dx, dy, groundOf } = street;
    const corner = (x, y) => [dx * W + x - W / 2, groundOf[y * W + x], dy * H + y - H / 2];
    view.g.forEach((cell, i) => {
      if (!cell.crop) return;
      const x = i % W,
        y = (i - x) / W;
      const [cx, cy, cz] = corner(x, y);
      for (const b of fieldTile(view.g, x, y, `${view.seed}:${x},${y}`, look.water))
        crops.push({ ...b, x: cx + b.x, y: cy + b.y, z: cz + b.z, tile: pickTile(street, x, y) });
    });
    for (const { x, y, kind, turn, cloth } of street.features) {
      const [cx, cy, cz] = corner(x, y);
      const [backX, backZ] = setBack(view.g, x, y);
      features.push({
        kind,
        turn,
        cloth,
        x: cx + 0.5 + backX,
        y: cy,
        z: cz + 0.5 + backZ,
        tile: pickTile(street, x, y),
      });
    }
  }
  const group = new THREE.Group();
  group.add(
    plantGroup(others, { outlines }),
    giantGroup(giants, { outlines }),
    cropGroup(crops, { outlines }),
    featureGroup(features, { outlines, water: look.water }),
  );
  return group;
}

// Floating islands far out in the sky, 20 times wider than they are deep, their land dressed for this street's
// planet and civilization (game/skyIslands.js). They are landmarks: the fog leaves them clear. Scenery: no pick, so
// clicks pass through to whatever is behind. `sights` tells the island viewer (ui/sights.js) where each one hangs,
// how far it reaches and what it is. Each island has its way down to the ground: a sky lift or a sky ferry (skyLinks.js).
// It yields once an island is planned, and again once it is drawn.
export function* skyIslandGroup(seed, look, civ, groundAt, isSmooth) {
  const m = new THREE.Matrix4();
  const { isles, plans } = yield* planSkyLinks(seed, look, civ, groundAt);
  const sights = [];
  const group = new THREE.Group();
  const blocks = blockSet();
  const links = []; // each island's sky lift or sky ferry down to this street's ground
  for (const [i, isle] of isles.entries()) {
    const dressed = dressSkyIsland(isle, look, civ, { seed, groundAt, isles, index: i, plan: plans[i] });
    links.push({ lift: dressed.lift, ferry: dressed.ferry });
    yield;
    const depth = -Math.min(...isle.shape.cells.map((c) => c.bottom));
    const walk = islandGround(dressed); // for walking on it
    const trees = dressed.plants.map(({ kind, seed: own, x, y, z, size }) => {
      const s = PLANT_CUBE * plantLook(kind, own).scale * size;
      return { kind, seed: own, matrix: new THREE.Matrix4().makeScale(s, s, s).setPosition(x, y - 0.1, z) };
    });
    const onIt = new THREE.Group();
    const farWood = farTrees(trees, isSmooth);
    let nearWood = null; // the trees in full, once someone comes close
    // Close up (someone on it, or the camera over it), its trees drawn in full, as on the street below; far off the
    // simple ones. Smooth style only: the block style's are boxes either way.
    const detail = (on) => {
      if (!isSmooth || on === Boolean(nearWood?.visible)) return;
      if (on && !nearWood) {
        nearWood = plantGroup(trees, { outlines: true });
        nearWood.traverse((o) => {
          if (o.material) for (const mat of [o.material].flat()) mat.fog = false;
        });
        onIt.add(nearWood);
      }
      nearWood.visible = on;
      farWood.visible = !on;
    };
    sights.push({
      x: isle.x,
      y: isle.y,
      z: isle.z,
      depth,
      reach: isle.reach,
      groundAt: groundNear(isle.shape),
      surfaceAt: walk.surfaceAt,
      trunkAt: walk.trunkAt,
      detail,
      label: describeSkyIsland(i, isles.length, isle, dressed, look),
    });
    if (isSmooth) group.add(smoothSkyIsland(isle, dressed, look));
    else
      for (const b of dressed.boxes)
        blocks.add(
          b.name,
          b.colour,
          b.variant,
          m.makeScale(b.sx, b.sy, b.sz).setPosition(isle.x + b.x, isle.y + b.y, isle.z + b.z),
          null,
        );
    onIt.position.set(isle.x, isle.y, isle.z);
    onIt.add(
      flatsGroup(dressed.flats, isSmooth),
      farWood,
      islandLifeGroup(isle, dressed, look, civ, isSmooth),
    );
    group.add(onIt);
    yield;
  }
  if (!isSmooth) group.add(blocks.build());
  group.add(skyLinkGroup(links, { smooth: isSmooth, outlines: true }));
  group.traverse((o) => {
    delete o.userData.pick;
    if (o.material) for (const mat of [o.material].flat()) mat.fog = false;
  });
  return { group, sights };
}

// The crop on every field tile (game/fields.js), on top of the tile's column, its rows along the field's direction.
function addCrops(blocks, view, seed, look) {
  const m = new THREE.Matrix4();
  view.g.forEach((cell, i) => {
    if (!cell.crop) return;
    const x = i % W,
      y = (i - x) / W;
    const p = tileToWorld(x, y);
    const ground = streetHeight(cell, x, y, seed);
    for (const b of fieldTile(view.g, x, y, `${view.seed}:${x},${y}`, look.water)) {
      m.makeScale(b.w, b.h, b.d).setPosition(p.x - 0.5 + b.x, ground + b.y + b.h / 2, p.z - 0.5 + b.z);
      blocks.add(b.mat, b.c, 0, m, { x, y });
    }
  });
}

// Fountains, lamp posts and benches on park tiles without a plant.
function addFeatures(blocks, view, look, features) {
  const m = new THREE.Matrix4();
  for (const feature of features) {
    const [backX, backZ] = setBack(view.g, feature.x, feature.y);
    for (const c of featureCubes(feature, look.water)) {
      m.makeScale(c.s, c.s, c.s);
      m.setPosition(c.x + backX - W / 2, GROUND + c.y + c.s / 2, c.z + backZ - H / 2);
      blocks.add(c.mat, c.c, 0, m, { x: feature.x, y: feature.y });
    }
  }
}

// The street's structures, cube by cube, each on its lot's level (`lift`, game/mountains.js levelLots). Clicking a
// cube picks the map tile it stands over.
function smoothBuildings(streets, outlines) {
  const buildings = streets.flatMap(({ structures, lift, dx, dy, rows }) =>
    structures.map(({ cubes, rect }) => ({
      cubes,
      x: dx * W - W / 2,
      y: GROUND + (lift?.[rect.y * W + rect.x] ?? 0),
      z: dy * H - rows / 2,
    })),
  );
  return buildingGroup(buildings, { outlines });
}

function addStructures(blocks, structures, rows, lift) {
  const m = new THREE.Matrix4();
  for (const { cubes, rect } of structures) {
    const base = GROUND + (lift?.[rect.y * W + rect.x] ?? 0);
    for (const c of cubes) {
      const tx = Math.floor(c.x),
        ty = Math.floor(c.z);
      const tile = tx >= 0 && tx < W && ty >= 0 && ty < rows ? { x: tx, y: ty } : null;
      const wide = c.s + proudBy(c.s);
      m.makeScale(wide, c.s, wide).setPosition(c.x - W / 2, base + c.y + c.s / 2, c.z - rows / 2);
      blocks.add(c.mat, c.c, 0, m, tile);
    }
  }
}

// A block set that raises everything added by the lift of the tile under it (the matrix's position), so it stands
// on the street's terraced ground (game/mountains.js): `lift` per tile (y * W + x), or null. On road tiles it rides
// the road's smooth ramp instead (`roadAt(x, y)`, in tiles, when the roads climb), so markings, kerbs and lamps
// follow the deck. Neither: the set itself.
function liftedBlocks(blocks, lift, rows, g, roadAt) {
  if (!lift && !roadAt) return blocks;
  const up = new THREE.Matrix4(),
    m = new THREE.Matrix4();
  return {
    add: (name, colour, variant, matrix, tile) => {
      const px = matrix.elements[12] + W / 2,
        pz = matrix.elements[14] + rows / 2;
      const [x, y] = [Math.floor(px), Math.floor(pz)];
      const inside = x >= 0 && y >= 0 && x < W && y < rows;
      const h = !inside
        ? 0
        : roadAt && g[y * W + x].n === NAMES.road
          ? roadAt(px, pz)
          : (lift?.[y * W + x] ?? 0);
      blocks.add(
        name,
        colour,
        variant,
        h ? m.multiplyMatrices(up.makeTranslation(0, h, 0), matrix) : matrix,
        tile,
      );
    },
  };
}

// A road tile on a climbing road: soil up to just under the deck, and the deck itself, a thick slab tilted to the
// road's smooth heights at the tile's corners (`roadAt`), with the road's own surface on top.
const DECK_PROUD = 0.02; // wider than the soil it reaches into (smooth style), or their sides would flicker
const DECK_SLAB = 1.6; // thick enough to reach down past the soil's top under its lowest corner
function addRoadDeck(blocks, p, x, y, colour, variant, tile, roadAt, proud = 0) {
  const [nw, ne, sw, se] = roadAt.corners(x, y);
  const low = Math.floor(Math.min(nw, ne, sw, se));
  const m = new THREE.Matrix4();
  for (let level = 0; level < GROUND + low; level++)
    blocks.add(SOIL, '', variant, m.makeTranslation(p.x, level + 0.5, p.z), tile);
  const [sx, sz] = [(ne + se - nw - sw) / 2, (sw + se - nw - ne) / 2]; // rise per tile east and south
  const mid = (nw + ne + sw + se) / 4;
  m.makeRotationFromEuler(new THREE.Euler(-Math.atan(sz), 0, Math.atan(sx), 'XZY'))
    .scale(new THREE.Vector3(Math.hypot(1, sx) + proud, DECK_SLAB, Math.hypot(1, sz) + proud))
    .setPosition(p.x, GROUND + mid - DECK_SLAB / 2, p.z);
  blocks.add(NAMES.road, colour, variant, m, tile);
}

// A block set for the neighbouring street (dx, dy) streets away: everything added lands that far on, and its tiles
// say which street they are in ({ x, y, street: { dx, dy } }), so double-clicking one goes there (view3d.js).
function offsetBlocks(blocks, dx, dy) {
  const move = new THREE.Matrix4().makeTranslation(dx * W, 0, dy * H);
  const m = new THREE.Matrix4();
  const street = { dx, dy };
  return {
    add: (name, colour, variant, matrix, tile) =>
      blocks.add(name, colour, variant, m.multiplyMatrices(move, matrix), tile && { ...tile, street }),
  };
}

// One street in full: ground columns, structures, parks, boats. Returns the standing height of building tiles.
function addRoadBoxes(blocks, boxes, rows) {
  const m = new THREE.Matrix4(),
    turn = new THREE.Matrix4(),
    tilt = new THREE.Matrix4();
  for (const b of boxes) {
    const tx = Math.floor(b.x),
      ty = Math.floor(b.z);
    const tile = tx >= 0 && tx < W && ty >= 0 && ty < rows ? { x: tx, y: ty } : null;
    m.makeTranslation(b.x - W / 2, GROUND + b.y + b.h / 2, b.z - rows / 2);
    if (b.yaw !== undefined)
      m.multiply(turn.makeRotationY(-b.yaw)).multiply(tilt.makeRotationZ(b.pitch ?? 0));
    m.scale(new THREE.Vector3(b.w, b.h, b.d));
    blocks.add(b.mat, b.c, 0, m, tile);
  }
}

// A pier tile: a deck at street level over water (its own liquid; none when a sheet of water runs on underneath),
// paved like the road it carries (`colour`, `variant`).
function addPierTile(blocks, p, tile, water, colour, variant) {
  const m = new THREE.Matrix4();
  if (water) blocks.add(NAMES.water, water, 0, m.makeTranslation(p.x, 0.5, p.z), tile);
  const slab = DECK.thick - DECK.asphalt;
  m.makeScale(1, slab, 1).setPosition(p.x, GROUND - DECK.asphalt - slab / 2, p.z);
  blocks.add(DECK.name, DECK.colour, 0, m, tile);
  m.makeScale(1, DECK.asphalt, 1).setPosition(p.x, GROUND - DECK.asphalt / 2, p.z);
  blocks.add(NAMES.road, colour, variant, m, tile);
}

// Works out what stands where on a street, `dx, dy` streets away, before any of it is drawn: its structures (`tops` =
// the standing heights on them), how far its tiles rise (`lift`, `roadAt`), its subway, roads, plants and park features. The
// roads come with traffic lights, whose bulbs signalGroup switches (traffic.js).
// `keepOff(x, z, reach)`: whether something reaching that far from that spot (the street's 3D place, from the middle of its middle
// cell) would stand in a sky lift's station or a sky port (game/skyIslands.js skyFootprints): no plant or park thing is there.
export function layStreet({ view, dx, dy }, civ, keepOff = null) {
  const { look, seed } = view;
  const subway = streetSubway(view.g, seed, civ);
  const open = subway.openings; // tiles dug out down to a station: its stairs and skylights fill them
  const rows = view.g.length / W;
  const { structures, tops } = streetStructures(view.g, seed, civ);
  // on a mountain the ground rises in terraces (lots levelled); everything on the ground rises with it
  const lift = levelLots(
    streetLift(seed, rows),
    structures.map((s) => s.rect),
  );
  // roads ramp smoothly instead (game/mountainRoutes.js), where the ground rises at all
  const roadAt = lift ? roadHeightAt(seed) : null;
  const groundOf = groundHeights(view, lift, roadAt);
  const stations = stationFootprints(view.g, seed, civ);
  const roads = streetRoads(view.g, seed, { live: true });
  const grown = grownPlants(view, look, new Set([...open, ...stations.keys()]));
  const plants = keptOff(grown.plants, view.seed, dx, dy, keepOff);
  const features = parkFeatures(view.g, view.seed, grown.taken).filter(
    ({ x, y }) => !keepOff?.(...placeOf(dx, dy, x, y), 0.5),
  );
  return { view, g: view.g, seed, dx, dy, look, rows, subway, structures, tops, lift, roadAt, groundOf, stations, roads, plants, features, open }; // prettier-ignore
}

// Where tile (x, y) of the cell dx, dy cells from the middle one lies in the street's 3D coordinates.
const placeOf = (dx, dy, x, y) => [dx * W + x + 0.5 - W / 2, dy * H + y + 0.5 - H / 2];
// The plants whose leaves would reach into what `keepOff` keeps clear.
function keptOff(plants, seed, dx, dy, keepOff) {
  if (!keepOff) return plants;
  return plants.filter(({ x, y, kind, size = 1, giant }) => {
    const reach = giant
      ? giantSize(kind, `${seed}:${x},${y}`).reach + 1
      : WALK_THROUGH.has(kind)
        ? 0.3
        : 0.85 * plantLook(kind, `${seed}:${x},${y}`).scale * size + 0.3;
    return !keepOff(...placeOf(dx, dy, x, y), reach);
  });
}

// The laid streets' natural ground as one smooth surface (game/streetTerrain.js).
const terrainOf = (streets, outer, seed) =>
  streetTerrain(
    [
      ...streets.map(({ view, dx, dy, groundOf, roadAt, stations, roads, features, open }) => ({
        dx,
        dy,
        g: view.g,
        groundOf,
        ramp: roadAt, // climbing roads: the ground under them rides them
        shut: open,
        built: new Set(stations.keys()),
        decks: roads.piers,
        pads: new Set([
          ...features.map(({ x, y }) => y * W + x),
          ...view.g.flatMap((cell, i) => (cell.crop ? [i] : [])),
        ]),
      })),
      ...outer,
    ],
    seed,
  );

// Draws a laid street. `terrain`: the smooth ground, drawn on its own; without it the ground is block columns, and `sea` (the same
// surface, asked only for its water) is drawn on its own (blockSea.js); null for a frozen sea.
function addStreet(blocks, street, civ, terrain, sea) {
  const { view, seed, dx, dy, look, rows, structures, lift, roadAt, stations, roads, features, open } = street; // prettier-ignore
  const onGround = liftedBlocks(blocks, lift, rows, view.g, roadAt);
  const m = new THREE.Matrix4();
  for (const col of streetColumns(view.g, seed)) {
    const p = tileToWorld(col.x, col.y);
    const variant = tileVariant(col.x, col.y);
    const tile = { x: col.x, y: col.y };
    const idx = col.y * W + col.x;
    if (open.has(idx)) continue;
    if (terrain && isNatural(terrain, col.x + dx * W, col.y + dy * H)) continue;
    if (roads.piers.has(idx)) {
      addPierTile(onGround, p, tile, terrain || sea ? null : look.water, col.c, variant);
      continue;
    }
    if (sea?.tileAt(col.x, col.y).water) continue;
    if (roadAt && col.n === NAMES.road) {
      addRoadDeck(blocks, p, col.x, col.y, col.c, variant, tile, roadAt, terrain ? DECK_PROUD : 0);
      continue;
    }
    const built = col.n === NAMES.bld || stations.has(idx);
    // structures and station buildings stand on a plaza at ground level; soil fills under a lifted tile
    const h = (built ? GROUND : col.h) + (lift?.[idx] ?? 0);
    if (terrain) {
      const [, colour] = built ? PLAZA : [col.tex, col.c];
      blocks.add(SOIL, '', 0, m.makeScale(1, h - 1, 1).setPosition(p.x, (h - 1) / 2, p.z), tile);
      blocks.add('plaza', colour, 0, m.makeTranslation(p.x, h - 0.5, p.z), tile);
      continue;
    }
    for (let level = 0; level < h; level++) {
      const top = level === h - 1;
      const [name, colour] = !top ? [SOIL, ''] : built ? PLAZA : [col.tex, col.c];
      m.makeTranslation(p.x, level + 0.5, p.z);
      blocks.add(name, colour, variant, m, tile);
    }
  }
  if (!terrain) addStructures(blocks, structures, rows, lift); // else smoothBuildings draws them
  addRoadBoxes(onGround, roads.boxes, rows);
  addRoadBoxes(onGround, parkingBoxes(view.g, seed), rows); // car park bay lines
  addRoadBoxes(onGround, airportBoxes(seed, civ, rows), rows); // runway paint, lights, terminal, tower, hangars
  addRoadBoxes(onGround, portBoxes(seed, civ, rows), rows); // cranes, containers, tanks, terminal, lighthouse
  // on the smooth ground, roads on a mountain run along smooth curves at their own heights (game/mountainRoads.js); as
  // blocks they stay the tilted decks of their tiles
  if (terrain && lift) addRoadBoxes(blocks, mountainRoadBoxes(seed, rows, civ === null), rows);
  if (terrain) return; // smoothPark draws the rest
  addPlants(onGround, view, seed, street);
  addFeatures(onGround, view, look, features);
  addCrops(onGround, view, seed, look);
}

const isNatural = (terrain, x, y) => {
  const t = terrain.tileAt(x, y);
  return t.land || (t.water && !t.deck);
};

// The land out to the horizon with the planet's mountains (game/mountains.js horizonTerrain): one lit, flat-shaded
// mesh under the street's haze, rising out of the far land past the drawn streets.
function terrainMesh(terrain) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(terrain.positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(terrain.colours, 3));
  geometry.setIndex(terrain.index);
  geometry.computeVertexNormals();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  return new THREE.Mesh(geometry, material);
}

// A far street in low detail: one stretched plain block per tile, in the tile's own colour; at that distance colour is enough. Its
// buildings: farBuildings. They thin out towards the drawn world's edge (game/farLand.js farKeep), whole buildings at a
// time: the lot of one that no longer stands is bare ground. `dx, dy`: how many streets away this one is.
// On smooth ground (`terrain`) only what is built is drawn here; `sea`: see addStreet.
function addFarStreet(blocks, { view, seed, dx, dy, gone, lift }, terrain, sea) {
  const bare = view.look.groundColour;
  const m = new THREE.Matrix4();
  view.g.forEach((cell, i) => {
    const x = i % W,
      y = (i - x) / W;
    if (terrain && isNatural(terrain, x + dx * W, y + dy * H)) return;
    if (sea?.tileAt(x + dx * W, y + dy * H).water) return;
    const p = tileToWorld(x, y);
    const isLot = cell.n === NAMES.bld;
    const h = (lift?.[i] ?? 0) + (isLot ? GROUND : streetHeight(cell, x, y, seed));
    const colour = !isLot ? cell.c : gone.has(i) ? bare : PLAZA[1];
    blocks.add('plain', colour, 0, m.makeScale(1, h, 1).setPosition(p.x, h / 2, p.z), { x, y });
  });
  addRoadBoxes(blocks, windingBoxes(view.g, seed, { isPainted: false, rise: FAR_ROAD }), H);
  addRoadBoxes(blocks, parkPathBoxes(view.g, seed, { rise: FAR_ROAD }), H);
  addRoadBoxes(blocks, venueBoxesIn(view.g, seed), H); // stadiums, arenas and race tracks stand out from afar
}
const FAR_ROAD = 0.1; // blocks a far winding road lies above the lawn: less would flicker

// The buildings of a far street: the parts of them that show from afar, in their own materials and colours. Worked out
// once, in steps, as [{ mat, c, x, y, z (middle), w, h, d }] in the street's tiles.
const SHOWS = { long: 0.8, thick: 0.5 }; // blocks
function showsFar({ w, h, d }) {
  const [, middle, long] = [w, h, d].sort((a, b) => a - b);
  return long >= SHOWS.long && middle >= SHOWS.thick;
}
function* farBuildings(street) {
  if (street.buildings) return street.buildings;
  const buildings = [];
  for (const { cubes, rect } of street.structures) {
    const base = GROUND + (street.lift?.[rect.y * W + rect.x] ?? 0);
    for (const { mat, c, x, y, z, w, h, d } of mergeCubes(cubes).filter(showsFar))
      buildings.push({ mat, c, x: x - W / 2, y: base + y + h / 2, z: z - H / 2, w, h, d });
    yield;
  }
  // a port's cranes, stacks and sheds: its hooks and boxes are drawn from afar too (three/shipTraffic.js)
  for (const { mat, c, x, y, z, w, h, d } of street.port.filter(showsFar))
    buildings.push({ mat, c, x: x - W / 2, y: GROUND + y + h / 2, z: z - H / 2, w, h, d });
  street.structures = null; // thousands of cubes
  return (street.buildings = buildings);
}

// What a far street needs worked out before it is drawn: its buildings, the lots of those that no longer stand (`gone`),
// and how far its tiles rise; its trees, thinning out like the buildings, and the ground's heights;
// and for smooth ground `g`, where a lot without its building is land again.
export function layFarStreet({ view, dx, dy }, civ, keepOff = null) {
  const { seed } = view;
  const { structures } = streetStructures(view.g, seed, civ);
  const gone = new Set();
  for (const { rect } of structures)
    if (!farKeep(dx, dy, rect, seed))
      for (let ty = rect.y; ty < rect.y + rect.h; ty++)
        for (let tx = rect.x; tx < rect.x + rect.w; tx++) gone.add(ty * W + tx);
  const lift = levelLots(
    streetLift(seed, view.g.length / W),
    structures.map((s) => s.rect),
  );
  const [bare] = view.look.park;
  return {
    view,
    seed,
    dx,
    dy,
    structures: structures.filter(({ rect }) => !gone.has(rect.y * W + rect.x)),
    gone,
    lift,
    g: view.g.map((cell, i) => (gone.has(i) ? { n: NAMES.grass, c: bare } : cell)),
    groundOf: groundHeights(view, lift, lift ? roadHeightAt(view.seed) : null),
    port: view.g.some((cell) => cell.port) ? portBoxes(seed, civ) : [],
    plants: keptOff(grownPlants(view, view.look, new Set()).plants, seed, dx, dy, keepOff).filter(
      ({ x, y, kind }) =>
        !WALK_THROUGH.has(kind) && kind !== 'bush' && farKeep(dx, dy, { x, y, w: 1, h: 1 }, seed),
    ),
  };
}

// A far street's trees for smoothFar.js farTrees; `ground`: the smooth ground they stand on, if any.
const farTreesOn = (street, ground) =>
  smoothPlants(street, ground ? ground.heightAt : () => null).filter((p) => !p.giant);

const lambert = (settings) => new THREE.MeshLambertMaterial(settings);

// Moving parts of the street's structures (maglev pods, hover cars): a box each, gliding along its path.
function moversGroup(movers, rows, lift, smooth) {
  const group = new THREE.Group();
  const live = movers.map((m) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(...m.size),
      (smooth ? toon : lambert)({ color: m.colour, emissive: m.colour, emissiveIntensity: 0.25 }),
    );
    group.add(mesh);
    return { m, mesh };
  });
  const raised = (x, z) => lift?.[Math.floor(z) * W + Math.floor(x)] ?? 0; // the lot's level
  const toWorld = ([x, y, z]) => new THREE.Vector3(x - W / 2, GROUND + raised(x, z) + y, z - rows / 2);
  let t = 0;
  const place = () => {
    for (const { m, mesh } of live) {
      if (m.path === 'line') {
        const k = (1 - Math.cos(t * m.speed * 2)) / 2; // there and back, slowing at each end
        mesh.position.copy(toWorld(m.from)).lerp(toWorld(m.to), k);
      } else {
        const a = t * m.speed;
        mesh.position
          .copy(toWorld(m.centre))
          .add(new THREE.Vector3(Math.cos(a) * m.radius, 0, Math.sin(a) * m.radius));
        mesh.rotation.y = -a;
      }
    }
  };
  place();
  group.userData.tick = (dt) => {
    t += dt;
    place();
  };
  return group;
}

// The buildings' foundations (game/foundations.js), only there to see in the underground view.
function foundationGroup({ structures, lift, subway, rows }, style) {
  const group = new THREE.Group();
  const boxes = foundationBoxes(structures, { ground: GROUND, lift, dug: dugTiles(subway, rows) });
  boxMeshes(group, boxes, rows, { ...style, outlines: false });
  Object.assign(group.userData, { keepSolid: true, underground: (on) => (group.visible = on) });
  group.visible = false;
  return group;
}

const GHOST = 0.07; // how much of the street above still shows in the underground view

// The underground view: everything not marked `keepSolid` (the subway, traffic, crowd) turns faint and stops hiding
// what is behind it; turning it off puts every material back as it was.
export function seeThrough(world, on) {
  const solid = (o) => {
    for (let p = o; p; p = p.parent) if (p.userData.keepSolid) return true;
    return false;
  };
  world.traverse((o) => {
    o.userData.underground?.(on);
    if (o.userData.outline) o.visible = !on; // faint dark shells would only muddy the view
    if (!o.isMesh || solid(o)) return;
    for (const mat of [].concat(o.material)) {
      mat.userData.was ??= { transparent: mat.transparent, opacity: mat.opacity, depthWrite: mat.depthWrite };
      const was = mat.userData.was;
      mat.transparent = on || was.transparent;
      mat.opacity = on ? GHOST : was.opacity;
      mat.depthWrite = on ? false : was.depthWrite;
      mat.needsUpdate = true;
    }
  });
}

// Translucent geodesic biodomes and subsea transit conduit tubes for underwater cities.
function underwaterDomeGroup(rows) {
  const group = new THREE.Group();
  const domeMat = new THREE.MeshLambertMaterial({
    color: 0x4fc3f7,
    transparent: true,
    opacity: 0.38,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ringMat = new THREE.MeshLambertMaterial({ color: 0x0288d1 });
  const centres = [
    { x: 12, z: 12 },
    { x: 28, z: 12 },
  ];
  for (const c of centres) {
    const wx = c.x - W / 2 + 0.5;
    const wz = c.z - rows / 2 + 0.5;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(6, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5),
      domeMat,
    );
    dome.position.set(wx, GROUND, wz);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(6, 0.15, 8, 32), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(wx, GROUND + 0.1, wz);
    const beacon = new THREE.PointLight(0x80d8ff, 1.4, 16);
    beacon.position.set(wx, GROUND + 3, wz);
    group.add(dome, ring, beacon);
  }
  const tubeMat = new THREE.MeshLambertMaterial({
    color: 0x81d4fa,
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const tubeGeo = new THREE.CylinderGeometry(1.2, 1.2, 8, 16, 1, true, 0, Math.PI);
  const tube = new THREE.Mesh(tubeGeo, tubeMat);
  tube.rotation.z = Math.PI / 2;
  tube.position.set(20 - W / 2 + 0.5, GROUND + 0.6, 11.5 - rows / 2 + 0.5);
  group.add(tube);
  return group;
}

// Far blocks: plain boxes in their own colours, equal ones side by side joined. Stands in for blocks.js blockSet, whose mesh for every
// colour would add up over a whole street.
function farBlocks() {
  const boxes = [];
  return {
    add(_name, colour, _variant, { elements: e }) {
      const [w, h, d] = [e[0], e[5], e[10]];
      boxes.push({ x: e[12] - w / 2, y: e[13] - h / 2, z: e[14] - d / 2, w, h, d, look: colour });
    },
    build() {
      const joined = joinBoxes(boxes);
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), lambert(), joined.length);
      const m = new THREE.Matrix4(),
        colour = new THREE.Color();
      joined.forEach(({ x, y, z, w, h, d, look }, i) => {
        mesh.setMatrixAt(i, m.makeScale(w, h, d).setPosition(x + w / 2, y + h / 2, z + d / 2));
        mesh.setColorAt(i, colour.set(look));
      });
      mesh.userData.pick = tileUnder;
      return new THREE.Group().add(mesh);
    },
  };
}

// The two ways to draw a part of a street, in steps (game/steps.js). `scenery`: { civ, look, isSmooth }, the same for
// the whole street. Both return { group, ground }, the smooth ground (game/streetTerrain.js) or null.
// The block style needs that surface too, but only to draw its water.
const hasSheet = (look, isSmooth) => isSmooth || hasWaves(look.liquid);

// A laid street in full detail, in its own tiles. `beside`: { full, far }, what is laid round it (layStreet, layFarStreet), offsets
// from it; `at`: its own offset from the middle of the whole street.
export function* fullStreet(street, beside, at, { civ, look, isSmooth }) {
  const { view, lift, rows, seed, roads, subway } = street;
  const style = { smooth: isSmooth, outlines: true };
  const group = new THREE.Group();
  const surface = hasSheet(look, isSmooth) ? terrainOf([street, ...beside.full], beside.far, seed) : null;
  const [ground, sea] = isSmooth ? [surface, null] : [null, surface];
  const blocks = isSmooth ? joinedBoxes({ windows: windowsOf }) : blockSet();
  addStreet(blocks, street, civ, ground, sea);
  yield;
  group.add(blocks.build());
  yield;
  if (sea) {
    const water = yield* blockSea(sea, look, rows, [street]);
    if (water) group.add(water);
    yield;
  }
  if (isSmooth) {
    group.add(yield* smoothStreetGround(ground, look, rows, [street], false));
    yield;
    group.add(smoothBuildings([street], true));
    yield;
    group.add(smoothPark([street], ground, look, true));
    yield;
  }
  const movers = street.structures.flatMap((s) => s.movers);
  group.add(moversGroup(movers, rows, lift, isSmooth), signalGroup(roads.lights, rows));
  group.add(subwayGroup(subway, rows, GROUND, style));
  yield;
  group.add(foundationGroup(street, style));
  if (view.look.oceanMode === 'underwater') group.add(underwaterDomeGroup(rows));
  yield;
  group.add(yield* transportGroup([{ view, dx: 0, dy: 0, at }], civ, GROUND, rows, { style, detail: true }));
  return { group, ground };
}

// Several far streets in simple shapes, each at its offset. `beside`: those round them, for the ground's seams.
export function* farStreets(streets, beside, { civ, look, isSmooth, seed }) {
  const group = new THREE.Group();
  const surface = hasSheet(look, isSmooth) ? terrainOf([], [...streets, ...beside], seed) : null;
  const [ground, sea] = isSmooth ? [surface, null] : [null, surface];
  const blocks = isSmooth ? joinedBoxes({ windows: windowsOf, outlines: false }) : farBlocks();
  const m = new THREE.Matrix4();
  for (const street of streets) {
    const { dx, dy } = street;
    addFarStreet(offsetBlocks(blocks, dx, dy), street, ground, sea);
    yield;
    for (const { mat, c, x, y, z, w, h, d } of yield* farBuildings(street))
      blocks.add(mat, c, 0, m.makeScale(w, h, d).setPosition(x + dx * W, y, z + dy * H), true);
    yield;
  }
  group.add(blocks.build());
  yield;
  if (isSmooth) {
    group.add(yield* smoothStreetGround(ground, look, H, streets, true));
    yield;
  } else if (sea) {
    const water = yield* blockSea(sea, look, H, streets);
    if (water) group.add(water);
    yield;
  }
  const trees = [];
  for (const street of streets) {
    trees.push(...farTreesOn(street, ground));
    yield;
  }
  group.add(farTrees(trees, isSmooth));
  yield;
  group.add(yield* transportGroup(streets, civ, GROUND, H, { style: { smooth: isSmooth }, detail: false }));
  return { group, ground };
}

// Far land (game/farLand.js boxes) as the art style draws it.
export function* farLandGroup(boxes, { look, isSmooth }) {
  const group = new THREE.Group();
  const [lands, built] = [true, false].map((is) => boxes.filter((b) => (b.kind === 'farland') === is));
  if (isSmooth && lands.length) group.add(farSheet(lands, H, look));
  else boxMeshes(group, lands, H);
  yield;
  boxMeshes(group, built, H, { smooth: isSmooth });
  return group;
}
export const horizonMesh = (terrain, isSmooth) => (isSmooth ? smoothHorizon(terrain) : terrainMesh(terrain));
