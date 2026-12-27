// Rounded vehicles for the smooth style, made from the same boxes as the block ones (each box may name its `shape` in
// the game's data): x forward, y up, z to the right. A shape keeps to its box from above, so gaps in traffic stay
// real; wheels reach up into the body. A shape returns pieces: [geometry, colour?], in its box's colour by default.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { merged, round } from './shapes.js';
import { vivid } from './toon.js';

export const LAMP = 'lamp'; // a colour of its own: glows after dark
export const GLOW = 'glow'; // always bright: the lift field of a flying car
const TAIL_LIGHT = '#d23a2a';
const HUB = '#b9bdc4';
const DARK = '#2a3644';
const SKIN = '#e0ac7e';
const CARGO = ['#c0392b', '#2e6fb5', '#2f8a4c', '#e8b030', '#7a4a9a', '#d9822b', '#8a8a90'];

const plainBox = (l, h, w, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(l, h, w).translate(x, y, z);
// A model's own box, its edges rounded unless it is only seen from afar (`far`).
const softBox = ({ l, h, w, far }, r = 0.12) => {
  const radius = Math.min(r, 0.3 * Math.min(l, h, w));
  return far || radius < 0.012 ? plainBox(l, h, w) : new RoundedBoxGeometry(l, h, w, 1, radius);
};
// A wheel or a disc standing along the way it rolls.
const wheel = (r, wide, x, y, z, sides = 10) =>
  new THREE.CylinderGeometry(r, r, wide, sides).rotateX(Math.PI / 2).translate(x, y, z);

const hub = (r, x, y, z, side) =>
  new THREE.CircleGeometry(r, 8).rotateY(side > 0 ? 0 : Math.PI).translate(x, y, z);

// Pulls the top of a shape in: `front`, `back` and `sides` say by which share of the box.
function leaning(shape, { l, h, w }, front, back, sides) {
  const at = shape.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const up = at.getY(i) / h + 0.5;
    const x = at.getX(i);
    at.setX(i, x - up * l * (x > 0 ? front : -back) * Math.min(1, Math.abs(x) / (l * 0.3)));
    at.setZ(i, at.getZ(i) * (1 - (up * sides * w) / w));
  }
  shape.computeVertexNormals();
  return shape;
}

const lights = ({ l, h, w }, up = 0) => [
  ...[-1, 1].map((s) => [plainBox(0.03, 0.06, 0.12, l / 2, up * h, s * w * 0.33), LAMP]),
  ...[-1, 1].map((s) => [plainBox(0.03, 0.05, 0.1, -l / 2, up * h, s * w * 0.35), TAIL_LIGHT]),
];

// A flat shape seen from above (points [x, z]), `h` thick; or, `standing`, seen from the side (points [x, y]).
function slab(points, h, standing = false) {
  const shape = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([a, b]) => new THREE.Vector2(a, b))), {
    depth: h,
    bevelEnabled: false,
  }).translate(0, 0, -h / 2);
  return standing ? shape : shape.rotateX(Math.PI / 2);
}

// An airliner's skin: `u` along it from tail (0) to nose (1), `a` round it (0 = its right side, a quarter turn = the top).
const TAIL = 0.3;
const NOSE = 0.88;
function skinAt({ long, r }, u, a, out = 1) {
  const back = Math.max(0, 1 - u / TAIL);
  const front = Math.max(0, (u - NOSE) / (1 - NOSE));
  const radius = r * (1 - 0.85 * back ** 1.7) * Math.sqrt(Math.max(0, 1 - front ** 2.2)) * out;
  return [
    (u - 0.5) * long,
    r * 0.55 * back ** 2 - r * 0.12 * front ** 2 + radius * Math.sin(a),
    radius * Math.cos(a),
  ];
}
function skin(plane, [u0, u1], [a0, a1], alongSteps, roundSteps, out) {
  const points = [],
    faces = [];
  for (let i = 0; i <= alongSteps; i++)
    for (let k = 0; k <= roundSteps; k++)
      points.push(
        ...skinAt(plane, u0 + ((u1 - u0) * i) / alongSteps, a0 + ((a1 - a0) * k) / roundSteps, out),
      );
  const n = roundSteps + 1;
  for (let i = 0; i < alongSteps; i++)
    for (let k = 0; k < roundSteps; k++) {
      const p = i * n + k;
      faces.push(p, p + n, p + 1, p + 1, p + n, p + n + 1);
    }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  shape.setIndex(faces);
  shape.computeVertexNormals();
  return shape;
}
// Skin belongs to the whole plane, wherever the box that asks for it is.
const onPlane = ({ x, y, plane }, geometry) => [geometry.translate(-x, plane.y - y, 0)];
const BOTH_SIDES = ([a0, a1]) => [[a0, a1], [Math.PI - a1, Math.PI - a0]]; // prettier-ignore
const heightRange = (plane, off, h) => [off - h / 2, off + h / 2].map((y) => Math.asin(Math.max(-1, Math.min(1, y / plane.r)))); // prettier-ignore

