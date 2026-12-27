// The floating islands in a street's sky: wide lands, about 20 times wider than they are deep, hanging far out
// round the city. Each is a grid of cells (CELL blocks square); every cell is one column with its own top (hills)
// and bottom (the island narrows to a rocky point below). What covers the top follows the planet's civilization:
// wild woods and meadows on a natural world, farmland and a village from Type 0, a town from Type I, a city from
// Type II, filling almost the whole island from Type III. Everything is in street blocks; the 3D view
// (ui/three/street.js) draws the boxes as they come. Scenery only: never part of the map, nothing is saved.
import { hs, rng, noise, NAMES } from './world.js';
import { SOIL } from './pixelPatterns.js';
import { plantLook, WALK_THROUGH } from './space.js';
import { CROPS, CROPS_BY_BIOME, fieldBoxes } from './fields.js';
import { islandCount, islandDepth } from './islands.js';
import { OUTER_HALF } from './viewRange.js';

export const CELL = 12; // blocks per island cell: one city block with its road, or one field
export const WIDER = 20; // sky islands are this many times wider than the old 15–30 block ones
const MAX_ISLANDS = 5;
const TREE_CAP = 400; // real trees per island; woods are drawn as canopy blocks

// The shape of one island: cells { i, j, top, bottom } (top = the ground layer's y, 0 or a hill; bottom < 0) and
// `reach`, the furthest any cell reaches from the middle, in blocks. `radius` is in blocks, `depth` in blocks too.
// A few overlapping lobes and a noisy edge give each island its own outline; it hangs deepest under the lobes'
// middles. Some spill a waterfall off one edge (`fall`, the cell it pours from).
export function islandShape(seed, radius, depth) {
  const r = rng(hs(seed + ':shape'));
  const R = radius / CELL; // in cells
  const sx = 0.85 + r() * 0.3,
    sz = 0.85 + r() * 0.3;
  const lobes = [{ x: 0, z: 0, s: 1 }];
  for (let n = Math.floor(r() * 3); n > 0; n--) {
    const a = r() * 2 * Math.PI;
    lobes.push({ x: Math.cos(a) * R * 0.4, z: Math.sin(a) * R * 0.4, s: 0.4 + r() * 0.3 });
  }
  const hills = Math.round(depth * (0.05 + r() * 0.15));
  const wobble = Math.max(3, R / 3);
  const cells = new Map();
  const span = Math.ceil(R * 1.5);
  for (let j = -span; j <= span; j++)
    for (let i = -span; i <= span; i++) {
      let gap = Infinity; // cells inside the nearest lobe's edge (negative = inside)
      for (const l of lobes) gap = Math.min(gap, Math.hypot((i - l.x) / sx, (j - l.z) / sz) - R * l.s);
      const edge = (noise(seed + ':edge', i, j, wobble) - 0.5) * R * 0.2;
      const inner = (edge - gap) / (R * 0.7); // 0 at the edge, 1 deep inside
      if (inner <= 0) continue;
      const deep = Math.min(1, inner) ** 0.7;
      const bottom = -Math.round(2 + (depth - 2) * deep * (0.8 + noise(seed + ':under', i, j, 4) * 0.4));
      const top = Math.round(noise(seed + ':hill', i, j, wobble) * hills * Math.min(1, inner * 2) * 1.6);
      cells.set(i + ',' + j, { i, j, top, bottom: Math.min(bottom, -2) });
    }
  const list = [...cells.values()];
  const reach = Math.max(...list.map((c) => Math.hypot(c.i, c.j) + 0.75)) * CELL;
  const east = list.filter((c) => c.j === 0).reduce((a, b) => (b.i > a.i ? b : a));
  return { cells: list, reach, fall: r() < 0.45 ? east : null };
}

const OUTSIDE = Math.max(OUTER_HALF.x, OUTER_HALF.z) + 10; // blocks from the street's middle to the nearest island's edge, at least

