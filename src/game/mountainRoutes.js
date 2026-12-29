// Roads and trails at mountains. No road climbs straight up: a level foot road runs round every range just inside its
// border, where the roads and trails that meet the mountain join it and go round, and a climb winds from there to
// each main summit, never steeper than ROAD_GRADE, cut into the slope or banked up on it by at most BAND blocks.
// All of it is worked out once per planet, in planet-wide street tiles, so every street agrees at its edges.
import { W, H, NAMES, streetFrame, cellRow, groundTop, isWindow, landCell, SPAN } from './world.js';
import { groundLift, insideMountain, planetGround, FOOT } from './mountains.js';

export const URBAN_MAX = 50; // blocks: towns climb no higher; above it is wild mountainside (Rex's choice)
export const ROAD_GRADE = 0.5; // blocks of rise per tile (a 50% grade): no road or trail is steeper
export const BAND = 3; // blocks a climb may lie above or below the natural ground
const STEP = ROAD_GRADE; // heights along a climb come in these steps
const LEVELS = Math.round((2 * BAND) / STEP) + 1;
const REACH = 50; // tiles round a summit its climb may wander
const APART = 60; // tiles between two summits that each get a climb
const TILES_PER_CLIMB = 4; // planet tiles of mountain for each climb
const WIDE_PER_CLIMB = 18; // land cells of mountain for each, on the wide land of a street window
const LEAST = 0.5; // of the summit's height: a climb that gets no higher is not worth building
const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
const COST = { tile: 20, turn: 12, dig: 3 }; // per tile, per turn, per block off the natural ground
const mod = (v, n) => ((v % n) + n) % n;
const keyOf = (gx, gy) => gy * W * W + mod(gx, W * W);

// The planet's ranges: lists of mountain planet tiles that touch along an edge ({ px, py }).
function rangesOf(g) {
  const seen = new Set();
  const ranges = [];
  g.forEach((cell, start) => {
    if (cell.n !== NAMES.mtn || seen.has(start)) return;
    const range = [];
    const todo = [start];
    seen.add(start);
    while (todo.length) {
      const i = todo.pop();
      const [px, py] = [i % W, Math.floor(i / W)];
      range.push({ px, py });
      for (const [dx, dy] of DIRS) {
        const j = (py + dy) * W + mod(px + dx, W);
        if (py + dy < 0 || py + dy >= g.length / W || seen.has(j) || g[j].n !== NAMES.mtn) continue;
        seen.add(j);
        todo.push(j);
      }
    }
    ranges.push(range);
  });
  return ranges;
}

// On the wide land of a street window (world.js) a range runs on for kilometres. Its climbs are planned a quarter of a
// street at a time, each within its own piece, so nobody waits for the whole range and streets agree on them.
function piecesOf(base, range) {
  if (!isWindow(base)) return [range];
  const pieces = new Map();
  const part = (v) => Math.floor((v * 2) / SPAN);
  for (const tile of range) {
    const { col, row } = landCell(base, tile.py * W + tile.px);
    const key = part(col) + ',' + part(row);
    if (!pieces.has(key)) pieces.set(key, []);
    pieces.get(key).push(tile);
  }
  return [...pieces.values()];
}
// Whether a cell is at the edge of its mountains, or next to one that is: no climb or cable car gets further in.
function isNearFoot(base, { px, py }) {
  const g = planetGround(base);
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const cell = g[(py + dy) * W + mod(px + dx, W)];
      if (cell && cell.n !== NAMES.mtn) return true;
    }
  return false;
}

// The summits of a range that get a climb: its highest points, well apart.
function summitsOf(base, range) {
  const points = [];
  const perClimb = isWindow(base) ? WIDE_PER_CLIMB : TILES_PER_CLIMB;
  const cells = isWindow(base) ? range.filter((cell) => isNearFoot(base, cell)) : range;
  for (const { px, py } of cells)
    for (let y = 1; y < H; y += 3)
      for (let x = 1; x < W; x += 3) {
        const [gx, gy] = [px * W + x, groundTop(base) + py * H + y];
        points.push({ gx, gy, h: groundLift(base, gx + 0.5, gy + 0.5) });
      }
  points.sort((a, b) => b.h - a.h);
  const far = (a, b) => {
    const dx = Math.abs(a.gx - b.gx);
    return Math.hypot(Math.min(dx, W * W - dx), a.gy - b.gy) >= APART;
  };
  const out = [];
  for (const p of points) {
    if (out.length >= Math.ceil(range.length / perClimb)) break;
    if (out.every((q) => far(p, q))) out.push(p);
  }
  return out;
}

