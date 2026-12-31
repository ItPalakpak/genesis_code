// Roads and trails at mountains. No road climbs straight up: a level foot road runs round every range just inside its
// border, where the roads and trails that meet the mountain join it and go round, and a climb winds from there to
// each main summit, never steeper than ROAD_GRADE, cut into the slope or banked up on it by at most BAND blocks.
// All of it is worked out once per planet, in planet-wide street tiles, so every street agrees at its edges.
import { W, H, NAMES, streetFrame, cellRow, groundTop, isWindow, landCell, SPAN } from './world.js';
import {
  groundLift,
  insideMountain,
  planetGround,
  shapeAt,
  deepAt,
  coldAt,
  snowLine,
  ICE,
  ICE_ABOVE,
  TREES_BELOW,
  FOOT,
} from './mountains.js';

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

// The tops of a range that get a climb: its highest points within a climb's reach of the foot road, well apart, a
// plateau's level top (where a town or farms can stand) before any other ground of its height. Bumps lower than
// LOWEST get none: a road up there would be no climb at all.
const LOWEST = 6;
const TOP_BONUS = 25; // blocks a level top counts for more than other ground
export function summitsOf(base, range) {
  const points = [];
  const perClimb = isWindow(base) ? WIDE_PER_CLIMB : TILES_PER_CLIMB;
  const cells = isWindow(base) ? range.filter((cell) => isNearFoot(base, cell)) : range;
  for (const { px, py } of cells)
    for (let y = 1; y < H; y += 3)
      for (let x = 1; x < W; x += 3) {
        const [gx, gy] = [px * W + x, groundTop(base) + py * H + y];
        if (deepAt(base, gx + 0.5, gy + 0.5) > REACH - 4) continue; // too far in for a climb from the foot
        const { h, plateau } = shapeAt(base, gx + 0.5, gy + 0.5);
        if (h >= LOWEST) points.push({ gx, gy, h, worth: h + (plateau >= 1 ? TOP_BONUS : 0) });
      }
  points.sort((a, b) => b.worth - a.worth || b.h - a.h);
  const far = (a, b) => {
    const dx = Math.abs(a.gx - b.gx);
    return Math.hypot(Math.min(dx, W * W - dx), a.gy - b.gy) >= APART;
  };
  const out = [];
  for (const p of points) {
    if (out.length >= Math.ceil(range.length / perClimb)) break;
    if (out.every((q) => far(p, q))) out.push({ gx: p.gx, gy: p.gy, h: p.h });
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
      else ground[y * size + x] = NaN; // on the mountain: its height is read when the search first comes near
    }
  const groundAt = (i) => {
    let v = ground[i];
    if (Number.isNaN(v))
      ground[i] = v = groundLift(base, x0 + (i % size) + 0.5, y0 + Math.floor(i / size) + 0.5);
    return v;
  };
  const lowest = (i) => Math.ceil((groundAt(i) - BAND) / STEP); // the lowest height step allowed on tile i
  const count = size * size * 4 * LEVELS;
  const best = new Int32Array(count).fill(2 ** 30);
  const prev = new Int32Array(count).fill(-1);
  const popped = new Uint8Array(count);
  const buckets = [];
  // A*: a lower bound on what is left to the summit, by the tiles to go and the height steps still to climb (each
  // takes a straight tile), so the search heads uphill to it instead of spreading over the whole mountain
  const goal = REACH * size + REACH;
  const [goalLow, goalHigh] = [lowest(goal), Math.floor((groundAt(goal) + BAND) / STEP)];
  const toGo =
    groundAt(goal) < 0
      ? () => 0
      : (i, level) =>
          COST.tile *
          Math.max(
            Math.abs((i % size) - REACH) + Math.abs(Math.floor(i / size) - REACH),
            goalLow - level,
            level - goalHigh,
          );
  const reach = (i, d, level, cost, from) => {
    const k = level - lowest(i);
    if (level < 0 || k < 0 || level * STEP > groundAt(i) + BAND) return;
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
    (buckets[cost + toGo(i, level)] ??= []).push(s);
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
  let top = -1,
    topHeight = LEAST * summit.h;
  for (let bound = 0; bound < buckets.length; bound++)
    for (const s of buckets[bound] ?? []) {
      const i = Math.floor(s / LEVELS / 4),
        d = Math.floor(s / LEVELS) % 4,
        level = lowest(i) + (s % LEVELS);
      const cost = best[s];
      if (cost + toGo(i, level) !== bound) continue; // a better way here was found since
      if (popped[s]) continue;
      popped[s] = 1;
      if (groundAt(i) > topHeight) [top, topHeight] = [s, groundAt(i)];
      if (i === goal) {
        top = s;
        bound = buckets.length;
        break;
      }
      const [x, y] = [i % size, Math.floor(i / size)];
      const off = (h) => Math.round(COST.dig * Math.abs(h - groundAt(i)));
      for (let turn = -1; turn <= 1; turn++) {
        const out = (d + turn + 4) % 4;
        const j = beside(x, y, out);
        if (j < 0) continue;
        if (turn) reach(j, out, level, cost + COST.tile + COST.turn + off(level * STEP), s);
        else
          for (let rise = -1; rise <= 1; rise++) {
            const middle = (level + rise / 2) * STEP;
            if (Math.abs(middle - groundAt(i)) > BAND) continue;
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
export function surface({ from, to, into, out }, u, v) {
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
  height.tile = tileOf; // the climb's tile there, or undefined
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
// stairway on the same line in a town, for people on foot, as in a mountain village. Towns stop at URBAN_MAX on the
// slopes; higher up, buildings and stairways give way to mountainside, but on level high ground (a plateau's top, a
// broad summit) below the snow a town or a village stands on, its streets paved lanes. Water can't stand on a
// slope, so canals and ponds go. The open land wears what grows or lies at its height: snowfields over the snow line
// (lower towards the poles), an ice cap higher still, bare scree on steep ground above the tree line, a volcano's
// ash slopes and its crater (lava on volcanic worlds). Road cells made here have `endsRoad`: a road that meets one
// has somewhere to go (roads.js trimRoadStubs). Streets off the mountains: unchanged.
export const MOUNTAINSIDE = 'mountainside';
export const STAIRS = { c: '#9a968c', label: 'stairs' };
export const LANE = { c: '#8e8b84', label: 'lane' }; // a level hilltop town's paved street, for people on foot
const TRAIL = { c: '#8a7350', label: 'trail' }; // as streetLook.js TRAIL
const MOUNTAIN_ROAD = { c: '#5a5a60', label: 'mountain road' };
const LEVEL_ROUND = 2; // tiles each way that must stand at one height for a town to count it level high ground
export function mountainStreet(g, seed, look, natural = false) {
  const frame = streetFrame(seed);
  if (!hasMountain(frame)) return g;
  const rows = g.length / W;
  const lift = streetLift(seed, rows);
  // The climbs and a town's foot road are drawn along smooth curves over the ground (mountainRoads.js `ribbon`): their tiles are the
  // mountainside's own ground (`lawn`) under them. A natural planet's foot trail is trodden ground, as its other trails are.
  const lawnOf = (i) => look.park[i % look.park.length];
  const climb = (i) => ({
    n: NAMES.road,
    ...(natural ? TRAIL : MOUNTAIN_ROAD),
    endsRoad: true,
    ribbon: true,
    lawn: lawnOf(i),
  });
  const foot = (i) =>
    natural
      ? { n: NAMES.road, ...TRAIL }
      : { n: NAMES.road, ...MOUNTAIN_ROAD, endsRoad: true, ribbon: true, lawn: lawnOf(i) };
  const wild = (i) => ({
    n: NAMES.grass,
    c: look.park[i % look.park.length],
    label: MOUNTAINSIDE,
    noFeature: true,
  });
  const snow = look.biome === 'desert' ? Infinity : snowLine(coldAt(frame.base, frame.gy0 + rows / 2));
  // whether tile i and every tile within LEVEL_ROUND of it stand at one height
  const isLevel = (i) => {
    const [x, y] = [i % W, Math.floor(i / W)];
    for (let dy = -LEVEL_ROUND; dy <= LEVEL_ROUND; dy++)
      for (let dx = -LEVEL_ROUND; dx <= LEVEL_ROUND; dx++) {
        const [u, v] = [x + dx, y + dy];
        if (u >= 0 && v >= 0 && u < W && v < rows && lift[v * W + u] !== lift[i]) return false;
      }
    return true;
  };
  const highland = (i) => lift[i] < snow && isLevel(i); // a town may stand here, however high
  const tooHigh = (i) => lift?.[i] > URBAN_MAX && !highland(i);
  const cover = (i, gx, gy, cell) => {
    const h = lift[i];
    const land = shapeAt(frame.base, gx + 0.5, gy + 0.5);
    if (land.crater > 0.15)
      return look.biome === 'volcanic'
        ? { n: NAMES.grass, c: '#a8401c', label: 'lava crust', noPlant: true, noFeature: true }
        : { n: NAMES.grass, c: '#3e3934', label: 'crater', noPlant: true, noFeature: true };
    if (h > snow + ICE_ABOVE)
      return { n: NAMES.grass, c: ICE, label: 'ice cap', noPlant: true, noFeature: true };
    if (h > snow)
      return { n: NAMES.grass, c: look.peakColour, label: 'snowfield', noPlant: true, noFeature: true };
    if (land.form === 'volcano' && h > 8)
      return { n: NAMES.grass, c: '#56504a', label: 'volcanic ash', noTree: true, noFeature: true };
    if (h > snow - TREES_BELOW && !isLevel(i))
      return { n: NAMES.grass, c: look.rock, label: 'scree', noPlant: true, noFeature: true };
    return cell;
  };
  return g.map((cell, i) => {
    const [gx, gy] = [frame.gx0 + (i % W), frame.gy0 + Math.floor(i / W)];
    if (climbAt(frame.base, gx, gy)) return climb(i);
    if (onFootRoad(frame.base, gx, gy)) return foot(i);
    if (cell.n === NAMES.road) {
      // a trail runs on over the level land, to the foot road; past it, on the mountain, only the climbs go on
      if (natural && !lift?.[i] && insideMountain(frame.base, gx, gy) < 0) return cell;
      if (natural || tooHigh(i)) return cover(i, gx, gy, wild(i));
      if (lift?.[i] && isLevel(i)) return { n: NAMES.grass, ...LANE, noPlant: true, noFeature: true };
      return { n: NAMES.grass, ...STAIRS, noPlant: true, noFeature: true };
    }
    if (!lift?.[i]) return cell;
    if (cell.n === NAMES.water || (cell.n === NAMES.bld && tooHigh(i))) return cover(i, gx, gy, wild(i));
    if (cell.n === NAMES.grass && (!cell.label || cell.label === MOUNTAINSIDE)) return cover(i, gx, gy, cell);
    return cell;
  });
}
