// Street structures. Touching building tiles form lots; each lot is cut into rectangles, biggest first, and each
// rectangle gets a structure (towers, domes, pagodas, stadiums, windmills…) drawn from a shuffled bag, so a type
// comes back only after most others have been used. A structure is a list of cubes: centre (x, z) in map-grid
// units (tile (x, y) spans x…x+1, y…y+1), bottom level y above the street's ground, size s (1 = a block; 0.5 and
// 0.25 for detail), and the material and colour it is drawn in. Pure data from the street's seed: street.js draws it.
import { hs, rng, NAMES, P, W, SIDE_WIDTH, streetFrame } from './world.js';
import { BARK, LAMP_GLASS } from './pixelPatterns.js';
import { ELEVATED_FROM, stationFootprints } from './elevated.js';

const MAX_SIDE = 5; // no rectangle wider than this, so big lots hold several structures
const EPS = 1e-6;
export const SIDEWALK_W = SIDE_WIDTH * 0.25; // 25% of a 2-lane road (0.5 tiles) reserved for sidewalk on road edges

const PALETTES = {
  wall: P.bld,
  plaster: ['#e8dcc8', '#d8c8b0', '#f0e6d0', '#c8d8d0', '#e0c8c0', '#d0d8e8'],
  glass: ['#7fb8d8', '#5fa0c8', '#88c8c0', '#9aa8d8', '#6a8fb0'],
  metal: ['#9aa3ab', '#7d868f', '#b0b8c0'],
  roof: ['#a8452f', '#6b4a8a', '#2f5a7a', '#3f6a3a', '#8a3a3a', '#4a4a52'],
  stone: ['#b8b0a0', '#9c968a', '#d8d0c0', '#a89880'],
  accent: ['#c0392b', '#e0a030', '#2f7a9a', '#3f8a5a'],
  neon: ['#7fe0ff', '#ff6fd8', '#9cff7f', '#ffd46f'],
};
// What each part is drawn with: [material (a texture kind), palette name or fixed colour].
const PARTS = {
  wall: [NAMES.bld, 'wall'],
  plaster: ['plaster', 'plaster'],
  glass: ['glass', 'glass'],
  metal: ['metal', 'metal'],
  roof: ['rooftile', 'roof'],
  stone: ['stone', 'stone'],
  accent: ['plaster', 'accent'],
  gold: ['gold', '#e8c04a'],
  white: ['plaster', '#f4f1e8'],
  red: ['plaster', '#c0392b'],
  dark: ['metal', '#3a3f48'],
  lamp: ['glass', LAMP_GLASS],
  grass: [NAMES.grass, '#5a9644'],
  water: [NAMES.water, P.water[0]],
  glow: ['glow', 'neon'],
  wood: [BARK, '#8a5a34'],
};
export const STRUCTURE_PARTS = Object.keys(PARTS);

const pick = (r, list) => list[Math.floor(r() * list.length)];
const between = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));

// Collects one structure's cubes, with its own colours picked once so a building is one colour throughout.
// `float(true)` marks the cubes added next as hovering (nobody stands on them from the ground); `movers` are moving
// parts the street animates: { path: 'line' | 'circle', ... } (see the advanced types).
function builder(r) {
  const colours = Object.fromEntries(Object.entries(PALETTES).map(([k, list]) => [k, pick(r, list)]));
  const cubes = [];
  const movers = [];
  const state = { floating: false };
  const add = (x, y, z, s, part) => {
    const [mat, colour] = PARTS[part];
    const cube = { x, y, z, s, mat, c: colours[colour] || colour };
    if (state.floating) cube.float = true;
    cubes.push(cube);
  };
  // Fills [x0,x1)×[y0,y1)×[z0,z1) with cubes of size s; `hollow` keeps only the shell nobody can see into.
  const box = (x0, x1, y0, y1, z0, z1, part, s = 1, hollow = true) => {
    const step = s === 1 && [x0, x1, z0, z1].some((v) => Math.abs(v - Math.round(v)) > 1e-4) ? 0.5 : s;
    const nx = Math.round((x1 - x0) / step),
      ny = Math.round((y1 - y0) / step),
      nz = Math.round((z1 - z0) / step);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++)
        for (let k = 0; k < nz; k++) {
          const edge = i === 0 || i === nx - 1 || j === 0 || j === ny - 1 || k === 0 || k === nz - 1;
          if (!hollow || edge) add(x0 + (i + 0.5) * step, y0 + j * step, z0 + (k + 0.5) * step, step, part);
        }
  };
  // A cube column of size s standing at (x, z) from level y0 up to y1.
  const column = (x, z, y0, y1, part, s) => {
    for (let y = y0; y < y1 - EPS; y += s) add(x, y, z, s, part);
  };
  // A round shell (cylinder wall) of s-cubes centred at (cx, cz), radius rad, from y0 to y1.
  const ring = (cx, cz, rad, y0, y1, part, s = 0.5) => {
    const n = Math.ceil(rad / s) + 1;
    for (let y = y0; y < y1 - EPS; y += s)
      for (let i = -n; i <= n; i++)
        for (let k = -n; k <= n; k++) {
          const d = Math.hypot((i + 0.5) * s, (k + 0.5) * s);
          if (Math.abs(d - rad) < s * 0.6) add(cx + (i + 0.5) * s, y, cz + (k + 0.5) * s, s, part);
        }
  };
  // A half sphere of s-cubes sitting on level y0.
  const dome = (cx, cz, rad, y0, part, s = 0.5, slit = false) => {
    const n = Math.ceil(rad / s) + 1;
    for (let j = 0; j * s < rad; j++)
      for (let i = -n; i <= n; i++)
        for (let k = -n; k <= n; k++) {
          const d = Math.hypot((i + 0.5) * s, (j + 0.5) * s, (k + 0.5) * s);
          if (Math.abs(d - rad) >= s * 0.7 || d > rad + s) continue;
          if (slit && i === 0 && k > 0) continue; // an observatory's opening
          add(cx + (i + 0.5) * s, y0 + j * s, cz + (k + 0.5) * s, s, part);
        }
  };
  // A pitched roof over [x0,x1)×[z0,z1) from level y0, the ridge running along x.
  const pitched = (x0, x1, z0, z1, y0, part, s = 0.5) => {
    for (let k = 0; z0 + k * s < z1 - k * s - EPS; k++)
      box(x0, x1, y0 + k * s, y0 + (k + 1) * s, z0 + k * s, z1 - k * s, part, s);
  };
  // A pyramid of layers stepping in by s each level.
  const steps = (x0, x1, z0, z1, y0, part, s = 0.5, solid = false) => {
    let k = 0;
    for (; x0 + k * s < x1 - k * s - EPS && z0 + k * s < z1 - k * s - EPS; k++)
      box(x0 + k * s, x1 - k * s, y0 + k * s, y0 + (k + 1) * s, z0 + k * s, z1 - k * s, part, s, !solid);
    return y0 + k * s;
  };
  const float = (on) => (state.floating = on);
  return { cubes, movers, add, box, column, ring, dome, pitched, steps, float, neon: colours.neon };
}