// Islands round a street: as many as fit on a ring round the city without crowding, each 20 times as wide as
// before. They hang past the drawn streets (10–55 blocks from their edge), so none hides them from a camera high up;
// the gap between neighbours (60–120) stays what it was with the small islands, and so does the height (top 48–96 up, the point well over the rooftops). Over
// mountains an island rises until its point clears them (`groundAt`, game/mountains.js terrainHeightAt).
export function skyIslands(key, typeName, groundAt = null) {
  const r = rng(hs(key + ':skyislands'));
  const want = Math.min(MAX_ISLANDS, Math.ceil(islandCount(typeName) / 2) + Math.floor(r() * 3));
  let angle = r() * 2 * Math.PI;
  const list = [];
  const apart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) >= a.reach + b.reach + Math.max(a.gap, b.gap);
  for (let i = 0; i < want; i++) {
    const seed = key + ':sky' + i;
    const small = 15 + Math.floor(r() * 16); // the old radius, which keeps the old depth and height
    const radius = small * WIDER;
    const depth = islandDepth(seed, small);
    const shape = islandShape(seed, radius, depth);
    const isle = { seed, radius, depth, shape, reach: shape.reach, gap: 60 + r() * 60 };
    const distance = OUTSIDE + r() * 45 + isle.reach;
    const at = (a) => ({ ...isle, x: Math.cos(a) * distance, z: Math.sin(a) * distance });
    // step round from the last one until this one clears it (never more than once round)
    for (let turn = 0; list.length && !apart(at(angle), list.at(-1)) && turn < 630; turn++) angle += 0.01;
    const placed = at(angle);
    if (list.some((o) => !apart(placed, o))) break; // all the way round: no room left
    let y = Math.max(48 + r() * 48, depth + 24);
    if (groundAt) {
      const high = Math.max(
        ...shape.cells.map((c) => groundAt(placed.x + c.i * CELL, placed.z + c.j * CELL)),
      );
      y = Math.max(y, high + depth + 12);
    }
    list.push({ ...placed, y: Math.round(y) });
  }
  for (const isle of list) delete isle.gap; // only placement needs it
  return list;
}

// How far out the town or city spreads from its middle, as a share of the island's radius, by civilization.
const URBAN_SHARE = { 0: 0.1, 1: 0.28, 2: 0.55, 3: 0.85, 4: 1.2, 5: 1.4 };
// Storeys of the tallest buildings by civilization (at the middle; they get lower outward).
const TALLEST = { 0: 3, 1: 10, 2: 32, 3: 50, 4: 70, 5: 80 };
const WOODS = {
  tropical: 0.55,
  toxic: 0.45,
  temperate: 0.45,
  crystal: 0.4,
  alpine: 0.4,
  snowy: 0.3,
  beach: 0.25,
  desert: 0.08,
  volcanic: 0,
};
const TOP_KIND = { [NAMES.sand]: NAMES.sand, [NAMES.ice]: NAMES.ice, [NAMES.mtn]: NAMES.mtn };
const FACADES = {
  low: [
    ['plaster', ['#e8dcc8', '#d8c8b0', '#f0e6d0', '#c8d8d0', '#e0c8c0']],
    [NAMES.bld, ['#8a5a44', '#7a4e3c', '#9a6a52']],
  ],
  tall: [
    ['glass', ['#7fb8d8', '#5fa0c8', '#88c8c0', '#9aa8d8', '#6a8fb0']],
    [NAMES.bld, ['#6b6f86', '#8a5a44']],
    ['metal', ['#9aa3ab', '#7d868f', '#b0b8c0']],
  ],
};
const ROOFS = ['#a8452f', '#6b4a8a', '#2f5a7a', '#3f6a3a', '#8a3a3a', '#4a4a52'];
const NEON = ['#7fe0ff', '#ff6fd8', '#9cff7f', '#ffd46f'];

