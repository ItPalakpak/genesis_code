// What is left of the buildings of people long gone, on the streets of natural planets: walls, columns, an arch, a circle
// of standing stones. A ruin keeps to the same rules as a building (engineering.js): what could not stand has fallen and
// lies about as rubble. Like a building it is a list of cubes, so structures.js hands it on with the buildings.
import { W, hs, rng, landName } from './world.js';
import { SLENDER } from './engineering.js';

const S = 0.5; // blocks: the size of a stone, so a wall one stone thick may be SLENDER.masonry stones high
const WALL_TOP = SLENDER.masonry;
const CORNER_TOP = WALL_TOP + 1; // where two walls hold each other up
const between = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));

// Each kind: its size in tiles, and `build(put, r, size)`; put(x, y, z, s) adds a stone by its middle (x, z) and bottom
// y, in tiles from the ruin's corner.
const RUINS = {
  ruinedHall: {
    size: [5, 4],
    build(put, r, [w, h]) {
      // once round the walls, stone by stone; each stretch stands about as high as the one before it
      const [nx, nz] = [w / S, h / S];
      const ring = [];
      for (let i = 0; i < nx; i++) ring.push([i, 0]);
      for (let k = 1; k < nz; k++) ring.push([nx - 1, k]);
      for (let i = nx - 2; i >= 0; i--) ring.push([i, nz - 1]);
      for (let k = nz - 2; k > 0; k--) ring.push([0, k]);
      const isCorner = ([i, k]) => (i === 0 || i === nx - 1) && (k === 0 || k === nz - 1);
      const isDoor = ([i, k]) => k === nz - 1 && Math.abs(i - (nx - 1) / 2) < 1.6;
      const fallen = between(r, 0, 2) * nx; // where along the ring the walls have come down the most
      let tall = WALL_TOP;
      const courses = ring.map((at, n) => {
        tall = Math.max(1, Math.min(WALL_TOP, tall + between(r, -1, 1)));
        if (isDoor(at)) return 0;
        if (n > fallen && n < fallen + nx * 0.6) return between(r, 0, 1);
        return isCorner(at) ? Math.min(CORNER_TOP, tall + 1) : tall;
      });
      ring.forEach(([i, k], n) => {
        const beside = [courses.at(n - 1), courses[(n + 1) % ring.length]];
        const hasWindow = n % 3 === 1 && [courses[n], ...beside].every((c) => c >= WALL_TOP);
        for (let c = 0; c < courses[n]; c++)
          if (!hasWindow || c !== 2) put((i + 0.5) * S, c * S, (k + 0.5) * S, S);
      });
      for (let n = 0; n < 7; n++)
        put(between(r, 4, 4 * w - 5) / 4 + 0.125, 0, between(r, 4, 4 * h - 9) / 4 + 0.125, 0.25);
    },
  },
  ruinedColumns: {
    size: [6, 3],
    build(put, r) {
      const foot = 0.25;
      const whole = 5; // stones in a column that still stands
      const xs = [0.75, 2.25, 3.75, 5.25];
      for (const z of [0.5, 2.5]) {
        const courses = xs.map(() => (r() < 0.55 ? whole : between(r, 1, 3)));
        xs.forEach((x, n) => {
          for (const dx of [-foot, 0, foot]) for (const dz of [-foot, 0, foot]) put(x + dx, 0, z + dz, 0.25);
          for (let c = 0; c < courses[n]; c++) put(x, foot + c * S, z, S);
          // a beam lies on where both its columns stand
          const hasNext = courses[n + 1] === whole;
          if (courses[n] !== whole || !(hasNext || courses[n - 1] === whole)) return;
          for (let d = 0; d < (hasNext ? 1.5 : S); d += S) put(x + d, foot + whole * S, z, S);
        });
      }
      const from = between(r, 2, 6) * S; // a fallen column; its pieces lie together, or they would shut people in
      for (const d of [0, S, 2 * S]) put(from + d + S / 2, 0, 1.5, S);
    },
  },
  ruinedArch: {
    size: [5, 3],
    build(put, r, [w]) {
      const block = (x0, x1, y0, y1) => {
        for (let x = x0; x < x1; x += S)
          for (let y = y0; y < y1; y += S) for (const z of [1.25, 1.75]) put(x + S / 2, y, z, S);
      };
      const isWhole = r() < 0.6;
      block(0, 1, 0, 3);
      block(w - 1, w, 0, isWhole ? 3 : 1);
      // courses step out from each pier to carry the top, as in an arch
      for (const out of [1, 2]) {
        const y = 1.5 + out * S;
        block(1, 1 + out * S, y, y + S);
        if (isWhole) block(w - 1 - out * S, w - 1, y, y + S);
      }
      if (isWhole) {
        block(0, w, 3, 3.5);
        block(0, 1 + between(r, 0, 2) * S, 3.5, 4);
      } else for (const x of [2.25, 2.75, 3.75]) put(x, 0, between(r, 0, 5) * S + S / 2, S);
    },
  },
  stoneCircle: {
    size: [5, 5],
    build(put, r, [w]) {
      const middle = w / 2,
        stones = 8,
        out = 2; // tiles from the middle

      const snap = (v) => Math.round(v * 4) / 4;
      for (let n = 0; n < stones; n++) {
        const a = (n / stones) * 2 * Math.PI;
        const [x, z] = [snap(middle + Math.cos(a) * out), snap(middle + Math.sin(a) * out)];
        const tall = r() < 0.75 ? between(r, 2, WALL_TOP) : 1; // the low ones have broken off
        for (let c = 0; c < tall; c++) put(x, c * S, z, S);
      }
      const half = S / 2; // the altar
      for (const dx of [-half, half]) for (const dz of [-half, half]) put(middle + dx, 0, middle + dz, S);
    },
  },
};
export const RUIN_KINDS = Object.keys(RUINS);