// A ship from above: a square stern, straight sides and a pointed bow, `tip` of its box's length ahead of the middle.
function deckPlan({ l, w, tip = 0.636 }, wide = 1) {
  const shoulder = (tip - 0.5) * l + l * 0.12;
  const half = (w / 2) * wide;
  const bow = tip * l;
  const side = [
    [-l / 2, half * 0.86],
    [-l * 0.42, half],
    [bow - shoulder * 1.5, half],
    [bow - shoulder * 0.8, half * 0.82],
    [bow - shoulder * 0.3, half * 0.42],
  ];
  return [...side, [bow, 0], ...side.map(([x, z]) => [x, -z]).reverse()];
}
// Between two plans of the same number of points, one above the other.
function hullOf(top, bottom, h) {
  const n = top.length;
  const points = [...top.map(([x, z]) => [x, h / 2, z]), ...bottom.map(([x, z]) => [x, -h / 2, z])];
  const faces = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    faces.push([i, i + n, j], [j, i + n, j + n]);
    if (i > 0 && i < n - 1) faces.push([0, i, i + 1], [n, n + i + 1, n + i]);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(faces.flat().flatMap((i) => points[i]), 3)); // prettier-ignore
  shape.computeVertexNormals();
  return shape;
}

const SHAPES = {
  none: () => [], // drawn by another part
  box: (b) => [[softBox(b)]],
  // road vehicles
  car: (b) => [[softBox(b, 0.07)], ...lights(b, 0.1)],
  van: (b) => [[leaning(softBox(b, 0.1), b, 0.02, 0, 0.08)], ...lights(b, -0.25)],
  bus: (b) => [[softBox(b, 0.1)], ...lights(b, -0.36)],
  cab: (b) => [[leaning(softBox(b, 0.1), b, 0.02, 0, 0.04)], ...lights(b, -0.3).slice(0, 2)],
  cabin: (b) => [
    [leaning(softBox(b, 0.05), b, 0.24, 0.14, 0.2)],
    [plainBox(b.l * 0.6, 0.035, b.w * 0.8, -b.l * 0.05, b.h / 2), 'body'],
  ],
  wheels: ({ l, h, w }) => {
    const r = l > 2 ? 0.14 : 0.115;
    const y = r - h / 2;
    return [-1, 1].flatMap((end) =>
      [-1, 1].flatMap((s) => [
        [wheel(r, 0.12, end * l * 0.38, y, s * (w / 2 - 0.06))],
        [hub(r * 0.5, end * l * 0.38, y, s * (w / 2 + 0.004), s), HUB],
      ]),
    );
  },
  bike: ({ l, h, w }) => {
    const r = 0.1;
    return [-1, 1].map((end) => [wheel(r, Math.min(w, 0.05), end * (l / 2 - r), r - h / 2, 0)]);
  },
  rider: ({ h, w }) => [
    [new THREE.CapsuleGeometry(w * 0.42, h * 0.32, 3, 8).rotateZ(-0.25).translate(0, -h * 0.12, 0)],
    [new THREE.SphereGeometry(w * 0.36, 8, 6).translate(w * 0.3, h * 0.32, 0), SKIN],
    [
      new THREE.SphereGeometry(w * 0.4, 8, 4, 0, 2 * Math.PI, 0, Math.PI / 2).translate(
        w * 0.28,
        h * 0.35,
        0,
      ),
    ],
  ],
  // trains and cable cars
  coach: (b) => [[softBox(b, 0.16)]],
  // planes
  fuselage: (b) => [onPlane(b, skin(b.plane, [0, 1], [0, 2 * Math.PI], 18, 16))],
  stripe: (b) =>
    BOTH_SIDES(heightRange(b.plane, b.off, b.h)).map((range) =>
      onPlane(b, skin(b.plane, [0.2, 0.86], range, 8, 2, 1.012)),
    ),
  windows: (b) => {
    const { plane, off, h } = b;
    const count = Math.round(plane.long * 1.6);
    return BOTH_SIDES(heightRange(plane, off, h)).flatMap((range) =>
      Array.from({ length: count }, (_, i) => {
        const u = 0.26 + (i / count) * 0.58;
        return onPlane(b, skin(plane, [u, u + 0.3 / count], range, 1, 1, 1.012));
      }),
    );
  },
  cockpit: (b) => [onPlane(b, skin(b.plane, [0.925, 0.965], [0.45, Math.PI - 0.45], 2, 8, 1.02))],
  wing: ({ l, h, w, sweep = 0.6 }) => {
    const tip = -l * sweep;
    const half = [[l / 2, 0], [tip + l * 0.2, w / 2], [tip - l * 0.2, w / 2], [-l / 2, 0]]; // prettier-ignore
    return [[slab([...half, ...half.slice(1, 3).map(([x, z]) => [x, -z]).reverse()], h)]]; // prettier-ignore
  },
  fin: ({ l, h, w }) => [
    [slab([[l * 0.75, -h / 2], [-l * 0.15, h / 2], [-l * 0.6, h / 2], [-l * 0.4, -h / 2]], w, true)], // prettier-ignore
  ],
  engine: ({ l, h }) => [
    [new THREE.CylinderGeometry(h * 0.36, h / 2, l, 12).rotateZ(Math.PI / 2)],
    [new THREE.CircleGeometry(h * 0.4, 12).rotateY(Math.PI / 2).translate(l / 2 + 0.01, 0, 0), DARK],
  ],
  propeller: ({ h }) => [
    ...round(4, (c, s) => [
      plainBox(0.03, h / 2, h * 0.09)
        .translate(0, h / 4, 0)
        .rotateX(Math.atan2(c, s) + 0.4),
    ]),
    [new THREE.SphereGeometry(h * 0.1, 8, 6)],
  ],
  gear: ({ l, h, w }) => [
    [plainBox(0.06, h, 0.06)],
    ...[-1, 1].map((s) => [wheel(Math.min(l, h) / 2, w * 0.4, 0, Math.min(l, h) / 2 - h / 2, s * w * 0.4)]),
  ],
  // ships
  hull: (b) => [[hullOf(deckPlan(b), deckPlan({ ...b, tip: 0.56 }, 0.74), b.h)]],
  deck: (b) => [[hullOf(deckPlan(b, 0.97), deckPlan(b, 0.97), b.h)]],
  belt: (b) => [[hullOf(deckPlan({ ...b, tip: 0.595 }, 0.86), deckPlan({ ...b, tip: 0.59 }, 0.84), b.h)]],
  fender: (b) => [[hullOf(deckPlan({ ...b, tip: 0.5 }), deckPlan({ ...b, tip: 0.5 }), b.h)]],
  containers: ({ l, h, w, x }) => {
    const tiers = Math.round(h / 0.87);
    return Array.from({ length: tiers * 3 }, (_, i) => {
      const [row, tier] = [i % 3, Math.floor(i / 3)];
      const colour = CARGO[(Math.round(x) * 3 + i * 5 + CARGO.length * 99) % CARGO.length];
      return [
        plainBox(l * 0.97, 0.83, (w / 3) * 0.96, 0, tier * 0.87 + 0.43 - h / 2, (row - 1) * (w / 3)),
        colour,
      ];
    });
  },
};
export const SHAPE_NAMES = new Set(Object.keys(SHAPES));

function painted(geometry, colour) {
  const { r, g, b } = vivid(colour);
  const count = geometry.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colours.set([r, g, b], i * 3);
  return geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
}
const bare = (geometry) => {
  geometry.deleteAttribute('uv');
  return geometry;
};

// One model's boxes ({ x, y, z (middle), l, h, w, c, shape? }) as at most four shapes: `paint` (what takes each vehicle's
// own colour, `own` being that colour's name), `fixed` (all other
// colours, in the shape itself), LAMP and GLOW. `far`: no rounded edges.
export function smoothModel(boxes, own, far = false) {
  const kinds = {};
  for (const b of boxes)
    for (const [geometry, c = b.c] of SHAPES[b.shape ?? 'box']({ ...b, far })) {
      const kind = c === own ? 'paint' : c === LAMP || c === GLOW ? c : 'fixed';
      const placed = bare(geometry).translate(b.x, b.y, b.z);
      (kinds[kind] ??= []).push(kind === 'fixed' ? painted(placed, c) : placed);
    }
  return Object.fromEntries(Object.entries(kinds).map(([kind, list]) => [kind, merged(list)]));
}
