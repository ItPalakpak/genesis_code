// People and their rowboats in the smooth style: rounded bodies, anime faces and a few hairstyles. Built round the same
// joints as the block figure (game/figure.js), in the same units, and within the room solids.js gives a person, so
// poses, seats and walking stay the same.
import * as THREE from 'three';
import { BOAT_PARTS, HAIRSTYLES, PIVOT_Y, SEAT } from '../../game/figure.js';
import { lathe, limb, merged, move } from './shapes.js';
import { toon } from './toon.js';
import { figureDetail } from './detail.js';

export const FIGURE_LINE = 0.021; // outline width in figure units

const HEAD = { y: 1.31, r: 0.205 };
const HAIR_R = 0.232;
const ARM_X = 0.3; // where the hands hang
const LEG_X = 0.1;
const SHOULDER_Y = PIVOT_Y.arm - 0.06;

// Part of a head-shaped shell: `turn` from–to round the head (0 = left, ¼ = the face, ¾ = the back), `down` from the
// crown (0) to the chin (1). The lower half draws in towards the chin.
function shell(r, [turnFrom, turnTo], [downFrom, downTo], [across, up]) {
  const shape = new THREE.SphereGeometry(
    r,
    across,
    up,
    turnFrom * 2 * Math.PI,
    (turnTo - turnFrom) * 2 * Math.PI,
    downFrom * Math.PI,
    (downTo - downFrom) * Math.PI,
  );
  const at = shape.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const low = Math.max(0, -at.getY(i) / r);
    at.setX(i, at.getX(i) * (1 - 0.3 * low * low));
    if (at.getZ(i) < 0) at.setZ(i, at.getZ(i) * (1 - 0.2 * low * low));
  }
  shape.computeVertexNormals();
  return move(shape, 0, HEAD.y, 0);
}
const ROUND = [0, 1];

// A lock of hair: wide at its root, pointed at its tip, and lying flat against the head.
function lock(from, to, r) {
  const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
  const middle = a.clone().add(b).divideScalar(2);
  const along = b.clone().sub(a);
  const height = along.length();
  along.normalize();
  const side = new THREE.Vector3().crossVectors(along, middle.clone().setY(middle.y - HEAD.y)).normalize();
  const out = new THREE.Vector3().crossVectors(side, along);
  return new THREE.ConeGeometry(r, height, 5)
    .scale(1, 1, 0.45)
    .applyMatrix4(new THREE.Matrix4().makeBasis(side, along, out))
    .translate(...middle.toArray());
}
// A lock on the head at `turn` round it, from `down` to `tip`, standing `out` from it at its tip.
function lockAt(turn, down, tip, r, out = 0, lean = 0) {
  const spot = (t, d, reach) => {
    const [a, b] = [t * 2 * Math.PI, d * Math.PI];
    return [
      -Math.cos(a) * Math.sin(b) * reach,
      HEAD.y + Math.cos(b) * reach,
      Math.sin(a) * Math.sin(b) * reach,
    ];
  };
  return lock(spot(turn, down, HAIR_R - 0.035), spot(turn + lean, tip, HAIR_R + out), r);
}
const cap = () => shell(HAIR_R, ROUND, [0, 0.36], [13, 4]);
const sides = (tip) => [0.07, 0.43].map((t) => lockAt(t, 0.42, tip, 0.06, 0.012)); // in front of the ears
const back = (to) => shell(HAIR_R, [0.43, 1.07], [0.34, to], [10, 4]);
const fringe = (tips) =>
  tips.map((tip, i) =>
    lockAt(0.1 + (i / (tips.length - 1)) * 0.3, 0.3, tip, 0.062, -0.004, i % 2 ? 0.015 : -0.015),
  );

// One per HAIRSTYLES (game/figure.js).
const HAIR = {
  short: () => [
    cap(),
    back(0.66),
    ...fringe([0.5, 0.45, 0.49, 0.43, 0.5]),
    ...sides(0.58),
    ...[0.55, 0.68, 0.82, 0.95].map((t) => lockAt(t, 0.35, 0.5, 0.075, 0.06)),
    ...[0.2, 0.45, 0.7, 0.95].map((t) => lockAt(t, 0.12, 0.26, 0.07, 0.045)),
  ],
  bob: () => [cap(), back(0.74), ...fringe([0.5, 0.46, 0.47, 0.47, 0.46, 0.5]), ...sides(0.72)],
  ponytail: () => [
    cap(),
    back(0.62),
    ...fringe([0.5, 0.47, 0.41, 0.47, 0.5]),
    ...sides(0.68),
    move(new THREE.SphereGeometry(0.06, 7, 5), 0, HEAD.y + 0.1, -0.225),
    lock([0, HEAD.y + 0.1, -0.24], [0, HEAD.y - 0.32, -0.28], 0.075),
  ],
};

const torso = () =>
  lathe([[0.212, 0.49], [0.17, 0.72], [0.205, 0.95], [0.2, 1.04], [0.11, 1.095], [0.055, 1.1]], 12).scale(1, 1, 0.64); // prettier-ignore