// What covers each cell: 'city', 'town', 'field', 'woods', 'meadow' or 'pond', and whether a dirt track runs through.
function landUse(seed, shape, look, civ) {
  const r = rng(hs(seed + ':land'));
  const biome = look.biome || 'temperate';
  const R = Math.max(...shape.cells.map((c) => Math.hypot(c.i, c.j)));
  const inland = shape.cells.filter((c) => Math.hypot(c.i, c.j) < R * 0.4);
  const core = inland[Math.floor(r() * inland.length)] ?? { i: 0, j: 0 };
  const urban = civ === null ? 0 : R * URBAN_SHARE[civ];
  const crops = civ === null ? [] : (CROPS_BY_BIOME[biome] ?? []);
  const woods = WOODS[biome] ?? 0.35;
  const wet = look.lakes || biome === 'volcanic';
  const at = new Set(shape.cells.map((c) => c.i + ',' + c.j));
  const isRim = (c) =>
    !at.has(c.i + 1 + ',' + c.j) ||
    !at.has(c.i - 1 + ',' + c.j) ||
    !at.has(c.i + ',' + (c.j + 1)) ||
    !at.has(c.i + ',' + (c.j - 1));
  return shape.cells.map((c) => {
    const fromCore = Math.hypot(c.i - core.i, c.j - core.j);
    const spread = urban * (0.8 + noise(seed + ':town', c.i, c.j, 6) * 0.4);
    const centre = spread > 0 ? Math.max(0, 1 - fromCore / spread) : 0; // 1 at the core, 0 at the town's edge
    const rim = isRim(c);
    let use;
    if (!rim && centre > 0 && c.top <= 2) use = civ >= 2 ? 'city' : 'town';
    else if (wet && !rim && c.top === 0 && noise(seed + ':pond', c.i, c.j, 5) > 0.78) use = 'pond';
    else if (noise(seed + ':woods', c.i, c.j, 7) < woods) use = 'woods';
    else if (crops.length && c.top <= 1 && noise(seed + ':farm', c.i, c.j, 9) < 0.75) use = 'field';
    else use = 'meadow';
    const open = civ !== null && use !== 'city' && use !== 'town' && use !== 'pond' && !rim;
    return {
      ...c,
      use,
      centre,
      rim,
      track: !open ? null : c.i === core.i ? 'z' : c.j === core.j ? 'x' : null, // the dirt track's direction
      crop: use === 'field' ? crops[Math.floor(noise(seed + ':crop', c.i, c.j, 3) * crops.length)] : null,
    };
  });
}