// The climb to a summit: [{ gx, gy, from, to, into, out }] from the foot road up, `from`/`to` the heights at the edges
// it is entered and left by, `into`/`out` the directions (indexes of DIRS), or null when none gets near the top.
// Shortest path over (tile, way in, height): straight tiles may rise or fall one STEP, corners are level, so the
// surface is unbroken all along. `within(gx, gy)`: whether a tile is on this range and free of other climbs.
function climbTo(base, summit, within) {
  const size = 2 * REACH + 1;
  const [x0, y0] = [summit.gx - REACH, summit.gy - REACH];
  const ground = new Float32Array(size * size).fill(-1); // -1: not on this mountain
  const starts = [];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const [gx, gy] = [x0 + x, y0 + y];
      if (!within(gx, gy)) continue;
      const deep = insideMountain(base, gx, gy);
      if (deep < FOOT) starts.push([x, y]);
      else ground[y * size + x] = groundLift(base, gx + 0.5, gy + 0.5);
    }
  const lowest = (i) => Math.ceil((ground[i] - BAND) / STEP); // the lowest height step allowed on tile i
  const count = size * size * 4 * LEVELS;
  const best = new Int32Array(count).fill(2 ** 30);
  const prev = new Int32Array(count).fill(-1);
  const buckets = [];
  const reach = (i, d, level, cost, from) => {
    const k = level - lowest(i);
    if (level < 0 || k < 0 || level * STEP > ground[i] + BAND) return;
    const s = (i * 4 + d) * LEVELS + k;
    if (cost >= best[s]) return;
    // never over or right beside a tile the path here has already used: the legs of a bend keep ground between them
    for (let p = from; p >= 0; p = prev[p]) {
      const used = Math.floor(p / LEVELS / 4);
      const apart =
        Math.abs((used % size) - (i % size)) + Math.abs(Math.floor(used / size) - Math.floor(i / size));
      if (apart === 0 || (apart === 1 && p !== from)) return;
    }
    best[s] = cost;
    prev[s] = from;
    (buckets[cost] ??= []).push(s);
  };
  const beside = (x, y, d) => {
    const [nx, ny] = [x + DIRS[d][0], y + DIRS[d][1]];
    return nx < 0 || ny < 0 || nx >= size || ny >= size || ground[ny * size + nx] < 0 ? -1 : ny * size + nx;
  };
  for (const [x, y] of starts)
    for (let d = 0; d < 4; d++) {
      const j = beside(x, y, d);
      if (j >= 0) reach(j, d, 0, 0, -1);
    }
  const goal = REACH * size + REACH;
  let top = -1,
    topHeight = LEAST * summit.h;
  for (let cost = 0; cost < buckets.length; cost++)
    for (const s of buckets[cost] ?? []) {
      if (best[s] !== cost) continue;
      const i = Math.floor(s / LEVELS / 4),
        d = Math.floor(s / LEVELS) % 4,
        level = lowest(i) + (s % LEVELS);
      if (ground[i] > topHeight) [top, topHeight] = [s, ground[i]];
      if (i === goal) {
        top = s;
        cost = buckets.length;
        break;
      }
      const [x, y] = [i % size, Math.floor(i / size)];
      const off = (h) => Math.round(COST.dig * Math.abs(h - ground[i]));
      for (let turn = -1; turn <= 1; turn++) {
        const out = (d + turn + 4) % 4;
        const j = beside(x, y, out);
        if (j < 0) continue;
        if (turn) reach(j, out, level, cost + COST.tile + COST.turn + off(level * STEP), s);
        else
          for (let rise = -1; rise <= 1; rise++) {
            const middle = (level + rise / 2) * STEP;
            if (Math.abs(middle - ground[i]) > BAND) continue;
            reach(j, out, level + rise, cost + COST.tile + off(middle), s);
          }
      }
    }
  if (top < 0) return null;
  const states = [];
  for (let s = top; s >= 0; s = prev[s]) states.push(s);
  states.reverse();
  const at = (s) => {
    const i = Math.floor(s / LEVELS / 4);
    return { i, d: Math.floor(s / LEVELS) % 4, h: (lowest(i) + (s % LEVELS)) * STEP };
  };
  const tiles = states.map((s, n) => {
    const here = at(s);
    const next = n + 1 < states.length ? at(states[n + 1]) : here; // the last tile is level
    return {
      gx: mod(x0 + (here.i % size), W * W),
      gy: y0 + Math.floor(here.i / size),
      from: here.h,
      to: next.h,
      into: here.d,
      out: next.d,
    };
  });
  return new Set(tiles.map((t) => keyOf(t.gx, t.gy))).size === tiles.length ? tiles : null; // never over itself
}

