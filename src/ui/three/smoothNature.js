// Trees, clouds and floating islands of the smooth planet style: rounded shapes in flat light with a thin outline,
// where the block style has cubes. Each shape is drawn once per tree or puff (instanced), so a forest is a few draws.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hs } from '../../game/world.js';
import { plantLook } from '../../game/space.js';
import { islandOutline } from '../../game/islands.js';
import { outlineOf, toon, vivid } from './toon.js';

// Tree shapes, in the units of the block trees' cubes (space.js PLANTS), feet at y = 0.
const move = (geometry, x, y, z) => geometry.translate(x, y, z);
const ball = (x, y, z, r, flat = 0.85) => move(new THREE.SphereGeometry(r, 11, 8).scale(1, flat, 1), x, y, z);
const stem = (height, r) => move(new THREE.CylinderGeometry(r * 0.7, r, height, 8), 0, height / 2, 0);
const cone = (y, r, height) => move(new THREE.ConeGeometry(r, height, 14), 0, y + height / 2, 0);
const pill = (x, y, z, r, length) => move(new THREE.CapsuleGeometry(r, length, 4, 10), x, y, z);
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

// kind → its parts, each a list of shapes and which of the plant's colours (plantLook) it wears.
const TREES = {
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
};
const SNOW = '#f4f8fb';
const TREE_LINE = 0.14; // outline width, in the same units…
const STREET_LINE = 0.022; // …and on a street, where trees come in very different sizes, in world units

// The kinds with a rounded shape of their own.
export const isSmoothTree = (kind) => Boolean(TREES[kind]);

// A kind's crown, everything but its trunk, in cube units: how far it reaches out, where it starts, and whether it can
// be lifted (a cactus has no trunk to lift it on).
const crowns = new Map();
export function crownOf(kind) {
  if (crowns.has(kind)) return crowns.get(kind);
  const { bark, ...rest } = TREES[kind]();
  let reach = 0,
    bottom = Infinity;
  for (const shape of Object.values(rest).flat()) {
    const at = shape.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      reach = Math.max(reach, Math.hypot(at.getX(i), at.getZ(i)));
      bottom = Math.min(bottom, at.getY(i));
    }
  }
  crowns.set(kind, { reach, bottom, canLift: Boolean(bark) });
  return crowns.get(kind);
}

// `trees`: [{ kind, seed, matrix, tile, fit }], `matrix` putting a tree of cube units where it stands. Clicking a tree
// picks its `tile`; without one, clicks pass through. `fit` (streets; game/solids.js crownFit): { across, lift }, the
// tree's exact size, keeping people's way clear; without one each tree is a little bigger or smaller by its look.
export function treeGroup(trees, { outlines = true } = {}) {
  const group = new THREE.Group();
  const byKind = Map.groupBy(trees, (t) => (TREES[t.kind] ? t.kind : 'oak'));
  const turn = new THREE.Matrix4(),
    m = new THREE.Matrix4(),
    size = new THREE.Vector3();
  for (const [kind, list] of byKind) {
    const looks = list.map((t) => ({ ...plantLook(t.kind, t.seed), snow: SNOW }));
    for (const [part, shapes] of Object.entries(TREES[kind]())) {
      const shape = mergeGeometries(shapes);
      shape.computeBoundingBox();
      const mesh = new THREE.InstancedMesh(shape, toon(), list.length);
      list.forEach((t, i) => {
        turn.makeRotationY(((hs(t.seed + ':turn') % 360) / 180) * Math.PI);
        m.multiplyMatrices(t.matrix, turn);
        if (!t.fit)
          m.scale(size.setScalar(0.7 + 0.35 * looks[i].scale)); // 0.9 to 1.25: as on the street, no two alike
        else {
          const { across, lift } = t.fit;
          if (part === 'bark') m.scale(size.set(1, 1 + lift / shape.boundingBox.max.y, 1));
          else m.multiply(turn.makeTranslation(0, lift, 0)).scale(size.set(across, 1, across));
        }
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, vivid(looks[i][part]));
      });
      if (list[0].tile) mesh.userData.pick = (hit) => list[hit.instanceId].tile;
      group.add(mesh);
      if (outlines) group.add(list[0].fit ? outlineOf(mesh, STREET_LINE, true) : outlineOf(mesh, TREE_LINE));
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
