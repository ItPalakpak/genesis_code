// What people leave on the wild streets of a natural planet: camps, and the ruins of whoever was there before. Both are
// part of the ground (its tiles say what stands on them), so the 3D view, the map, walking and search see the same.
import { W, NAMES, hs, rng, landName } from './world.js';
import { mixColour } from './dayNight.js';
import { streetLift } from './mountainRoutes.js';
import { TRAIL } from './streetLook.js';
import { RUIN_KINDS, ruinSize, ruinCubes, stonesOn } from './ruins.js';

const CAMP_ONE_IN = 3; // streets
const HALF = 2; // tiles from the fire to a camp's edge: tents stand there, facing the fire
const CLEAR = HALF + 1; // no tree right behind a tent, whose branches would hang into it
export const CLOTHS = ['#c8a878', '#a8743c', '#8a8f5a', '#b5654a', '#d8c8a0']; // hides and dyed cloth
const TRODDEN = 0.45; // how far the grass has worn to the colour of a trail
// Sides of the fire, each { dx, dy, turn }: `turn` quarter turns make a thing's front, which faces south, face the fire.
export const SIDES = [
  { dx: 0, dy: -1, turn: 0 },
  { dx: -1, dy: 0, turn: 1 },
  { dx: 0, dy: 1, turn: 2 },
  { dx: 1, dy: 0, turn: 3 },
];

const shuffled = (list, r) =>
  list
    .map((v) => [r(), v])
    .sort((a, b) => a[0] - b[0])
    .map(([, v]) => v);

const around = (i, reach) => {
  const tiles = [];
  for (let dy = -reach; dy <= reach; dy++)
    for (let dx = -reach; dx <= reach; dx++) tiles.push(i + dy * W + dx);
  return tiles;
};

// Where a camp's fire can burn: the middle of open level ground, as near a trail as there is; null where there is none.
function campSite(g, lift, r) {
  const rows = g.length / W;
  const isOpen = (i) => g[i].n === NAMES.grass && !g[i].noPlant && !g[i].private;
  const trails = g.flatMap((cell, i) => (cell.n === NAMES.road ? [[i % W, Math.floor(i / W)]] : []));
  let best = [],
    nearest = Infinity;
  for (let y = CLEAR; y < rows - CLEAR; y++)
    for (let x = CLEAR; x < W - CLEAR; x++) {
      const i = y * W + x;
      const isLevel = (j) => !lift || lift[j] === lift[i];
      if (!around(i, HALF).every((j) => isOpen(j) && isLevel(j))) continue;
      const far = Math.min(W, ...trails.map(([tx, ty]) => Math.max(Math.abs(tx - x), Math.abs(ty - y))));
      if (far < nearest) [best, nearest] = [[], far];
      if (far === nearest) best.push(i);
    }
  return best.length ? best[Math.floor(r() * best.length)] : null;
}

// The ground of a natural street with its camp, if it has one: a fire with 2 to 4 tents round it, logs to sit on and a
// crate or two. The tiles are trodden, and `camp` ({ kind, turn, cloth? }) says what stands on them.
export function addCamp(g, seed) {
  if (hs(landName(seed) + ':camp') % CAMP_ONE_IN) return g;
  const r = rng(hs(landName(seed) + ':camp site'));
  const fire = campSite(g, streetLift(seed, g.length / W), r);
  if (fire === null) return g;
  const things = new Map([[fire, { kind: 'campfire', turn: 0 }]]);
  const at = (dx, dy) => fire + dy * W + dx;
  const sides = shuffled(SIDES, r);
  const tents = 2 + Math.floor(r() * 3);
  for (const { dx, dy, turn } of sides.slice(0, tents))
    things.set(at(dx * HALF, dy * HALF), {
      kind: 'tent',
      turn,
      cloth: CLOTHS[Math.floor(r() * CLOTHS.length)],
    });
  for (const { dx, dy, turn } of sides.slice(-2)) things.set(at(dx, dy), { kind: 'log', turn });
  const corners = shuffled([at(-HALF, -HALF), at(HALF, -HALF), at(-HALF, HALF), at(HALF, HALF)], r);
  for (const corner of corners.slice(0, 1 + Math.floor(r() * 2)))
    things.set(corner, { kind: 'crate', turn: 0 });

  const out = g.slice();
  for (const i of around(fire, CLEAR)) if (out[i].n === NAMES.grass) out[i] = { ...out[i], noTree: true };
  for (const i of around(fire, HALF))
    out[i] = {
      ...out[i],
      c: mixColour(out[i].c, TRAIL.c, TRODDEN),
      label: 'camp',
      noPlant: true,
      camp: things.get(i),
    };
  return out;
}

const RUIN_ONE_IN = 4; // streets
const PAVED = 0.35; // how much of the old floor still shows through the ground
// The stone of a ruin, by the street's biome.
const STONES = {
  temperate: '#a8a497',
  desert: '#d3ad7c',
  snowy: '#aeb8c2',
  tropical: '#8f9a80',
  alpine: '#98989c',
  beach: '#c9bb98',
  volcanic: '#6a605a',
  toxic: '#8d8a6a',
  crystal: '#9aa4c4',
};
export const stoneOf = (biome) => STONES[biome] ?? STONES.temperate;

// The ground of a natural street with its ruin, if it has one, somewhere on open level ground clear of trails and the
// camp. The tile at its corner carries `ruin` (ruins.js); grass and flowers grow between the stones, trees do not.
export function addRuin(g, seed, look) {
  if (hs(landName(seed) + ':ruin') % RUIN_ONE_IN) return g;
  const r = rng(hs(landName(seed) + ':ruin site'));
  const kind = RUIN_KINDS[Math.floor(r() * RUIN_KINDS.length)];
  const turned = r() < 0.5;
  const [w, h] = ruinSize(kind, turned);
  const lift = streetLift(seed, g.length / W);
  // the tiles of the ruin's rectangle with its corner on tile i, `edge` wider all round
  const tilesOf = (i, edge) => {
    const tiles = [];
    for (let dy = -edge; dy < h + edge; dy++)
      for (let dx = -edge; dx < w + edge; dx++) tiles.push(i + dy * W + dx);
    return tiles;
  };
  const isFree = (i) => g[i].n === NAMES.grass && !g[i].noPlant && !g[i].noTree && !g[i].private;
  const sites = [];
  for (let y = 1; y < g.length / W - h; y++)
    for (let x = 1; x < W - w; x++) {
      const i = y * W + x;
      if (tilesOf(i, 0).every((j) => isFree(j) && (!lift || lift[j] === lift[i]))) sites.push(i);
    }
  if (!sites.length) return g;
  const corner = sites[Math.floor(r() * sites.length)];
  const stone = stoneOf(look.biome);
  const ruin = { kind, turned, stone };
  const built = stonesOn(ruinCubes(ruin, corner % W, Math.floor(corner / W), seed));
  const out = g.slice();
  for (const i of tilesOf(corner, 1)) if (out[i].n === NAMES.grass) out[i] = { ...out[i], noTree: true };
  for (const i of tilesOf(corner, 0)) {
    const c = mixColour(out[i].c, stone, PAVED);
    out[i] = { ...out[i], c, label: 'ruins', ...(built.has(i) && { noPlant: true }) };
  }
  out[corner] = { ...out[corner], ruin };
  return out;
}
