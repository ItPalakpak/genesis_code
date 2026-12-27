// Planet layer in 3D: the map wrapped round a globe of pixel-art blocks, mountains standing out (snow-capped away
// from the equator) and oceans sunk low, trees on the forests, block clouds drifting round, an atmosphere glow
// and a starfield. Columns narrow toward the poles, like lines of longitude. The planet's type (game/planetTypes.js)
// colours the air, clouds and snow; its size scales the globe, and bigger planets carry block cities. Floating
// islands hang between the mountains and the clouds.
import * as THREE from 'three';
import { NAMES, P, W, H, hs } from '../../game/world.js';
import { PLANET_TYPES, PLANET_SIZES, planetType, planetSize, planetCities } from '../../game/planetTypes.js';
import { islandVoxels, planetIslands } from '../../game/islands.js';
import { civSites } from '../../game/planetCiv.js';
import { civSky } from './civSky.js';
import { onWater } from '../../game/figure.js';
import {
  GLOBE_R,
  GLOBE_LAYER,
  planetColumns,
  globeAngles,
  globeUp,
  globeSurface,
  planetPlants,
  snowCap,
  PEAK_MIN,
  peakShape,
  planetClouds,
} from '../../game/space.js';
import { SOIL, tileVariant } from '../../game/pixelPatterns.js';
import { blockSet, addPlant } from './blocks.js';
import { smoothGround, tileNumbers } from './smoothPlanet.js';
import { puffGroup, smoothIsland, plantGroup } from './smoothNature.js';
import { inToon, toonBoxes } from './smoothBuilt.js';
import { daylight, starfield, glow } from './env.js';

const SPACE = 0x05060f;
const CORE = 0x5a3d26; // dirt brown, close to the soil blocks
const EARTH = '#7a5230'; // the smooth islands' soil
const PLANT_CUBE = 0.12; // tree cubes on the globe: a tree is about two block layers tall
const SCATTER = 0.6; // share of its tile a tree on smooth land may stand anywhere in: well clear of the shore
const CLOUD_CUBE = 0.45;
const CLOUD_HEIGHT = GLOBE_R + 3.2; // above the highest mountains (6 layers ≈ 2.1)
const ISLAND_LOW = GLOBE_R + 2.8; // just over the mountain tops (6 layers ≈ 2.1)
const ISLAND_HIGH = GLOBE_R + 5.5; // some float above the clouds
const ISLAND_CUBE = 0.24;
const TOWERS = [
  [-0.24, -0.24],
  [0.24, -0.24],
  [-0.24, 0.24],
  [0.24, 0.24],
]; // four towers per city tile, as shares of the tile
const TOWER_WIDTH = 0.3; // share of the tile

const v3 = (p) => new THREE.Vector3(p.x, p.y, p.z);

// A unit box turned so its top faces `up`, stretched to one tile of the globe at radius r. `narrow` shrinks it
// across the tile; `shift` [east, north] moves it that share of the tile's size off centre.
function globeBlock(m, x, y, r, narrow = 1, shift = [0, 0]) {
  const { lat } = globeAngles(x, y);
  const { up, east, north } = tileFrame(x, y);
  const across = (2 * Math.PI * r * Math.cos(lat)) / W,
    along = (Math.PI * r) / H;
  m.makeBasis(east, up, north);
  m.scale(new THREE.Vector3(across * narrow, GLOBE_LAYER, along * narrow));
  const at = up
    .multiplyScalar(r)
    .addScaledVector(east, shift[0] * across)
    .addScaledVector(north, shift[1] * along);
  return m.setPosition(at);
}

// The directions round a tile's spot on the globe: up (out of the ground), east and north along it.
function tileFrame(x, y) {
  const { lon } = globeAngles(x, y);
  const up = v3(globeUp(x, y));
  const east = new THREE.Vector3(-Math.sin(lon), 0, -Math.cos(lon));
  return { up, east, north: new THREE.Vector3().crossVectors(east, up) };
}

// The trees on the forests, standing straight out of the ground wherever they are on the globe. Not inside cities.
// `matrix` turns a tree's own units (its cubes, y up from the ground) into the globe's. With `groundAt` (the smooth
// land) trees stand anywhere on their tile, not in rows down the middle of it.
function forest(view, topOf, groundAt, seed, built, kinds) {
  return planetPlants(view.g, seed)
    .filter(({ x, y }) => !built.has(y * W + x))
    .map(({ x, y, kind }) => {
      const off = (salt) =>
        groundAt ? ((hs(`${seed}:${x},${y}:${salt}`) % 1000) / 1000 - 0.5) * SCATTER : 0;
      const [tx, ty] = [x + off('east'), y + off('south')];
      const { up, east, north } = tileFrame(tx, ty);
      return {
        kind: kinds ? kinds[hs(seed + x + ',' + y) % kinds.length] : kind,
        seed: `${seed}:${x},${y}`,
        tile: { x, y },
        matrix: treeMatrix(
          east,
          up,
          north,
          up.clone().multiplyScalar(groundAt ? groundAt(tx, ty) : topOf(x, y)),
        ),
      };
    });
}

