// Giant trees in the smooth style: the same layout as the block giants (game/space.js giantPieces), each piece a rounded
// shape. Every giant is its own size and form, so each is one mesh of its own.
import * as THREE from 'three';
import { hs } from '../../game/world.js';
import { GIANT_CUBE, giantPieces, giantSize, plantLook } from '../../game/space.js';
import { dot, lathe, limb, merged, round, shard } from './shapes.js';
import { STREET_LINE, wears } from './smoothNature.js';
import { outlineOf, toon, vivid } from './toon.js';

const PUFFS = 6; // smaller balls that make a big ball of leaves lumpy
const STRAND = 0.45; // half the thickness of a willow's hanging leaves, in cubes
const ARM = 0.8; // …of a cactus's arms
const TIER = 5; // cubes from one tier of a fir's branches to the next
const SPOTS = 9; // on a mushroom's cap
const PART_LOOK = { trunk: 'bark', leaves: 'leaf', cactus: 'leaf' }; // the cubes' names for parts → `wears`'s

const mean = (a, b) => a.map((v, i) => (v + b[i]) / 2);

// A palm's frond: a long leaf with a ridge along its middle, drooping to its tip.
function frond({ frond: angle, long, top }) {
  const STEPS = 7;
  const positions = [],
    index = [];
  for (let i = 0; i <= STEPS; i++) {
    const d = (i / STEPS) * long;
    const wide = 0.15 + 1.1 * Math.sin(Math.PI * (i / STEPS) ** 0.7);
    const y = top + 0.5 - (d * d) / (long * 1.2);
    positions.push(d, y - wide * 0.35, -wide, d, y, 0, d, y - wide * 0.35, wide, d, y - 0.15, 0);
    if (i === STEPS) break;
    const [a, b] = [i * 4, i * 4 + 4];
    for (const [p, q] of [[0, 1], [1, 2], [2, 3], [3, 0]]) index.push(a + p, a + q, b + p, b + p, a + q, b + q); // prettier-ignore
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shape.setIndex(index);
  shape.rotateY(-angle).computeVertexNormals();
  return shape;
}

// Each kind of piece → { shapes, snow? }: rounded shapes in cube units.
const DRAW = {
  ball({ ball: [x, y, z], rx, ry, from, part }, seed) {
    const sphere = (cx, cy, cz, r, h, detail) =>
      new THREE.SphereGeometry(1, detail, Math.ceil(detail * 0.7)).scale(r, h, r).translate(cx, cy, cz);
    if (from !== undefined) {
      const dome = [0, 0.25, 0.5, 0.75, 1].map((k) => [rx * Math.cos((k * Math.PI) / 2), y + ry * Math.sin((k * Math.PI) / 2)]); // prettier-ignore
      return { shapes: [lathe([[0, y + 0.3], [rx * 0.9, y - 0.4], ...dome], 20)] }; // prettier-ignore
    }
    if (part === 'trunk' || rx < 2 || ry < 2) return { shapes: [sphere(x, y, z, rx, ry, 14)] };
    const puffs = round(
      PUFFS,
      (c, s, i) => {
        const up = [0.3, -0.15, 0.45][i % 3];
        const size = 0.42 + (hs(`${seed}:puff${x}${i}`) % 100) / 900;
        return sphere(x + c * rx * 0.62, y + up * ry, z + s * rx * 0.62, rx * size, ry * size, 10);
      },
      hs(seed + x) % 6,
    );
    return { shapes: [sphere(x, y, z, rx * 0.92, ry * 0.95, 14), ...puffs] };
  },
  line({ line: [from, to], part }, seed, thick) {
    if (part === 'leaves')
      return { shapes: [limb(from, to, STRAND * 1.3, 5), dot(...from, STRAND * 1.6, 1)] };
    if (part !== 'cactus') return { shapes: [limb(from, to, Math.max(0.55, thick * 0.24), 7)] };
    const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
    const turn = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      b.clone().sub(a).normalize(),
    );
    const arm = new THREE.CapsuleGeometry(ARM, a.distanceTo(b), 4, 10).applyQuaternion(turn);
    return { shapes: [arm.translate(...mean(from, to))] };
  },
  column({ column: top, thick, roots, part }) {
    const r = thick / 2;
    const profile =
      part === 'cactus'
        ? [[r * 0.9, 0], [r, top * 0.4], [r * 0.95, top - r], [r * 0.6, top + 0.3], [0, top + 1]] // prettier-ignore
        : [...(roots ? [[r + 0.8, 0], [r + 0.25, 1]] : [[r, 0]]), [r, 2.5], [r * 0.7, top * 0.8], [r * 0.55, top + 0.8], [0, top + 1]]; // prettier-ignore
    const middle = thick % 2 ? 0 : -0.5; // where the cubes' own middle lies
    return { shapes: [lathe(profile, 12).translate(middle, 0, middle)] };
  },
  cone({ cone: from, reach, height }, seed, thick, kind) {
    const tall = height - from;
    if (kind === 'cypress')
      return { shapes: [lathe([[0, 0], [0.75, 0.04], [1, 0.2], [0.85, 0.5], [0.45, 0.8], [0, 1]].map(([r, y]) => [r * (reach + 0.6), from + y * tall]), 16)] }; // prettier-ignore
    const tiers = Math.min(7, Math.max(3, Math.round(tall / TIER)));
    const step = tall / (tiers + 0.7);
    const shapes = [],
      snow = [];
    for (let i = 0; i < tiers; i++) {
      const [y, r, h] = [from + i * step, reach * (1 - i / tiers) + 0.6, step * 1.7];
      const skirt = (k, out) => [r * k + out, y + h * (1 - k)];
      shapes.push(lathe([[0, y + h * 0.12], [r, y], skirt(0.55, 0.12), [0, y + h]], 16)); // prettier-ignore
      if (kind === 'snowpine') snow.push(lathe([skirt(0.74, 0.12), skirt(0.4, 0.22), [0, y + h + 0.15]], 16)); // the next tier hides the rest
    }
    return { shapes, snow };
  },
  frond: (piece) => ({ shapes: [frond(piece)] }),
};
const nameOf = (piece) => Object.keys(DRAW).find((name) => name in piece);

