// Plants, clouds and floating islands of the smooth style: rounded shapes in flat light with a thin outline,
// where the block style has cubes. Each shape is drawn once per plant or puff (instanced), so a forest is a few draws.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hs } from '../../game/world.js';
import { PART_COLOURS, plantLook } from '../../game/space.js';
import { islandOutline } from '../../game/islands.js';
import { outlineOf, toon, vivid } from './toon.js';

// Plant shapes, in the units of the block trees' cubes (space.js PLANTS), feet at y = 0.
const move = (geometry, x, y, z) => geometry.translate(x, y, z);
const ball = (x, y, z, r, flat = 0.85) => move(new THREE.SphereGeometry(r, 11, 8).scale(1, flat, 1), x, y, z);
const stem = (height, r) => move(new THREE.CylinderGeometry(r * 0.7, r, height, 8), 0, height / 2, 0);
const cone = (y, r, height) => move(new THREE.ConeGeometry(r, height, 14), 0, y + height / 2, 0);
const pill = (x, y, z, r, length) => move(new THREE.CapsuleGeometry(r, length, 4, 10), x, y, z);
const strand = (x, y, z, length) => move(new THREE.CapsuleGeometry(0.34, length, 2, 6), x, y, z); // of a willow
const crossbar = (x, y, r, length) =>
  move(new THREE.CapsuleGeometry(r, length, 4, 8).rotateZ(Math.PI / 2), x, y, 0);

const PINE_TIERS = [
  [1, 1.75, 2.7],
  [2.7, 1.4, 2.4],
  [4.3, 1, 2.2],
];
const SNOW_SHARE = 0.42; // of each tier, from its tip down
const pineTiers = () => PINE_TIERS.map(([y, r, h]) => cone(y, r, h));
const pineSnow = () =>
  PINE_TIERS.map(([y, r, h]) => cone(y + h * (1 - SNOW_SHARE) + 0.05, r * SNOW_SHARE + 0.06, h * SNOW_SHARE));

const FRONDS = 7;
const frond = (i) =>
  new THREE.SphereGeometry(1, 8, 5)
    .scale(1.35, 0.13, 0.4)
    .translate(1.15, 0, 0)
    .rotateZ(-0.45)
    .rotateY((i / FRONDS) * 2 * Math.PI)
    .translate(0, 4.6, 0);

// A limb from one spot to another, thinner at its end. Open at both ends: too thin to see in.
function limb(from, to, r, sides = 6) {
  const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
  const way = b.clone().sub(a);
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize());
  return new THREE.CylinderGeometry(r * 0.45, r, way.length(), sides, 1, true)
    .applyQuaternion(turn)
    .translate(...a.add(b).divideScalar(2).toArray());
}
// `count` things round a circle: make(cos, sin, i).
const round = (count, make, from = 0) =>
  Array.from({ length: count }, (_, i) => {
    const a = from + (i / count) * 2 * Math.PI;
    return make(Math.cos(a), Math.sin(a), i);
  });
const lathe = (profile, sides) =>
  new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    sides,
  );
// A blade of grass from (x, z), leaning out to its tip.
const blade = (x, z, lean, height, r = 0.13) => {
  const out = Math.hypot(x, z) || 1;
  return limb([x, 0, z], [x + (x / out) * lean, height, z + (z / out) * lean], r, 3);
};
const leaflet = (long, wide, thick = 0.1) => new THREE.OctahedronGeometry(1).scale(long, thick, wide);

// Small flowers: petals round a middle at (x, y, z), looking up.
const petals = (x, y, z, long, count = 5) =>
  round(count, (_c, _s, i) =>
    leaflet(long / 2, long * 0.3, 0.07)
      .translate(long / 2, 0, 0)
      .rotateZ(0.2)
      .rotateY((i / count) * 2 * Math.PI)
      .translate(x, y, z),
  );
const dot = (x, y, z, r, flat = 0.6) => move(new THREE.SphereGeometry(r, 6, 4).scale(1, flat, 1), x, y, z);

