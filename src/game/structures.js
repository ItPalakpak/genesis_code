// Street structures. Touching building tiles form lots; each lot is cut into rectangles, biggest first, and each
// rectangle gets a structure (towers, domes, pagodas, stadiums, windmills…) drawn from a shuffled bag, so a type
// comes back only after most others have been used. A structure is a list of cubes: centre (x, z) in map-grid
// units (tile (x, y) spans x…x+1, y…y+1), bottom level y above the street's ground, size s (1 = a block; 0.5 and
// 0.25 for detail), and the material and colour it is drawn in. Pure data from the street's seed: street.js draws it.
import {
  hs,
  rng,
  NAMES,
  P,
  W,
  SIDE_WIDTH,
  SPAN,
  landName,
  streetFrame,
  isWindow,
  landCell,
  cellRow,
  plainBase,
  roadFloor,
  roadPos,
  ROAD_PERIOD,
} from './world.js';
import { BARK, LAMP_GLASS } from './pixelPatterns.js';
import { ELEVATED_FROM, stationFootprints } from './elevated.js';
import { storeysFor } from './engineering.js';
import { streetRuins } from './ruins.js';
import { streetParkPieces } from './urbanParks.js';
import { DESIGNED } from './designs.js';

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
  // the designed buildings' (designs.js): tinted glass, warm metals, brick
  tint: ['#4a6a78', '#5a7a5a', '#7a6a50', '#3f5a80', '#6a5a7a'],
  copper: ['#b87333', '#5f9a84', '#8c6a4a', '#c9a86a'],
  brick: ['#a0522d', '#8b4a3a', '#b5651d', '#7a3b2e', '#c8a27a'],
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
  tint: ['glass', 'tint'],
  copper: ['metal', 'copper'],
  brick: ['plaster', 'brick'],
};
export const STRUCTURE_PARTS = Object.keys(PARTS);

const pick = (r, list) => list[Math.floor(r() * list.length)];
const between = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));

