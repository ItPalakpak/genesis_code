// Street layer in 3D: every tile is a column of unit blocks with pixel-art faces. The street's look (its planet and
// tile, game/streetLook.js) decides its trees, the land or sea round the city, the colour of the sky, boats on the
// water and the floating islands hanging far off in the sky. Building tiles carry structures (game/structures.js)
// on a paved plaza instead of plain towers.
import * as THREE from 'three';
import { NAMES, W, H } from '../../game/world.js';
import {
  GROUND,
  streetColumns,
  streetHeight,
  tileToWorld,
  streetPlants,
  plantLook,
  streetLandscape,
} from '../../game/space.js';
import { streetStructures, parkFeatures, featureCubes } from '../../game/structures.js';
import { streetRoads, BRIDGE_DECK } from '../../game/roads.js';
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
} from '../../game/figure.js';
import { streetLook, streetBoats } from '../../game/streetLook.js';
import { islandVoxels, skyIslands } from '../../game/islands.js';
import { SOIL, BARK, tileVariant, lookOf } from '../../game/pixelPatterns.js';
import { blockSet, addPlant } from './blocks.js';
import { daylight } from './env.js';
import { trafficGroup } from './traffic.js';
import { crowdGroup } from './crowd.js';
import { subwayGroup } from './subway.js';
import { streetSubway } from '../../game/subway.js';
import { elevatedGroup } from './elevated.js';
import { highwayGroup } from './highway.js';
import { horizonGroup } from './horizon.js';
import { skyGroup } from './sky.js';
import { elevatedLines } from '../../game/elevated.js';

const UP = new THREE.Vector3(0, 1, 0);

const PLANT_CUBE = 1 / 3; // plant cubes are a third of a tile, so a tree fits on its tile
const WATER_TOP = 1; // canal and sea blocks end one block up
const PLAZA = ['stone', '#8a8a90']; // the paving under every structure
const DECK = { ...BRIDGE_DECK, thick: 0.2 }; // a bridge lane's concrete deck, 60 cm
// A small boat in plant cubes: [x, y, z, part], hull along x, mast and sail amidships.
const BOAT = [
  [-1, 0, 0, 'hull'],
  [0, 0, 0, 'hull'],
  [1, 0, 0, 'hull'],
  [0, 1, 0, 'mast'],
  [0, 2, 0, 'mast'],
  [0, 3, 0, 'mast'],
  [-1, 2, 0, 'sail'],
  [-1, 3, 0, 'sail'],
];
const BOAT_LOOK = { hull: [BARK, '#6b4a2b'], mast: [BARK, '#4a3426'], sail: [NAMES.ice, '#f4f1e8'] };