const TULIPS = [[-0.75, 1.7, -0.5], [0.8, 1.4, -0.1], [0, 1.9, 0.75]]; // prettier-ignore
const FLOWERS = [[-0.8, 0.85, 0.1], [0.55, 1.05, 0.65], [0.3, 0.75, -0.75]]; // prettier-ignore
const DAISIES = [[-0.7, 0.6, -0.6], [0.75, 0.75, -0.55], [-0.6, 0.8, 0.7], [0.65, 0.55, 0.7]]; // prettier-ignore
const LAVENDER = [[0, 0], [0.8, 0.15], [-0.75, 0.3], [0.2, -0.8], [-0.1, 0.85]]; // prettier-ignore
const REEDS = [[-0.8, 2.6, 0], [0.7, 3.6, 0.7], [0.1, 2.2, -0.8]]; // prettier-ignore
const BAMBOO = [[0, 6, 0], [0.8, 4.6, 0.8], [-0.95, 5.3, 0.1], [0.1, 3.6, -0.95]]; // prettier-ignore
const SPOTS = [[0, 5.05, 0], [0.95, 4.6, 0.35], [-0.5, 4.65, 0.85], [-0.75, 4.6, -0.65], [0.4, 4.6, -0.95]]; // prettier-ignore

// A sunflower's head on a stalk `y` high at (x, z), its face turned out and a little up.
const faceOut = (shape, x, y, z) => shape.rotateX(1.05).translate(x, y, z + 0.12);

// A standing crystal, six-sided with a pointed top. Its sides are shaded here, as it glows and takes no light.
function shard(x, z, height, r, lean) {
  const shape = lathe([[0, 0], [r, 0], [r * 1.1, height * 0.7], [0, height]], 6) // prettier-ignore
    .rotateZ(lean)
    .translate(x, 0, z)
    .toNonIndexed();
  shape.computeVertexNormals();
  const normal = shape.getAttribute('normal');
  const shades = Array.from({ length: normal.count }, (_, i) => {
    const light = normal.getX(i) * -0.35 + normal.getY(i) * 0.75 + normal.getZ(i) * 0.4;
    return Array(3).fill(light > 0.35 ? 1 : light > 0 ? 0.8 : 0.6);
  });
  return shape.setAttribute('color', new THREE.Float32BufferAttribute(shades.flat(), 3));
}