// Every type: `fits(w, h)` for a rectangle of w × h tiles, and `build(b, rect, r)`. Sizes are in blocks.
const T = {
  tower: {
    fits: () => true,
    build(b, { x, y, w, h }, r) {
      const top = between(r, 4, 9);
      b.box(x, x + w, 0, top, y, y + h, 'wall');
      b.box(x, x + w, top, top + 0.5, y, y + h, 'stone', 0.5);
      if (w >= 1.5 && h >= 1.5) b.box(x + 0.5, x + 1, top + 0.5, top + 2, y + 0.5, y + 1, 'metal', 0.5); // roof hut
    },
  },
  house: {
    fits: (w, h) => w <= 2 && h <= 2,
    build(b, { x, y, w, h }, r) {
      const floors = between(r, 1, 3);
      b.box(x, x + w, 0, floors, y, y + h, 'plaster');
      b.pitched(x, x + w, y, y + h, floors, 'roof');
      b.column(x + w - 0.25, y + 0.25, floors, floors + h / 2 + 0.5, 'wall', 0.5); // chimney
    },
  },
  kiosk: {
    fits: (w, h) => w * h <= 3,
    build(b, { x, y, w, h }) {
      b.box(x, x + w, 0, 1, y, y + h, 'plaster');
      b.box(x - 0.5, x + w + 0.5, 1, 1.5, y - 0.5, y, 'accent', 0.5); // awning over the front
      b.box(x, x + w, 1, 1.5, y, y + h, 'stone', 0.5);
      b.box(x + 0.25, x + w - 0.25, 1.5, 2, y + 0.25, y + 0.5, 'accent', 0.25); // sign
    },
  },
  obelisk: {
    fits: (w, h) => w <= 2 && h <= 2,
    build(b, { x, y, w, h }, r) {
      const cx = x + w / 2,
        cz = y + h / 2;
      b.box(cx - 0.5, cx + 0.5, 0, 0.5, cz - 0.5, cz + 0.5, 'stone', 0.5);
      const top = 0.5 + between(r, 5, 9) * 0.5;
      b.box(cx - 0.25, cx + 0.25, 0.5, top, cz - 0.25, cz + 0.25, 'stone', 0.5);
      b.add(cx, top, cz, 0.25, 'gold');
    },
  },
  waterTower: {
    fits: (w, h) => w <= 2 && h <= 2,
    build(b, { x, y, w, h }) {
      const cx = x + w / 2,
        cz = y + h / 2;
      for (const [dx, dz] of [
        [-0.375, -0.375],
        [0.375, -0.375],
        [-0.375, 0.375],
        [0.375, 0.375],
      ])
        b.column(cx + dx, cz + dz, 0, 3, 'dark', 0.25);
      b.ring(cx, cz, 0.5, 3, 4.5, 'metal');
      b.steps(cx - 0.75, cx + 0.75, cz - 0.75, cz + 0.75, 4.5, 'red', 0.25);
    },
  },
  radioMast: {
    fits: (w, h) => w <= 2 && h <= 2,
    build(b, { x, y, w, h }, r) {
      const cx = x + w / 2,
        cz = y + h / 2;
      b.box(cx - 0.5, cx + 0.5, 0, 1, cz - 0.5, cz + 0.5, 'dark', 0.5);
      const top = between(r, 9, 14);
      for (let level = 1; level < top; level++)
        b.column(cx, cz, level, level + 1, level % 2 ? 'red' : 'white', 0.25);
      b.add(cx, top, cz, 0.25, 'lamp');
    },
  },
  statue: {
    fits: (w, h) => w <= 2 && h <= 2,
    build(b, { x, y, w, h }) {
      const cx = x + w / 2,
        cz = y + h / 2;
      b.box(cx - 0.5, cx + 0.5, 0, 1, cz - 0.5, cz + 0.5, 'stone', 0.5);
      b.add(cx - 0.125, 1, cz, 0.25, 'gold'); // legs
      b.add(cx + 0.125, 1, cz, 0.25, 'gold');
      b.box(cx - 0.25, cx + 0.25, 1.25, 1.75, cz - 0.125, cz + 0.125, 'gold', 0.25, false);
      b.add(cx - 0.375, 1.5, cz, 0.25, 'gold'); // a raised arm
      b.add(cx - 0.375, 1.75, cz, 0.25, 'gold');
      b.add(cx, 1.75, cz, 0.25, 'gold'); // head
    },
  },
  windmill: {
    fits: (w, h) => w <= 2 && h <= 2,
    build(b, { x, y, w, h }) {
      const cx = x + w / 2,
        cz = y + h / 2;
      b.box(cx - 0.5, cx + 0.5, 0, 3, cz - 0.5, cz + 0.5, 'plaster', 0.5);
      b.steps(cx - 0.5, cx + 0.5, cz - 0.5, cz + 0.5, 3, 'roof', 0.25);
      for (let i = 1; i <= 5; i++) {
        const d = i * 0.25;
        b.add(cx + d, 2.375, cz - 0.625, 0.25, 'white'); // four sails, in the plane in front of the tower
        b.add(cx - d, 2.375, cz - 0.625, 0.25, 'white');
        b.add(cx, 2.375 + d, cz - 0.625, 0.25, 'white');
        if (2.375 - d >= 0) b.add(cx, 2.375 - d, cz - 0.625, 0.25, 'white');
      }
    },
  },
  lighthouse: {
    fits: (w, h) => w <= 2 && h <= 2,
    build(b, { x, y, w, h }) {
      const cx = x + w / 2,
        cz = y + h / 2;
      for (let level = 0; level < 7; level++)
        b.box(cx - 0.5, cx + 0.5, level, level + 1, cz - 0.5, cz + 0.5, level % 2 ? 'red' : 'white', 0.5);
      b.box(cx - 0.75, cx + 0.75, 7, 7.25, cz - 0.75, cz + 0.75, 'dark', 0.25);
      b.box(cx - 0.25, cx + 0.25, 7.25, 8, cz - 0.25, cz + 0.25, 'lamp', 0.25, false);
      b.steps(cx - 0.5, cx + 0.5, cz - 0.5, cz + 0.5, 8, 'red', 0.25);
    },
  },
  clockTower: {
    fits: (w, h) => w <= 2 && h <= 2,
    build(b, { x, y, w, h }) {
      const cx = x + w / 2,
        cz = y + h / 2;
      b.box(cx - 0.5, cx + 0.5, 0, 6, cz - 0.5, cz + 0.5, 'stone', 0.5);
      for (const [dx, dz] of [
        [0, -0.625],
        [0, 0.625],
        [-0.625, 0],
        [0.625, 0],
      ])
        b.add(cx + dx, 5, cz + dz, 0.25, 'gold'); // clock faces
      b.steps(cx - 0.75, cx + 0.75, cz - 0.75, cz + 0.75, 6, 'roof', 0.25);
    },
  },
  glassTower: {
    fits: (w, h) => w >= 2 && h >= 2,
    build(b, { x, y, w, h }, r) {
      const top = between(r, 11, 19);
      b.box(x, x + w, 0, top, y, y + h, 'glass');
      for (let level = 4; level < top; level += 4)
        b.box(x, x + w, level, level + 0.25, y, y + h, 'metal', 0.25);
      b.box(x + 0.5, x + w - 0.5, top, top + 1, y + 0.5, y + h - 0.5, 'metal', 0.5);
      b.column(x + w / 2, y + h / 2, top + 1, top + 4, 'dark', 0.25);
      b.add(x + w / 2, top + 4, y + h / 2, 0.25, 'lamp');
    },
  },
  ziggurat: {
    fits: (w, h) => w >= 2 && h >= 2,
    build(b, { x, y, w, h }) {
      let k = 0;
      for (; x + k < x + w - k - EPS && y + k < y + h - k - EPS; k += 0.5)
        b.box(x + k, x + w - k, k * 2, k * 2 + 1, y + k, y + h - k, 'stone', 0.5);
      b.add(x + w / 2, k * 2, y + h / 2, 0.5, 'accent');
    },
  },
  pyramid: {
    fits: (w, h) => w >= 2 && h >= 2,
    build(b, { x, y, w, h }) {
      const top = b.steps(x, x + w, y, y + h, 0, 'stone', 0.5);
      b.add(x + w / 2, top, y + h / 2, 0.25, 'gold');
    },
  },
  domeHall: {
    fits: (w, h) => w >= 2 && h >= 2,
    build(b, { x, y, w, h }, r) {
      const rad = Math.min(w, h) / 2;
      b.box(x, x + w, 0, 2, y, y + h, 'plaster');
      b.dome(x + w / 2, y + h / 2, rad, 2, pick(r, ['gold', 'metal', 'glass', 'accent']));
      b.column(x + w / 2, y + h / 2, 2 + rad, 3 + rad, 'gold', 0.25);
    },
  },
  roundTower: {
    fits: (w, h) => w >= 2 && h >= 2,
    build(b, { x, y, w, h }, r) {
      const rad = Math.min(w, h) / 2 - 0.25;
      const top = between(r, 5, 10);
      b.ring(x + w / 2, y + h / 2, rad, 0, top, 'stone');
      for (let k = 0; k * 0.5 < rad + 0.5; k++)
        b.ring(x + w / 2, y + h / 2, rad + 0.25 - k * 0.5, top + k * 0.5, top + (k + 1) * 0.5, 'roof');
    },
  },
  twistedTower: {
    fits: (w, h) => w >= 2 && h >= 2,
    build(b, { x, y, w, h }, r) {
      const cx = x + w / 2,
        cz = y + h / 2,
        half = Math.min(w, h) / 2 - 0.25,
        floors = between(r, 10, 16),
        twist = (pick(r, [-1, 1]) * Math.PI) / 18; // 10° a floor
      const part = pick(r, ['glass', 'plaster']);
      for (let f = 0; f < floors; f++) {
        const seen = new Set();
        const a = f * twist;
        for (let t = -half; t <= half + EPS; t += 0.25)
          for (const [u, v] of [
            [t, -half],
            [t, half],
            [-half, t],
            [half, t],
          ]) {
            const px = Math.round((u * Math.cos(a) - v * Math.sin(a)) * 2) / 2,
              pz = Math.round((u * Math.sin(a) + v * Math.cos(a)) * 2) / 2;
            const key = px + ',' + pz;
            if (seen.has(key)) continue;
            seen.add(key);
            b.add(cx + px, f, cz + pz, 0.5, part);
            b.add(cx + px, f + 0.5, cz + pz, 0.5, part);
          }
      }
      b.add(cx, floors, cz, 0.5, 'gold');
    },
  },
  spire: {
    fits: (w, h) => w >= 2 && h >= 2,
    build(b, { x, y, w, h }, r) {
      let level = 0,
        k = 0;
      for (; x + k < x + w - k - EPS && y + k < y + h - k - EPS; k += 0.5) {
        const tall = between(r, 2, 4);
        b.box(x + k, x + w - k, level, level + tall, y + k, y + h - k, k ? 'stone' : 'wall', 0.5);
        level += tall;
      }
      b.column(x + w / 2, y + h / 2, level, level + 4, 'metal', 0.25);
      b.add(x + w / 2, level + 4, y + h / 2, 0.25, 'gold');
    },
  },
  pagoda: {
    fits: (w, h) => w >= 2 && h >= 2,
    build(b, { x, y, w, h }, r) {
      const floors = between(r, 3, 5);
      let level = 0;
      for (let f = 0; f < floors; f++) {
        const inset = 0.25 + f * 0.25;
        if (x + inset >= x + w - inset - 0.5) break;
        b.box(x + inset, x + w - inset, level, level + 1, y + inset, y + h - inset, 'accent', 0.25);
        b.box(
          x + inset - 0.5,
          x + w - inset + 0.5,
          level + 1,
          level + 1.25,
          y + inset - 0.5,
          y + h - inset + 0.5,
          'roof',
          0.25,
        );
        level += 1.25;
      }
      b.column(x + w / 2, y + h / 2, level, level + 1.5, 'gold', 0.25);
    },
  },
  factory: {
    fits: (w, h) => w >= 2 && h >= 2,
    build(b, { x, y, w, h }, r) {
      b.box(x, x + w, 0, 2, y, y + h, 'wall');
      for (let i = 0; i < w; i++) b.pitched(x + i, Math.min(x + w, x + i + 1), y, y + h, 2, 'metal', 0.5); // sawtooth roof
      const stacks = between(r, 1, 3);
      for (let i = 0; i < stacks; i++) {
        const sx = x + 0.25 + ((i * 1.5) % Math.max(0.5, w - 0.5)),
          sz = y + h - 0.25;
        b.column(sx, sz, 0, between(r, 6, 9), 'wall', 0.5);
      }
    },
  },
  greenhouse: {
    fits: (w, h) => w >= 2 && h >= 2,
    build(b, { x, y, w, h }) {
      b.box(x, x + w, 0, 1.5, y, y + h, 'glass', 0.5);
      b.pitched(x, x + w, y, y + h, 1.5, 'glass', 0.5);
      b.box(x + 0.5, x + w - 0.5, 0, 0.5, y + 0.5, y + h - 0.5, 'grass', 0.5, false); // beds inside
    },
  },
  observatory: {
    fits: (w, h) => w >= 2 && h >= 2,
    build(b, { x, y, w, h }) {
      const rad = Math.min(w, h) / 2;
      b.ring(x + w / 2, y + h / 2, rad - 0.25, 0, 2, 'stone');
      b.dome(x + w / 2, y + h / 2, rad - 0.25, 2, 'white', 0.5, true);
    },
  },
  lBlock: {
    fits: (w, h) => w >= 2 && h >= 2,
    build(b, { x, y, w, h }, r) {
      const tall = between(r, 5, 9),
        low = between(r, 2, 4);
      b.box(x, x + w, 0, tall, y, y + 1, 'wall');
      b.box(x, x + 1, 0, low, y + 1, y + h, 'plaster');
      b.box(x, x + 1, low, low + 0.5, y + 1, y + h, 'grass', 0.5); // a roof garden on the low wing
    },
  },
  terraces: {
    fits: (w, h) => w >= 2 && h >= 2,
    build(b, { x, y, w, h }, r) {
      let top = between(r, 6, 9);
      for (let row = 0; row < h && top > 0; row++, top -= 2) {
        const y1 = Math.min(y + h, y + row + 1);
        b.box(x, x + w, 0, top, y + row, y1, 'plaster');
        b.box(x, x + w, top, top + 0.5, y + row, y1, 'grass', 0.5, false);
      }
    },
  },
  castle: {
    fits: (w, h) => w >= 3 && h >= 3,
    build(b, { x, y, w, h }) {
      const wall = (x0, x1, z0, z1) => {
        b.box(x0, x1, 0, 3, z0, z1, 'stone', 0.5);
        for (let px = x0; px < x1 - EPS; px += 0.5)
          for (let pz = z0; pz < z1 - EPS; pz += 0.5)
            if ((Math.round(px * 2) + Math.round(pz * 2)) % 2 === 0)
              b.add(px + 0.25, 3, pz + 0.25, 0.5, 'stone'); // battlements
      };
      wall(x, x + w, y, y + 0.5);
      wall(x, x + w, y + h - 0.5, y + h);
      wall(x, x + 0.5, y + 0.5, y + h - 0.5);
      wall(x + w - 0.5, x + w, y + 0.5, y + h - 0.5);
      for (const [cx, cz] of [
        [x, y],
        [x + w - 1, y],
        [x, y + h - 1],
        [x + w - 1, y + h - 1],
      ]) {
        b.box(cx, cx + 1, 0, 5, cz, cz + 1, 'stone', 0.5);
        b.steps(cx, cx + 1, cz, cz + 1, 5, 'roof', 0.25);
      }
      if (w >= 4 && h >= 4) {
        b.box(x + 1.5, x + w - 1.5, 0, 6, y + 1.5, y + h - 1.5, 'stone', 0.5);
        b.column(x + w / 2, y + h / 2, 6, 7.5, 'dark', 0.25);
        b.add(x + w / 2 + 0.25, 7.25, y + h / 2, 0.25, 'red'); // a flag
      } else b.box(x + 0.5, x + w - 0.5, 0, 0.5, y + 0.5, y + h - 0.5, 'grass', 0.5, false);
    },
  },
  courtyard: {
    fits: (w, h) => w >= 3 && h >= 3,
    build(b, { x, y, w, h }, r) {
      const top = between(r, 3, 5);
      b.box(x, x + w, 0, top, y, y + 1, 'plaster');
      b.box(x, x + w, 0, top, y + h - 1, y + h, 'plaster');
      b.box(x, x + 1, 0, top, y + 1, y + h - 1, 'plaster');
      b.box(x + w - 1, x + w, 0, top, y + 1, y + h - 1, 'plaster');
      b.box(x, x + w, top, top + 0.5, y, y + h, 'roof', 0.5);
      b.box(x + 1, x + w - 1, 0, 0.5, y + 1, y + h - 1, 'grass', 0.5, false);
      b.box(
        x + w / 2 - 0.25,
        x + w / 2 + 0.25,
        0.5,
        1,
        y + h / 2 - 0.25,
        y + h / 2 + 0.25,
        'water',
        0.25,
        false,
      );
    },
  },
  twinTowers: {
    fits: (w, h) => Math.max(w, h) >= 3,
    build(b, { x, y, w, h }, r) {
      const top = between(r, 9, 15),
        bridge = Math.floor(top * 0.6);
      const along = w >= h;
      const [a0, a1, b0, b1] = along ? [x, x + 1, x + w - 1, x + w] : [y, y + 1, y + h - 1, y + h];
      const across = along ? [y, y + h] : [x, x + w];
      const tower = (s0, s1) =>
        along
          ? b.box(s0, s1, 0, top, across[0], across[1], 'glass')
          : b.box(across[0], across[1], 0, top, s0, s1, 'glass');
      tower(a0, a1);
      tower(b0, b1);
      const mid = (across[0] + across[1]) / 2;
      if (along) b.box(a1, b0, bridge, bridge + 1, mid - 0.5, mid + 0.5, 'metal', 0.5);
      else b.box(mid - 0.5, mid + 0.5, bridge, bridge + 1, a1, b0, 'metal', 0.5);
    },
  },
  archGate: {
    fits: (w, h) => Math.max(w, h) >= 3 && Math.min(w, h) <= 2,
    build(b, { x, y, w, h }) {
      const along = w >= h;
      const len = along ? w : h;
      const span = (s0, s1, y0, y1, part) =>
        along
          ? b.box(x + s0, x + s1, y0, y1, y, y + h, part, 0.5)
          : b.box(x, x + w, y0, y1, y + s0, y + s1, part, 0.5);
      span(0, 1, 0, 4, 'stone');
      span(len - 1, len, 0, 4, 'stone');
      span(0, len, 4, 5, 'stone');
      span(len / 2 - 0.25, len / 2 + 0.25, 5, 5.5, 'gold');
    },
  },
  stadium: {
    fits: (w, h) => w >= 4 && h >= 4,
    build(b, { x, y, w, h }) {
      for (let k = 0; k < 3; k++) {
        const i = k * 0.5,
          top = 2.5 - k * 0.75;
        b.box(x + i, x + w - i, 0, top, y + i, y + 0.5 + i, 'stone', 0.5, false);
        b.box(x + i, x + w - i, 0, top, y + h - 0.5 - i, y + h - i, 'stone', 0.5, false);
        b.box(x + i, x + 0.5 + i, 0, top, y + 0.5 + i, y + h - 0.5 - i, 'stone', 0.5, false);
        b.box(x + w - 0.5 - i, x + w - i, 0, top, y + 0.5 + i, y + h - 0.5 - i, 'stone', 0.5, false);
      }
      b.box(x + 1.5, x + w - 1.5, 0, 0.5, y + 1.5, y + h - 1.5, 'grass', 0.5, false);
      for (const [cx, cz] of [
        [x + 0.25, y + 0.25],
        [x + w - 0.25, y + 0.25],
        [x + 0.25, y + h - 0.25],
        [x + w - 0.25, y + h - 0.25],
      ]) {
        b.column(cx, cz, 2.5, 6, 'dark', 0.25);
        b.add(cx, 6, cz, 0.25, 'lamp');
      }
    },
  },
};
export const STRUCTURE_TYPES = Object.keys(T);

