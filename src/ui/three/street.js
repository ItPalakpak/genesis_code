// Street layer in 3D: every tile is a column of unit blocks with pixel-art faces. The street's look (its planet and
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
  streetLandscape,
} from '../../game/space.js';
import { streetStructures, parkFeatures, featureCubes } from '../../game/structures.js';
import { fieldTile } from '../../game/fields.js';
import { streetRoads, BRIDGE_DECK, KERB_W, KERB_H } from '../../game/roads.js';
import {
  onWater,
  FIGURE_PARTS,
  PIVOT_Y,
  BOAT_PARTS,
  SEAT,
  seatedDrop,
  STREET_FIGURE_SIZE,
  figureColours,
  idleTurn,
  hairstyleOf,
} from '../../game/figure.js';
import { streetLook } from '../../game/streetLook.js';
import {
  crownFit,
  groundHeights,
  grownPlants,
  plantPlacer,
  plantStand,
  setBack,
  standingPlaces,
  streetSolids,
} from '../../game/solids.js';
import { skyIslands, dressSkyIsland, describeSkyIsland } from '../../game/skyIslands.js';
import { SOIL, tileVariant, lookOf } from '../../game/pixelPatterns.js';
import { streetTerrain } from '../../game/streetTerrain.js';
import { blockSet, addPlant } from './blocks.js';
import { smoothStreetGround } from './smoothStreet.js';
import { smoothSkyIsland } from './smoothIslands.js';
import { farSheet, farTrees, smoothHorizon } from './smoothFar.js';
import { crownOf, plantGroup } from './smoothNature.js';
import { giantGroup } from './smoothGiants.js';
import { cropGroup, featureGroup } from './smoothPark.js';
import { buildingGroup, farTowers, windowsOf, proudBy } from './smoothBuildings.js';
import { joinedBoxes } from './joinedBoxes.js';
import { daylight } from './env.js';
import { setWindowLight } from './windows.js';
import { toon, vivid } from './toon.js';
import { stepDayTime, dayTime } from '../daytime.js';
import { airColour, lightAt, litShare, sunDirection } from '../../game/dayNight.js';
import { trafficGroup } from './traffic.js';
import { crowdGroup } from './crowd.js';
import { wildlifeGroup } from './wildlife.js';
import { peopleMeshes } from './people.js';
import { boatMaterial, boatShapes } from './smoothFigure.js';
import { subwayGroup } from './subway.js';
import { streetSubway, dugTiles } from '../../game/subway.js';
import { foundationBoxes } from '../../game/foundations.js';
import { elevatedGroup } from './elevated.js';
import { cableCarGroup } from './cableCar.js';
import { highwayGroup } from './highway.js';
import { horizonGroup } from './horizon.js';
import { boxMeshes } from './rails.js';
import { farLand, farKeep } from '../../game/farLand.js';
import { farGround } from '../../game/farGround.js';
import { horizonTerrain, terrainHeightAt, levelLots } from '../../game/mountains.js';
import { streetLift, roadHeightAt } from '../../game/mountainRoutes.js';
import { parkingBoxes } from '../../game/parking.js';
import { airportBoxes } from '../../game/airports.js';
import { airTrafficGroup } from './airTraffic.js';
import { shipTrafficGroup } from './shipTraffic.js';
import { portBoxes } from '../../game/ports.js';
import { skyGroup } from './sky.js';
import { elevatedLines, stationFootprints } from '../../game/elevated.js';

const UP = new THREE.Vector3(0, 1, 0);
const WARM_MS = 4; // of each frame, until everyone's ways about the street are worked out (game/solids.js warm)

const PLANT_CUBE = 1 / 3; // plant cubes are a third of a tile, so a tree fits on its tile
const PLAZA = ['stone', '#8a8a90']; // the paving under every structure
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

// The land round the city: columns outside the map, earth under the top block, rock under mountains. Only where
// no neighbouring street is drawn (past the poles, erased tiles). Scenery, so clicking it picks nothing.
function addLandscape(blocks, seed, look, present) {
  const m = new THREE.Matrix4();
  for (const cell of streetLandscape(seed, undefined, look)) {
    if (present.has(Math.floor(cell.gx / W) + ',' + Math.floor(cell.gy / H))) continue;
    const x = cell.gx - W / 2 + 0.5;
    const z = cell.gy - H / 2 + 0.5;
    const variant = Math.abs(cell.gx * 7 + cell.gy * 13) % 3;
    for (let level = 0; level < cell.h; level++) {
      const top = level === cell.h - 1;
      const rocky = cell.h >= 6; // mountains are rock inside; hills are earth
      const name = top ? cell.n : rocky ? NAMES.mtn : SOIL;
      const colour = top ? cell.c : rocky ? cell.rock : '';
      blocks.add(name, colour, variant, m.makeTranslation(x, level + 0.5, z), null);
    }
  }
}