// kind → its parts, each a list of shapes; `wears` says which colour each part has. A sequoia has none: no street
// grows it.
const SHAPES = {
  oak: () => ({
    bark: [stem(3.2, 0.42)],
    leaf: [
      ball(0, 4.5, 0, 1.75),
      ball(1.1, 3.7, 0.3, 1.2),
      ball(-1, 3.8, 0.6, 1.25),
      ball(0.1, 3.7, -1.1, 1.2),
    ],
  }),
  cherry: () => ({
    bark: [stem(2.8, 0.36)],
    blossom: [
      ball(0, 3.8, 0, 1.45),
      ball(1.2, 3.3, 0, 1.05),
      ball(-0.8, 3.3, 0.9, 1.1),
      ball(-0.5, 3.4, -1, 1.05),
    ],
  }),
  jungle: () => ({
    bark: [stem(4.2, 0.4)],
    leaf: [ball(0, 5, 0, 1.9, 0.6), ball(1.2, 4.1, 0.5, 1.3, 0.6), ball(-1.1, 3.9, -0.4, 1.4, 0.6)],
  }),
  pine: () => ({ bark: [stem(1.6, 0.36)], leaf: pineTiers() }),
  snowpine: () => ({ bark: [stem(1.6, 0.36)], leaf: pineTiers(), snow: pineSnow() }),
  palm: () => ({
    bark: [stem(4.6, 0.3)],
    leaf: [ball(0, 4.6, 0, 0.45), ...Array.from({ length: FRONDS }, (_, i) => frond(i))],
  }),
  cactus: () => ({
    leaf: [
      pill(0, 2, 0, 0.52, 3),
      crossbar(0.65, 1.7, 0.3, 0.8),
      pill(1.1, 2.3, 0, 0.3, 0.9),
      crossbar(-0.65, 2.3, 0.3, 0.8),
      pill(-1.1, 2.9, 0, 0.3, 0.9),
    ],
  }),
  birch: () => ({
    bark: [stem(4.2, 0.3)],
    mark: [0.7, 1.5, 2.1, 2.9].map((y, i) =>
      move(new THREE.CylinderGeometry(0.29, 0.29, 0.16, 6, 1, false, i * 2, 2.6), 0, y, 0),
    ),
    leaf: [ball(0, 5, 0, 1.25, 1.3), ball(0.75, 4.2, 0.3, 0.9), ball(-0.65, 4.4, -0.45, 0.95)],
  }),
  maple: () => ({
    bark: [stem(3.4, 0.42)],
    leaf: [
      ball(0, 5.4, 0, 1.5, 0.95),
      ...round(4, (c, s, i) => ball(c * 1.05, 4.1 + (i % 2) * 0.35, s * 1.05, 1.2), 0.4),
    ],
  }),
  willow: () => ({
    bark: [stem(3.6, 0.42)],
    leaf: [
      ball(0, 4.2, 0, 1.85, 0.65),
      ...round(9, (c, s, i) => strand(c * 1.5, 3 - (i % 3) * 0.3, s * 1.5, 1.7 + (i % 3) * 0.4)),
    ],
  }),
  cypress: () => ({
    bark: [stem(1.2, 0.34)],
    leaf: [lathe([[0, 0.8], [0.7, 1.1], [0.95, 2.3], [0.8, 4], [0.45, 5.8], [0, 7.4]], 12)], // prettier-ignore
  }),
  acacia: () => ({
    bark: [stem(3.4, 0.34)],
    branch: round(3, (c, s) => limb([0, 3, 0], [c * 1.2, 4.7, s * 1.2], 0.2), 0.5),
    leaf: [ball(0, 5, 0, 2.3, 0.26), ball(0.7, 5.5, 0.4, 1.35, 0.32), ball(-1.1, 5.3, -0.5, 1, 0.3)],
  }),
  baobab: () => ({
    bark: [lathe([[0, 0], [1.42, 0], [1.25, 0.6], [1.2, 2.6], [0.75, 3.5], [0, 3.7]], 12)], // prettier-ignore
    branch: round(4, (c, s) => limb([c * 0.3, 3, s * 0.3], [c * 1.1, 4.4, s * 1.1], 0.3), 0.3),
    leaf: [...round(4, (c, s) => ball(c * 1.1, 4.6, s * 1.1, 0.75, 0.6), 0.3), ball(0, 4.9, 0, 0.9, 0.6)],
  }),
  bamboo: () => ({
    stem: BAMBOO.map(([x, y, z]) => limb([x, 0, z], [x, y, z], 0.2, 7)),
    leaf: BAMBOO.flatMap(([x, y, z]) =>
      [0, 1, 2, 3, 4].map((i) =>
        leaflet(0.42, 0.13, 0.05)
          .translate(0.4, 0, 0)
          .rotateZ(i % 2 ? 0.5 : -0.35)
          .rotateY(i * 1.9 + y)
          .translate(x, y - 0.1 - i * 0.42, z),
      ),
    ),
  }),
  mushroom: () => ({
    stalk: [stem(3.6, 0.45)],
    cap: [lathe([[0, 3.3], [1.55, 3.2], [1.75, 3.45], [1.45, 4.2], [0.85, 4.75], [0, 5]], 14)], // prettier-ignore
    spot: SPOTS.map(([x, y, z]) => dot(x, y - 0.1, z, 0.26, 0.7)),
  }),
  crystal: () => ({
    crystal: [
      shard(0, 0, 5.2, 0.55, 0),
      shard(0.8, 0.1, 2.6, 0.38, -0.2),
      shard(-0.7, 0.65, 3.3, 0.4, 0.14),
      shard(0.05, -0.85, 1.7, 0.32, 0.05),
    ],
  }),
  deadtree: () => ({
    bark: [stem(4.4, 0.38)],
    branch: [
      limb([0, 2.4, 0], [1.2, 4, 0.2], 0.2),
      limb([0.7, 3.3, 0.1], [0.8, 4.4, 0.7], 0.12),
      limb([0, 3, 0], [-1.1, 4.8, -0.1], 0.2),
      limb([-0.6, 3.9, 0], [-1.2, 4.1, 0.6], 0.11),
      limb([0, 2.8, 0], [0.1, 4.2, -1.1], 0.17),
      limb([0, 4.1, 0], [0.3, 5.7, 0.3], 0.2),
    ],
  }),
  bush: () => ({
    leaf: [
      ball(0, 0.95, 0, 0.95, 0.95),
      ball(0.6, 0.55, 0.2, 0.68),
      ball(-0.5, 0.55, 0.4, 0.7),
      ball(0, 0.5, -0.62, 0.66),
    ],
  }),
  flowers: () => ({
    stem: FLOWERS.map(([x, y, z]) => limb([x * 0.7, 0, z * 0.7], [x, y, z], 0.08, 3)),
    petal: FLOWERS.flatMap(([x, y, z]) => petals(x, y, z, 0.48)),
    middle: FLOWERS.map(([x, y, z]) => dot(x, y + 0.05, z, 0.17)),
  }),
  tulips: () => ({
    stem: TULIPS.flatMap(([x, y, z]) => [limb([x, 0, z], [x, y, z], 0.09, 3), blade(x, z, 0.25, y * 0.6)]),
    petal: TULIPS.map(
      ([x, y, z]) =>
      lathe([[0, 0], [0.3, 0.12], [0.34, 0.4], [0.24, 0.72], [0, 0.5]], 6).translate(x, y - 0.1, z), // prettier-ignore
    ),
  }),
  daisies: () => ({
    stem: DAISIES.map(([x, y, z]) => limb([x * 0.8, 0, z * 0.8], [x, y, z], 0.07, 3)),
    petal: DAISIES.flatMap(([x, y, z]) => petals(x, y, z, 0.42, 6)),
    middle: DAISIES.map(([x, y, z]) => dot(x, y + 0.05, z, 0.16)),
  }),
  lavender: () => ({
    leaf: LAVENDER.map(([x, z]) => limb([x * 0.5, 0, z * 0.5], [x, 0.95, z], 0.13, 3)),
    petal: LAVENDER.map(([x, z], i) => lathe([[0, 0], [0.22, 0.2], [0.17, 0.7], [0, 1.1]], 5).translate(x, 0.8 + (i % 3) * 0.12, z)), // prettier-ignore
  }),
  sunflowers: () => ({
    stem: [
      limb([-0.2, 0, -0.2], [-0.2, 3.3, -0.2], 0.13, 4),
      limb([0.7, 0, 0.5], [0.7, 2.2, 0.5], 0.12, 4),
      blade(-0.3, -0.2, 0.7, 1.7, 0.16),
      blade(0.7, 0.4, 0.5, 1.2, 0.16),
    ],
    petal: [
      ...petals(0, 0, 0, 0.72, 9).map((p) => faceOut(p, -0.2, 3.3, -0.2)),
      ...petals(0, 0, 0, 0.58, 9).map((p) => faceOut(p, 0.7, 2.2, 0.5)),
    ],
    seedhead: [
      faceOut(dot(0, 0.06, 0, 0.36, 0.4), -0.2, 3.3, -0.2),
      faceOut(dot(0, 0.06, 0, 0.29, 0.4), 0.7, 2.2, 0.5),
    ],
  }),
  tallgrass: () => ({
    leaf: [
      ...round(6, (c, s, i) => blade(c * 0.75, s * 0.75, 0.45, 1.15 + (i % 3) * 0.3)),
      ...round(4, (c, s, i) => blade(c * 0.3, s * 0.3, 0.25, 1.7 + (i % 2) * 0.35), 0.5),
    ],
  }),
  fern: () => ({
    leaf: round(7, (_c, _s, i) =>
      leaflet(0.68, 0.24, 0.06)
        .translate(0.66, 0, 0)
        .rotateZ(0.35 + (i % 2) * 0.25)
        .rotateY((i / 7) * 2 * Math.PI)
        .translate(0, 0.12, 0),
    ),
  }),
  reeds: () => ({
    stem: [
      ...REEDS.map(([x, y, z]) => limb([x, 0, z], [x, y, z], 0.09, 4)),
      ...round(5, (c, s, i) => blade(c * 0.7, s * 0.7, 0.35, 1.5 + (i % 3) * 0.5), 0.3),
    ],
    reedtop: REEDS.map(([x, y, z]) => move(new THREE.CapsuleGeometry(0.17, 0.5, 2, 6), x, y, z)),
  }),
};
const FIXED = { ...PART_COLOURS, snow: '#f4f8fb', mark: '#4a4640', spot: '#fbf6ea', middle: '#f4c430' };
// The colour of a plant's part: the plant's own (space.js plantLook), or one all plants share.
const wears = (part, look) => FIXED[part] ?? { branch: look.bark, crystal: look.leaf }[part] ?? look[part];
const TRUNK = new Set(['bark', 'mark', 'stalk']); // what stands under the crown and grows longer to lift it
const PLANT_LINE = 0.14; // outline width, in the same units…
const STREET_LINE = 0.022; // …and on a street, where plants come in very different sizes, in world units

