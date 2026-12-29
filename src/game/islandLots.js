// The buildings of a sky island's towns (islandLand.js), by the ground's rules: a lot lies along a road, behind its
// pavement, and is at most 5 blocks a side; a building is never taller than its width can carry (engineering.js) nor
// than the ground's tallest. High in the middle of a city, houses with gardens round it. Seen from afar, so each is
// a few plain boxes in the colours people build in on that kind of planet. No DOM.
import { hs, rng, NAMES } from './world.js';
import { SIDEWALK_W } from './structures.js';
import { storeysFor } from './engineering.js';
import { depthAt } from './cornerShape.js';
import { CELL, DIRS } from './islandLand.js';

const HALF = CELL / 2;
export const TALLEST = [3, 9, 15, 18, 21, 23]; // storeys at the heart of the largest town, by civilization
// { deep, wide: [least, most], gap: between two lots, back: garden in front, empty: share of lots left open }
const PLOTS = {
  city: { deep: 5, wide: [3.5, 5], gap: [0.4, 1], back: 0, empty: 0.05 },
  town: { deep: 4, wide: [2.8, 4.2], gap: [0.6, 1.8], back: 0.2, empty: 0.14 },
  suburb: { deep: 3.4, wide: [2.6, 3.6], gap: [1.6, 3], back: 0.9, empty: 0.12 },
};

// What people build with, by the planet's biome: house walls, roofs, the walls of tall blocks and their glass.
const EARTHLY = {
  walls: ['#e8dcc8', '#d8c8b0', '#f0e6d0', '#c8d8d0', '#e0c8c0', '#9a6a52'],
  roofs: ['#a8452f', '#6b4a3a', '#2f5a7a', '#3f5a3a', '#8a3a3a', '#4a4a52'],
  blocks: ['#8a5a44', '#6b6f86', '#c9bfae', '#9aa3ab', '#b0a493'],
  glass: ['#7fb8d8', '#5fa0c8', '#88c8c0', '#6a8fb0'],
};
const STYLES = {
  temperate: EARTHLY,
  alpine: { ...EARTHLY, walls: ['#e6dcc8', '#a87a52', '#8f6644', '#efe8da'], roofs: ['#5a4232', '#6b4a3a', '#4a4a52'] },
  tropical: { ...EARTHLY, walls: ['#f4efe0', '#f0d8a8', '#a8d8c8', '#e8b8a0'], roofs: ['#8a6a42', '#b0552f', '#4f7a4a'] },
  beach: { ...EARTHLY, walls: ['#fbf7ec', '#f4e8d0', '#bfe0e6', '#f6d9b8'], roofs: ['#c8603f', '#4f8fb0', '#e0d3b8'] },
  desert: {
    walls: ['#e0bd8a', '#d3a873', '#ecd2a6', '#c89664'],
    roofs: ['#b98a5a', '#a87448', '#d8b684'],
    blocks: ['#cfa572', '#b98a5e', '#e2c79c', '#a87a55'],
    glass: ['#6fb0b8', '#5a98a8', '#8fc0b8'],
  },
  snowy: {
    walls: ['#b0563f', '#c8a06a', '#7f94a8', '#e4e8ec'],
    roofs: ['#f2f6fa', '#e4ecf2', '#d5e0ea'],
    blocks: ['#8f9fb0', '#a8b4c0', '#74869a', '#c4ced8'],
    glass: ['#9fd0ea', '#7fb4d8', '#b4dcec'],
  },
  volcanic: {
    walls: ['#6a5a54', '#7a6258', '#574a46', '#8a6a58'],
    roofs: ['#3a3230', '#2f2a2a', '#5a3228'],
    blocks: ['#4f4644', '#625450', '#3f3a3c', '#74584c'],
    glass: ['#e08a4a', '#c86a3a', '#8a94a0'],
  },
  toxic: {
    walls: ['#b8b48a', '#9aa070', '#c8c4a4', '#8a7a9a'],
    roofs: ['#5a3f6a', '#4a5a34', '#6a5a7a'],
    blocks: ['#7f8468', '#6a6078', '#98987c', '#585c50'],
    glass: ['#b4d04a', '#8ab85a', '#a07ab8'],
  },
  crystal: {
    walls: ['#e8def4', '#d0e4ec', '#f0dcea', '#c8c4e4'],
    roofs: ['#8a6ac0', '#5fa8b8', '#b87ab8'],
    blocks: ['#b4a8d4', '#94b4cc', '#a894c4', '#d4ccE8'],
    glass: ['#a07ae0', '#6fd0dc', '#d88ad8'],
  },
}; // prettier-ignore
export const styleOf = (biome) => STYLES[biome] ?? EARTHLY;
const NEON = ['#7fe0ff', '#ff6fd8', '#9cff7f', '#ffd46f'];