// Gives a shape one colour all over, keeping any shading of its own. Shapes merge only with the same attributes.
function painted(shape, colour) {
  shape.deleteAttribute('uv');
  const own = shape.getAttribute('color');
  const rgb = colour.toArray();
  const count = shape.getAttribute('position').count;
  const colours = Float32Array.from({ length: count * 3 }, (_, i) => rgb[i % 3] * (own?.array[i] ?? 1));
  return shape.setAttribute('color', new THREE.BufferAttribute(colours, 3));
}

// Lifts whatever hangs lower than people need, as the cubes in their way are left out in blocks (solids.js
// plantPlacer), and keeps the rest under the giant's `height`. `stand`: solids.js plantStand, with `sunk`, how far the
// tree's foot is below its tile's height.
function keepClear(shape, { dx, dz, clearTo, sunk }, height) {
  const at = shape.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const least = clearTo(dx + at.getX(i) * GIANT_CUBE, dz + at.getZ(i) * GIANT_CUBE) + sunk;
    at.setY(i, Math.max(Math.min(at.getY(i), height + 1), least / GIANT_CUBE));
  }
  return shape;
}

// A crystal giant's spires. The small ones stand in close, on the tiles its foot covers: people walk right by.
function spires(pieces, foot) {
  const room = (foot + 0.5) / GIANT_CUBE;
  return pieces.map(({ spire: [x, z], tall, base }) => {
    const wide = Math.min(base * 0.95, room * 0.6); // a shard's waist is a tenth wider than its foot
    const near = Math.min(1, (room - wide * 1.15) / (Math.hypot(x, z) || 1));
    return shard(x * near, z * near, tall, wide, 0);
  });
}

// One giant's shapes, in cube units: { lit, glowing }, lists of painted shapes.
export function giantShapes({ kind, seed, giant }) {
  const look = plantLook(kind, seed);
  const { height } = giantSize(kind, seed);
  const colour = (part) => vivid(wears(PART_LOOK[part] ?? part, look));
  const pieces = giantPieces(kind, seed);
  const crystals = pieces.filter((p) => p.spire);
  const thick = pieces.find((p) => p.column)?.thick;
  const branches = pieces.find((p) => p.cone);
  // a fir's round trunk would show beside its tip: it ends inside the lowest branches
  if (branches) pieces.find((p) => p.column).column = branches.cone + 3;
  const lit = pieces
    .filter((p) => !p.spire)
    .flatMap((piece) => {
      const { shapes, snow = [] } = DRAW[nameOf(piece)](piece, seed, thick, kind);
      const all = [
        ...shapes.map((shape) => painted(shape, colour(piece.part))),
        ...snow.map((shape) => painted(shape, colour('snow'))),
        ...(piece.from !== undefined ? spots(piece).map((shape) => painted(shape, colour('spot'))) : []),
      ];
      return piece.column ? all : all.map((shape) => keepClear(shape, giant, height));
    });
  return {
    lit,
    glowing: spires(crystals, giant.foot).map((shape) => painted(shape, colour('crystal'))),
  };
}

const spots = ({ ball: [, y], rx, ry }) =>
  round(SPOTS, (c, s, i) => {
    const out = i % 3 ? 0.72 : 0.35;
    return dot(c * rx * out, y + ry * Math.sqrt(1 - out * out), s * rx * out, rx * 0.13, 0.5);
  });

// `giants`: as smoothNature.js plantGroup's plants, each with `giant` (see keepClear).
export function giantGroup(giants, { outlines = true } = {}) {
  const group = new THREE.Group();
  for (const plant of giants) {
    const { lit, glowing } = giantShapes(plant);
    for (const [shapes, material] of [
      [lit, () => toon({ vertexColors: true })],
      [glowing, () => new THREE.MeshBasicMaterial({ vertexColors: true })],
    ]) {
      if (!shapes.length) continue;
      const mesh = new THREE.Mesh(merged(shapes), material());
      mesh.userData.pick = () => plant.tile;
      const whole = new THREE.Group();
      whole.add(mesh);
      if (outlines) whole.add(outlineOf(mesh, (2 * STREET_LINE) / GIANT_CUBE));
      whole.applyMatrix4(plant.matrix);
      group.add(whole);
    }
  }
  return group;
}