const arm = (side) => [
  limb([side * 0.215, SHOULDER_Y, 0], [side * ARM_X, 0.62, 0], 0.074, 7),
  move(new THREE.SphereGeometry(0.074, 7, 5), side * 0.215, SHOULDER_Y, 0),
  limb([side * ARM_X, 0.6, 0], [side * (ARM_X - 0.02), 0.72, 0], 0.062, 7), // the cuff
];
const hand = (side) => [
  move(new THREE.SphereGeometry(0.056, 7, 5).scale(0.9, 1.1, 1), side * ARM_X, 0.565, 0),
];
const leg = (side) =>
  [move(lathe([[0.066, 0.1], [0.08, 0.34], [0.088, 0.55], [0, 0.6]], 8), side * LEG_X, 0, 0)]; // prettier-ignore
const boot = (side) => {
  const foot = new THREE.SphereGeometry(1, 8, 6).scale(0.083, 0.115, 0.14);
  const at = foot.getAttribute('position');
  for (let i = 0; i < at.count; i++) at.setY(i, Math.max(0, at.getY(i))); // a flat sole
  foot.computeVertexNormals();
  return [
    move(foot, side * LEG_X, 0, 0.025),
    move(lathe([[0.076, 0.03], [0.082, 0.2], [0.066, 0.21]], 8), side * LEG_X, 0, 0), // prettier-ignore
  ];
};
const head = () => [
  shell(HEAD.r, ROUND, [0, 1], [12, 8]),
  move(new THREE.CylinderGeometry(0.055, 0.06, 0.1, 7, 1, true), 0, 1.11, 0),
];

// The parts of one person: { name, role, pivot, side, hair, shapes }. A part with `hair` belongs to that style only.
const limbs = (name, role, pivot, shapes) =>
  [-1, 1].map((x) => ({
    name: name + (x < 0 ? 'L' : 'R'),
    role,
    pivot,
    side: pivot === 'leg' ? x : -x, // as in FIGURE_PARTS: an arm swings against the leg on its side
    shapes: () => shapes(x),
  }));
const PARTS = [
  ...limbs('leg', 'pants', 'leg', leg),
  ...limbs('boot', 'boots', 'leg', boot),
  { name: 'body', role: 'cloth', shapes: () => [torso()] },
  ...limbs('arm', 'cloth', 'arm', arm),
  ...limbs('hand', 'skin', 'arm', hand),
  { name: 'head', role: 'skin', shapes: head },
  ...HAIRSTYLES.map((hair) => ({ name: 'hair', role: 'hair', hair, shapes: HAIR[hair] })),
  { name: 'face', role: 'face', shapes: () => [shell(HEAD.r + 0.003, FACE.turn, FACE.down, [6, 6])] },
];
const FACE = { turn: [0.11, 0.39], down: [0.36, 0.86] };

// Made once and kept: every person shares them. Each is placed from its joint (or the feet), as drawn.
let shapes = null;
export const figureShapes = () =>
  (shapes ??= PARTS.map(({ shapes: make, ...part }) => ({
    ...part,
    lined: part.role !== 'face',
    geometry: merged(make()).translate(0, part.pivot ? -PIVOT_Y[part.pivot] : 0, 0),
  })));

// The face, painted on its own patch: big anime eyes (an iris in rings, two shines, lashes with a flick), brows, a small
// nose, a smile and a blush.
const FACE_SIZE = 256;
let facePicture = null;
function faceTexture() {
  if (facePicture) return facePicture;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = FACE_SIZE;
  const ctx = canvas.getContext('2d');
  const oval = (x, y, rx, ry, colour) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
    ctx.fill();
  };
  const line = (width, colour, x0, y0, cx, cy, x1, y1) => {
    ctx.lineWidth = width;
    ctx.strokeStyle = colour;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx, cy, x1, y1);
    ctx.stroke();
  };
  for (const s of [-1, 1]) {
    const x = FACE_SIZE / 2 + s * 62;
    oval(x + s * 16, 166, 24, 11, 'rgba(240, 110, 100, 0.3)'); // blush
    oval(x + s * 10, 162, 9, 4, 'rgba(255, 255, 255, 0.35)'); // its shine
    oval(x, 104, 28, 39, '#ffffff');
    oval(x, 100, 27, 30, 'rgba(120, 130, 170, 0.18)'); // the lid's shade on the white
    // the iris in rings, darkest at the top, lightest where the light comes through at the bottom
    oval(x - s * 2, 107, 22, 35, '#27305a');
    oval(x - s * 2, 111, 19, 30, '#33406e');
    oval(x - s * 2, 120, 16, 20, '#5572b4');
    oval(x - s * 2, 128, 12, 11, '#8fb0e6');
    oval(x - s * 2, 104, 9, 15, '#121322');
    oval(x - 10, 89, 9, 11, '#ffffff'); // the big shine
    oval(x + 8, 126, 4, 4, 'rgba(255, 255, 255, 0.85)'); // the small one
    line(12, '#1d1a26', x - 31, 85, x, 46, x + 31, 84); // the lash line
    line(5, '#1d1a26', x + s * 26, 80, x + s * 34, 72, x + s * 40, 74); // a flick at its outer end
    line(3, 'rgba(60, 40, 50, 0.6)', x - 20, 142, x, 150, x + 20, 142); // the lower lash
    line(6, '#4a3636', x - 24, 40 - s * 3, x, 26, x + 24, 40 + s * 3);
  }
  line(3, 'rgba(150, 90, 80, 0.55)', 126, 168, 124, 176, 130, 178); // the nose, a small shaded hook
  line(7, '#8c3f3f', 110, 196, 128, 212, 146, 196);
  oval(128, 203, 8, 3, 'rgba(230, 120, 120, 0.45)'); // the lip under the smile
  facePicture = new THREE.CanvasTexture(canvas);
  facePicture.colorSpace = THREE.SRGBColorSpace;
  facePicture.anisotropy = 4;
  return facePicture;
}