const treeMatrix = (east, up, north, foot) =>
  new THREE.Matrix4()
    .makeBasis(east, up, north)
    .scale(new THREE.Vector3(PLANT_CUBE, PLANT_CUBE, PLANT_CUBE))
    .setPosition(foot);

// The same trees in cubes.
function addTrees(blocks, trees) {
  const cube = new THREE.Matrix4();
  for (const { kind, seed, tile, matrix } of trees)
    addPlant(
      blocks,
      kind,
      seed,
      (x, y, z, m) => m.multiplyMatrices(matrix, cube.makeTranslation(x, y + 0.5, z)),
      tile,
    );
}

// Little towers on a city tile, standing on the ground; clicking one picks its tile like the ground does.
function addCity(blocks, topOf, tiles, civ) {
  const taller = 1 + civ * 0.35; // more advanced civilizations build higher
  const m = new THREE.Matrix4();
  for (const { x, y } of tiles) {
    const { lat } = globeAngles(x, y);
    const { up, east, north } = tileFrame(x, y);
    const ground = topOf(x, y);
    const wide = (2 * Math.PI * ground * Math.cos(lat)) / W,
      deep = (Math.PI * ground) / H;
    TOWERS.forEach(([a, b], i) => {
      const h = (2 + (hs(`city:${x},${y}:${i}`) % 6)) * GLOBE_LAYER * 0.5 * taller;
      const at = up
        .clone()
        .multiplyScalar(ground + h / 2)
        .addScaledVector(east, a * wide)
        .addScaledVector(north, b * deep);
      m.makeBasis(east, up, north).scale(new THREE.Vector3(wide * TOWER_WIDTH, h, deep * TOWER_WIDTH));
      blocks.add(NAMES.bld, P.bld[(x + y + i) % P.bld.length], i % 3, m.setPosition(at), { x, y });
    });
  }
}

// A box standing on tile (x, y) of the globe: centre (a, b) and size (w, d) as shares of the tile, height h and
// lift above the ground in world units. Clicking it picks the tile.
function onTile(blocks, topOf, [x, y], [a, b, w, d], h, lift, mat, colour) {
  const { lat } = globeAngles(x, y);
  const { up, east, north } = tileFrame(x, y);
  const ground = topOf(x, y);
  const wide = (2 * Math.PI * ground * Math.cos(lat)) / W,
    deep = (Math.PI * ground) / H;
  const m = new THREE.Matrix4()
    .makeBasis(east, up, north)
    .scale(new THREE.Vector3(w * wide, h, d * deep))
    .setPosition(
      up
        .clone()
        .multiplyScalar(ground + lift + h / 2)
        .addScaledVector(east, a * wide)
        .addScaledVector(north, b * deep),
    );
  blocks.add(mat, colour, 0, m, { x, y });
}

// A military base: a walled compound with two hangars, a radar mast and dish, and a helipad.
function addBase(blocks, topOf, at) {
  const L = GLOBE_LAYER;
  const wall = ['stone', '#5a5f52'];
  for (const edge of [
    [0, -0.45, 1, 0.08],
    [0, 0.45, 1, 0.08],
    [-0.45, 0, 0.08, 1],
    [0.45, 0, 0.08, 1],
  ])
    onTile(blocks, topOf, at, edge, 0.5 * L, 0, ...wall);
  onTile(blocks, topOf, at, [-0.18, -0.15, 0.3, 0.45], 0.7 * L, 0, 'metal', '#6b7060');
  onTile(blocks, topOf, at, [0.18, -0.15, 0.3, 0.45], 0.7 * L, 0, 'metal', '#6b7060');
  onTile(blocks, topOf, at, [-0.2, 0.25, 0.04, 0.04], 1.6 * L, 0, 'metal', '#3a3f48');
  onTile(blocks, topOf, at, [-0.2, 0.25, 0.3, 0.06], 0.05 * L, 1.6 * L, 'plain', '#d8d8d0');
  onTile(blocks, topOf, at, [0.2, 0.25, 0.25, 0.25], 0.05 * L, 0, 'plain', '#3a3f48');
}