// The kinds with a rounded shape of their own.
export const isSmoothPlant = (kind) => Boolean(SHAPES[kind]);

function merged(shapes) {
  const loose = shapes.some((s) => !s.index); // shapes merge only when all share corners or none do
  return mergeGeometries(loose ? shapes.map((s) => (s.index ? s.toNonIndexed() : s)) : shapes);
}

const highest = (shapes) =>
  Math.max(
    ...shapes.map((shape) => {
      shape.computeBoundingBox();
      return shape.boundingBox.max.y;
    }),
  );

// A kind's crown, everything but its trunk, in cube units: how far it reaches out, where it starts, and whether it can
// be lifted (a cactus has no trunk to lift it on). `trunk`: how high the trunk goes.
const crowns = new Map();
export function crownOf(kind) {
  if (crowns.has(kind)) return crowns.get(kind);
  const parts = Object.entries(SHAPES[kind]());
  const [trunk, crown] = [true, false].map((is) => parts.filter(([part]) => TRUNK.has(part) === is).flatMap(([, shapes]) => shapes)); // prettier-ignore
  let reach = 0,
    bottom = Infinity;
  for (const shape of crown) {
    const at = shape.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      reach = Math.max(reach, Math.hypot(at.getX(i), at.getZ(i)));
      bottom = Math.min(bottom, at.getY(i));
    }
  }
  crowns.set(kind, { reach, bottom, canLift: trunk.length > 0, trunk: trunk.length ? highest(trunk) : 0 });
  return crowns.get(kind);
}