// The climbs of a range: { climbs, tiles, bare } with `tiles` by keyOf and `bare` the main summits no road reaches
// (cable cars go there: cableCar.js).
function layClimbs(base, range) {
  const tiles = new Map();
  const mine = new Set(range.map(({ px, py }) => py * W + px));
  const within = (gx, gy) =>
    mine.has(cellRow(base, gy) * W + Math.floor(mod(gx, W * W) / W)) && !tiles.has(keyOf(gx, gy));
  const climbs = [];
  const bare = [];
  for (const summit of summitsOf(base, range)) {
    const climb = climbTo(base, summit, within);
    if (!climb) {
      bare.push(summit);
      continue;
    }
    climbs.push({ summit, tiles: climb });
    for (const t of climb) tiles.set(keyOf(t.gx, t.gy), t);
  }
  return { climbs, tiles, bare };
}

// A planet's ranges, each with its climbs worked out the first time someone comes near it (~0.1 s a range).
const planets = new Map();
function planetRanges(base) {
  if (!planets.has(base)) {
    const byTile = new Map(); // planet tile -> its range
    const ranges = rangesOf(planetGround(base))
      .flatMap((tiles) => piecesOf(base, tiles))
      .map((tiles) => {
        let laid;
        const range = { planetTiles: tiles, laid: () => (laid ??= layClimbs(base, tiles)) };
        for (const { px, py } of tiles) byTile.set(py * W + px, range);
        return range;
      });
    planets.set(base, { ranges, byTile });
  }
  return planets.get(base);
}

// Every climb of planet `base`: [{ summit, tiles }].
export const planetClimbs = (base) => planetRanges(base).ranges.flatMap((r) => r.laid().climbs);

// The range planet-wide street tile (gx, gy) is on, or undefined: { planetTiles: [{ px, py }], laid() } (layClimbs).
export const rangeAt = (base, gx, gy) =>
  planetRanges(base).byTile.get(cellRow(base, gy) * W + Math.floor(mod(gx, W * W) / W));

// The climb's tile at planet-wide street tile (gx, gy), or undefined.
export function climbAt(base, gx, gy) {
  if (insideMountain(base, gx, gy) < FOOT) return undefined;
  return rangeAt(base, gx, gy).laid().tiles.get(keyOf(gx, gy));
}

// How high the ground of planet-wide street tile (gx, gy) stands in whole blocks, a climb cut into it or banked up on it.
export function landAt(base, gx, gy) {
  const climb = climbAt(base, gx, gy);
  return Math.round(climb ? (climb.from + climb.to) / 2 : groundLift(base, gx + 0.5, gy + 0.5));
}

// Whether planet-wide street tile (gx, gy) is on the level road round a mountain's foot.
export function onFootRoad(base, gx, gy) {
  const deep = insideMountain(base, gx, gy);
  return deep >= 0 && deep < FOOT;
}
const hasMountain = (frame) =>
  Boolean(frame.wrap) &&
  planetGround(frame.base)[cellRow(frame.base, frame.gy0) * W + Math.floor(frame.gx0 / W)]?.n === NAMES.mtn;

