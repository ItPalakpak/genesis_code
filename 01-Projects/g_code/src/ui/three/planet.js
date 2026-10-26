// Planet layer in 3D: the map wrapped round a globe of pixel-art blocks, mountains standing out (snow-capped away
// from the equator) and oceans sunk low, trees on the forests, block clouds drifting round, an atmosphere glow
// and a starfield. The planet's type (game/planetTypes.js) colours the air, clouds and snow. Columns narrow toward the poles, like lines of longitude.
import * as THREE from 'three';
import { NAMES, W, H } from '../../game/world.js';
import { PLANET_TYPES, planetType } from '../../game/planetTypes.js';
import {
  GLOBE_R,
  GLOBE_LAYER,
  planetColumns,
  globeAngles,
  globeUp,
  globeSurface,
  planetPlants,
  snowCap,
  planetClouds,
} from '../../game/space.js';
import { SOIL, tileVariant } from '../../game/pixelPatterns.js';
import { blockSet, addPlant } from './blocks.js';
import { daylight, starfield, glow } from './env.js';

const SPACE = 0x05060f;
const CORE = 0x5a3d26; // dirt brown, close to the soil blocks
const PLANT_CUBE = 0.12; // tree cubes on the globe: a tree is about two block layers tall
const CLOUD_CUBE = 0.45;
const CLOUD_HEIGHT = GLOBE_R + 3.2; // above the highest mountains (6 layers ≈ 2.1)

const v3 = (p) => new THREE.Vector3(p.x, p.y, p.z);

// A unit box turned so its top faces `up`, stretched to one tile of the globe at radius r.
function globeBlock(m, x, y, r) {
  const { lat } = globeAngles(x, y);
  const { up, east, north } = tileFrame(x, y);
  m.makeBasis(east, up, north);
  m.scale(new THREE.Vector3((2 * Math.PI * r * Math.cos(lat)) / W, GLOBE_LAYER, (Math.PI * r) / H));
  return m.setPosition(up.multiplyScalar(r));
}

// The directions round a tile's spot on the globe: up (out of the ground), east and north along it.
function tileFrame(x, y) {
  const { lon } = globeAngles(x, y);
  const up = v3(globeUp(x, y));
  const east = new THREE.Vector3(-Math.sin(lon), 0, -Math.cos(lon));
  return { up, east, north: new THREE.Vector3().crossVectors(east, up) };
}

// Trees on the forests, standing straight out of the ground wherever they are on the globe.
function addTrees(blocks, view, seed) {
  for (const plant of planetPlants(view.g, seed)) {
    const { up, east, north } = tileFrame(plant.x, plant.y);
    const ground = up.clone().multiplyScalar(globeSurface(view.g[plant.y * W + plant.x]));
    const place = (x, y, z, m) =>
      m
        .makeBasis(east, up, north)
        .scale(new THREE.Vector3(PLANT_CUBE, PLANT_CUBE, PLANT_CUBE))
        .setPosition(
          ground
            .clone()
            .addScaledVector(east, x * PLANT_CUBE)
            .addScaledVector(up, (y + 0.5) * PLANT_CUBE)
            .addScaledVector(north, z * PLANT_CUBE),
        );
    addPlant(blocks, plant.kind, seed + ':' + plant.x + ',' + plant.y, place, { x: plant.x, y: plant.y });
  }
}

// Block clouds above the mountains, drifting slowly round the planet. They are not part of the map: no clicks.
function clouds(seed, [colour, opacity]) {
  const list = planetClouds(seed);
  const total = list.reduce((n, c) => n + c.puffs.length, 0);
  const puffs = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshLambertMaterial({ color: colour, transparent: true, opacity }),
    total,
  );
  const m = new THREE.Matrix4();
  let i = 0;
  for (const cloud of list) {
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
      m.makeBasis(east, up, north).scale(new THREE.Vector3(CLOUD_CUBE, CLOUD_CUBE * 0.6, CLOUD_CUBE));
      puffs.setMatrixAt(i++, m.setPosition(at));
    }
  }
  puffs.userData.tick = (dt) => (puffs.rotation.y += dt * 0.03); // winds slightly faster than the planet's turn
  return puffs;
}

export function buildPlanet(view, seed) {
  const type = PLANET_TYPES[planetType(seed)];
  const snow = type.colours[NAMES.ice][0];
  const blocks = blockSet();
  const m = new THREE.Matrix4();
  for (const col of planetColumns(view.g)) {
    const variant = tileVariant(col.x, col.y);
    const tile = { x: col.x, y: col.y };
    for (let level = 0; level < col.h; level++) {
      const isTile = level === col.h - 1 || col.n === NAMES.mtn; // mountains are rock all the way down
      const r = GLOBE_R + (level + 0.5) * GLOBE_LAYER; // the column's top ends at globeSurface()
      const snowy = col.n === NAMES.mtn && level === col.h - 1 && snowCap(seed, col.x, col.y);
      const [name, colour] = snowy ? [NAMES.ice, snow] : isTile ? [col.n, col.c] : [SOIL, ''];
      blocks.add(name, colour, variant, globeBlock(m, col.x, col.y, r), tile);
    }
  }
  if (type.trees) addTrees(blocks, view, seed);
  const world = blocks.build();
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(GLOBE_R + GLOBE_LAYER / 2, 48, 32),
    new THREE.MeshLambertMaterial({ color: CORE }),
  ); // fills the slivers between blocks near the poles
  world.add(
    core,
    starfield(seed),
    daylight(),
    clouds(seed, type.clouds),
    glow(type.air, (GLOBE_R + 3) * 2.4, 0.35),
  );
  return {
    world,
    stand(x, y) {
      const up = v3(globeUp(x, y));
      return { at: up.clone().multiplyScalar(globeSurface(view.g[y * W + x])), up };
    },
    size: 0.45, // smaller than a block: the planet is the star here
    look: {
      background: SPACE,
      fog: null,
      camera: [0, 8, 30],
      target: [0, 0, 0],
      distance: [11, 60],
      maxPolar: Math.PI,
      spin: 0.5, // turns slowly until you grab it
    },
  };
}