// How far in from each side of a cell its lots may start (north, east, south, west): past the road's half and its pavement.
export const edgesOf = (cell) => cell.sides.map((width) => (width ? width / 2 + SIDEWALK_W : 0));

// How far along a road from its corner of radius r (from where the roads' edges meet) the pavement's curve reaches, for
// something that stands at least `off` back from the road's edge.
const pastCorner = (r, off) => (r ? SIDEWALK_W + depthAt(r - SIDEWALK_W, off - SIDEWALK_W) : 0);
// Whether a box { x, z, sx, sz } (from the cell's middle) keeps off the pavement round the cell's corners.
export function isOffCorners(cell, { x, z, sx, sz }) {
  return cell.corners.every((r, n) => {
    if (!r) return true;
    const [right, down] = [n === 1 || n === 2, n > 1];
    const across = right ? HALF - cell.sides[1] / 2 - x - sx / 2 : x - sx / 2 + HALF - cell.sides[3] / 2;
    const deep = down ? HALF - cell.sides[2] / 2 - z - sz / 2 : z - sz / 2 + HALF - cell.sides[0] / 2;
    return across >= r || deep >= r || Math.hypot(r - across, r - deep) <= r - SIDEWALK_W + 1e-6;
  });
}
// How far in from its edges a cell's rectangle must stay to clear the pavement at its widest corner.
export const cornerInset = (cell) =>
  Math.max(0, ...cell.corners.map((r) => (r ? r - (r - SIDEWALK_W) * Math.SQRT1_2 - SIDEWALK_W : 0)));

// The open middle of a built-up cell, behind the lots: { x0, x1, z0, z1 } from the cell's middle, or null.
export function yardOf(cell) {
  const plot = PLOTS[cell.use];
  const in4 = edgesOf(cell).map((e) => (e && plot ? e + plot.back + plot.deep + 0.4 : e + 0.6));
  const yard = { x0: in4[3] - HALF, x1: HALF - in4[1], z0: in4[0] - HALF, z1: HALF - in4[2] };
  return yard.x1 - yard.x0 > 1 && yard.z1 - yard.z0 > 1 ? yard : null;
}

// The lots of a cell: { x, z (middle, from the cell's), w, d, side: which way its road lies (DIRS) }. The rows along
// the north and south roads take the corners.
export function cellLots(seed, cell) {
  const plot = PLOTS[cell.use];
  if (!plot) return [];
  const { deep, wide, gap, back, empty } = plot;
  const r = rng(hs(`${seed}:lots:${cell.i},${cell.j}`));
  const between = ([lo, hi]) => lo + r() * (hi - lo);
  const edges = edgesOf(cell);
  const lots = [];
  for (const side of [0, 2, 1, 3]) {
    if (!cell.sides[side]) continue;
    const isRow = side % 2 === 0; // along x
    // the roads at the row's two ends, and past those the rows already there
    const [first, last] = [
      [0, 1],
      [1, 2],
      [3, 2],
      [0, 3],
    ][side]; // the corners at the row's two ends
    const ends = (isRow ? [3, 1] : [0, 2]).map((s, n) => {
      const past = cell.sides[s] / 2 + pastCorner(cell.corners[n ? last : first], SIDEWALK_W + back);
      return Math.max(past, edges[s] + (!isRow && edges[s] ? back + deep + gap[0] : gap[0] / 2));
    });
    const stop = HALF - ends[1];
    const across = HALF - edges[side] - back; // from the cell's middle to the lots' front
    for (let u = ends[0] - HALF; stop - u >= wide[0];) {
      const w = Math.min(between(wide), stop - u);
      const d = deep - r() * 0.8;
      if (r() >= empty) {
        const away = (across - d / 2) * (side === 0 || side === 3 ? -1 : 1);
        lots.push(
          isRow ? { x: u + w / 2, z: away, w, d, side } : { x: away, z: u + w / 2, w: d, d: w, side },
        );
      }
      u += w + between(gap);
    }
  }
  return lots;
}