// Type II civilizations and up (game/civilization.js) also build these.
const ADVANCED = {
  arcology: {
    fits: (w, h) => w >= 3 && h >= 3,
    build(b, { x, y, w, h }) {
      let level = 0,
        k = 0;
      for (; x + k < x + w - k - 0.5 && y + k < y + h - k - 0.5; k += 0.5) {
        b.box(x + k, x + w - k, level, level + 1.5, y + k, y + h - k, 'glass', 0.5);
        b.box(x + k, x + w - k, level + 1.5, level + 1.75, y + k, y + h - k, 'grass', 0.25); // a garden terrace
        level += 1.75;
      }
      b.column(x + w / 2, y + h / 2, level, level + 2, 'glow', 0.25);
    },
  },
  skyBridges: {
    fits: (w, h) => Math.max(w, h) >= 3,
    build(b, { x, y, w, h }, r) {
      const top = between(r, 12, 20);
      const along = w >= h;
      const len = along ? w : h;
      const span = (s0, s1, y0, y1, part, s = 1) =>
        along
          ? b.box(x + s0, x + s1, y0, y1, y, y + h, part, s)
          : b.box(x, x + w, y0, y1, y + s0, y + s1, part, s);
      span(0, 1, 0, top, 'glass');
      span(len - 1, len, 0, top, 'glass');
      for (let level = 4; level < top - 1; level += 4) span(1, len - 1, level, level + 0.5, 'metal', 0.5);
      span(0, 1, top, top + 0.25, 'glow', 0.25);
      span(len - 1, len, top, top + 0.25, 'glow', 0.25);
    },
  },
  landingPad: {
    fits: (w, h) => w >= 2 && h >= 2,
    build(b, { x, y, w, h }, r) {
      const top = between(r, 8, 12);
      b.box(x + 0.5, x + w - 0.5, 0, top, y + 0.5, y + h - 0.5, 'metal', 0.5);
      b.box(x, x + w, top, top + 0.5, y, y + h, 'dark', 0.5); // the pad overhangs the tower
      b.ring(x + w / 2, y + h / 2, Math.min(w, h) / 2 - 0.25, top + 0.5, top + 0.75, 'glow', 0.25);
      // a parked craft
      b.box(
        x + w / 2 - 0.5,
        x + w / 2 + 0.5,
        top + 0.5,
        top + 1,
        y + h / 2 - 0.25,
        y + h / 2 + 0.25,
        'metal',
        0.25,
      );
      b.movers.push({
        path: 'circle',
        centre: [x + w / 2, top + 2.5, y + h / 2],
        radius: Math.min(w, h) / 2 + 1,
        size: [0.75, 0.25, 0.5],
        speed: 0.6 + r() * 0.4,
        colour: b.neon,
      });
    },
  },
  holoTower: {
    fits: () => true,
    build(b, { x, y, w, h }, r) {
      const cx = x + w / 2,
        cz = y + h / 2;
      const top = between(r, 10, 16);
      b.box(cx - 0.25, cx + 0.25, 0, top, cz - 0.25, cz + 0.25, 'dark', 0.25, false);
      for (let level = 3; level < top; level += 3)
        b.box(cx - 0.5, cx + 0.5, level, level + 0.25, cz - 0.5, cz + 0.5, 'glow', 0.25);
      b.column(cx, cz, top, top + 2, 'glow', 0.25);
    },
  },
  hoverBlock: {
    fits: (w, h) => w >= 2 && h >= 2,
    build(b, { x, y, w, h }, r) {
      const lift = between(r, 4, 7),
        tall = between(r, 2, 4);
      const pin = Math.min(0.75, Math.min(w, h) / 2 - 0.25);
      b.box(x + pin, x + w - pin, 0, 0.5, y + pin, y + h - pin, 'dark', 0.25); // its landing plinth
      b.float(true);
      b.box(x + 0.25, x + w - 0.25, lift, lift + 0.25, y + 0.25, y + h - 0.25, 'glow', 0.25);
      const body = pick(r, ['glass', 'metal']);
      b.box(x + 0.25, x + w - 0.25, lift + 0.25, lift + 0.25 + tall, y + 0.25, y + h - 0.25, body, 0.25);
      b.float(false);
    },
  },
  maglev: {
    fits: (w, h) => Math.max(w, h) >= 3,
    build(b, { x, y, w, h }, r) {
      const along = w >= h;
      const len = along ? w : h;
      const deck = 3;
      const at = (s) => (along ? [x + s, y + h / 2] : [x + w / 2, y + s]);
      for (let s = 0.5; s < len; s += 2) b.column(...at(s), 0, deck, 'dark', 0.25);
      for (let s = 0.25; s < len; s += 0.5) {
        const [px, pz] = at(s);
        b.add(px, deck, pz, 0.5, 'metal');
        b.add(px, deck + 0.5, pz, 0.25, 'glow');
      }
      const [x0, z0] = at(0.75),
        [x1, z1] = at(len - 0.75);
      b.movers.push({
        path: 'line',
        from: [x0, deck + 0.75, z0],
        to: [x1, deck + 0.75, z1],
        size: along ? [1, 0.5, 0.5] : [0.5, 0.5, 1],
        speed: 0.25 + r() * 0.2,
        colour: '#e8eef4',
      });
    },
  },
};
export const ADVANCED_TYPES = Object.keys(ADVANCED);
// Old-fashioned kinds a Type III civilization no longer builds.
const RETRO = new Set(['house', 'windmill', 'kiosk', 'waterTower', 'lighthouse']);
const TYPES = { ...T, ...ADVANCED };