export const figureMaterial = (role) =>
  role === 'face'
    ? toon({
        map: faceTexture(),
        transparent: true,
        depthWrite: false,
        polygonOffset: true, // it lies right on the skin
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -4,
      })
    : figureDetail(toon({ side: role === 'hair' ? THREE.DoubleSide : THREE.FrontSide }), role, {
        pivotLeg: PIVOT_Y.leg,
        head: HEAD.y,
      });

// The rowboat: one curved hull, open inside, with a rail round it, a bench and two oars.
const BOAT = { stern: -0.53, bow: 0.72, half: 0.32, keel: -0.05, side: 0.3, wall: 0.035 };
const across = (k) =>
  Math.min(1, 0.78 + k * 0.9) * Math.sqrt(Math.max(0, 1 - Math.max(0, (k - 0.3) / 0.7) ** 2.2));
const rise = (k) => BOAT.side + 0.09 * k ** 3;
const ribAt = (k) => BOAT.stern + (BOAT.bow - BOAT.stern) * k;
function hull() {
  const [ribs, steps] = [9, 8];
  const points = [],
    faces = [];
  for (let r = 0; r <= ribs; r++) {
    const k = r / ribs;
    const loop = [0, 1].flatMap((inside) =>
      Array.from({ length: steps + 1 }, (_, i) => {
        const a = Math.PI * (inside ? 1 - i / steps : i / steps);
        const w = Math.max(0, BOAT.half * across(k) - inside * BOAT.wall);
        const bottom = BOAT.keel + inside * BOAT.wall;
        const y = rise(k) - Math.sin(a) ** 0.7 * (rise(k) - bottom);
        return [-Math.cos(a) * w, y, ribAt(k)];
      }),
    );
    points.push(...loop.flat());
  }
  const n = 2 * (steps + 1);
  const quad = (a, b, c, d) => faces.push(a, b, c, a, c, d);
  for (let r = 0; r < ribs; r++)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      quad(r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i);
    }
  // the flat stern, seen from behind and from inside
  for (let i = 1; i < steps; i++) faces.push(0, i + 1, i, 0, i, i + 1);
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  shape.setIndex(faces);
  shape.computeVertexNormals();
  return shape;
}
function rail() {
  const side = (s) =>
    Array.from({ length: 9 }, (_, i) => {
      const k = s < 0 ? i / 9 : 1 - (i + 1) / 9;
      return new THREE.Vector3(s * (BOAT.half * across(k) - 0.015), rise(k), ribAt(k));
    });
  const way = new THREE.CatmullRomCurve3([...side(-1), new THREE.Vector3(0, rise(1), BOAT.bow), ...side(1)], true); // prettier-ignore
  return new THREE.TubeGeometry(way, 36, 0.028, 5, true);
}
const oar = (s) => [
  limb([s * 0.72, 0.29, 0.05], [s * 0.26, 0.35, 0.05], 0.022, 5),
  move(new THREE.SphereGeometry(1, 7, 5).scale(0.11, 0.02, 0.045), s * 0.72, 0.285, 0.05),
];
const colourOf = (name) => BOAT_PARTS.find((p) => p.name === name).colour;
const BOAT_SHAPES = {
  hull: () => [hull()],
  gunwaleL: () => [rail(), new THREE.BoxGeometry(0.52, 0.05, 0.2).translate(0, SEAT.y - 0.03, SEAT.z)],
  oarL: () => [...oar(-1), ...oar(1)],
};

// { name, colour, geometry, lined }, one per colour, kept like figureShapes.
let boats = null;
export const boatShapes = () =>
  (boats ??= Object.entries(BOAT_SHAPES).map(([name, make]) => ({
    name,
    colour: colourOf(name),
    lined: name !== 'oarL',
    geometry: merged(make()),
  })));
export const boatMaterial = () => toon({ side: THREE.DoubleSide });
