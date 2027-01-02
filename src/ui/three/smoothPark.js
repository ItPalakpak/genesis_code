// Crops, park things (lamps, benches, fountains) and camps in the smooth style. A crop keeps to the box it has in blocks
// (game/fields.js), and a park thing to its cubes (game/structures.js featureCubes), so people walk round them the
// same way. Every shape is drawn once per plant or thing (instanced).
import * as THREE from 'three';
import { LAMP_GLASS } from '../../game/pixelPatterns.js';
import { ball, blade, dot, lathe, leaflet, limb, merged, petals, round } from './shapes.js';
import { STREET_LINE } from './smoothNature.js';
import { outlineOf, toon, vivid } from './toon.js';
import { lampLight } from './windows.js';
import { cropMaterial } from './detail.js';

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

// Crop shapes in a unit box: one tile wide and high, standing on y = 0. The commonest ones are kept to a few dozen
// triangles: a street can carry thousands.
const straw = (x, z, top) => lathe([[0.02, 0], [0.09, top * 0.72], [0, top]], 3).translate(x, 0, z); // prettier-ignore
const CROPS = {
  ears: () => [straw(0, 0, 1), straw(0.3, 0.2, 0.86), straw(-0.28, 0.24, 0.93), straw(0.04, -0.32, 0.88)],
  stalk: () => [limb([0, 0, 0], [0, 1, 0], 0.16, 4), ...round(3, (c, s, i) => limb([0, 0.25 + i * 0.18, 0], [c * 0.48, 0.5 + i * 0.18, s * 0.48], 0.14, 3))], // prettier-ignore
  tassel: () => round(4, (c, s) => limb([0, 0, 0], [c * 0.35, 1, s * 0.35], 0.14, 3)),
  sheet: () => [box(1, 1, 1, 0, 0.5, 0)],
  blades: () => round(4, (c, s, i) => blade(c * 0.2, s * 0.2, 0.25, 0.8 + (i % 2) * 0.2, 0.1)),
  cabbage: () => [new THREE.SphereGeometry(0.5, 7, 4).scale(1, 0.95, 1).translate(0, 0.45, 0)],
  leaves: () =>
    round(5, (_c, _s, i) =>
      leaflet(0.24, 0.16, 0.4)
        .translate(0.25, 0.5, 0)
        .rotateY((i / 5) * 2 * Math.PI),
    ),
  pumpkin: () => round(5, (c, s) => dot(c * 0.2, 0.46, s * 0.2, 0.3, 1.5), 0.3),
  hedge: () => [-0.36, -0.12, 0.12, 0.36].map((x, i) =>
    new THREE.SphereGeometry(1, 7, 5).scale(0.14, 0.44 + (i % 2) * 0.06, 0.5).translate(x, 0.48, 0)), // prettier-ignore
  grapes: () => [[0, 0.75, 0.25], [0.2, 0.7, -0.2], [-0.2, 0.68, 0.05], [0.02, 0.3, 0]].map(([x, y, z]) => dot(x, y, z, 0.26, 1)), // prettier-ignore
  post: () => [new THREE.CylinderGeometry(0.36, 0.5, 1, 5, 1, true).translate(0, 0.5, 0)],
  canopy: () => [
    ball(0, 0.62, 0, 0.36, 1),
    ...round(4, (c, s) => ball(c * 0.22, 0.4, s * 0.22, 0.27, 1.25), 0.7),
  ],
  fruit: () => [new THREE.SphereGeometry(0.5, 6, 4).translate(0, 0.5, 0)],
  petals: () => petals(0, 0.3, 0, 0.5, 7),
  spikes: () => [straw(0, 0, 1), straw(0.3, 0.12, 0.85), straw(-0.18, 0.3, 0.9), straw(-0.14, -0.3, 0.8)],
};
const OUTLINED = new Set(['canopy', 'pumpkin', 'hedge']); // round enough to carry a line

// Draws `items` { shape, c, matrix, tile }, one mesh per shape. `shapes`: name → a list of geometries; `lined(name)`:
// whether to outline it; `lamps`: shapes that glow after dark; `plain()`: the material of the rest.
function instanced(items, shapes, lined, lamps = new Set(), plain = toon) {
  const group = new THREE.Group();
  for (const [name, list] of Map.groupBy(items, (item) => item.shape)) {
    const material = lamps.has(name) ? lampLight(toon()) : plain();
    const mesh = new THREE.InstancedMesh(merged(shapes[name]()), material, list.length);
    list.forEach(({ c, matrix }, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, vivid(c));
    });
    mesh.userData.pick = (hit) => list[hit.instanceId].tile;
    group.add(mesh);
    if (lined(name)) group.add(outlineOf(mesh, STREET_LINE, true));
  }
  return group;
}

// `crops`: fieldTile's boxes in world places, { x, y, z, w, h, d, c, shape, tile }.
export function cropGroup(crops, { outlines = true } = {}) {
  const items = crops.map(({ x, y, z, w, h, d, ...rest }) => ({
    ...rest,
    matrix: new THREE.Matrix4().makeScale(w, h, d).setPosition(x, y, z),
  }));
  return instanced(items, CROPS, (name) => outlines && OUTLINED.has(name), new Set(), cropMaterial); // dark at the foot, bright at the tips
}