// The kinds a civilization of this level builds.
export function structureTypesFor(civ) {
  const classic = STRUCTURE_TYPES.filter((k) => civ < 3 || !RETRO.has(k));
  return civ >= 2 ? classic.concat(ADVANCED_TYPES) : classic;
}

// Groups of touching building tiles (sharing an edge), each a list of tile indexes.
export function buildingLots(g, skip = null) {
  const h = g.length / W;
  const seen = new Set();
  const lots = [];
  g.forEach((cell, start) => {
    if (cell.n !== NAMES.bld || seen.has(start) || skip?.has(start)) return;
    const lot = [];
    const todo = [start];
    seen.add(start);
    while (todo.length) {
      const i = todo.pop();
      lot.push(i);
      const x = i % W,
        y = (i - x) / W;
      for (const [nx, ny] of [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ]) {
        const j = ny * W + nx;
        if (nx < 0 || nx >= W || ny < 0 || ny >= h || seen.has(j) || skip?.has(j) || g[j].n !== NAMES.bld)
          continue;
        seen.add(j);
        todo.push(j);
      }
    }
    lots.push(lot.sort((a, b) => a - b));
  });
  return lots;
}

// The biggest rectangle (at most MAX_SIDE a side) of tiles still in `free`.
function biggestRect(free) {
  let best = null;
  for (const i of free) {
    const x = i % W,
      y = (i - x) / W;
    let width = MAX_SIDE;
    for (let hh = 1; hh <= MAX_SIDE; hh++) {
      let ww = 0;
      while (ww < width && x + ww < W && free.has((y + hh - 1) * W + x + ww)) ww++;
      if (!ww) break;
      width = ww;
      if (!best || ww * hh > best.w * best.h) best = { x, y, w: ww, h: hh };
    }
  }
  return best;
}