// One island's look for its street: boxes { x, y, z, sx, sy, sz, name, colour, variant, part } centred at (x, y, z)
// from the island's top middle (`part` = 'ground', 'woods', 'building' or 'fall' where the smooth style draws something
// rounder, ui/three/smoothIslands.js), the cells' ground { i, j, top, bottom, colour }, real trees { kind, seed, x, y, z } standing at height y, and a summary of what is
// on it (`parts` counts, for describeIsland). `civ` is the planet's level (0–5) or null for a natural world.
export function dressSkyIsland(isle, look, civ) {
  const { seed, shape } = isle;
  const r = rng(hs(seed + ':dress'));
  const biome = look.biome || 'temperate';
  const wet = look.lakes || biome === 'volcanic';
  const sandy = look.sea || look.shore || look.oceanMode || biome === 'beach';
  const park = look.park?.length ? look.park : [look.groundColour];
  const topKind = TOP_KIND[look.ground] || NAMES.grass;
  const trees = biome === 'volcanic' ? [] : (look.trees || []).filter((k) => !WALK_THROUGH.has(k)); // burnt land: none
  const roadColour = civ === null ? null : civ >= 1 ? '#4a4a52' : '#8a7a5a';
  const pick = (list, salt) => list[hs(seed + salt) % list.length];
  const boxes = [];
  const plants = [];
  const parts = { city: 0, town: 0, field: 0, woods: 0, pond: 0, buildings: 0, crops: new Set() };
  const ground = [];
  const box = (x, y, z, sx, sy, sz, name, colour, variant = 0, part = null) =>
    boxes.push({ x, y, z, sx, sy, sz, name, colour, variant, part });
  const peak = Math.max(...shape.cells.map((c) => c.top));
  // a building of `storeys` on a footprint w × d whose middle is at (x, z), standing on ground at y
  const building = (x, floor, z, w, d, storeys, facades, salt) => {
    const [name, colours] = facades[hs(seed + salt) % facades.length];
    const colour = colours[hs(seed + salt + 'c') % colours.length];
    box(x, floor + storeys / 2, z, w, storeys, d, name, colour, hs(seed + salt + 'v') % 3, 'building');
    if (storeys <= 3) box(x, floor + storeys + 0.25, z, w + 0.4, 0.5, d + 0.4, 'rooftile', pick(ROOFS, salt));
    else if (civ >= 3 && hs(seed + salt + 'n') % 4 === 0)
      box(x, floor + storeys + 0.5, z, w * 0.4, 1, d * 0.4, 'glow', pick(NEON, salt));
    parts.buildings++;
  };
  for (const c of landUse(seed, shape, look, civ)) {
    const x = c.i * CELL,
      z = c.j * CELL;
    const floor = c.top + 0.5; // the cell's walking surface
    const salt = `:${c.i},${c.j}`;
    // the rock body under the surface layer, down to the cell's bottom
    box(
      x,
      (c.top - 0.5 + c.bottom) / 2,
      z,
      CELL,
      c.top - 0.5 - c.bottom,
      CELL,
      NAMES.mtn,
      look.rock,
      0,
      'ground',
    );
    let name = topKind,
      colour = park[hs(seed + salt) % park.length];
    if (c.use === 'city' || c.use === 'town') [name, colour] = [NAMES.road, roadColour];
    else if (c.use === 'pond') [name, colour] = [NAMES.water, look.water];
    else if (c.use === 'field') [name, colour] = [NAMES.grass, CROPS[c.crop].ground];
    else if (sandy && c.rim) [name, colour] = [NAMES.sand, look.sand];
    else if (biome === 'alpine' && peak >= 3 && c.top >= peak - 1)
      [name, colour] = [NAMES.ice, look.peakColour];
    else if (topKind === NAMES.grass && c.use === 'meadow' && biome === 'volcanic')
      [name, colour] = [SOIL, ''];
    box(x, c.top, z, CELL, 1, CELL, name, colour, hs(seed + salt + 'v') % 3, 'ground');
    ground.push({ i: c.i, j: c.j, top: floor, bottom: c.bottom, colour: colour || look.groundColour });
    parts[c.use] = (parts[c.use] ?? 0) + 1;
    if (c.track === 'z') box(x, floor + 0.03, z, 2, 0.06, CELL, NAMES.road, roadColour);
    if (c.track === 'x') box(x, floor + 0.03, z, CELL, 0.06, 2, NAMES.road, roadColour);
    if (c.use === 'city') {
      // a city block: the road shows round the edge, one to four buildings on the lot inside
      const split = c.centre > 0.5 ? 2 : 1 + (hs(seed + salt + 's') % 2);
      const lot = (CELL - 3) / split;
      const tall = Math.max(4, Math.round(TALLEST[civ] * (0.25 + 0.75 * c.centre ** 1.5)));
      for (let a = 0; a < split; a++)
        for (let b = 0; b < split; b++) {
          const storeys = Math.max(3, Math.round(tall * (0.5 + (hs(seed + salt + a + b) % 100) / 200)));
          const bx = x - (CELL - 3) / 2 + (a + 0.5) * lot,
            bz = z - (CELL - 3) / 2 + (b + 0.5) * lot;
          building(bx, floor, bz, lot - 1, lot - 1, storeys, FACADES.tall, salt + a + b);
        }
    } else if (c.use === 'town') {
      // houses round a small square; a Type I town centre has a few taller blocks
      const tall = civ >= 1 && c.centre > 0.6;
      const count = 2 + (hs(seed + salt + 'h') % 3);
      for (let n = 0; n < count; n++) {
        const u = ((n % 2) - 0.5) * 5,
          v = (Math.floor(n / 2) - 0.5) * 5;
        const storeys = tall ? 4 + (hs(seed + salt + n) % 6) : 1 + (hs(seed + salt + n) % 2);
        building(x + u, floor, z + v, 3.5, 3.5, storeys, tall ? FACADES.tall : FACADES.low, salt + n);
      }
    } else if (c.use === 'woods') {
      // a wood seen from afar: a few canopy blocks of the street's own trees
      const kind = trees.length ? trees[hs(seed + salt + 'k') % trees.length] : null;
      if (!kind) continue;
      for (let n = 0; n < 3; n++) {
        const leaf = plantLook(kind, seed + salt + n).leaf;
        const h = 3 + (hs(seed + salt + 'h' + n) % 4);
        const u = ((hs(seed + salt + 'u' + n) % 100) / 100 - 0.5) * 5,
          v = ((hs(seed + salt + 'w' + n) % 100) / 100 - 0.5) * 5;
        box(x + u, floor + 1 + h / 2, z + v, 6, h, 6, NAMES.forest, leaf, n % 3, 'woods');
        box(x + u, floor + 0.5, z + v, 1, 1, 1, 'plain', '#5a3a1e', 0, 'ground');
      }
    } else if (c.use === 'field') {
      // crop rows across the field, as tall and coloured as the crop's own (game/fields.js)
      const crop = fieldBoxes(c.crop, seed + salt, look.water).find((b) => b.mat !== NAMES.water);
      parts.crops.add(CROPS[c.crop].label);
      const along = hs(seed + salt + 'd') % 2 === 0;
      for (let n = 0; n < 4; n++) {
        const off = (n - 1.5) * 2.6;
        box(
          along ? x : x + off,
          floor + crop.h / 2,
          along ? z + off : z,
          along ? CELL - 1 : 1.2,
          crop.h,
          along ? 1.2 : CELL - 1,
          crop.mat,
          crop.c,
        );
      }
      if (civ <= 2 && hs(seed + salt + 'f') % 14 === 0) {
        building(x + 3.5, floor, z + 3.5, 3, 4, 2, FACADES.low, salt + 'farm');
        box(x - 3, floor + 1.5, z + 3.5, 2, 3, 2, 'stone', '#b8b0a0'); // a barn store
      }
    }
    // a few real trees on open meadow and round farms, up to the cap
    if ((c.use === 'meadow' || c.use === 'field') && trees.length && plants.length < TREE_CAP && r() < 0.25) {
      const kind = trees[Math.floor(r() * trees.length)];
      const u = (r() - 0.5) * (CELL - 2),
        v = (r() - 0.5) * (CELL - 2);
      if (c.use === 'meadow' || Math.abs(u) > 4.5 || Math.abs(v) > 4.5)
        plants.push({ kind, seed: seed + salt + ':t', x: x + u, y: floor, z: z + v, size: 1.5 + r() * 1.5 });
    }
  }
  if (shape.fall && wet) {
    const { i, j, top, bottom } = shape.fall;
    const x = (i + 0.5) * CELL + 1;
    box(x, (top + bottom - 30) / 2, j * CELL, 2, top - bottom + 30, 4, NAMES.water, look.water, 0, 'fall');
    parts.fall = true;
  }
  return { boxes, plants, parts, ground };
}

