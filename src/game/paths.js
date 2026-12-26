// Routes across a map. On a street, people go along roads, sidewalks, parks and beaches and around buildings, trees,
// bushes and fountains (game/obstacles.js), never through a railing or fence (game/solids.js), and up a mountain's terraces a step at a time, never up or down a cliff;
// water
// can be crossed (swimming or rowing) but costs more, so a land route wins when there is one. Flyers go anywhere.
// On the bigger layers (where characters are map pins) every tile is open. Paths are 8-way with no corner cutting
// between two blocked tiles, found with A* on the 40 × 26 grid.
import { NAMES, W, liquidOf } from './world.js';
import { obstacles } from './obstacles.js';
import { streetLift } from './mountainRoutes.js';
import { solidsOf, CLIFF } from './solids.js';

export { CLIFF };

const DIAGONAL = Math.SQRT2;
const WATER_COST = 4;
const PLANTED_COST = 2; // extra for flowers and crops: walked round when the way round is short
const CLIMB_COST = 0.5; // extra cost per block climbed or descended, so level routes win

// How many blocks the ground rises from tile i to tile j on a dressed street on a mountain's terraces
// (game/mountainRoutes.js streetLift); 0 on level ground, bare maps and the bigger layers.
export function stepRise(view, i, j) {
  if (view.L !== 0 || !view.look || !view.seed) return 0;
  const lift = streetLift(view.seed, view.g.length / W);
  return lift ? lift[j] - lift[i] : 0;
}

// What a tile costs to enter for `mode` ('walk' or 'fly'): a number, or Infinity when it can't be entered.
export function tileCost(view, i, mode = 'walk') {
  if (mode === 'fly' || view.L !== 0) return 1;
  const n = view.g[i].n;
  if (n === NAMES.bld || obstacles(view).has(i)) return Infinity;
  const solids = solidsOf(view);
  if (solids && !solids.spot(i)) return Infinity; // no room left to stand
  if (liquidOf(view.g[i]) === 'water') return WATER_COST; // lava and acid are obstacles; ice is walked on
  return 1;
}

// The tiles from (from) to (to), not counting the start, or null when there is no way. Someone standing on a tile
// they could not enter (inside a building) may still step out of it.
export function findPath(view, from, to, mode = 'walk') {
  const h = view.g.length / W;
  const start = from.y * W + from.x,
    goal = to.y * W + to.x;
  if (start === goal) return [];
  if (tileCost(view, goal, mode) === Infinity) return null;
  const dist = new Float64Array(W * h).fill(Infinity);
  const prev = new Int32Array(W * h).fill(-1);
  const done = new Uint8Array(W * h);
  dist[start] = 0;
  // the least it can still cost from tile i: straight there over open ground
  const [gx, gy] = [goal % W, Math.floor(goal / W)];
  const toGo = (i) => {
    const [dx, dy] = [Math.abs((i % W) - gx), Math.abs(Math.floor(i / W) - gy)];
    return Math.max(dx, dy) + (DIAGONAL - 1) * Math.min(dx, dy);
  };
  const reach = (i) => dist[i] + toGo(i);
  const open = [start];
  const solids = mode === 'fly' ? null : solidsOf(view);
  while (open.length) {
    let best = 0;
    for (let k = 1; k < open.length; k++) if (reach(open[k]) < reach(open[best])) best = k;
    const i = open.splice(best, 1)[0];
    if (done[i]) continue;
    done[i] = 1;
    if (i === goal) break;
    const x = i % W,
      y = (i - x) / W;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx,
          ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= h) continue;
        const j = ny * W + nx;
        let cost = tileCost(view, j, mode);
        if (cost === Infinity || done[j]) continue;
        if (solids?.isPlanted(j)) cost += PLANTED_COST;
        if (mode !== 'fly') {
          const rise = Math.abs(stepRise(view, i, j));
          if (rise >= CLIFF) continue; // a cliff: round it, or fly
          cost += rise * CLIMB_COST;
        }
        // no squeezing diagonally between two blocked tiles
        if (
          dx &&
          dy &&
          tileCost(view, y * W + nx, mode) === Infinity &&
          tileCost(view, ny * W + x, mode) === Infinity
        )
          continue;
        const d = dist[i] + cost * (dx && dy ? DIAGONAL : 1);
        if (d < dist[j] && (!solids || solids.canPass(i, j))) {
          dist[j] = d;
          prev[j] = i;
          open.push(j);
        }
      }
  }
  if (prev[goal] === -1) return null;
  const path = [];
  for (let i = goal; i !== start; i = prev[i]) path.push({ x: i % W, y: Math.floor(i / W) });
  return path.reverse();
}

// The open tile nearest (x, y): itself if it can be entered, else the closest one round it (for chasing someone who
// stands somewhere others can't, like on a rooftop).
export function nearestOpen(view, x, y, mode = 'walk') {
  const h = view.g.length / W;
  for (let ring = 0; ring < 6; ring++)
    for (let dy = -ring; dy <= ring; dy++)
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const nx = x + dx,
          ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= h) continue;
        if (tileCost(view, ny * W + nx, mode) !== Infinity) return { x: nx, y: ny };
      }
  return null;
}