// Crystals glow: they ignore the light, day and night.
const materialOf = (part) =>
  part === 'crystal' ? new THREE.MeshBasicMaterial({ vertexColors: true }) : toon();

// `plants`: [{ kind, seed, matrix, tile, fit, small }], `matrix` putting a plant of cube units where it stands. Clicking a
// plant picks its `tile`; without one, clicks pass through. `fit` (streets; game/solids.js crownFit): { across, lift },
// the plant's exact size, keeping people's way clear; without one each is a little bigger or smaller by its look.
// `small` ones (flowers, grasses) get no outline: it would be as thick as their stems.
export function plantGroup(plants, { outlines = true } = {}) {
  const group = new THREE.Group();
  const byKind = Map.groupBy(plants, (p) => (SHAPES[p.kind] ? p.kind : 'oak'));
  const turn = new THREE.Matrix4(),
    m = new THREE.Matrix4(),
    size = new THREE.Vector3();
  for (const [kind, list] of byKind) {
    const looks = list.map((p) => plantLook(p.kind, p.seed));
    const { trunk } = crownOf(kind);
    for (const [part, shapes] of Object.entries(SHAPES[kind]())) {
      const mesh = new THREE.InstancedMesh(merged(shapes), materialOf(part), list.length);
      list.forEach((p, i) => {
        turn.makeRotationY(((hs(p.seed + ':turn') % 360) / 180) * Math.PI);
        m.multiplyMatrices(p.matrix, turn);
        if (!p.fit)
          m.scale(size.setScalar(0.7 + 0.35 * looks[i].scale)); // 0.9 to 1.25: as on the street, no two alike
        else {
          const { across, lift } = p.fit;
          if (TRUNK.has(part)) m.scale(size.set(1, 1 + lift / trunk, 1));
          else m.multiply(turn.makeTranslation(0, lift, 0)).scale(size.set(across, 1, across));
        }
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, vivid(wears(part, looks[i])));
      });
      if (list[0].tile) mesh.userData.pick = (hit) => list[hit.instanceId].tile;
      group.add(mesh);
      if (outlines && !list[0].small)
        group.add(list[0].fit ? outlineOf(mesh, STREET_LINE, true) : outlineOf(mesh, PLANT_LINE));
    }
  }
  return group;
}