// Every building tile, cut into rectangles: lot by lot, biggest rectangle first.
export function lotRects(g, skip = null) {
  const rects = [];
  for (const lot of buildingLots(g, skip)) {
    const free = new Set(lot);
    while (free.size) {
      const rect = biggestRect(free);
      rects.push(rect);
      for (let y = rect.y; y < rect.y + rect.h; y++)
        for (let x = rect.x; x < rect.x + rect.w; x++) free.delete(y * W + x);
    }
  }
  return rects;
}

function shuffled(list, r) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// The street's structures: { kind, rect, cubes } for every rectangle, and tops[tile index] = the highest level any
// cube reaches over that tile (where a character standing there stands).
export function streetStructures(g, key, civ = 0) {
  const r = rng(hs(key + ':structures'));
  const kinds = structureTypesFor(civ);
  const stations = civ !== null && civ >= ELEVATED_FROM ? stationFootprints(g, key, civ) : null;
  const rows = g.length / W;
  const frame = civ !== null && civ >= 1 ? streetFrame(key) : null;
  const underHighwayDeck = (lx, lz, half = 0) => {
    if (!frame) return false;
    const gx = frame.gx0 + lx;
    const gy = frame.gy0 + lz;
    const nsCentre = Math.round((gx - 4) / 80) * 80 + 5;
    const ewCentre = Math.round((gy - 4) / 48) * 48 + 5;
    return Math.abs(gx - nsCentre) - half < 3.2 || Math.abs(gy - ewCentre) - half < 3.2;
  };
  const isRoad = (tx, ty) => tx >= 0 && ty >= 0 && tx < W && ty < rows && g[ty * W + tx]?.n === NAMES.road;
  let bag = [];
  const structures = [];
  const tops = new Map();
  if (stations) {
    for (const [i, roofH] of stations) {
      if (g[i]?.n === NAMES.bld) tops.set(i, roofH);
    }
  }
  for (const rect of lotRects(g, stations)) {
    if (!bag.length) bag = shuffled(kinds, r);
    const at = bag.findIndex((k) => TYPES[k].fits(rect.w, rect.h));
    let kind;
    if (at >= 0) kind = bag.splice(at, 1)[0];
    else {
      const fitting = kinds.filter((k) => TYPES[k].fits(rect.w, rect.h));
      kind = pick(r, fitting);
    }
    let leftRoad = false,
      rightRoad = false,
      topRoad = false,
      bottomRoad = false;
    for (let ty = rect.y; ty < rect.y + rect.h; ty++) {
      if (isRoad(rect.x - 1, ty)) leftRoad = true;
      if (isRoad(rect.x + rect.w, ty)) rightRoad = true;
    }
    for (let tx = rect.x; tx < rect.x + rect.w; tx++) {
      if (isRoad(tx, rect.y - 1)) topRoad = true;
      if (isRoad(tx, rect.y + rect.h)) bottomRoad = true;
    }
    const minX = rect.x + (leftRoad ? SIDEWALK_W : 0);
    const maxX = Math.max(minX + 0.5, rect.x + rect.w - (rightRoad ? SIDEWALK_W : 0));
    const minZ = rect.y + (topRoad ? SIDEWALK_W : 0);
    const maxZ = Math.max(minZ + 0.5, rect.y + rect.h - (bottomRoad ? SIDEWALK_W : 0));
    const buildRect = { x: minX, y: minZ, w: maxX - minX, h: maxZ - minZ };
    const b = builder(rng(hs(`${key}:${kind}:${rect.x},${rect.y}`)));
    TYPES[kind].build(b, buildRect, rng(hs(`${key}:shape:${rect.x},${rect.y}`)));
    const keptCubes = [];
    for (const c of b.cubes) {
      if (leftRoad && c.x - c.s / 2 < minX) c.x = minX + c.s / 2;
      if (rightRoad && c.x + c.s / 2 > maxX) c.x = maxX - c.s / 2;
      if (topRoad && c.z - c.s / 2 < minZ) c.z = minZ + c.s / 2;
      if (bottomRoad && c.z + c.s / 2 > maxZ) c.z = maxZ - c.s / 2;
      c.x = Math.max(rect.x - 0.75, Math.min(rect.x + rect.w + 0.75, c.x));
      c.z = Math.max(rect.y - 0.75, Math.min(rect.y + rect.h + 0.75, c.z));
      if (underHighwayDeck(c.x, c.z, c.s / 2) && c.y + c.s > 3.6) continue;
      keptCubes.push(c);
      if (c.float) continue; // nobody stands on something hovering
      const tx = Math.floor(c.x),
        ty = Math.floor(c.z);
      if (tx < rect.x || tx >= rect.x + rect.w || ty < rect.y || ty >= rect.y + rect.h) continue; // eaves, awnings
      const i = ty * W + tx;
      tops.set(i, Math.max(tops.get(i) ?? 0, c.y + c.s));
    }
    if (frame) {
      for (let ty = rect.y; ty < rect.y + rect.h; ty++) {
        for (let tx = rect.x; tx < rect.x + rect.w; tx++) {
          const i = ty * W + tx;
          if (g[i]?.n === NAMES.bld && !tops.has(i)) {
            const cx = Math.min(maxX - 0.25, Math.max(minX + 0.25, tx + 0.5));
            const cz = Math.min(maxZ - 0.25, Math.max(minZ + 0.25, ty + 0.5));
            keptCubes.push({ x: cx, y: 0, z: cz, s: 0.5, c: PALETTES.plaster[0], mat: 'plaster' });
            tops.set(i, 0.5);
          }
        }
      }
    }
    const keptMovers = frame
      ? b.movers.filter((m) => !underHighwayDeck(m.x, m.z, m.s / 2) || m.y + m.s <= 4.5)
      : b.movers;
    structures.push({ kind, rect, cubes: keptCubes, movers: keptMovers });
  }
  return { structures, tops };
}