// Trees, bushes and flowers on the park tiles, standing on top of each tile's column, each at its own size
// (plantLook). Placed from the map's own seed, as game/obstacles.js does, so characters walk round exactly these.
// Returns the set of planted tiles, so park features go elsewhere. Tiles opened down to a subway station (`open`)
// get no plant and count as taken.
function addPlants(blocks, view, seed, look, open) {
  const planted = new Set(open);
  for (const plant of streetPlants(view.g, view.seed, look)) {
    if (open.has(plant.y * W + plant.x)) continue;
    planted.add(plant.y * W + plant.x);
    const p = tileToWorld(plant.x, plant.y);
    const ground = streetHeight(view.g[plant.y * W + plant.x], plant.x, plant.y, seed);
    const plantSeed = view.seed + ':' + plant.x + ',' + plant.y;
    const cube = PLANT_CUBE * plantLook(plant.kind, plantSeed).scale;
    const place = (x, y, z, m) =>
      m.makeScale(cube, cube, cube).setPosition(p.x + x * cube, ground + (y + 0.5) * cube, p.z + z * cube);
    addPlant(blocks, plant.kind, plantSeed, place, { x: plant.x, y: plant.y });
  }
  return planted;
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

// Boats on the open water, each turned its own way; clicking one picks the water tile under it.
function addBoats(blocks, view, seed, look) {
  const m = new THREE.Matrix4();
  const turn = new THREE.Matrix4();
  for (const boat of streetBoats(view.g, seed, look)) {
    const p = tileToWorld(boat.x, boat.y);
    turn.makeRotationY(boat.turn);
    for (const [x, y, z, part] of BOAT) {
      const [name, colour] = BOAT_LOOK[part];
      m.makeScale(PLANT_CUBE, PLANT_CUBE, PLANT_CUBE).setPosition(
        x * PLANT_CUBE,
        WATER_TOP + (y + 0.5) * PLANT_CUBE,
        z * PLANT_CUBE,
      );
      m.premultiply(turn).premultiply(new THREE.Matrix4().makeTranslation(p.x, 0, p.z));
      blocks.add(name, colour, 0, m, { x: boat.x, y: boat.y });
    }
  }
}

// Floating islands far out in the sky. Scenery: no pick, so clicks pass through to whatever is behind.
function skyIslandGroup(seed, look) {
  const blocks = blockSet();
  const m = new THREE.Matrix4();
  const parts = {
    top: [look.ground === NAMES.mtn ? NAMES.mtn : NAMES.grass, look.park[0]],
    earth: [SOIL, ''],
    rock: [NAMES.mtn, look.rock],
    water: [NAMES.water, look.water],
  };
  for (const isle of skyIslands(seed, look.typeName || 'earthlike')) {
    for (const cube of islandVoxels(isle.seed, isle.radius)) {
      const [name, colour] = parts[cube.part];
      blocks.add(name, colour, 0, m.makeTranslation(isle.x + cube.x, isle.y + cube.y, isle.z + cube.z), null);
    }
    if (look.trees.length) {
      const kind = look.trees[0];
      const place = (x, y, z, mm) =>
        mm
          .makeScale(PLANT_CUBE * 2, PLANT_CUBE * 2, PLANT_CUBE * 2)
          .setPosition(
            isle.x + x * PLANT_CUBE * 2,
            isle.y + 0.5 + (y + 0.5) * PLANT_CUBE * 2,
            isle.z + z * PLANT_CUBE * 2,
          );
      addPlant(blocks, kind, isle.seed, place, null);
    }
  }
  const group = blocks.build();
  group.traverse((o) => delete o.userData.pick);
  return group;
}

// Fountains, lamp posts and benches on park tiles without a plant.
function addFeatures(blocks, view, seed, look, planted) {
  const m = new THREE.Matrix4();
  for (const feature of parkFeatures(view.g, view.seed, planted))
    for (const c of featureCubes(feature, look.water)) {
      m.makeScale(c.s, c.s, c.s).setPosition(c.x - W / 2, GROUND + c.y + c.s / 2, c.z - H / 2);
      blocks.add(c.mat, c.c, 0, m, { x: feature.x, y: feature.y });
    }
}

// The street's structures, cube by cube. Clicking a cube picks the map tile it stands over.
function addStructures(blocks, structures, rows) {
  const m = new THREE.Matrix4();
  for (const { cubes } of structures)
    for (const c of cubes) {
      const tx = Math.floor(c.x),
        ty = Math.floor(c.z);
      const tile = tx >= 0 && tx < W && ty >= 0 && ty < rows ? { x: tx, y: ty } : null;
      m.makeScale(c.s, c.s, c.s).setPosition(c.x - W / 2, GROUND + c.y + c.s / 2, c.z - rows / 2);
      blocks.add(c.mat, c.c, 0, m, tile);
    }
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
// Road furniture (game/roads.js): markings, kerbs, lamps, traffic lights, pier posts and railings.
function addRoadBoxes(blocks, boxes, rows) {
  const m = new THREE.Matrix4();
  for (const b of boxes) {
    const tx = Math.floor(b.x),
      ty = Math.floor(b.z);
    const tile = tx >= 0 && tx < W && ty >= 0 && ty < rows ? { x: tx, y: ty } : null;
    m.makeScale(b.w, b.h, b.d).setPosition(b.x - W / 2, GROUND + b.y + b.h / 2, b.z - rows / 2);
    blocks.add(b.mat, b.c, 0, m, tile);
  }
}

// A pier tile: water underneath (its own liquid) and a plank deck at street level.
function addPierTile(blocks, p, tile, water) {
  const m = new THREE.Matrix4();
  blocks.add(NAMES.water, water, 0, m.makeTranslation(p.x, 0.5, p.z), tile);
  m.makeScale(1, DECK.thick, 1).setPosition(p.x, GROUND - DECK.thick / 2, p.z);
  blocks.add(DECK.name, DECK.colour, 0, m, tile);
}

// Returns the standing heights of building tiles, the structures' moving parts and, on the street itself (`live`),
// its traffic lights, whose bulbs the traffic group switches with the signals. Tiles in `open` are dug out down to
// a subway station (its stairs and skylights fill them).
function addStreet(blocks, view, seed, civ, live = false, open = new Set()) {
  const look = view.look || streetLook(seed);
  const { structures, tops } = streetStructures(view.g, seed, civ);
  const roads = streetRoads(view.g, seed, { live });
  const m = new THREE.Matrix4();
  for (const col of streetColumns(view.g, seed)) {
    const p = tileToWorld(col.x, col.y);
    const variant = tileVariant(col.x, col.y);
    const tile = { x: col.x, y: col.y };
    if (open.has(col.y * W + col.x)) continue;
    if (roads.piers.has(col.y * W + col.x)) {
      addPierTile(blocks, p, tile, look.water);
      continue;
    }
    const built = col.n === NAMES.bld;
    const h = built ? GROUND : col.h; // structures stand on a plaza at ground level
    for (let level = 0; level < h; level++) {
      const top = level === h - 1;
      const [name, colour] = !top ? [SOIL, ''] : built ? PLAZA : [col.n, col.c];
      m.makeTranslation(p.x, level + 0.5, p.z);
      blocks.add(name, colour, variant, m, tile);
    }
  }
  addStructures(blocks, structures, view.g.length / W);
  addRoadBoxes(blocks, roads.boxes, view.g.length / W);
  addFeatures(blocks, view, seed, look, addPlants(blocks, view, seed, look, open));
  addBoats(blocks, view, seed, look);
  return { tops, movers: structures.flatMap((s) => s.movers), lights: roads.lights };
}

// A far street in low detail: one stretched plain block per tile, as high as what stands there (structures
// included), in the tile's own colour. Patterns would smear when stretched; at that distance colour is enough.
function addFarStreet(blocks, view, seed, civ) {
  const { tops } = streetStructures(view.g, seed, civ);
  const m = new THREE.Matrix4();
  view.g.forEach((cell, i) => {
    const x = i % W,
      y = (i - x) / W;
    const p = tileToWorld(x, y);
    const h = cell.n === NAMES.bld ? GROUND + (tops.get(i) ?? 0) : streetHeight(cell, x, y, seed);
    blocks.add('plain', cell.c, 0, m.makeScale(1, h, 1).setPosition(p.x, h / 2, p.z), { x, y });
  });
}

// The streets round this one (game/realms.js neighbourStreets), placed edge to edge: the 8 nearest in full, the
// 16 beyond in low detail out to the fog. Returns the offsets that have a street.
// How high a character on tile (x, y) stands: on top of a structure, else on the ground or water.
function heightAt(view, seed, tops, x, y) {
  const i = y * W + x;
  return view.g[i].n === NAMES.bld ? GROUND + (tops.get(i) ?? 0) : streetHeight(view.g[i], x, y, seed);
}

// A neighbouring street's characters, standing still where they are, each facing its own way (in a boat on
// water). Drawn as plain blocks in the shared block set: dozens of figures, no extra draw calls; a double-click
// walks across to them.
// Seated in a boat: legs turn about the hip, then the whole body drops onto the bench (see SEAT in figure.js).
const hip = new THREE.Vector3(0, PIVOT_Y.leg, 0);
const seatedLeg = new THREE.Matrix4()
  .makeTranslation(hip.x, hip.y, hip.z)
  .multiply(new THREE.Matrix4().makeRotationX(SEAT.legTurn))
  .multiply(new THREE.Matrix4().makeTranslation(-hip.x, -hip.y, -hip.z));
const seated = new THREE.Matrix4().makeTranslation(0, seatedDrop(), SEAT.z);

function addStandingFigures(blocks, view, seed, tops) {
  const m = new THREE.Matrix4();
  const place = new THREE.Matrix4();
  for (const c of view.npcs) {
    const p = tileToWorld(c.x, c.y);
    const afloat = onWater(view.g[c.y * W + c.x]);
    place
      .makeRotationY(idleTurn(c.name))
      .scale(new THREE.Vector3(STREET_FIGURE_SIZE, STREET_FIGURE_SIZE, STREET_FIGURE_SIZE))
      .setPosition(p.x, heightAt(view, seed, tops, c.x, c.y), p.z);
    const colours = figureColours(lookOf(c.name, c.col || view.fac[c.f].c));
    const tile = { x: c.x, y: c.y };
    for (const q of FIGURE_PARTS) {
      m.makeScale(...q.size).setPosition(...q.at);
      if (afloat) {
        if (q.pivot === 'leg') m.premultiply(seatedLeg); // turned forward about the hip
        m.premultiply(seated);
      }
      blocks.add('plain', colours[q.role], 0, m.premultiply(place), tile);
    }
    if (afloat)
      for (const q of BOAT_PARTS) {
        m.makeScale(...q.size).setPosition(...q.at);
        blocks.add('plain', q.colour, 0, m.premultiply(place), tile);
      }
  }
}

// Neighbours share the street's planet, so they share its civilization too.
function addSurroundings(blocks, around, civ) {
  const present = new Set();
  for (const ring of [1, 2])
    for (const n of around(ring)) {
      const shifted = offsetBlocks(blocks, n.dx, n.dy);
      if (ring === 1) addStandingFigures(shifted, n.view, n.key, addStreet(shifted, n.view, n.key, civ).tops);
      else addFarStreet(shifted, n.view, n.key, civ);
      present.add(n.dx + ',' + n.dy);
    }
  return present;
}

// Moving parts of the street's structures (maglev pods, hover cars): a box each, gliding along its path.
function moversGroup(movers, rows) {
  const group = new THREE.Group();
  const live = movers.map((m) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(...m.size),
      new THREE.MeshLambertMaterial({ color: m.colour, emissive: m.colour, emissiveIntensity: 0.25 }),
    );
    group.add(mesh);
    return { m, mesh };
  });
  const toWorld = ([x, y, z]) => new THREE.Vector3(x - W / 2, GROUND + y, z - rows / 2);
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

// ctx.around(ring) lists the neighbouring streets; ctx.civ is the planet's civilization level (scene.js).
export function buildStreet(view, seed, { around: listAround = () => [], civ = 0 } = {}) {
  const look = view.look || streetLook(seed);
  // the neighbouring streets, listed once: each listing builds their views
  const rings = { 1: listAround(1), 2: listAround(2) };
  const around = (ring) => rings[ring];
  const blocks = blockSet();
  const subway = streetSubway(view.g, view.seed, civ); // the map's own seed, as the 2D map and traffic use
  const { tops, movers, lights } = addStreet(blocks, view, seed, civ, true, subway.openings);
  const present = addSurroundings(blocks, around, civ);
  addLandscape(blocks, seed, look, present);
  const world = blocks.build();
  const rows = view.g.length / W;
  world.add(
    daylight(),
    skyIslandGroup(seed, look),
    moversGroup(movers, rows),
    trafficGroup(lights, rows),
    crowdGroup(rows),
    subwayGroup(subway, rows, GROUND),
    elevatedGroup(elevatedLines(view.g, view.seed, civ), rows, GROUND),
    skyGroup(rows, GROUND),
  );
  // the current street's highways, then the neighbours' transport out to the horizon (each interchange drawn once);
  // with neighbours drawn, the current street's main decks stop at its edges and the neighbours carry them on
  const highways = highwayGroup(view, rows, GROUND, rings[1].length ? 0 : undefined);
  const neighbours = [1, 2].flatMap((ring) => rings[ring].map((n) => ({ ...n, ring })));
  world.add(highways, horizonGroup(neighbours, civ, GROUND, rows, highways.userData.crossings));
  return {
    world,
    underground: (on) => seeThrough(world, on),
    // Where a character on tile (x, y) stands, and which way is up there.
    stand(x, y) {
      const p = tileToWorld(x, y);
      const at = new THREE.Vector3(p.x, heightAt(view, seed, tops, x, y), p.z);
      return { at, up: UP, water: onWater(view.g[y * W + x]) };
    },
    size: STREET_FIGURE_SIZE, // true scale: a 1.75 m person next to 3 m storeys
    look: {
      background: look.sky,
      fog: [60, 140], // the neighbouring streets stay clear; the far ring fades into the horizon before its edge
      camera: [0, 26, 30],
      target: [0, 2, 0],
      distance: [8, 90], // further out, the camera would leave the world and see its edge
      maxPolar: Math.PI * 0.47, // never look from under the ground
      spin: 0,
    },
  };
}