// A spaceport: a launch pad with a rocket on it (white body, red tip) beside its service tower.
function addPort(blocks, topOf, at) {
  const L = GLOBE_LAYER;
  onTile(blocks, topOf, at, [0, 0, 0.8, 0.8], 0.1 * L, 0, 'plain', '#9a9aa0');
  onTile(blocks, topOf, at, [0, 0, 0.1, 0.1], 2.4 * L, 0.1 * L, 'plain', '#f2f2ee');
  onTile(blocks, topOf, at, [0, 0, 0.06, 0.06], 0.4 * L, 2.5 * L, 'plain', '#d23a2a');
  onTile(blocks, topOf, at, [0.16, 0, 0.08, 0.08], 2.2 * L, 0.1 * L, 'metal', '#6b6f78');
}

// Floating islands above the planet. Scenery: their meshes carry no pick, so clicks go through to the ground.
function islands(seed, typeName, type, smooth) {
  const blocks = blockSet();
  const group = new THREE.Group();
  const trees = [];
  const m = new THREE.Matrix4();
  const look = {
    top: [NAMES.grass, type.colours[NAMES.forest][0]],
    earth: [SOIL, ''],
    rock: [NAMES.mtn, type.colours[NAMES.mtn][0]],
    water: [NAMES.water, type.colours[NAMES.ocean][0]],
  };
  for (const isle of planetIslands(seed, typeName)) {
    const up = new THREE.Vector3(
      Math.cos(isle.lat) * Math.cos(isle.lon),
      Math.sin(isle.lat),
      -Math.cos(isle.lat) * Math.sin(isle.lon),
    );
    const east = new THREE.Vector3(-Math.sin(isle.lon), 0, -Math.cos(isle.lon));
    const north = new THREE.Vector3().crossVectors(east, up);
    const base = up.clone().multiplyScalar(ISLAND_LOW + isle.lift * (ISLAND_HIGH - ISLAND_LOW));
    // A cube of `size` whose centre is (e, u, n) world units east, up and north of the island's top.
    const place = (e, u, n, size) =>
      m
        .makeBasis(east, up, north)
        .scale(new THREE.Vector3(size, size, size))
        .setPosition(base.clone().addScaledVector(east, e).addScaledVector(up, u).addScaledVector(north, n));
    if (smooth) {
      const land = smoothIsland(isle.seed, isle.radius, {
        top: look.top[1],
        earth: EARTH,
        rock: look.rock[1],
        water: look.water[1],
      });
      land.applyMatrix4(place(0, 0, 0, ISLAND_CUBE));
      group.add(land);
    } else
      for (const cube of islandVoxels(isle.seed, isle.radius)) {
        const [name, colour] = look[cube.part];
        const at = (v) => v * ISLAND_CUBE;
        blocks.add(name, colour, 0, place(at(cube.x), at(cube.y + 0.5), at(cube.z), ISLAND_CUBE), null);
      }
    if (type.trees) {
      const kinds = type.treeKinds || ['oak', 'pine'];
      const foot = base.clone().addScaledVector(up, ISLAND_CUBE * (smooth ? 1.4 : 1)); // the top layer's upper face
      trees.push({
        kind: kinds[hs(isle.seed) % kinds.length],
        seed: isle.seed,
        tile: null,
        matrix: treeMatrix(east, up, north, foot),
      });
    }
  }
  if (smooth) group.add(plantGroup(trees));
  else addTrees(blocks, trees);
  group.add(blocks.build());
  group.traverse((o) => {
    delete o.userData.pick;
  });
  return group;
}

// Clouds above the mountains, block or round, drifting slowly round the planet. They are not part of the map: no clicks.
function clouds(seed, [colour, opacity], smooth) {
  const places = []; // a unit cube's matrix per puff
  for (const cloud of planetClouds(seed)) {
    const up = new THREE.Vector3(
      Math.cos(cloud.lat) * Math.cos(cloud.lon),
      Math.sin(cloud.lat),
      -Math.cos(cloud.lat) * Math.sin(cloud.lon),
    );
    const east = new THREE.Vector3(-Math.sin(cloud.lon), 0, -Math.cos(cloud.lon));
    const north = new THREE.Vector3().crossVectors(east, up);
    for (const p of cloud.puffs) {
      const at = up
        .clone()
        .multiplyScalar(CLOUD_HEIGHT)
        .addScaledVector(east, p.a * CLOUD_CUBE)
        .addScaledVector(north, p.b * CLOUD_CUBE);
      const size = new THREE.Vector3(CLOUD_CUBE, CLOUD_CUBE * 0.6, CLOUD_CUBE);
      places.push(new THREE.Matrix4().makeBasis(east, up, north).scale(size).setPosition(at));
    }
  }
  const puffs = smooth ? puffGroup(places, colour) : blockPuffs(places, colour, opacity);
  puffs.userData.tick = (dt) => (puffs.rotation.y += dt * 0.03); // winds slightly faster than the planet's turn
  return puffs;
}

