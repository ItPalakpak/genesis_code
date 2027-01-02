// Routes across a map. On a street, people go along sidewalks, over zebra crossings, through parks and over beaches and around buildings, trees,
// bushes and fountains (game/obstacles.js), never through a railing or fence (game/solids.js), and up a mountain's terraces a step at a time, never up or down a cliff;
// water
// can be crossed (swimming or rowing) but costs more, so a land route wins when there is one. Flyers go anywhere.
// On the bigger layers (where characters are map pins) every tile is open. Paths are 8-way with no corner cutting
// between two blocked tiles, found with A* over the ground people are on (ground.js).
import { NAMES, W, liquidOf } from './world.js';
import { obstacles } from './obstacles.js';
import { groundOf } from './ground.js';
import { streetLift } from './mountainRoutes.js';
import { solidsOf, CLIFF } from './solids.js';
import { crossingTiles } from './roads.js';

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

// The road of a dressed street's road grid (Rex, 2027-01-02): people keep to the sidewalks and cross on the zebra crossings, never through
// a junction's middle or over the bare road before a big junction's crossings. They step onto the rest only where nothing else will do,
// as where a building stands right at the kerb: each step onto a lane or across it costs ACROSS, one along it LANE_COST, so the way round
// by the pavement and a crossing wins over cutting across the road, and walking on at the road's edge over either. Country roads, trails
// and car parks are open like any ground: they have no crossings.
const LANE_COST = 4;
const ACROSS = 40;
// The pavement at a crossing's ends is open too, even where a wide corner's curve has left a tile more road than pavement
// (obstacles.js): its middle, where people stand, is still on the kerb's pavement side.
const crossingsOf = new WeakMap(); // per street map: { tiles, middles, ends } (Sets of tile indices) and lanes (crossingTiles)
function crossingsOn(view) {
  const { g } = view;
  if (!crossingsOf.has(g)) {
    const { tiles, middles, lanes } = crossingTiles(g, view.seed);
    const ends = new Set();
    for (const i of tiles)
      for (const j of [i - 1, i + 1, i - W, i + W]) {
        const { corner: c, n, private: closed, rampArm, rampWay } = g[j] ?? {};
        if (!c?.isRoad || n === NAMES.road || closed || rampArm || rampWay || Math.abs((j % W) - (i % W)) > 1)
          continue;
        const [u, v] = [(c.x - (j % W) - 0.5) * c.dx, (c.y - Math.floor(j / W) - 0.5) * c.dy];
        if (Math.hypot(c.r - u, c.r - v) <= c.r) ends.add(j);
      }
    crossingsOf.set(g, { tiles, middles, lanes, ends });
  }
  return crossingsOf.get(g);
}
const isDressed = (view) => Boolean(view.look && view.seed);
const onGrid = (view, i) => view.L === 0 && view.g[i]?.n === NAMES.road && isDressed(view);
// Whether tile i of a street is a zebra crossing (or its refuge): a crossing whose two halves lie a tile apart, where a big junction's
// corners differ, is walked diagonally from one to the other.
export const isCrossing = (view, i) => onGrid(view, i) && crossingsOn(view).tiles.has(i);
// Whether tile i is road people only step on where nothing else will do: nobody stops there, nor picks it to go to.
export const isLane = (view, i) => onGrid(view, i) && crossingsOn(view).lanes.has(i);
// The way the road runs on such a tile ('ns' or 'ew'), else null.
export const laneOf = (view, i) => (onGrid(view, i) && crossingsOn(view).lanes.get(i)) || null;

// What a tile costs to enter for `mode` ('walk' or 'fly'): a number, or Infinity when it can't be entered.
export function tileCost(view, i, mode = 'walk') {
  if (mode === 'fly' || view.L !== 0) return 1;
  const n = view.g[i].n;
  const isEnd = n !== NAMES.road && isDressed(view) && crossingsOn(view).ends.has(i);
  if (n === NAMES.bld || (obstacles(view).has(i) && !isEnd)) return Infinity;
  if (onGrid(view, i) && crossingsOn(view).middles.has(i)) return Infinity;
  const solids = solidsOf(view);
  if (solids && !solids.spot(i)) return Infinity; // no room left to stand
  if (liquidOf(view.g[i]) === 'water') return WATER_COST; // lava and acid are obstacles; ice is walked on
  return isLane(view, i) ? LANE_COST : 1;
}

