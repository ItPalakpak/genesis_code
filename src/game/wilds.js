// What people without a civilization leave on the wild streets of a natural planet: camps. A camp is part of the ground
// (its tiles say what stands on them), so the 3D view, the map, walking and search all see the same one.
import { W, NAMES, hs, rng } from './world.js';
import { mixColour } from './dayNight.js';
import { streetLift } from './mountainRoutes.js';
import { TRAIL } from './streetLook.js';

const CAMP_ONE_IN = 3; // streets
const HALF = 2; // tiles from the fire to a camp's edge: tents stand there, facing the fire
const CLEAR = HALF + 1; // no tree right behind a tent, whose branches would hang into it
const CLOTHS = ['#c8a878', '#a8743c', '#8a8f5a', '#b5654a', '#d8c8a0']; // hides and dyed cloth
const TRODDEN = 0.45; // how far the grass has worn to the colour of a trail
// Sides of the fire, each { dx, dy, turn }: `turn` quarter turns make a thing's front, which faces south, face the fire.
const SIDES = [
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
  if (hs(seed + ':camp') % CAMP_ONE_IN) return g;
  const r = rng(hs(seed + ':camp site'));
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