function blockPuffs(places, colour, opacity) {
  const material = new THREE.MeshLambertMaterial({ color: colour, transparent: true, opacity });
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, places.length);
  places.forEach((at, i) => mesh.setMatrixAt(i, at));
  return mesh;
}

// A tall mountain's layers above the usual six step in toward an off-centre summit (peakShape), snowy from the
// snow line up.
const SNOW_LINE = 10;

// The ground as columns of blocks, one per tile.
function addColumns(blocks, view, seed, snow) {
  const m = new THREE.Matrix4();
  for (const col of planetColumns(view.g)) {
    const variant = tileVariant(col.x, col.y);
    const tile = { x: col.x, y: col.y };
    const shape = col.n === NAMES.mtn ? peakShape(seed, col.x, col.y) : null;
    for (let level = 0; level < col.h; level++) {
      const isTile = level === col.h - 1 || col.n === NAMES.mtn; // mountains are rock all the way down
      const r = GLOBE_R + (level + 0.5) * GLOBE_LAYER; // the column's top ends at globeSurface()
      const peak = col.n === NAMES.mtn && level >= PEAK_MIN;
      const snowy =
        col.n === NAMES.mtn && ((level === col.h - 1 && snowCap(seed, col.x, col.y)) || level >= SNOW_LINE);
      const [name, colour] = snowy ? [NAMES.ice, snow] : isTile ? [col.n, col.c] : [SOIL, ''];
      const narrow = peak ? shape.width(level) : 1;
      const shift = peak ? shape.lean.map((l) => (l * (1 - narrow)) / 2) : undefined; // drifts, inside its tile
      blocks.add(name, colour, variant, globeBlock(m, col.x, col.y, r, narrow, shift), tile);
    }
  }
}

// Fills the slivers between blocks near the poles.
const blockCore = () =>
  new THREE.Mesh(
    new THREE.SphereGeometry(GLOBE_R + GLOBE_LAYER / 2, 48, 32),
    new THREE.MeshLambertMaterial({ color: CORE }),
  );

export function buildPlanet(view, seed, { civ = 0, artStyle = 'smooth' } = {}) {
  const typeName = planetType(seed);
  const type = PLANET_TYPES[typeName];
  const scale = PLANET_SIZES[planetSize(seed)].scale;
  const city = planetCities(view.g, seed, civ);
  const sites = civSites(view.g, seed, civ, city);
  const built = tileNumbers([...city, ...sites.bases, ...sites.ports]);
  const smooth = artStyle === 'smooth' ? smoothGround(view, seed, type, built) : null;
  const blocks = smooth ? toonBoxes() : blockSet();
  // How far from the globe's centre things on a tile stand.
  const topOf = smooth ? smooth.topOf : (x, y) => globeSurface(view.g[y * W + x]);
  if (!smooth) addColumns(blocks, view, seed, type.colours[NAMES.ice][0]);
  addCity(blocks, topOf, city, civ);
  for (const at of sites.bases) addBase(blocks, topOf, [at.x, at.y]);
  for (const at of sites.ports) addPort(blocks, topOf, [at.x, at.y]);
  const trees = type.trees ? forest(view, topOf, smooth?.groundAt, seed, built, type.treeKinds) : [];
  if (!smooth) addTrees(blocks, trees);
  const globe = blocks.build();
  globe.add(...(smooth ? [smooth.group, plantGroup(trees)] : [blockCore()]));
  const orbit = civSky(seed, civ, GLOBE_R, GLOBE_R + 2 * GLOBE_LAYER); // elevators start at coast height
  globe.add(
    clouds(seed, type.clouds, !!smooth),
    islands(seed, typeName, type, !!smooth),
    glow(type.air, (GLOBE_R + 3) * 2.4, 0.35),
    smooth ? inToon(orbit) : orbit,
  );
  globe.scale.setScalar(scale);
  const world = new THREE.Group();
  world.add(globe, starfield(seed), daylight());
  return {
    world,
    stand(x, y) {
      const up = v3(globeUp(x, y));
      return { at: up.clone().multiplyScalar(topOf(x, y) * scale), up, water: onWater(view.g[y * W + x]) };
    },
    size: 0.45, // smaller than a block: the planet is the star here
    look: {
      background: SPACE,
      fog: null,
      camera: [0, 8 * scale, 30 * scale],
      target: [0, 0, 0],
      distance: [11 * scale, 60 * scale],
      maxPolar: Math.PI,
      globe: true, // round, centred on the origin: the camera flies round it, not through (crossing.js)
      edges: smooth ? 'samples' : null, // block edges stay crisp, like the pixel art
      spin: 0.5, // turns slowly until you grab it
    },
  };
}