// Cloud puffs: `matrices` place a unit cube per puff; a ball swells past it so neighbours melt into one cloud.
const PUFF = 1.15; // radius
const PUFF_BASE = -0.45; // clouds are flat underneath: nothing hangs lower than this
const CLOUD_LINE = 0.05;
const PUFF_SIZES = [0.7, 1.15]; // big and small puffs
function puffShape() {
  const shape = new THREE.SphereGeometry(PUFF, 18, 12);
  const at = shape.getAttribute('position');
  for (let i = 0; i < at.count; i++) at.setY(i, Math.max(PUFF_BASE, at.getY(i)));
  shape.computeVertexNormals();
  return shape;
}

export function puffGroup(matrices, colour) {
  const mesh = new THREE.InstancedMesh(puffShape(), toon({ color: vivid(colour) }), matrices.length);
  const m = new THREE.Matrix4(),
    size = new THREE.Vector3();
  matrices.forEach((at, i) => {
    size.setScalar(THREE.MathUtils.lerp(...PUFF_SIZES, (hs('puff:' + i * 7919) % 1000) / 1000));
    mesh.setMatrixAt(i, m.copy(at).scale(size));
  });
  const group = new THREE.Group();
  group.add(mesh, outlineOf(mesh, CLOUD_LINE));
  return group;
}

// A floating island in island units, its top at y = 1 like the block island's: a soft grassy dome, an earth band
// and rock narrowing to a point. `colours`: { top, earth, rock, water }.
const DOME = 0.5; // how much higher the middle of the top is
const LIP = 0.35; // how far the grass hangs over the edge
export function smoothIsland(seed, radius, colours) {
  const { reach, depth, fall } = islandOutline(seed, radius);
  // each band: rings from the top down as [share of the outline, height]
  const under = (d) => [(1 - d / (depth + 1)) ** 0.8, 1 - d];
  const bands = [
    ['top', [[0, 1 + DOME], [0.35, 1 + DOME * 0.9], [0.7, 1 + DOME * 0.5], [0.95, 1 + 0.1], [1.05, 1 - LIP * 0.4], [1, 1 - LIP]]], // prettier-ignore
    ['earth', [[1, 1 - LIP], [0.96, 0.2], under(1.4)]],
    [
      'rock',
      [under(1.4), under(1.4 + (depth - 1.4) * 0.35), under(1.4 + (depth - 1.4) * 0.7), [0, 1 - depth - 0.6]],
    ],
  ];
  const n = reach.length;
  const parts = bands.map(([name, rings]) => {
    const positions = rings.flatMap(([share, y]) =>
      reach.flatMap((r, k) => {
        const a = (k / n) * 2 * Math.PI;
        return [Math.cos(a) * r * share, y, Math.sin(a) * r * share];
      }),
    );
    const index = [];
    for (let ring = 0; ring < rings.length - 1; ring++)
      for (let k = 0; k < n; k++) {
        const [a, b] = [ring * n + k, ring * n + ((k + 1) % n)];
        index.push(a, b, a + n, b, b + n, a + n);
      }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry, toon({ color: vivid(colours[name]) }));
  });
  if (fall) {
    // over the edge on the +x side, then straight down past the rock
    const edge = reach[0];
    const path = [[edge * 0.7, 1.25], [edge * 1.02, 1.05], [edge + 0.5, 0], [edge + 0.6, -depth - 4]]; // prettier-ignore
    const curve = new THREE.CatmullRomCurve3(path.map(([x, y]) => new THREE.Vector3(x, y, 0)));
    parts.push(
      new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.4, 8), toon({ color: vivid(colours.water) })),
    );
  }
  const group = new THREE.Group();
  for (const part of parts) group.add(part, outlineOf(part, 0.12));
  return group;
}
