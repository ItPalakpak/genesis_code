// The trails of a natural planet: nobody laid out a grid, so they wind over the land in curves. Points about TRAIL_X × TRAIL_Y
// tiles apart are joined by smooth lines, each shifting over (an S), swinging out and back (a U) or nearly straight.
// Every second row of points is one trail all the way round the planet; between them trails go across where a point is
// `used`, straight over, or with a turn into the next one. So they meet at Ts and crossings, and none ends in a field.
// Works in the planet's own tiles (world.js landCell), so every street sees the same trails.
import {
  W,
  H,
  SPAN,
  LAND_ROWS,
  NAMES,
  P,
  hs,
  rng,
  streetFrame,
  plainBase,
  landCell,
  cellRow,
  wildLayout,
  roadAt,
  ROAD_EVERY_X,
  ROAD_EVERY_Y,
} from './world.js';

const AROUND = W * SPAN * W; // tiles round the planet
const TRAIL_X = 160; // AROUND is a multiple of it
const TRAIL_Y = 143; // and the planet's height of this
const [COLS, ROWS] = [AROUND / TRAIL_X, (LAND_ROWS * H) / TRAIL_Y];
const OFF = 0.5; // of the way to the next point: how far a point may be off its place
const TURN = 0.7; // radians a trail may lead off its row at a point
const USED = 0.65; // the share of the points between two rows where a trail goes across
const LINKED = 0.45; // …and of those side by side, how many are joined
const HALF = 1.05; // tiles from a trail's middle to its edge
const STEP = 0.4; // tiles between the spots a line is drawn at
// How a trail bends on its way, as [share of trails, tiles aside at least, at most, its shape along the way (0 to 1)].
const WAYS = [
  [0.4, 18, 34, (t) => Math.sin(2 * Math.PI * t) * Math.sin(Math.PI * t)], // S
  [0.25, 34, 56, (t) => Math.sin(Math.PI * t) ** 2], // U
  [0.35, 3, 9, (t) => Math.sin(3 * Math.PI * t) * Math.sin(Math.PI * t)],
];
const mod = (v, n) => ((v % n) + n) % n;

const points = new Map(); // point → its place, the way the trail leads there, and what goes on from it
function pointAt(key, a, b) {
  const id = `${key}:trail:${mod(a, COLS)},${b}`;
  if (!points.has(id)) {
    const r = rng(hs(id));
    const [dx, dy] = [(r() - 0.5) * OFF, (r() - 0.5) * OFF];
    points.set(id, { dx, dy, turn: (r() - 0.5) * 2 * TURN, used: r() < USED, linked: r() < LINKED });
  }
  const p = points.get(id);
  return { ...p, x: (a + 0.5 + p.dx) * TRAIL_X, y: (b + 0.5 + p.dy) * TRAIL_Y };
}
const isRow = (b) => b % 2 === 0;
const isUsed = (key, a, b) => b >= 0 && b < ROWS - 1 && (isRow(b) || pointAt(key, a, b).used);

// The trails that start at point (a, b), east and south: [[from, to, way in, way out, id]].
function trailsFrom(key, a, b) {
  if (!isUsed(key, a, b)) return [];
  const here = pointAt(key, a, b);
  const out = [];
  const add = (to, isDown) => {
    const way = ({ turn }) => (isDown ? [-Math.sin(turn), Math.cos(turn)] : [Math.cos(turn), Math.sin(turn)]);
    out.push({ from: here, to, ways: [way(here), way(to)], id: `${key}:way:${mod(a, COLS)},${b},${isDown}` });
  };
  if (isRow(b) || (here.linked && isUsed(key, a + 1, b))) add(pointAt(key, a + 1, b), false);
  if (isUsed(key, a, b + 1)) add(pointAt(key, a, b + 1), true);
  return out;
}

// Calls visit(x, y) for spots all along a trail.
function follow({ from, to, ways: [out, into], id }, visit) {
  const r = rng(hs(id));
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const long = Math.hypot(dx, dy);
  let roll = r();
  const [, least, most, shape] = WAYS.find(([share]) => (roll -= share) < 0) ?? WAYS.at(-1);
  const aside = (least + r() * (most - least)) * (r() < 0.5 ? 1 : -1);
  const steps = Math.ceil((long * 2) / STEP);
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    // a curve that leaves and arrives the way the trail leads at both points…
    const [h1, h2, h3] = [t * t * (3 - 2 * t), t * (1 - t) ** 2 * long, t * t * (t - 1) * long];
    const off = aside * shape(t); // …and what it swings out on the way
    visit(
      from.x + dx * h1 + out[0] * h2 + into[0] * h3 - (dy / long) * off,
      from.y + dy * h1 + out[1] * h2 + into[1] * h3 + (dx / long) * off,
    );
  }
}

// The tiles of street cell `seed` that a trail runs over: a Set of y * W + x.
export function trailTiles(seed) {
  const { base, gx0, gy0 } = streetFrame(seed);
  const { col, row } = landCell(base, cellRow(base, gy0) * W + gx0 / W);
  const key = plainBase(base);
  const [x0, y0] = [col * W, row * H];
  const tiles = new Set();
  const [a0, b0] = [Math.floor(x0 / TRAIL_X), Math.floor(y0 / TRAIL_Y)];
  for (let b = b0 - 2; b <= b0 + 2; b++)
    for (let a = a0 - 2; a <= a0 + 2; a++)
      for (const trail of trailsFrom(key, a, b))
        follow(trail, (gx, gy) => {
          const [x, y] = [gx - x0, gy - y0];
          if (x < -2 || y < -2 || x > W + 2 || y > H + 2) return;
          for (let ty = Math.floor(y - HALF); ty <= y + HALF; ty++)
            for (let tx = Math.floor(x - HALF); tx <= x + HALF; tx++)
              if (tx >= 0 && ty >= 0 && tx < W && ty < H && Math.hypot(tx + 0.5 - x, ty + 0.5 - y) < HALF)
                tiles.add(ty * W + tx);
        });
  return tiles;
}

// A street cell's generated map with the land that would be there in place of its roads: a natural planet has none. One
// tile along every road of the full grid (gaps too) keeps free of trees: few notice, but in thick woods the land would
// otherwise fall into pieces nobody finds a way out of.
export function withoutRoads(g, seed) {
  const frame = streetFrame(seed);
  return g.map((cell, i) => {
    const [gx, gy] = [frame.gx0 + (i % W), frame.gy0 + Math.floor(i / W)];
    const isWay = [roadAt(gx, ROAD_EVERY_X), roadAt(gy, ROAD_EVERY_Y)].some((r) => r?.lane === r?.width / 2);
    if (cell.n !== NAMES.road && !isWay) return cell;
    const found = wildLayout(frame, gx, gy);
    const kind = isWay && found === 'bld' ? 'grass' : found;
    return { c: P[kind][i % P[kind].length], n: NAMES[kind], ...(isWay && { noTree: true }) };
  });
}

// The trails laid over a natural street cell's ground: through its ponds and canals, but not into the sea. Its cells are marked
// `isWild`: also where no trail comes by, there are no kerbs of the road grid.
export function layTrails(g, seed, look, trail) {
  const tiles = trailTiles(seed);
  return g.map((cell, i) => {
    const isSea = cell.n === NAMES.water && (look.sea || cell.label === look.seaLabel);
    return tiles.has(i) && !isSea ? { n: NAMES.road, ...trail } : { ...cell, isWild: true };
  });
}