// Park features on park tiles that have no plant: fountains, lamp posts and benches. { x, y, kind } per tile.
const FEATURES = [
  ['fountain', 0.05],
  ['lamp', 0.12],
  ['bench', 0.18],
];
export function parkFeatures(g, key, planted) {
  const out = [];
  g.forEach((cell, i) => {
    if (cell.n !== NAMES.grass || planted.has(i) || cell.noFeature || cell.noPlant || cell.crop) return;
    const roll = (hs(key + ':feature:' + i) % 1000) / 1000;
    const hit = FEATURES.find(([, upTo]) => roll < upTo);
    if (hit) out.push({ x: i % W, y: Math.floor(i / W), kind: hit[0] });
  });
  return out;
}

// The cubes of one park feature on tile (x, y), like a structure's; `water` colours a fountain.
export function featureCubes({ x, y, kind }, water = P.water[0]) {
  const b = builder(rng(hs(kind + x + ',' + y)));
  const cx = x + 0.5,
    cz = y + 0.5;
  if (kind === 'fountain') {
    // A 4 × 4 rim of quarter blocks, two high, round a sunken pool, and a spout in the middle.
    for (let i = 0; i < 4; i++)
      for (let k = 0; k < 4; k++) {
        const px = x + (i + 0.5) * 0.25,
          pz = y + (k + 0.5) * 0.25;
        const rim = i === 0 || i === 3 || k === 0 || k === 3;
        b.add(px, 0, pz, 0.25, rim ? 'stone' : 'water');
        if (rim) b.add(px, 0.25, pz, 0.25, 'stone');
      }
    b.column(cx, cz, 0.25, 0.75, 'stone', 0.25);
    b.add(cx, 0.75, cz, 0.25, 'water');
  } else if (kind === 'lamp') {
    b.column(cx, cz, 0, 1.5, 'dark', 0.25);
    b.add(cx, 1.5, cz, 0.25, 'lamp');
  } else {
    b.box(x + 0.25, x + 0.75, 0.25, 0.5, y + 0.375, y + 0.625, 'wood', 0.25, false);
    b.box(x + 0.25, x + 0.75, 0.5, 0.75, y + 0.625, y + 0.875, 'wood', 0.25, false); // backrest
    b.add(x + 0.375, 0, cz, 0.25, 'dark');
    b.add(x + 0.625, 0, cz, 0.25, 'dark');
  }
  for (const c of b.cubes) if (c.mat === NAMES.water) c.c = water;
  return b.cubes;
}
