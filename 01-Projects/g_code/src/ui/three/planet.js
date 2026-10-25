// Planet layer in 3D: the map wrapped round a globe of pixel-art blocks, mountains standing out and oceans
// sunk low, in front of a starfield. Columns narrow toward the poles, like lines of longitude.
import * as THREE from 'three';
import { NAMES, W, H } from '../../game/world.js';
import { GLOBE_R, GLOBE_LAYER, planetColumns, globeAngles, globeUp, globeSurface } from '../../game/space.js';
import { SOIL, tileVariant } from '../../game/pixelPatterns.js';
import { blockSet } from './blocks.js';
import { daylight, starfield } from './env.js';

const SPACE = 0x05060f;
const CORE = 0x5a3d26; // dirt brown, close to the soil blocks

const v3 = (p) => new THREE.Vector3(p.x, p.y, p.z);

// A unit box turned so its top faces `up`, stretched to one tile of the globe at radius r.
function globeBlock(m, x, y, r) {
  const { lon, lat } = globeAngles(x, y);
  const up = v3(globeUp(x, y));
  const east = new THREE.Vector3(-Math.sin(lon), 0, -Math.cos(lon));
  const north = new THREE.Vector3().crossVectors(east, up);
  m.makeBasis(east, up, north);
  m.scale(new THREE.Vector3((2 * Math.PI * r * Math.cos(lat)) / W, GLOBE_LAYER, (Math.PI * r) / H));
  return m.setPosition(up.multiplyScalar(r));
}

export function buildPlanet(view, seed) {
  const blocks = blockSet();
  const m = new THREE.Matrix4();
  for (const col of planetColumns(view.g)) {
    const variant = tileVariant(col.x, col.y);
    const tile = { x: col.x, y: col.y };
    for (let level = 0; level < col.h; level++) {
      const isTile = level === col.h - 1 || col.n === NAMES.mtn; // mountains are rock all the way down
      const r = GLOBE_R + (level + 0.5) * GLOBE_LAYER; // the column's top ends at globeSurface()
      blocks.add(isTile ? col.n : SOIL, isTile ? col.c : '', variant, globeBlock(m, col.x, col.y, r), tile);
    }
  }
  const world = blocks.build();
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(GLOBE_R + GLOBE_LAYER / 2, 48, 32),
    new THREE.MeshLambertMaterial({ color: CORE }),
  ); // fills the slivers between blocks near the poles
  world.add(core, starfield(seed), daylight());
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