// One building as boxes { x, y, z, sx, sy, sz, name, colour, part } standing at y = 0 round its lot's middle.
export function buildingBoxes(seed, lot, { use, centre }, civ, style) {
  const r = rng(hs(`${seed}:building:${lot.x},${lot.z}`));
  const pick = (list) => list[Math.floor(r() * list.length)];
  const boxes = [];
  const put = (y, w, h, d, name, colour, part = 'building', x = 0, z = 0) =>
    boxes.push({ x: lot.x + x, y: y + h / 2, z: lot.z + z, sx: w, sy: h, sz: d, name, colour, part });
  const { w, d } = lot;
  const narrow = Math.min(w, d);
  const tallest = TALLEST[civ];
  const want = use === 'suburb' ? 2 : Math.round(tallest * (0.22 + 0.78 * centre ** 1.2) * (0.6 + 0.4 * r()));

  if (want <= 3) {
    const storeys = storeysFor('masonry', Math.max(1, want - (r() < 0.45 ? 1 : 0)), narrow, 1);
    put(0, w, storeys, d, 'plaster', pick(style.walls));
    const roof = pick(style.roofs);
    if (use !== 'suburb' && r() < 0.4) put(storeys, w + 0.1, 0.2, d + 0.1, 'rooftile', roof, null);
    else {
      // a pitched roof in three steps, its ridge along the longer side
      const isWide = w >= d;
      for (const [y, share] of [
        [0, 1.1],
        [0.3, 0.7],
        [0.6, 0.3],
      ])
        // prettier-ignore
        put(storeys + y, isWide ? w + 0.3 : w * share, 0.3, isWide ? d * share : d + 0.3, 'rooftile', roof, null);
    }
    return boxes;
  }
  const isGlass = r() < 0.2 + civ * 0.07;
  const [name, colour] = isGlass ? ['glass', pick(style.glass)] : [NAMES.bld, pick(style.blocks)];
  const stone = pick(style.blocks);
  const form = want >= 8 ? pick(['tower', 'stepped', 'slab', 'tower']) : 'slab';
  const hut = 0.8;
  if (form === 'slab') {
    const h = storeysFor('frame', want, narrow, hut);
    put(0, w, h, d, name, colour);
    put(h, w * 0.4, hut, d * 0.4, 'plain', '#7d868f', null, w * 0.15);
    return boxes;
  }
  // a wide foot with shops, and the tower on it, drawn in once more on the way up where it is stepped
  const shaft = 0.86 * narrow;
  const foot = 2;
  const h = storeysFor('tube', want, shaft, hut);
  put(0, w, foot, d, NAMES.bld, stone);
  const turn = form === 'stepped' ? Math.round(h * 0.62) : h;
  put(foot, w * 0.86, turn - foot, d * 0.86, name, colour);
  if (turn < h) put(turn, w * 0.6, h - turn, d * 0.6, name, colour);
  const top = turn < h ? 0.6 : 0.86;
  if (civ >= 3 && r() < 0.3) put(h, w * top * 0.8, 0.4, d * top * 0.8, 'glow', pick(NEON), null);
  else put(h, w * top * 0.5, hut, d * top * 0.5, 'plain', '#7d868f', null);
  return boxes;
}

// A farm by the road beside a field: the house, the barn behind it and a silo, for a lot 5 deep along side `side`.
export function farmBoxes(seed, cell, side, style) {
  const [dx, dz] = DIRS[side];
  const front = HALF - edgesOf(cell)[side] - 0.6;
  const at = (along, back) => ({ x: dx * (front - back) - dz * along, z: dz * (front - back) + dx * along });
  const house = { ...at(-2, 1.5), w: 2.8, d: 2.8 };
  const boxes = buildingBoxes(seed, house, { use: 'suburb', centre: 0 }, 0, style);
  const barn = at(2.2, 2);
  boxes.push({
    ...barn,
    y: 1,
    sx: 3.6,
    sy: 2,
    sz: 3.6,
    name: 'plaster',
    colour: style.blocks[0],
    part: 'building',
  });
  for (const [y, share] of [
    [2.2, 0.9],
    [2.6, 0.5],
  ])
    // prettier-ignore
    boxes.push({ ...barn, y, sx: 3.8, sy: 0.4, sz: 3.8 * share, name: 'rooftile', colour: style.roofs[0], part: null });
  boxes.push({
    ...at(5, 2),
    y: 1.7,
    sx: 1.2,
    sy: 3.4,
    sz: 1.2,
    name: 'plain',
    colour: '#c4c8c8',
    part: null,
  });
  return boxes;
}