const MARGIN = 24; // tiles a way may go round about, past the straight line between its ends
// The tiles from (from) to (to), not counting the start, or null when there is no way. Someone standing on a tile
// they could not enter (inside a building) may still step out of it. On a street only the land round about is looked at.
export function findPath(view, from, to, mode = 'walk') {
  const ground = groundOf(view);
  if (from.x === to.x && from.y === to.y) return [];
  if (ground.cost(to.x, to.y, mode) === Infinity) return null;
  const x0 = Math.max(0, Math.min(from.x, to.x) - MARGIN),
    y0 = Math.max(0, Math.min(from.y, to.y) - MARGIN);
  const w = Math.min(ground.w, Math.max(from.x, to.x) + MARGIN + 1) - x0,
    h = Math.min(ground.h, Math.max(from.y, to.y) + MARGIN + 1) - y0;
  const at = (x, y) => (y - y0) * w + x - x0;
  const [start, goal] = [at(from.x, from.y), at(to.x, to.y)];
  const dist = new Float64Array(w * h).fill(Infinity);
  const prev = new Int32Array(w * h).fill(-1);
  const done = new Uint8Array(w * h);
  dist[start] = 0;
  // the least it can still cost from (x, y): straight there over open ground
  const toGo = (x, y) => {
    const [dx, dy] = [Math.abs(x - to.x), Math.abs(y - to.y)];
    return Math.max(dx, dy) + (DIAGONAL - 1) * Math.min(dx, dy);
  };
  const open = smallestFirst();
  open.push(start, toGo(from.x, from.y));
  while (open.size()) {
    const i = open.pop();
    if (done[i]) continue;
    done[i] = 1;
    if (i === goal) break;
    const x = (i % w) + x0,
      y = Math.floor(i / w) + y0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx,
          ny = y + dy;
        if (nx < x0 || ny < y0 || nx >= x0 + w || ny >= y0 + h) continue;
        const j = at(nx, ny);
        if (done[j]) continue;
        let cost = ground.cost(nx, ny, mode);
        if (cost === Infinity) continue;
        if (mode !== 'fly') {
          if (ground.isPlanted(nx, ny)) cost += PLANTED_COST;
          const lane = ground.laneOf?.(nx, ny);
          if (lane && (lane === 'ns' ? dx : dy)) cost += ACROSS; // onto the road, or across it
          const rise = Math.abs(ground.rise(x, y, nx, ny));
          if (rise >= CLIFF) continue; // a cliff: round it, or fly
          cost += rise * CLIMB_COST;
        }
        // no squeezing diagonally between two blocked tiles, but from one half of a crossing to the other
        const isSqueeze =
          dx && dy && ground.cost(nx, y, mode) === Infinity && ground.cost(x, ny, mode) === Infinity;
        if (isSqueeze && !(ground.crosses?.(x, y) && ground.crosses(nx, ny))) continue;
        const d = dist[i] + cost * (dx && dy ? DIAGONAL : 1);
        if (d < dist[j] && (mode === 'fly' || ground.canPass(x, y, nx, ny))) {
          dist[j] = d;
          prev[j] = i;
          open.push(j, d + toGo(nx, ny));
        }
      }
  }
  if (prev[goal] === -1) return null;
  const path = [];
  for (let i = goal; i !== start; i = prev[i]) path.push({ x: (i % w) + x0, y: Math.floor(i / w) + y0 });
  return path.reverse();
}

// A heap of tiles, the one with the least `value` first (of equals, the one put in first).
function smallestFirst() {
  const heap = []; // [value, order, tile]
  let order = 0;
  const isLess = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
  return {
    size: () => heap.length,
    push(tile, value) {
      const item = [value, order++, tile];
      let k = heap.length;
      for (let up; k && isLess(item, heap[(up = (k - 1) >> 1)]); k = up) heap[k] = heap[up];
      heap[k] = item;
    },
    pop() {
      const [[, , tile]] = heap;
      const last = heap.pop();
      if (!heap.length) return tile;
      let k = 0;
      for (;;) {
        let next = 2 * k + 1;
        if (next + 1 < heap.length && isLess(heap[next + 1], heap[next])) next++;
        if (next >= heap.length || !isLess(heap[next], last)) break;
        heap[k] = heap[next];
        k = next;
      }
      heap[k] = last;
      return tile;
    },
  };
}

// The open tile nearest (x, y): itself if it can be entered, else the closest one round it (for chasing someone who
// stands somewhere others can't, like on a rooftop).
export function nearestOpen(view, x, y, mode = 'walk') {
  const ground = groundOf(view);
  for (let ring = 0; ring < 6; ring++)
    for (let dy = -ring; dy <= ring; dy++)
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const nx = x + dx,
          ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= ground.w || ny >= ground.h) continue;
        if (ground.cost(nx, ny, mode) !== Infinity && !ground.isLane?.(nx, ny)) return { x: nx, y: ny };
      }
  return null;
}