// Floating islands far out in the sky, 20 times wider than they are deep, their land dressed for this street's
// planet and civilization (game/skyIslands.js). They are landmarks: the fog leaves them clear. Scenery: no pick, so
// clicks pass through to whatever is behind. `sights` tells the island viewer (ui/sights.js) where each one hangs,
// how far it reaches and what it is.
function skyIslandGroup(seed, look, civ, groundAt, isSmooth) {
  const blocks = blockSet();
  const m = new THREE.Matrix4();
  const isles = skyIslands(seed, look.typeName || 'earthlike', groundAt);
  const sights = [];
  const rounded = new THREE.Group();
  for (const [i, isle] of isles.entries()) {
    const dressed = dressSkyIsland(isle, look, civ);
    const depth = -Math.min(...isle.shape.cells.map((c) => c.bottom));
    sights.push({
      x: isle.x,
      y: isle.y,
      z: isle.z,
      depth,
      reach: isle.reach,
      label: describeSkyIsland(i, isles.length, isle, dressed, look),
    });
    if (isSmooth) {
      rounded.add(smoothSkyIsland(isle, dressed, look, PLANT_CUBE));
      continue;
    }
    for (const b of dressed.boxes)
      blocks.add(
        b.name,
        b.colour,
        b.variant,
        m.makeScale(b.sx, b.sy, b.sz).setPosition(isle.x + b.x, isle.y + b.y, isle.z + b.z),
        null,
      );
    for (const plant of dressed.plants) {
      const cube = PLANT_CUBE * plantLook(plant.kind, plant.seed).scale * plant.size;
      const place = (x, y, z, mm) =>
        mm
          .makeScale(cube, cube, cube)
          .setPosition(
            isle.x + plant.x + x * cube,
            isle.y + plant.y + (y + 0.5) * cube,
            isle.z + plant.z + z * cube,
          );
      addPlant(blocks, plant.kind, plant.seed, place, null);
    }
  }
  const group = isSmooth ? rounded : blocks.build();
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

// Smooth curved corner curb returns, asphalt fillets and painted turning guide lines at road intersections.
// Only built on asphalt or concrete roads in civilized streets, never in rough/natural streets or dirt trails.
function addIntersectionCurves(blocks, g, civ = 0) {
  if (civ === null) return;
  if (
    g.some(
      (c) =>
        c.n === NAMES.road &&
        (c.label === 'trail' || c.label === 'dirt' || c.label === 'wilds' || c.c === '#8a7350'),
    )
  )
    return;
  const rows = g.length / W;
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= rows ? null : g[y * W + x]);
  const isPavedRoad = (x, y) => {
    const c = at(x, y);
    return (
      c &&
      c.n === NAMES.road &&
      c.label !== 'trail' &&
      c.label !== 'dirt' &&
      c.label !== 'wilds' &&
      c.c !== '#8a7350'
    );
  };
  const m = new THREE.Matrix4(),
    turn = new THREE.Matrix4();
  const R = KERB_W; // curb return radius matching the sidewalk width (25% of a 2-lane road)
  const R_GUIDE = 0.85; // turn guide arc radius on the intersection asphalt
  const SLICES = 8;

  for (let y = 1; y < rows; y++) {
    for (let x = 1; x < W; x++) {
      // Check 4 corner quadrants meeting at grid vertex (x, y)
      const quadrants = [
        { dx: 1, dy: 1, wx: x - 1, wy: y - 1, rx: x, ry: y - 1, rz: x - 1, rzy: y },
        { dx: -1, dy: 1, wx: x, wy: y - 1, rx: x - 1, ry: y - 1, rz: x, rzy: y },
        { dx: 1, dy: -1, wx: x - 1, wy: y, rx: x, ry: y, rz: x - 1, rzy: y - 1 },
        { dx: -1, dy: -1, wx: x, wy: y, rx: x - 1, ry: y, rz: x, rzy: y - 1 },
      ];

      for (const { dx, dy, wx, wy, rx, ry, rz, rzy } of quadrants) {
        const walk = at(wx, wy);
        if (!walk || walk.n === NAMES.road || walk.n === NAMES.water) continue;
        if (!isPavedRoad(rx, ry) || !isPavedRoad(rz, rzy)) continue;

        const tile = { x: wx, y: wy };
        const curbW = KERB_W;
        const curbH = KERB_H;
        const centerR = R - curbW / 2;

        // 1) Curved curb return arc in stone joining the two trimmed straight sidewalks tangentially
        for (let s = 0; s < SLICES; s++) {
          const th = ((s + 0.5) / SLICES) * (Math.PI / 2);
          const cx = x - dx * R + dx * centerR * Math.cos(th);
          const cz = y - dy * R + dy * centerR * Math.sin(th);
          const yaw = Math.atan2(dy * Math.cos(th), -dx * Math.sin(th));
          const arcLen = Math.max(0.08, centerR * (Math.PI / 2 / SLICES) + 0.04);

          m.makeTranslation(cx - W / 2, GROUND + curbH / 2, cz - rows / 2)
            .multiply(turn.makeRotationY(-yaw))
            .scale(new THREE.Vector3(arcLen, curbH, curbW));
          blocks.add('stone', '#b9b6ad', 0, m, tile);

          // 2) Smooth asphalt fillet rounding the outer road corner up to the curved stone curb
          const outerR = Math.max(0.02, R - curbW);
          const px = x - dx * R + dx * outerR * Math.cos(th);
          const pz = y - dy * R + dy * outerR * Math.sin(th);
          const distToApex = Math.hypot(x - px, y - pz);
          if (distToApex > 0.02) {
            const midX = (px + x) / 2;
            const midZ = (pz + y) / 2;
            const filletYaw = Math.atan2(y - pz, x - px);
            m.makeTranslation(midX - W / 2, GROUND + 0.008 / 2, midZ - rows / 2)
              .multiply(turn.makeRotationY(-filletYaw))
              .scale(new THREE.Vector3(distToApex + 0.02, 0.008, arcLen * 1.15));
            blocks.add('plain', '#4a4a52', 0, m, tile);
          }
        }

        // 3) Curved painted white turn guide dashes out on the road intersection
        for (let s = 0; s < SLICES; s += 2) {
          const th = ((s + 0.5) / SLICES) * (Math.PI / 2);
          const gx = x - dx * R + dx * R_GUIDE * Math.cos(th);
          const gz = y - dy * R + dy * R_GUIDE * Math.sin(th);
          const yaw = Math.atan2(dy * Math.cos(th), -dx * Math.sin(th));
          m.makeTranslation(gx - W / 2, GROUND + 0.01 / 2, gz - rows / 2)
            .multiply(turn.makeRotationY(-yaw))
            .scale(new THREE.Vector3(0.18, 0.01, 0.04));
          blocks.add('plain', '#f2f2ee', 0, m, null);
        }
      }
    }
  }
}