// How high a climb's surface is at (u, v), 0…1 across its tile.
function surface({ from, to, into, out }, u, v) {
  if (into !== out) return from; // corners are level
  const along = [u, v, 1 - u, 1 - v][into];
  return from + (to - from) * along;
}

// The heights of a street's climbing roads: at(x, y) anywhere in it or its neighbours, in street tiles (0 on level
// roads), and corners(x, y) = [nw, ne, sw, se] of one road tile. Null when the street has no planet round it.
export function roadHeightAt(seed) {
  const frame = streetFrame(seed);
  if (!frame.wrap) return null;
  const tileOf = (x, y) => climbAt(frame.base, frame.gx0 + x, frame.gy0 + y);
  const height = (x, y) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const t = tileOf(i, j);
    return t ? surface(t, x - i, y - j) : 0;
  };
  height.corners = (x, y) => {
    const t = tileOf(x, y);
    return t ? [surface(t, 0, 0), surface(t, 1, 0), surface(t, 0, 1), surface(t, 1, 1)] : [0, 0, 0, 0];
  };
  return height;
}

// A street's lift per tile in whole blocks (3 m terraces), measured at each tile's middle: an Int16Array indexed
// y * W + x, or null where nothing rises (most streets, and streets with no planet round them). A climb's tiles take
// its own height, cut into the terraces or banked up on them. Kept per street.
const lifts = new Map();
export function streetLift(seed, rows = H) {
  const key = seed + '|' + rows;
  if (lifts.has(key)) return lifts.get(key);
  const frame = streetFrame(seed);
  let out = null;
  if (hasMountain(frame)) {
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < W; x++) {
        const lift = landAt(frame.base, frame.gx0 + x, frame.gy0 + y);
        if (!lift) continue;
        out ??= new Int16Array(W * rows);
        out[y * W + x] = lift;
      }
  }
  if (lifts.size > 400) lifts.delete(lifts.keys().next().value);
  lifts.set(key, out);
  return out;
}

// A mountain street's map with its roads led round and up the mountain. The foot road and the climbs are laid over
// whatever was there; every other road on rising ground goes: wild mountainside on a `natural` street, a stone
// stairway on the same line in a town, for people on foot, as in a mountain village. Towns stop at URBAN_MAX: higher
// up, buildings and stairways give way to mountainside too. Water can't stand on a slope, so canals and ponds go.
// Road cells made here have `endsRoad`: a road that meets one has somewhere to go (roads.js trimRoadStubs).
// Streets off the mountains: unchanged.
export const MOUNTAINSIDE = 'mountainside';
export const STAIRS = { c: '#9a968c', label: 'stairs' };
const TRAIL = { c: '#8a7350', label: 'trail' }; // as streetLook.js TRAIL
const MOUNTAIN_ROAD = { c: '#5a5a60', label: 'mountain road' };
export function mountainStreet(g, seed, look, natural = false) {
  const frame = streetFrame(seed);
  if (!hasMountain(frame)) return g;
  const rows = g.length / W;
  const lift = streetLift(seed, rows);
  const road = { n: NAMES.road, ...(natural ? TRAIL : MOUNTAIN_ROAD), endsRoad: true };
  const wild = (i) => ({
    n: NAMES.grass,
    c: look.park[i % look.park.length],
    label: MOUNTAINSIDE,
    noFeature: true,
  });
  return g.map((cell, i) => {
    const [gx, gy] = [frame.gx0 + (i % W), frame.gy0 + Math.floor(i / W)];
    if (climbAt(frame.base, gx, gy) || onFootRoad(frame.base, gx, gy)) return road;
    if (cell.n === NAMES.road) {
      if (natural && !lift?.[i]) return cell; // a trail runs on over the level, to the foot road
      if (natural || lift?.[i] > URBAN_MAX) return wild(i);
      return { n: NAMES.grass, ...STAIRS, noPlant: true, noFeature: true };
    }
    if (!lift?.[i]) return cell;
    if (cell.n === NAMES.water || (cell.n === NAMES.bld && lift[i] > URBAN_MAX)) return wild(i);
    return cell;
  });
}