// A tent's shape: two slopes meeting in a ridge along z, `wide` across the ground and `high`, from z0 to z1.
function ridge(wide, high, z0, z1) {
  const side = new THREE.Shape([[-wide / 2, 0], [wide / 2, 0], [0, high]].map((p) => new THREE.Vector2(...p))); // prettier-ignore
  return new THREE.ExtrudeGeometry(side, { depth: z1 - z0, bevelEnabled: false }).translate(0, 0, z0);
}

// Park things and the things of a camp in tiles, from the middle of their tile.
const PARTS = {
  post: () => [lathe([[0.1, 0], [0.09, 0.08], [0.04, 0.16], [0.035, 1.4], [0.09, 1.48]], 6)], // prettier-ignore
  lantern: () => [lathe([[0.06, 1.49], [0.11, 1.66], [0, 1.67]], 6)], // prettier-ignore
  hood: () => [lathe([[0.13, 1.65], [0.05, 1.72], [0, 1.75]], 6)], // prettier-ignore
  planks: () => [
    ...[-0.09, 0, 0.09].map((z) => box(0.5, 0.025, 0.075, 0, 0.2, z)),
    ...[0.3, 0.39].map((y) => box(0.5, 0.07, 0.025, 0, y, 0.15)),
  ],
  irons: () =>
    [-0.19, 0.19].flatMap((x) => [
      box(0.03, 0.19, 0.03, x, 0.095, -0.09),
      box(0.03, 0.43, 0.03, x, 0.215, 0.125),
      box(0.03, 0.02, 0.22, x, 0.18, 0.01),
    ]),
  basin: () => [
    lathe([[0.49, 0], [0.46, 0.06], [0.46, 0.3], [0.49, 0.34], [0.49, 0.4], [0.41, 0.4], [0.4, 0.26]], 20), // prettier-ignore
    lathe([[0.12, 0.2], [0.06, 0.34], [0.055, 0.62], [0.2, 0.74], [0.21, 0.78], [0.17, 0.77]], 12), // prettier-ignore
  ],
  pool: () => [
    lathe([[0.42, 0.33], [0, 0.33]], 20), // prettier-ignore
    lathe([[0.18, 0.76], [0.05, 0.79], [0.035, 0.95], [0, 1]], 10), // prettier-ignore
  ],
  cloth: () => [ridge(0.96, 0.73, -0.48, 0.46)],
  doorway: () => [ridge(0.44, 0.46, 0.44, 0.48)],
  poles: () =>
    [-0.44, 0.44].flatMap((z) =>
      [-1, 1].map((s) => limb([s * 0.06, 0.62, z], [-s * 0.03, 0.75, z], 0.015, 4)),
    ),
  stones: () => round(8, (c, s) => dot(c * 0.27, 0.05, s * 0.27, 0.09, 0.8)),
  firewood: () => round(5, (c, s) => limb([c * 0.17, 0.02, s * 0.17], [-c * 0.03, 0.2, -s * 0.03], 0.03, 5)),
  flame: () => [
    lathe([[0.03, 0.08], [0.11, 0.2], [0.06, 0.42], [0, 0.62]], 7), // prettier-ignore
    ...round(3, (c, s) => lathe([[0.02, 0.06], [0.06, 0.16], [0, 0.36]], 5).translate(c * 0.08, 0, s * 0.08)), // prettier-ignore
  ],
  trunk: () => [new THREE.CylinderGeometry(0.115, 0.12, 0.74, 9).rotateZ(Math.PI / 2).translate(0, 0.115, 0)],
  chest: () => [box(0.44, 0.4, 0.44, 0, 0.2, 0)],
  straps: () => [-0.13, 0.13].map((x) => box(0.05, 0.42, 0.46, x, 0.21, 0)),
};
// too thin or flat for a line round them, which would only make specks
const THIN = new Set(['planks', 'irons', 'doorway', 'poles', 'firewood', 'straps', 'flame']);
const IRON = '#3a3f48';
const WOOD = '#8a5a34';
const FEATURES = {
  lamp: () => ({ post: IRON, lantern: LAMP_GLASS, hood: IRON }),
  bench: () => ({ planks: '#a06a3c', irons: IRON }),
  fountain: (water) => ({ basin: '#cfc8b8', pool: water }),
  tent: (_water, cloth) => ({ cloth, doorway: '#3b2d24', poles: WOOD }),
  campfire: () => ({ stones: '#9c968a', firewood: '#5a3a22', flame: '#ff8a2a' }),
  log: () => ({ trunk: WOOD }),
  crate: () => ({ chest: '#a9793f', straps: '#5a3a22' }),
};

// `features`: { kind, turn, cloth, x, y, z, tile }, the middle of their foot in world places, turned `turn` quarters;
// `water` colours a fountain, `cloth` a tent.
export function featureGroup(features, { outlines = true, water }) {
  const items = features.flatMap(({ kind, turn = 0, cloth, x, y, z, tile }) =>
    Object.entries(FEATURES[kind](water, cloth)).map(([shape, c]) => ({
      shape,
      c,
      tile,
      matrix: new THREE.Matrix4().makeRotationY((turn * Math.PI) / 2).setPosition(x, y, z),
    })),
  );
  const isRound = (shape) => !THIN.has(shape);
  return instanced(items, PARTS, (shape) => outlines && isRound(shape), new Set(['lantern', 'flame']));
}