// A pier tile: a deck at street level over water (its own liquid; none when the smooth water runs on underneath),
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
// the standing heights on them), how far its tiles rise (`lift`, `roadAt`), its roads, plants and park features. On the
// street itself (`live`) the roads come with traffic lights, whose bulbs the traffic group switches with the signals.
// Tiles in `open` are dug out down to a subway station (its stairs and skylights fill them).
function layStreet({ view, key: seed, dx = 0, dy = 0 }, civ, live = false, open = new Set()) {
  const look = view.look || streetLook(seed);
  const mapSeed = view.seed || seed;
  const rows = view.g.length / W;
  const { structures, tops } = streetStructures(view.g, mapSeed, civ);
  // on a mountain the ground rises in terraces (lots levelled); everything on the ground rises with it
  const lift = levelLots(
    streetLift(mapSeed, rows),
    structures.map((s) => s.rect),
  );
  // roads ramp smoothly instead (game/mountainRoutes.js), where the ground rises at all
  const roadAt = lift ? roadHeightAt(mapSeed) : null;
  const groundOf = groundHeights(view, lift, roadAt);
  const stations = stationFootprints(view.g, mapSeed, civ);
  const roads = streetRoads(view.g, seed, { live });
  const { plants, taken } = grownPlants(view, look, new Set([...open, ...stations.keys()]));
  const features = parkFeatures(view.g, view.seed, taken);
  return { view, seed, dx, dy, look, mapSeed, rows, structures, tops, lift, roadAt, groundOf, stations, roads, plants, features, open }; // prettier-ignore
}