// The size in tiles of a ruin of this kind, [across, down]; `turned` ones run the other way.
export const ruinSize = (kind, turned) => (turned ? RUINS[kind].size.toReversed() : RUINS[kind].size);

// The cubes of a ruin ({ kind, turned, stone }, its corner on tile (x, y)), like a building's (structures.js).
export function ruinCubes({ kind, turned, stone }, x, y, seed) {
  const cubes = [];
  const put = (px, py, pz, s) => {
    const [dx, dz] = turned ? [pz, px] : [px, pz];
    cubes.push({ x: x + dx, y: py, z: y + dz, s, mat: 'stone', c: stone });
  };
  RUINS[kind].build(put, rng(hs(`${landName(seed)}:ruin:${x},${y}`)), RUINS[kind].size);
  return cubes;
}

// The ruins on a street's ground (wilds.js puts `ruin` on the tile at a ruin's corner), as structures.
export const streetRuins = (g, seed) =>
  g.flatMap((cell, i) => {
    if (!cell.ruin) return [];
    const [x, y] = [i % W, Math.floor(i / W)];
    const [w, h] = ruinSize(cell.ruin.kind, cell.ruin.turned);
    return [
      { kind: cell.ruin.kind, rect: { x, y, w, h }, cubes: ruinCubes(cell.ruin, x, y, seed), movers: [] },
    ];
  });

const FINE = 8; // squares along a tile
const PERSON = 3; // of them a person needs each way: 0.375 of a tile
// What these cubes take of each tile at people's height: tile index → its squares with stone on them.
export function stonesOn(cubes) {
  const tiles = new Map();
  for (const { x, y, z, s } of cubes) {
    if (y >= 0.6) continue; // over people's heads
    const [x0, x1, z0, z1] = [x - s / 2, x + s / 2, z - s / 2, z + s / 2].map((v) => Math.round(v * FINE));
    for (let v = z0; v < z1; v++)
      for (let u = x0; u < x1; u++) {
        const i = Math.floor(v / FINE) * W + Math.floor(u / FINE);
        if (!tiles.has(i)) tiles.set(i, new Set());
        tiles.get(i).add((v % FINE) * FINE + (u % FINE));
      }
  }
  return tiles;
}

// The tiles these cubes leave nobody room to stand on.
export function fullTiles(cubes) {
  const starts = Array.from({ length: FINE - PERSON + 1 }, (_, k) => k);
  const isRoom = (stones, u, v) => {
    for (let dv = 0; dv < PERSON; dv++)
      for (let du = 0; du < PERSON; du++) if (stones.has((v + dv) * FINE + u + du)) return false;
    return true;
  };
  return [...stonesOn(cubes)]
    .filter(([, stones]) => !starts.some((v) => starts.some((u) => isRoom(stones, u, v))))
    .map(([i]) => i);
}