// A line for the island viewer, e.g. "Sky island 2 of 3: a giant temperate island with a city, farmland and woods".
const SIZE_WORDS = [
  [400, 'vast'],
  [520, 'huge'],
  [Infinity, 'giant'],
];
export function describeSkyIsland(index, count, isle, dressed, look) {
  const size = SIZE_WORDS.find(([below]) => isle.radius < below)[1];
  const { parts } = dressed;
  const liquid = look.biome === 'volcanic' ? 'lava' : 'water';
  const parts2 = [
    parts.city > 0 && 'a city',
    parts.town > 0 && (parts.town > 40 ? 'a town' : 'a village'),
    parts.field > 0 && 'farmland' + (parts.crops.size ? ` (${[...parts.crops].slice(0, 2).join(', ')})` : ''),
    parts.woods > 0 && 'woods',
    parts.pond > 0 && (liquid === 'lava' ? 'lava pools' : 'lakes'),
    parts.fall && (liquid === 'lava' ? 'a lavafall' : 'a waterfall'),
  ].filter(Boolean);
  const tail = parts2.length > 1 ? parts2.slice(0, -1).join(', ') + ' and ' + parts2.at(-1) : parts2[0];
  const what = `a ${size} ${look.biome || 'grassy'} island`;
  return `Sky island ${index + 1} of ${count}: ${tail ? what + ' with ' + tail : 'a bare ' + what.slice(2)}`;
}