// The laid streets' natural ground as one smooth surface (game/streetTerrain.js).
const terrainOf = (streets, outer, seed) =>
  streetTerrain(
    [
      ...streets.map(({ view, dx, dy, groundOf, stations, roads, features, open }) => ({
        dx,
        dy,
        g: view.g,
        groundOf,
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

// Draws a laid street. `terrain`: the smooth ground, drawn on its own; without it the ground is block columns.
function addStreet(blocks, street, civ, terrain) {
  const { view, seed, dx, dy, look, mapSeed, rows, structures, lift, roadAt, stations, roads, features, open } = street; // prettier-ignore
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
      addPierTile(onGround, p, tile, terrain ? null : look.water, col.c, variant);
      continue;
    }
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
  addRoadBoxes(onGround, parkingBoxes(view.g, mapSeed), rows); // car park bay lines
  addRoadBoxes(onGround, airportBoxes(mapSeed, civ, rows), rows); // runway paint, lights, terminal, tower, hangars
  addRoadBoxes(onGround, portBoxes(mapSeed, civ, rows), rows); // cranes, containers, tanks, terminal, lighthouse
  addIntersectionCurves(onGround, view.g, civ);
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

// A far street in low detail: one stretched plain block per tile, as high as what stands there (structures
// included), in the tile's own colour. Patterns would smear when stretched; at that distance colour is enough.
// Buildings thin out towards the drawn world's edge (game/farLand.js farKeep), whole buildings at a time: the lot
// of one that no longer stands is bare ground. `dx, dy`: how many streets away this one is.
// On smooth ground (`terrain`) only what is built is drawn here.
function addFarStreet(blocks, { view, key: seed, dx, dy, tops, gone, lift }, terrain, towers = null) {
  const bare = view.look?.groundColour;
  const m = new THREE.Matrix4();
  view.g.forEach((cell, i) => {
    const x = i % W,
      y = (i - x) / W;
    if (terrain && isNatural(terrain, x + dx * W, y + dy * H)) return;
    const p = tileToWorld(x, y);
    const empty = cell.n === NAMES.bld && gone.has(i);
    const h =
      (lift?.[i] ?? 0) +
      (empty ? GROUND : cell.n === NAMES.bld ? GROUND + (tops.get(i) ?? 0) : streetHeight(cell, x, y, seed));
    const colour = empty ? (bare ?? cell.c) : cell.c;
    m.makeScale(1, h, 1).setPosition(p.x, h / 2, p.z);
    if (towers && cell.n === NAMES.bld && !empty) towers.add(NAMES.bld, colour, 0, m, { x, y });
    else blocks.add('plain', colour, 0, m, { x, y });
  });
}

// What a far street needs worked out before it is drawn: how high its buildings stand (`tops`), the lots of those that
// no longer do (`gone`), and how far its tiles rise. For smooth ground also `g`, where such a lot is land again, the
// ground's heights, and its trees, thinning out like the buildings.
function layFarStreet({ view, key: seed, dx, dy }, civ, isSmooth) {
  const { structures, tops } = streetStructures(view.g, seed, civ);
  const gone = new Set();
  for (const { rect } of structures)
    if (!farKeep(dx, dy, rect, seed))
      for (let ty = rect.y; ty < rect.y + rect.h; ty++)
        for (let tx = rect.x; tx < rect.x + rect.w; tx++) gone.add(ty * W + tx);
  const lift = levelLots(
    streetLift(seed, view.g.length / W),
    structures.map((s) => s.rect),
  );
  const street = { view, key: seed, dx, dy, tops, gone, lift };
  if (!isSmooth) return street;
  const [bare] = view.look.park;
  return {
    ...street,
    g: view.g.map((cell, i) => (gone.has(i) ? { n: NAMES.grass, c: bare } : cell)),
    groundOf: groundHeights(view, lift, lift ? roadHeightAt(view.seed) : null),
    plants: grownPlants(view, view.look, new Set()).plants.filter(
      ({ x, y, kind }) =>
        !WALK_THROUGH.has(kind) && kind !== 'bush' && farKeep(dx, dy, { x, y, w: 1, h: 1 }, seed),
    ),
  };
}

// The streets round this one (game/realms.js neighbourStreets), placed edge to edge: the 8 nearest in full, the
// 16 beyond in low detail out to the fog. Returns the offsets that have a street.
// How high a character on tile (x, y) stands: on top of a structure, else on the ground or water.
function heightAt(view, seed, tops, x, y, lift, roadAt = null) {
  const i = y * W + x;
  if (roadAt && view.g[i].n === NAMES.road) return GROUND + roadAt(x + 0.5, y + 0.5); // on the road's ramp
  const ground =
    view.g[i].n === NAMES.bld ? GROUND + (tops.get(i) ?? 0) : streetHeight(view.g[i], x, y, seed);
  return ground + (lift?.[i] ?? 0);
}

// A neighbouring street's characters, standing still where they are, each facing its own way (in a boat on
// water). A double-click walks across to them.
function standingFigures({ view, seed, dx, dy, structures, tops, lift, roadAt }, civ, terrain) {
  const people = view.npcs.filter((c) => !c.away); // nobody stands on a runway or in a harbour basin (obstacles.js settle)
  const places = standingPlaces(view, civ, people, { structures, tops });
  return people.map((c, n) => {
    const [px, py] = places[n];
    const p = tileToWorld(px - 0.5, py - 0.5);
    const matrix = new THREE.Matrix4()
      .makeRotationY(idleTurn(c.name))
      .scale(new THREE.Vector3(STREET_FIGURE_SIZE, STREET_FIGURE_SIZE, STREET_FIGURE_SIZE))
      .setPosition(
        p.x,
        terrain?.walkAt(dx * W + px, dy * H + py) ?? heightAt(view, seed, tops, c.x, c.y, lift, roadAt),
        p.z,
      );
    const colours = figureColours(lookOf(c.name, c.col || view.fac[c.f].c));
    return { c, matrix, colours, afloat: onWater(view.g[c.y * W + c.x]) };
  });
}

// Seated in a boat: legs turn about the hip, then the whole body drops onto the bench (see SEAT in figure.js).
const hip = new THREE.Vector3(0, PIVOT_Y.leg, 0);
const seatedLeg = new THREE.Matrix4()
  .makeTranslation(hip.x, hip.y, hip.z)
  .multiply(new THREE.Matrix4().makeRotationX(SEAT.legTurn))
  .multiply(new THREE.Matrix4().makeTranslation(-hip.x, -hip.y, -hip.z));
const seated = new THREE.Matrix4().makeTranslation(0, seatedDrop(), SEAT.z);

// In the block style: plain blocks in the shared block set, dozens of figures and no extra draw calls.
function addStandingFigures(blocks, street, civ) {
  const m = new THREE.Matrix4();
  for (const { c, matrix, colours, afloat } of standingFigures(street, civ, null)) {
    const tile = { x: c.x, y: c.y };
    for (const q of FIGURE_PARTS) {
      m.makeScale(...q.size).setPosition(...q.at);
      if (afloat) {
        if (q.pivot === 'leg') m.premultiply(seatedLeg); // turned forward about the hip
        m.premultiply(seated);
      }
      blocks.add('plain', colours[q.role], 0, m.premultiply(matrix), tile);
    }
    if (afloat)
      for (const q of BOAT_PARTS) {
        m.makeScale(...q.size).setPosition(...q.at);
        blocks.add('plain', q.colour, 0, m.premultiply(matrix), tile);
      }
  }
}

// In the smooth style: everyone on the streets round this one, drawn together.
function smoothFigures(streets, terrain, civ) {
  const people = streets.flatMap((street) =>
    standingFigures(street, civ, terrain).map(({ c, matrix, ...rest }) => ({
      ...rest,
      hair: hairstyleOf(c.name),
      matrix: matrix.premultiply(new THREE.Matrix4().makeTranslation(street.dx * W, 0, street.dy * H)),
      tile: pickTile(street, c.x, c.y),
    })),
  );
  const meshes = peopleMeshes(people, { smooth: true, pickOf: (i) => people[i].tile });
  const { group } = meshes;
  const body = new THREE.Matrix4();
  people.forEach(({ matrix, afloat }, i) =>
    meshes.place(i, afloat ? body.multiplyMatrices(matrix, seated) : matrix, (pivot) =>
      afloat && pivot === 'leg' ? SEAT.legTurn : 0,
    ),
  );
  const rowers = people.filter((p) => p.afloat);
  for (const { geometry, colour } of boatShapes()) {
    const mesh = new THREE.InstancedMesh(geometry, boatMaterial(), rowers.length);
    rowers.forEach(({ matrix }, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, vivid(colour));
    });
    mesh.userData.pick = (hit) => rowers[hit.instanceId].tile;
    group.add(mesh);
  }
  return group;
}

// Neighbours share the street's planet, so they share its civilization too.
function addSurroundings(blocks, near, far, civ, terrain, towers) {
  for (const street of near) {
    const shifted = offsetBlocks(blocks, street.dx, street.dy);
    addStreet(shifted, street, civ, terrain);
    if (!terrain) addStandingFigures(shifted, street, civ); // else smoothFigures draws them
  }
  for (const street of far) {
    const [land, tall] = [blocks, towers].map((set) => set && offsetBlocks(set, street.dx, street.dy));
    addFarStreet(land, street, terrain, tall);
  }
  return new Set([...near, ...far].map((n) => n.dx + ',' + n.dy));
}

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
function foundationGroup({ structures, lift }, subway, rows, style) {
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
function seeThrough(world, on) {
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

// ctx.around(ring) lists the neighbouring streets; ctx.civ is the planet's civilization level (scene.js).
// ctx.artStyle: 'smooth' or 'blocks' (ui/artStyle.js).
// It yields between its parts, so it can be built over many frames (game/steps.js); it returns the layer.
export function* streetSteps(
  view,
  seed,
  { around: listAround = () => [], civ = 0, artStyle = 'smooth' } = {},
) {
  const look = view.look || streetLook(seed);
  // the neighbouring streets, listed once: each listing builds their views
  const rings = { 1: [], 2: [] };
  for (const ring of [1, 2])
    for (const street of listAround(ring)) {
      rings[ring].push(street);
      yield;
    }
  const isSmooth = artStyle === 'smooth';
  const blocks = isSmooth ? joinedBoxes({ windows: windowsOf }) : blockSet();
  const around = isSmooth ? joinedBoxes({ windows: windowsOf, outlines: false }) : blocks; // the streets round it
  const subway = streetSubway(view.g, view.seed, civ); // the map's own seed, as the 2D map and traffic use
  const here = layStreet({ view, key: seed }, civ, true, subway.openings);
  const near = rings[1].map((n) => layStreet(n, civ));
  const outer = rings[2].map((n) => layFarStreet(n, civ, isSmooth));
  yield;
  const ground = isSmooth ? terrainOf([here, ...near], outer, view.seed) : null;
  yield;
  addStreet(blocks, here, civ, ground);
  const { tops, lift, roadAt } = here;
  const liftOf = roadHeightAt(view.seed); // cars and passers-by ride the roads' smooth ramps, across streets too
  const rise = lift?.[Math.floor(view.g.length / W / 2) * W + W / 2] ?? 0;
  const towers = isSmooth ? farTowers() : null;
  const present = addSurroundings(around, near, outer, civ, ground, towers);
  // beyond the drawn streets: the land, roads, highways and elevated lines carry on into the fog (and fill streets
  // missing past a pole); a map with no planet round it gets the plain landscape ring instead
  const roadColour = view.g.find((c) => c.n === NAMES.road)?.c;
  yield;
  const groundAt = isSmooth ? farGround(view.seed) : null;
  const farBoxes = farLand(view.seed, look, civ, new Set([...present, '0,0']), {
    road: roadColour,
    groundAt,
  });
  if (!farBoxes.length) addLandscape(blocks, seed, look, present);
  const style = { smooth: isSmooth, outlines: true };
  yield;
  const world = blocks.build();
  if (isSmooth) world.add(around.build());
  yield;
  const rows = view.g.length / W;
  const far = new THREE.Group();
  const [farLands, farBuilt] = [true, false].map((is) =>
    farBoxes.filter((b) => (b.kind === 'farland') === is),
  );
  if (isSmooth && farLands.length) far.add(farSheet(farLands, rows, look));
  else boxMeshes(far, farLands, rows);
  boxMeshes(far, farBuilt, rows, { smooth: isSmooth });
  yield;
  // the land out to the horizon, the planet's mountains rising from it
  const terrain = horizonTerrain(view.seed, look, groundAt);
  if (terrain) far.add(isSmooth ? smoothHorizon(terrain) : terrainMesh(terrain));
  yield;
  const islands = skyIslandGroup(seed, look, civ, terrainHeightAt(view.seed), isSmooth);
  yield;
  const light = daylight();
  world.add(
    far,
    light,
    islands.group,
    moversGroup(
      here.structures.flatMap((s) => s.movers),
      rows,
      lift,
      isSmooth,
    ),
    trafficGroup(here.roads.lights, rows, liftOf, style),
    crowdGroup(rows, liftOf, isSmooth),
    wildlifeGroup(rows, ground?.walkAt, isSmooth),
    subwayGroup(subway, rows, GROUND, style),
    foundationGroup(here, subway, rows, style),
    airTrafficGroup(view.seed, civ, rows, style), // planes landing, taxiing, parked and taking off
    shipTrafficGroup(view.seed, civ, rows, style), // ships coming in, alongside and going out, with their tugs
    elevatedGroup(elevatedLines(view.g, view.seed, civ), rows, GROUND, style),
    skyGroup(rows, GROUND, style),
    cableCarGroup(view.seed, civ, rows, GROUND, style),
  );
  if (ground) {
    yield;
    world.add(yield* smoothStreetGround(ground, look, rows));
    for (const part of [
      () => smoothBuildings([here], true),
      () => smoothBuildings(near, false),
      () => towers.build(),
      () => smoothPark([here], ground, look, true),
      () => smoothPark(near, ground, look, false),
      () => smoothFigures(near, ground, civ),
      () =>
        farTrees(outer.flatMap((street) => smoothPlants(street, ground.heightAt).filter((p) => !p.giant))),
    ]) {
      yield;
      world.add(part());
    }
    yield;
  }
  if (look.oceanMode === 'underwater') {
    world.add(underwaterDomeGroup(rows));
  }
  // the current street's highways, then the neighbours' transport out to the horizon (each interchange drawn once);
  // with neighbours drawn, the current street's main decks stop at its edges and the neighbours carry them on
  const highways = highwayGroup(view, rows, GROUND, rings[1].length ? 0 : undefined, style);
  const neighbours = [1, 2].flatMap((ring) => rings[ring].map((n) => ({ ...n, ring })));
  world.add(
    highways,
    horizonGroup(neighbours, civ, GROUND, rows, highways.userData.crossings, { smooth: isSmooth }),
  );
  yield;
  const solids = view.look ? streetSolids(view, civ) : null;
  const daySky = '#' + new THREE.Color(look.sky).getHexString();
  return {
    world,
    // day and night (game/dayNight.js): the sun, the sky light and the windows
    update() {
      solids?.warm(WARM_MS);
      const time = stepDayTime();
      const now = lightAt(time);
      light.userData.setLight(now, sunDirection(time));
      setWindowLight(1 - now, litShare(time, civ));
    },
    air: () => airColour(daySky, dayTime(), look.oceanMode === 'underwater'),
    underground: (on) => seeThrough(world, on),
    sights: islands.sights,
    // Where a character on tile (x, y) stands, and which way is up there.
    stand(x, y) {
      const p = tileToWorld(x, y);
      const at = new THREE.Vector3(p.x, heightAt(view, seed, tops, x, y, lift, roadAt), p.z);
      return { at, up: UP, water: onWater(view.g[y * W + x]) };
    },
    // Where feet are at a spot of the smooth ground (map tiles, corners at whole numbers); null on anything built.
    walkAt: ground?.walkAt,
    solids, // what characters step round and climb (game/solids.js)
    size: STREET_FIGURE_SIZE, // true scale: a 1.75 m person next to 3 m storeys
    look: {
      background: look.sky,
      // air that thickens with distance, like real haze: ~14% at the drawn streets' edge, half at 300 tiles, sky
      // colour by ~800, before the terrain's edge (game/mountains.js TERRAIN.outer 1100, the camera up to 90 out)
      haze: 0.0028,
      far: 3600, // the wide sky islands hang up to ~2000 out, and the island viewer looks across them
      // up with the ground at the middle of the map, where the hero arrives (a mountain street's terraces)
      camera: [0, 26 + rise, 30],
      target: [0, 2 + rise, 0],
      edges: ground ? 'filter' : null, // see fineEdges.js
      distance: [8, 90], // further out, the camera would leave the world and see its edge
      maxPolar: Math.PI * 0.47, // never look from under the ground
      spin: 0,
    },
  };
}