// Collects one structure's cubes, with its own colours picked once so a building is one colour throughout.
// `movers` are moving parts the street animates: { path: 'line' | 'circle', ... } (see the advanced types). `front`: the
// side the door is on ('n', 'e', 's' or 'w'); `cap`: blocks of air over the lot.
function builder(r, { front = 's', cap = Infinity } = {}) {
  const colours = Object.fromEntries(Object.entries(PALETTES).map(([k, list]) => [k, pick(r, list)]));
  const cubes = [];
  const movers = [];
  const add = (x, y, z, s, part) => {
    const [mat, colour] = PARTS[part];
    cubes.push({ x, y, z, s, mat, c: colours[colour] || colour });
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
  // A round shell (cylinder wall) of s-cubes centred at (cx, cz), radius rad, from y0 to y1; a `solid` one is a disc.
  const ring = (cx, cz, rad, y0, y1, part, s = 0.5, solid = false) => {
    const n = Math.ceil(rad / s) + 1;
    for (let y = y0; y < y1 - EPS; y += s)
      for (let i = -n; i <= n; i++)
        for (let k = -n; k <= n; k++) {
          const d = Math.hypot((i + 0.5) * s, (k + 0.5) * s);
          if (Math.abs(d - rad) < s * 0.6 || (solid && d < rad))
            add(cx + (i + 0.5) * s, y, cz + (k + 0.5) * s, s, part);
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
  // Where walls over [x0,x1)×[z0,z1) meet the ground: a course of foundation stone all round, and a door in front.
  const footing = (x0, x1, z0, z1) => {
    const [nx, nz] = [x1 - x0, z1 - z0].map((v) => Math.round(v * 4));
    const alongX = front === 'n' || front === 's';
    const middle = Math.floor((alongX ? nx : nz) / 2);
    for (let i = 0; i < nx; i++)
      for (let k = 0; k < nz; k++) {
        if (i && k && i < nx - 1 && k < nz - 1) continue;
        const inFront = { n: k === 0, s: k === nz - 1, w: i === 0, e: i === nx - 1 }[front];
        const along = alongX ? i : k;
        const [x, z] = [x0 + (i + 0.5) / 4, z0 + (k + 0.5) / 4];
        if (inFront && (along === middle || along === middle - 1)) column(x, z, 0, 0.75, 'dark', 0.25);
        else add(x, 0, z, 0.25, 'stone');
      }
  };
  // A tall block braced against the wind: a column up each corner, and a belt round it every fourth storey tying them
  // to the core inside.
  const shaft = (x0, x1, y0, y1, z0, z1, part) => {
    box(x0, x1, y0, y1, z0, z1, part);
    for (const x of [x0 + 0.125, x1 - 0.125])
      for (const z of [z0 + 0.125, z1 - 0.125]) column(x, z, y0, y1, 'metal', 0.25);
    for (let level = y0 + 4; level < y1 - 1; level += 4)
      box(x0, x1, level, level + 0.25, z0, z1, 'metal', 0.25);
  };
  // Whole storeys that can stand here (engineering.js), `crown` being the roof, hut or mast to come on top.
  const storeys = (system, want, width, crown = 0) => storeysFor(system, want, width, crown, cap);
  return {
    cubes,
    movers,
    add,
    box,
    column,
    ring,
    dome,
    pitched,
    steps,
    footing,
    shaft,
    storeys,
    front,
    neon: colours.neon,
  };
}

const isPlot = (w, h) => Math.min(w, h) >= 1 && Math.max(w, h) <= 2; // room for one small thing standing alone
const isLot = (least) => (w, h) => Math.min(w, h) >= least; // room for a building at least this wide

// Every type: `fits(w, h)` for a lot of w × h tiles (its pavement taken off), and `build(b, lot, r)`. Sizes are in
// blocks. Heights that vary come from `b.storeys`, so nothing is too tall for its width; structures.test.js checks
// that every type stands up on every lot it fits.
const T = {
  tower: {
    fits: () => true,
    build(b, { x, y, w, h }, r) {
      const width = Math.min(w, h);
      const hasHut = width >= 1.5;
      const want = between(r, 4, 9);
      // a strip less than 3 m deep only takes a row of single-storey units
      const top = width < 1 ? 1 : b.storeys('frame', want, width, hasHut ? 1.5 : 0.5);
      b.box(x, x + w, 0, top, y, y + h, 'wall');
      b.footing(x, x + w, y, y + h);
      b.box(x, x + w, top, top + 0.5, y, y + h, 'stone', 0.5);
      if (hasHut) b.box(x + 0.5, x + 1, top + 0.5, top + 1.5, y + 0.5, y + 1, 'metal', 0.5); // the stairs' way out
    },
  },
  house: {
    fits: isPlot,
    build(b, { x, y, w, h }, r) {
      const floors = b.storeys('masonry', between(r, 1, 3), Math.min(w, h), h / 2 + 0.5);
      b.box(x, x + w, 0, floors, y, y + h, 'plaster');
      b.footing(x, x + w, y, y + h);
      b.pitched(x, x + w, y, y + h, floors, 'roof');
      b.column(x + w - 0.25, y + 0.25, floors, floors + h / 2 + 0.5, 'wall', 0.5); // chimney
    },
  },
  kiosk: {
    fits: (w, h) => w * h <= 3,
    build(b, { x, y, w, h }) {
      b.box(x, x + w, 0, 1, y, y + h, 'plaster');
      b.box(x, x + w, 1, 1.25, y - 0.25, y, 'accent', 0.25); // awning over the front
      b.box(x, x + w, 1, 1.5, y, y + h, 'stone', 0.5);
      b.box(x + 0.25, x + w - 0.25, 1.5, 2, y + 0.25, y + 0.5, 'accent', 0.25); // sign
    },
  },
  obelisk: {
    fits: isPlot,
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
    fits: isPlot,
    build(b, { x, y, w, h }) {
      const cx = x + w / 2,
        cz = y + h / 2;
      const legs = [-0.375, 0.375];
      for (const dx of legs) for (const dz of legs) b.column(cx + dx, cz + dz, 0, 3, 'dark', 0.25);
      // the legs are tied together half-way up, and carry a deck under the tank
      for (const d of [-0.125, 0.125])
        for (const e of legs) {
          b.add(cx + d, 1.5, cz + e, 0.25, 'dark');
          b.add(cx + e, 1.5, cz + d, 0.25, 'dark');
        }
      b.box(cx - 0.5, cx + 0.5, 2.75, 3, cz - 0.5, cz + 0.5, 'dark', 0.25);
      b.box(cx - 0.5, cx + 0.5, 3, 4.5, cz - 0.5, cz + 0.5, 'metal', 0.5);
      b.steps(cx - 0.5, cx + 0.5, cz - 0.5, cz + 0.5, 4.5, 'red', 0.25);
    },
  },
  radioMast: {
    fits: isPlot,
    // Steelwork that carries itself, wide at the foot and drawing in: a lot has no room for guy wires, whose anchors
    // stand more than half the mast's height away.
    build(b, { x, y, w, h }, r) {
      const cx = x + w / 2,
        cz = y + h / 2;
      const base = Math.min(w, h);
      const top = b.storeys('lattice', between(r, 9, 14), base, 1.25);
      const sections = Math.round((base - 0.5) / 0.5) + 1;
      for (let k = 0; k < sections; k++) {
        const half = (base - k * 0.5) / 2;
        const [from, to] = [k, k + 1].map((n) => Math.round((top * n) / sections));
        const part = k % 2 ? 'white' : 'red';
        const legs = [-half + 0.125, half - 0.125];
        for (const dx of legs) for (const dz of legs) b.column(cx + dx, cz + dz, from, to - 0.25, part, 0.25);
        for (let level = from + 1; level < to - 0.5; level++)
          for (let d = -half + 0.375; d < half - 0.25; d += 0.25)
            for (const e of legs) {
              b.add(cx + d, level, cz + e, 0.25, part);
              b.add(cx + e, level, cz + d, 0.25, part);
            }
        b.box(cx - half, cx + half, to - 0.25, to, cz - half, cz + half, 'dark', 0.25); // the deck the next part stands on
      }
      b.column(cx, cz, top, top + 1, 'white', 0.25);
      b.add(cx, top + 1, cz, 0.25, 'lamp');
    },
  },
  statue: {
    fits: isPlot,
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
    fits: isPlot,
    build(b, { x, y, w, h }) {
      const cx = x + w / 2,
        cz = y + h / 2;
      b.box(cx - 0.5, cx + 0.5, 0, 3, cz - 0.5, cz + 0.5, 'plaster', 0.5);
      b.footing(cx - 0.5, cx + 0.5, cz - 0.5, cz + 0.5);
      b.steps(cx - 0.5, cx + 0.5, cz - 0.5, cz + 0.5, 3, 'roof', 0.25);
      b.add(cx, 2.375, cz - 0.625, 0.25, 'white'); // four sails on a hub, in the plane in front of the tower
      for (let i = 1; i <= Math.floor(w * 2); i++) {
        const d = i * 0.25;
        b.add(cx + d, 2.375, cz - 0.625, 0.25, 'white');
        b.add(cx - d, 2.375, cz - 0.625, 0.25, 'white');
        b.add(cx, 2.375 + d, cz - 0.625, 0.25, 'white');
        b.add(cx, 2.375 - d, cz - 0.625, 0.25, 'white');
      }
    },
  },
  lighthouse: {
    fits: isPlot,
    build(b, { x, y, w, h }) {
      const cx = x + w / 2,
        cz = y + h / 2;
      const base = Math.min(w, h);
      const top = b.storeys('shaft', 7, base, 1.5);
      const waist = base > 1 ? Math.ceil(top / 2) : top; // the upper half draws in where there is room to
      let half = base / 2;
      for (let level = 0; level < top; level++) {
        if (level === waist) half -= 0.25;
        b.box(cx - half, cx + half, level, level + 1, cz - half, cz + half, level % 2 ? 'red' : 'white', 0.5);
      }
      b.footing(cx - base / 2, cx + base / 2, cz - base / 2, cz + base / 2);
      b.box(
        cx - half - 0.25,
        cx + half + 0.25,
        top,
        top + 0.25,
        cz - half - 0.25,
        cz + half + 0.25,
        'dark',
        0.25,
      );
      b.box(cx - 0.25, cx + 0.25, top + 0.25, top + 1, cz - 0.25, cz + 0.25, 'lamp', 0.25, false);
      b.steps(cx - 0.5, cx + 0.5, cz - 0.5, cz + 0.5, top + 1, 'red', 0.25);
    },
  },
  clockTower: {
    fits: isPlot,
    build(b, { x, y, w, h }) {
      const cx = x + w / 2,
        cz = y + h / 2;
      const half = Math.min(w, h) >= 2 ? 0.75 : 0.5;
      const top = b.storeys('shaft', 6, 2 * half, 1);
      b.box(cx - half, cx + half, 0, top, cz - half, cz + half, 'stone', 0.5);
      b.footing(cx - half, cx + half, cz - half, cz + half);
      for (const d of [-half - 0.125, half + 0.125]) {
        b.add(cx + d, top - 1, cz, 0.25, 'gold'); // clock faces
        b.add(cx, top - 1, cz + d, 0.25, 'gold');
      }
      const eaves = half + 0.25;
      b.steps(cx - eaves, cx + eaves, cz - eaves, cz + eaves, top, 'roof', 0.25);
    },
  },
  glassTower: {
    fits: isLot(1.5),
    build(b, { x, y, w, h }, r) {
      const width = Math.min(w, h);
      const top = b.storeys('tube', between(r, 11, 19), width, 3.25);
      // the wind is strongest up high, so a wide tall tower gives it less to push on there
      const waist = width >= 3 && top >= 12 ? Math.round(top * 0.6) : top;
      const inset = waist < top ? 0.5 : 0;
      b.shaft(x, x + w, 0, waist, y, y + h, 'glass');
      b.footing(x, x + w, y, y + h);
      if (inset) b.shaft(x + inset, x + w - inset, waist, top, y + inset, y + h - inset, 'glass');
      const hut = inset + 0.5;
      b.box(x + hut, x + w - hut, top, top + 1, y + hut, y + h - hut, 'metal', 0.5);
      b.column(x + w / 2, y + h / 2, top + 1, top + 3, 'dark', 0.25);
      b.add(x + w / 2, top + 3, y + h / 2, 0.25, 'lamp');
    },
  },
  ziggurat: {
    fits: isLot(1.5),
    build(b, { x, y, w, h }) {
      let k = 0;
      for (; x + k < x + w - k - EPS && y + k < y + h - k - EPS; k += 0.5)
        b.box(x + k, x + w - k, k * 2, k * 2 + 1, y + k, y + h - k, 'stone', 0.5);
      b.add(x + w / 2, k * 2, y + h / 2, 0.5, 'accent');
    },
  },
  pyramid: {
    fits: isLot(1.5),
    build(b, { x, y, w, h }) {
      const top = b.steps(x, x + w, y, y + h, 0, 'stone', 0.5);
      b.add(x + w / 2, top, y + h / 2, 0.25, 'gold');
    },
  },
  domeHall: {
    fits: isLot(1.5),
    build(b, { x, y, w, h }, r) {
      const rad = Math.min(w, h) / 2;
      b.box(x, x + w, 0, 2, y, y + h, 'plaster');
      b.footing(x, x + w, y, y + h);
      b.dome(x + w / 2, y + h / 2, rad, 2, pick(r, ['gold', 'metal', 'glass', 'accent']));
      b.column(x + w / 2, y + h / 2, 2 + rad, 3 + rad, 'gold', 0.25);
    },
  },
  roundTower: {
    fits: isLot(2),
    build(b, { x, y, w, h }, r) {
      const width = Math.min(w, h);
      const rad = width / 2 - 0.25;
      const top = b.storeys('shaft', between(r, 5, 10), width - 0.5, rad + 0.5);
      b.ring(x + w / 2, y + h / 2, rad, 0, top, 'stone');
      for (let k = 0; k * 0.5 < rad + 0.5; k++)
        b.ring(
          x + w / 2,
          y + h / 2,
          rad + 0.25 - k * 0.5,
          top + k * 0.5,
          top + (k + 1) * 0.5,
          'roof',
          0.5,
          true,
        );
    },
  },
  twistedTower: {
    fits: isLot(2),
    build(b, { x, y, w, h }, r) {
      const cx = x + w / 2,
        cz = y + h / 2,
        half = Math.floor(Math.min(w, h) * Math.SQRT1_2) / 2, // its corners stay on the lot as it turns
        floors = b.storeys('tube', between(r, 10, 16), 2 * half + 0.5, 1),
        twist = (pick(r, [-1, 1]) * Math.PI) / 18; // 10° a floor
      const part = pick(r, ['glass', 'plaster']);
      b.box(cx - 0.5, cx + 0.5, 0, floors, cz - 0.5, cz + 0.5, 'stone'); // the core carries it all
      for (let f = 0; f < floors; f++) {
        const seen = new Set();
        const a = f * twist;
        const isSlab = f % 4 === 0 || f === floors - 1; // floors that tie the turning walls to the core
        const spot = (u, v, y0) => {
          const px = Math.round((u * Math.cos(a) - v * Math.sin(a)) * 2) / 2,
            pz = Math.round((u * Math.sin(a) + v * Math.cos(a)) * 2) / 2;
          const key = px + ',' + pz + ',' + y0;
          if (seen.has(key)) return;
          seen.add(key);
          b.add(cx + px, y0, cz + pz, 0.5, part);
        };
        for (let u = -half; u <= half + EPS; u += 0.25)
          for (let v = -half; v <= half + EPS; v += 0.25) {
            const isWall = Math.max(Math.abs(u), Math.abs(v)) > half - EPS;
            if (isWall) spot(u, v, f);
            if (isWall || isSlab) spot(u, v, f + 0.5);
          }
      }
      b.add(cx, floors, cz, 0.5, 'gold');
    },
  },
  spire: {
    fits: isLot(1.5),
    build(b, { x, y, w, h }, r) {
      const mast = 2.25;
      const tiers = Math.ceil(Math.min(w, h) - EPS);
      const tallest = Math.max(1, Math.floor(b.storeys('tube', 99, Math.min(w, h), mast) / tiers));
      let level = 0;
      for (let k = 0; k < tiers / 2 - EPS; k += 0.5) {
        const tall = Math.min(tallest, between(r, 2, 4));
        if (x + k >= x + w - k - EPS || y + k >= y + h - k - EPS) break;
        b.box(x + k, x + w - k, level, level + tall, y + k, y + h - k, k ? 'stone' : 'wall', 0.5);
        level += tall;
      }
      b.footing(x, x + w, y, y + h);
      b.column(x + w / 2, y + h / 2, level, level + mast - 0.25, 'metal', 0.25);
      b.add(x + w / 2, level + mast - 0.25, y + h / 2, 0.25, 'gold');
    },
  },
  pagoda: {
    fits: isLot(2),
    build(b, { x, y, w, h }, r) {
      const floors = between(r, 3, 5);
      let level = 0;
      for (let f = 0; f < floors; f++) {
        const inset = 0.25 + f * 0.25;
        if (2 * inset >= Math.min(w, h) - 0.5) break;
        b.box(x + inset, x + w - inset, level, level + 1, y + inset, y + h - inset, 'accent', 0.25);
        b.box(
          x + inset - 0.25,
          x + w - inset + 0.25,
          level + 1,
          level + 1.25,
          y + inset - 0.25,
          y + h - inset + 0.25,
          'roof',
          0.25,
        );
        level += 1.25;
      }
      b.column(x + w / 2, y + h / 2, level, level + 1.5, 'gold', 0.25);
    },
  },
  factory: {
    fits: isLot(1.5),
    build(b, { x, y, w, h }, r) {
      b.box(x, x + w, 0, 2, y, y + h, 'wall');
      b.footing(x, x + w, y, y + h);
      for (let i = 0; i < w; i++) b.pitched(x + i, Math.min(x + w, x + i + 1), y, y + h, 2, 'metal', 0.5); // sawtooth roof
      const stacks = between(r, 1, 3);
      for (let i = 0; i < stacks; i++) {
        const sx = x + 0.25 + ((i * 1.5) % Math.max(0.5, w - 0.5)),
          sz = y + h - 0.25;
        b.column(sx, sz, 0, b.storeys('stack', between(r, 6, 9), 0.5), 'wall', 0.5);
      }
    },
  },
  greenhouse: {
    fits: isLot(1.5),
    build(b, { x, y, w, h }) {
      b.box(x, x + w, 0, 1.5, y, y + h, 'glass', 0.5);
      b.pitched(x, x + w, y, y + h, 1.5, 'glass', 0.5);
      b.box(x + 0.5, x + w - 0.5, 0, 0.5, y + 0.5, y + h - 0.5, 'grass', 0.5, false); // beds inside
    },
  },
  observatory: {
    fits: isLot(1.5),
    build(b, { x, y, w, h }) {
      const rad = Math.min(w, h) / 2;
      b.ring(x + w / 2, y + h / 2, rad - 0.25, 0, 2, 'stone');
      b.dome(x + w / 2, y + h / 2, rad - 0.25, 2, 'white', 0.5, true);
    },
  },
  lBlock: {
    fits: isLot(1.5),
    build(b, { x, y, w, h }, r) {
      const deep = Math.min(w, h) >= 3 ? 1.5 : 1;
      const tall = b.storeys('frame', between(r, 5, 9), deep),
        low = Math.min(tall, b.storeys('frame', between(r, 2, 4), deep, 0.5));
      b.box(x, x + w, 0, tall, y, y + deep, 'wall');
      b.box(x, x + deep, 0, low, y + deep, y + h, 'plaster');
      b.footing(x, x + w, y, y + deep);
      b.footing(x, x + deep, y + deep, y + h);
      b.box(x, x + deep, low, low + 0.5, y + deep, y + h, 'grass', 0.5); // a roof garden on the low wing
    },
  },
  terraces: {
    fits: isLot(1.5),
    build(b, { x, y, w, h }, r) {
      let top = b.storeys('frame', between(r, 6, 9), Math.min(w, h), 0.5);
      b.footing(x, x + w, y, y + h);
      for (let row = 0; row < h && top > 0; row++, top -= 2) {
        const y1 = Math.min(y + h, y + row + 1);
        b.box(x, x + w, 0, top, y + row, y1, 'plaster');
        b.box(x, x + w, top, top + 0.5, y + row, y1, 'grass', 0.5, false);
      }
    },
  },
  castle: {
    fits: isLot(2.5),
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
    fits: isLot(3),
    build(b, { x, y, w, h }, r) {
      const top = b.storeys('masonry', between(r, 3, 5), 1, 0.5);
      b.box(x, x + w, 0, top, y, y + 1, 'plaster');
      b.box(x, x + w, 0, top, y + h - 1, y + h, 'plaster');
      b.box(x, x + 1, 0, top, y + 1, y + h - 1, 'plaster');
      b.box(x + w - 1, x + w, 0, top, y + 1, y + h - 1, 'plaster');
      for (const [x0, x1, z0, z1] of [
        [x, x + w, y, y + 1],
        [x, x + w, y + h - 1, y + h],
        [x, x + 1, y + 1, y + h - 1],
        [x + w - 1, x + w, y + 1, y + h - 1],
      ])
        b.box(x0, x1, top, top + 0.5, z0, z1, 'roof', 0.5); // the yard stays open to the sky
      b.footing(x, x + w, y, y + h);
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
    fits: (w, h) => Math.max(w, h) >= 3 && Math.min(w, h) >= 1,
    build(b, { x, y, w, h }, r) {
      const along = w >= h;
      const [len, across] = along ? [w, h] : [h, w];
      const deep = len >= 4 ? 1.5 : 1;
      const top = b.storeys('tube', between(r, 9, 15), Math.min(deep, across)),
        bridge = Math.floor(top * 0.6);
      const span = (s0, s1, z0, z1, draw) =>
        along ? draw(x + s0, x + s1, y + z0, y + z1) : draw(x + z0, x + z1, y + s0, y + s1);
      for (const s of [0, len - deep])
        span(s, s + deep, 0, across, (x0, x1, z0, z1) => {
          b.shaft(x0, x1, 0, top, z0, z1, 'glass');
          b.footing(x0, x1, z0, z1);
        });
      // tied together, they lean on each other in the wind
      const mid = across / 2;
      span(deep, len - deep, mid - 0.5, mid + 0.5, (x0, x1, z0, z1) =>
        b.box(x0, x1, bridge, bridge + 1, z0, z1, 'metal', 0.5),
      );
    },
  },
  archGate: {
    fits: (w, h) => Math.max(w, h) >= 3 && Math.min(w, h) >= 1 && Math.min(w, h) <= 2,
    build(b, { x, y, w, h }) {
      const along = w >= h;
      const len = along ? w : h;
      const span = (s0, s1, y0, y1, part) =>
        along
          ? b.box(x + s0, x + s1, y0, y1, y, y + h, part, 0.5)
          : b.box(x, x + w, y0, y1, y + s0, y + s1, part, 0.5);
      span(0, 1, 0, 4, 'stone');
      span(len - 1, len, 0, 4, 'stone');
      // stone can't bridge a wide gap flat: courses step out from the piers to carry it, as in an arch
      for (let k = 1; k <= 2 && k < len - 2; k++) {
        const y0 = 2.5 + k * 0.5;
        span(1, 1 + k * 0.5, y0, y0 + 0.5, 'stone');
        span(len - 1 - k * 0.5, len - 1, y0, y0 + 0.5, 'stone');
      }
      span(0, len, 4, 5, 'stone');
      span(len / 2 - 0.25, len / 2 + 0.25, 5, 5.5, 'gold');
    },
  },
  stadium: {
    fits: isLot(3.5),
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
Object.assign(T, DESIGNED); // designed anew on every lot (designs.js)
export const STRUCTURE_TYPES = Object.keys(T);

// Type II civilizations and up (game/civilization.js) also build these.
const ADVANCED = {
  arcology: {
    fits: isLot(2.5),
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
    fits: (w, h) => Math.max(w, h) >= 3 && Math.min(w, h) >= 1.5,
    build(b, { x, y, w, h }, r) {
      const along = w >= h;
      const [len, across] = along ? [w, h] : [h, w];
      const deep = len >= 4 ? 1.5 : 1;
      const top = b.storeys('tube', between(r, 12, 20), across, 0.25);
      const span = (s0, s1, draw) =>
        along ? draw(x + s0, x + s1, y, y + h) : draw(x, x + w, y + s0, y + s1);
      for (const s of [0, len - deep])
        span(s, s + deep, (x0, x1, z0, z1) => {
          b.shaft(x0, x1, 0, top, z0, z1, 'glass');
          b.footing(x0, x1, z0, z1);
          b.box(x0, x1, top, top + 0.25, z0, z1, 'glow', 0.25);
        });
      // decks every few storeys make the pair one stiff frame
      for (let level = 4; level < top - 1; level += 4)
        span(deep, len - deep, (x0, x1, z0, z1) => b.box(x0, x1, level, level + 0.5, z0, z1, 'metal', 0.5));
    },
  },
  landingPad: {
    fits: isLot(2),
    build(b, { x, y, w, h }, r) {
      const top = b.storeys('tube', between(r, 8, 12), Math.min(w, h) - 1, 1);
      b.shaft(x + 0.5, x + w - 0.5, 0, top, y + 0.5, y + h - 0.5, 'metal');
      b.footing(x + 0.5, x + w - 0.5, y + 0.5, y + h - 0.5);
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
    fits: isLot(1),
    build(b, { x, y, w, h }, r) {
      const cx = x + w / 2,
        cz = y + h / 2;
      const base = Math.min(w, h, 2);
      const top = b.storeys('tube', between(r, 10, 16), base, 2);
      const sections = Math.round((base - 0.5) / 0.5) + 1; // drawing in on the way up, a ring of light on each
      for (let k = 0; k < sections; k++) {
        const half = (base - k * 0.5) / 2;
        const [from, to] = [k, k + 1].map((n) => Math.round((top * n) / sections));
        b.box(cx - half, cx + half, from, to, cz - half, cz + half, 'dark', 0.25);
        b.box(cx - half, cx + half, to - 0.25, to, cz - half, cz + half, 'glow', 0.25);
      }
      b.column(cx, cz, top, top + 2, 'glow', 0.25);
    },
  },
  hoverBlock: {
    fits: isLot(2),
    // Lifted off the ground on one core, with the floor above stepping out from it: each step is carried by the last.
    build(b, { x, y, w, h }, r) {
      const lift = between(r, 3, 4),
        tall = b.storeys('tube', between(r, 2, 4), 1, lift + 0.25);
      const [coreX, coreZ] = [w, h].map((side) => Math.min(1, Math.floor(side - 1) / 2)); // from the lot's edge to the core
      b.box(x + coreX, x + w - coreX, 0, lift + tall, y + coreZ, y + h - coreZ, 'dark', 0.5); // up inside the block
      b.footing(x + coreX, x + w - coreX, y + coreZ, y + h - coreZ);
      for (const [out, down] of [
        [0.25, 0.5],
        [0.5, 0.25],
      ])
        b.box(
          x + Math.max(0, coreX - out),
          x + w - Math.max(0, coreX - out),
          lift - down,
          lift - down + 0.25,
          y + Math.max(0, coreZ - out),
          y + h - Math.max(0, coreZ - out),
          'metal',
          0.25,
        );
      b.box(x + 0.25, x + w - 0.25, lift, lift + 0.25, y + 0.25, y + h - 0.25, 'glow', 0.25);
      const body = pick(r, ['glass', 'metal']);
      b.box(x + 0.25, x + w - 0.25, lift + 0.25, lift + 0.25 + tall, y + 0.25, y + h - 0.25, body, 0.25);
    },
  },
  maglev: {
    fits: (w, h) => Math.max(w, h) >= 3 && Math.min(w, h) >= 1,
    build(b, { x, y, w, h }, r) {
      const along = w >= h;
      const len = along ? w : h;
      const deck = 3;
      const at = (s) => (along ? [x + s, y + h / 2] : [x + w / 2, y + s]);
      for (let s = 0.5; s < len; s += 2) {
        const [px, pz] = at(s);
        b.box(px - 0.5, px + 0.5, 0, 0.25, pz - 0.5, pz + 0.5, 'stone', 0.25); // a wide foot: trains brake and lean
        b.column(px, pz, 0.25, deck - 0.25, 'dark', 0.5);
        b.box(px - 0.25, px + 0.25, deck - 0.25, deck, pz - 0.25, pz + 0.25, 'dark', 0.25);
      }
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

const OVERHANG = 0.25; // how far eaves, sails and awnings may reach out past a lot, over people's heads
const HEAD_HEIGHT = 1; // blocks: lower than this, nothing leaves the lot
const DECK_AIR = 0.5; // blocks between a roof and the highway deck over it

// One structure of this kind on `lot` ({ x, y, w, h }, its pavement taken off): its cubes and moving parts.
export function buildStructure(kind, lot, key, site) {
  const b = builder(rng(hs(`${key}:${kind}`)), site);
  TYPES[kind].build(b, lot, rng(hs(key + ':shape')));
  const isKept = ({ x, y, z, s }) => {
    const out = (y >= HEAD_HEIGHT ? OVERHANG : 0) - s / 2 + EPS;
    return x >= lot.x - out && x <= lot.x + lot.w + out && z >= lot.y - out && z <= lot.y + lot.h + out;
  };
  return { cubes: b.cubes.filter(isKept), movers: b.movers };
}
export const fitsLot = (kind, lot) => TYPES[kind].fits(lot.w, lot.h);

// The street's structures: { kind, rect, cubes, movers } for every rectangle, and tops[tile index] = the highest level
// any cube reaches over that tile (where a character standing there stands). A lot with a highway deck too low over it
// for anything (`headroom`, highways.js clearUnderHighways) stays an open yard. Ruins on wild streets are on the list too;
// people walk between them, not on top, so they have no `tops`.
export function streetStructures(g, key, civ = 0) {
  const r = rng(hs(landName(key) + ':structures'));
  const kinds = structureTypesFor(civ);
  const stations = civ !== null && civ >= ELEVATED_FROM ? stationFootprints(g, key, civ) : null;
  const rows = g.length / W;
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
    const { x, y, w, h } = rect;
    const tilesX = Array.from({ length: w }, (_, i) => x + i),
      tilesY = Array.from({ length: h }, (_, i) => y + i);
    const roads = {
      s: tilesX.some((tx) => isRoad(tx, y + h)),
      n: tilesX.some((tx) => isRoad(tx, y - 1)),
      e: tilesY.some((ty) => isRoad(x + w, ty)),
      w: tilesY.some((ty) => isRoad(x - 1, ty)),
    };
    const paved = (side) => (roads[side] ? SIDEWALK_W : 0);
    const lot = {
      x: x + paved('w'),
      y: y + paved('n'),
      w: Math.max(0.5, w - paved('w') - paved('e')),
      h: Math.max(0.5, h - paved('n') - paved('s')),
    };
    const cap = Math.min(...tilesY.flatMap((ty) => tilesX.map((tx) => g[ty * W + tx].headroom ?? Infinity)));
    const site = { front: Object.keys(roads).find((side) => roads[side]), cap: cap - DECK_AIR };
    if (!bag.length) bag = shuffled(kinds, r);
    const isFitting = (kind) => fitsLot(kind, lot);
    const options = [...new Set([...bag.filter(isFitting), ...shuffled(kinds.filter(isFitting), r)])];
    let kind = null,
      built = { cubes: [], movers: [] };
    for (const option of options) {
      const tried = buildStructure(option, lot, `${key}:${x},${y}`, site);
      if (tried.cubes.some((c) => c.y + c.s > site.cap)) continue;
      [kind, built] = [option, tried];
      break;
    }
    if (!kind) continue;
    if (bag.includes(kind)) bag.splice(bag.indexOf(kind), 1);
    for (const c of built.cubes) {
      const tx = Math.floor(c.x),
        ty = Math.floor(c.z);
      if (tx < x || tx >= x + w || ty < y || ty >= y + h) continue; // eaves, awnings
      const i = ty * W + tx;
      tops.set(i, Math.max(tops.get(i) ?? 0, c.y + c.s));
    }
    structures.push({ kind, rect, ...built });
  }
  return { structures: structures.concat(streetRuins(g, key), streetParkPieces(g, key)), tops };
}

// Park features on park tiles that have no plant: fountains, lamp posts and benches, and on wild streets the things of a
// camp (wilds.js), which are turned by `turn` quarters. { x, y, kind, turn, cloth? } per tile.
// Lamps and benches stand only along the walkways of the parks in towns (urbanParks.js `parkThing`), benches facing the
// walkway; out in the country there are none (Rex, 2026-12-31), besides the lamps along the roads (roads.js).
// Fountains outside the parks are few: 1 to 3 to a street block (`blockFountains`); a park has its own big one.
export function parkFeatures(g, key, planted) {
  const out = [];
  const taken = new Set();
  const isOpen = (cell) =>
    cell.n === NAMES.grass && !cell.noFeature && !cell.noPlant && !cell.crop && !cell.camp && !cell.park;
  g.forEach((cell, i) => {
    const [x, y] = [i % W, Math.floor(i / W)];
    if (cell.camp) return out.push({ x, y, ...cell.camp });
    if (!cell.parkThing || cell.noFeature || planted.has(i)) return;
    out.push({ x, y, kind: cell.parkThing.kind, turn: cell.parkThing.turn });
    taken.add(i);
  });
  // each fountain on the open tile nearest its spot, in this cell and its own block
  const rows = g.length / W;
  for (const spot of blockFountains(key, rows)) {
    const [y0, y1] = [Math.max(spot.y - REACH, spot.top, 0), Math.min(spot.y + REACH, spot.bottom, rows - 1)];
    const [x0, x1] = [Math.max(spot.x - REACH, spot.left, 0), Math.min(spot.x + REACH, spot.right, W - 1)];
    if (
      g.some(
        (cell, i) =>
          cell.park && i % W >= x0 && i % W <= x1 && Math.floor(i / W) >= y0 && Math.floor(i / W) <= y1,
      )
    )
      continue; // a park's own fountain will do
    let best = null;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = y * W + x;
        if (!isOpen(g[i]) || planted.has(i) || taken.has(i)) continue;
        const d = (x - spot.x) ** 2 + (y - spot.y) ** 2;
        const tie = hs(spot.id + ':' + i);
        if (!best || d < best.d || (d === best.d && tie < best.tie)) best = { i, x, y, d, tie };
      }
    if (!best) continue;
    out.push({ x: best.x, y: best.y, kind: 'fountain', turn: 0 });
    taken.add(best.i);
  }
  return out;
}
// How far from its spot a fountain may move to find an open tile.
const REACH = 6;
// The fountain spots of the street blocks a cell (key) of `rows` rows overlaps: 1 to 3 a block, spread along its longer
// side. A block is the plain road grid's (world.js), so it is the same from every cell and every street; where roads
// have gaps, a stretch of open country still counts block by block. Spots are in the cell's tiles, with the block's
// edges (`left` … `bottom`, inclusive) there too: a fountain never moves into the next block.
export function blockFountains(key, rows) {
  const { base, gx0, gy0 } = streetFrame(key);
  // planet-wide: the real column (roads repeat every W × W tiles, which divides the globe), rows as they are
  let [ox, wrap, name] = [gx0, W * W, base];
  if (isWindow(base)) {
    const { col } = landCell(base, cellRow(base, gy0) * W + gx0 / W);
    [ox, wrap, name] = [col * W, W * W * SPAN, plainBase(base)];
  }
  const blocksOf = (from, to, axis) => {
    const list = [];
    for (let a = roadFloor(from, axis); roadPos(a, axis) < to; a++) list.push(a);
    return list;
  };
  const spots = [];
  const roads = ROAD_PERIOD * (wrap / (W * W)); // roads round the globe: a block keeps its number across the seam
  for (const a of blocksOf(ox, ox + W, 'x'))
    for (const b of blocksOf(gy0, gy0 + rows, 'y')) {
      const [x0, x1] = [roadPos(a, 'x'), roadPos(a + 1, 'x')];
      const [y0, y1] = [roadPos(b, 'y'), roadPos(b + 1, 'y')];
      const id = `${name}:fountains:${((a % roads) + roads) % roads},${b}`;
      const count = 1 + (hs(id) % 3);
      const wide = x1 - x0 >= y1 - y0;
      for (let k = 0; k < count; k++) {
        // the block's inside, past the roads on either side, cut in `count` parts along its longer side
        const [lo, hi] = wide ? [x0 + 3, x1 - 2] : [y0 + 3, y1 - 2];
        const part = (hi - lo) / count;
        const along = Math.floor(lo + part * k + ((hs(id + ':a' + k) % 1000) / 1000) * part);
        const [clo, chi] = wide ? [y0 + 3, y1 - 2] : [x0 + 3, x1 - 2];
        const across = clo + (hs(id + ':b' + k) % Math.max(1, chi - clo));
        const [sx, sy] = wide ? [along, across] : [across, along];
        const spot = {
          id: id + ':' + k,
          x: sx - ox,
          y: sy - gy0,
          left: x0 - ox,
          right: x1 - 1 - ox,
          top: y0 - gy0,
          bottom: y1 - 1 - gy0,
        };
        if (spot.x >= 0 && spot.x < W && spot.y >= 0 && spot.y < rows) spots.push(spot);
      }
    }
  return spots;
}

// The cubes of one park feature on tile (x, y), like a structure's; `water` colours a fountain.
export function featureCubes({ x, y, kind, turn = 0, cloth }, water = P.water[0]) {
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
  } else if (kind === 'tent') {
    for (let k = 0; k < 3; k++)
      for (let dx = k * 0.125 - 0.375; dx < 0.5 - k * 0.125; dx += 0.25)
        for (const dz of [-0.375, -0.125, 0.125, 0.375]) {
          const isDoor = dz === 0.375 && k < 2 && Math.abs(dx) < 0.2;
          b.add(cx + dx, k * 0.25, cz + dz, 0.25, isDoor ? 'dark' : 'plaster');
        }
  } else if (kind === 'campfire') {
    for (const dx of [-0.25, 0, 0.25])
      for (const dz of [-0.25, 0, 0.25]) b.add(cx + dx, 0, cz + dz, 0.25, dx || dz ? 'stone' : 'wood');
    b.column(cx, cz, 0.25, 0.75, 'lamp', 0.25);
  } else if (kind === 'log') {
    b.box(cx - 0.375, cx + 0.375, 0, 0.25, cz - 0.125, cz + 0.125, 'wood', 0.25);
  } else if (kind === 'crate') {
    b.box(cx - 0.25, cx + 0.25, 0, 0.5, cz - 0.25, cz + 0.25, 'wood', 0.25);
  } else {
    b.box(x + 0.25, x + 0.75, 0.25, 0.5, y + 0.375, y + 0.625, 'wood', 0.25, false);
    b.box(x + 0.25, x + 0.75, 0.5, 0.75, y + 0.625, y + 0.875, 'wood', 0.25, false); // backrest
    b.add(x + 0.375, 0, cz, 0.25, 'dark');
    b.add(x + 0.625, 0, cz, 0.25, 'dark');
  }
  for (const c of b.cubes) {
    if (c.mat === NAMES.water) c.c = water;
    if (cloth && c.mat === 'plaster') c.c = cloth;
    for (let k = 0; k < turn; k++) [c.x, c.z] = [cx + c.z - cz, cz - c.x + cx]; // south to east, a quarter at a time
  }
  return b.cubes;
}
