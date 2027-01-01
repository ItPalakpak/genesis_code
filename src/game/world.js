// Pure world generation: seeded hashing, noise, maps, names and view contents. No DOM, no shared state.
import { factionsFor, joinFactions } from './factions.js';
import { planetTypeOfSeed, floodedKind } from './planetKinds.js';
import { PART, planSquare, SQUARE } from './roadPlan.js';
import { STUB, eachTileBy, winder } from './countryRoads.js';
import {
  TIERS,
  BASE_TIERS,
  LAYER_NAMES,
  HOME_NAME,
  TOP_LAYER,
  OUTER_TOP,
  STACK,
  LAYER_RANK,
} from './lore.js';
import { settingOf } from './settings.js';
import { genBeyond, beyondName } from './beyondMap.js';
import { addOddities } from './oddities.js';
// Tiers, layer names and base tiers come from the novel G_Code follows (lore.js, lore/infiniteMana.js). Tier index t
// is what the game compares; each tier's id is what saves keep.
export { TIERS } from './lore.js';
export const tierLabel = (t) => TIERS[t].name + ' level';
// A view's seed key is its zoom path: 'root' at the top, then 'x,y/x,y/...'.
// A step's part of a key: its tile, and which of the tile's many realms it is (subRealms.js) when not the first.
export const MANY_MARK = '§';
export const stepKey = (p) => p.x + ',' + p.y + (p.k ? MANY_MARK + p.k : '');
export const keyP = (a) => a.map(stepKey).join('/') || 'root';
// roll in [0,1): a gap of 2+ tiers always wins, equal tiers are a coin flip; 3+ is a one-sided "big" fight.
export const duel = (ta, tb, roll) => {
  const d = ta - tb;
  return { aWins: d + (roll * 3 - 1.5) > 0, big: Math.abs(d) >= 3 };
};
export const LAYERS = LAYER_NAMES;
export const BASE = BASE_TIERS,
  W = 40,
  H = 26,
  T = 16;
export const hs = (s) => {
  let h = 2166136261;
  s = String(s);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
export const rng = (a) => () => {
  a |= 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
// murmur3's finaliser. FNV-1a alone barely moves the top bits when only the last character changes,
// so lattice points one row apart got almost the same value and maps came out as vertical stripes.
const mix = (h) => {
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};
// `wrap` (optional) makes the noise repeat every `wrap` units along x; it must be a multiple of f.
export function noise(s, x, y, f, wrap = 0) {
  const cells = wrap / f;
  const g = (i, j) => mix(hs(s + ':' + (cells ? ((i % cells) + cells) % cells : i) + ',' + j)) / 4294967296,
    X = x / f,
    Y = y / f,
    i = Math.floor(X),
    j = Math.floor(Y),
    u = X - i,
    v = Y - j,
    q = (t) => t * t * (3 - 2 * t);
  const a = g(i, j),
    b = g(i + 1, j),
    c = g(i, j + 1),
    d = g(i + 1, j + 1);
  return a + (b - a) * q(u) + (c - a) * q(v) + (a - b - c + d) * q(u) * q(v);
}
export const P = {
  road: ['#4a4a52', '#53535b'],
  bld: ['#8a5a44', '#7a4e3c', '#9a6a52', '#6b6f86'],
  grass: ['#4f8a3c', '#5a9644'],
  water: ['#2f5f9e', '#3668a8'],
  ocean: ['#1f4f8f', '#265a9c'],
  sand: ['#d9c27a'],
  forest: ['#2d6a34', '#357a3c'],
  hills: ['#7f8a4a', '#8a9552'],
  mtn: ['#8d8d95', '#a5a5ad'],
  ice: ['#e6f0f5', '#d5e4ee'],
  space: ['#05060f', '#080a16'],
  sun: ['#ffd24a', '#ffb02e'],
  orbit: ['#161a30'],
  planet: ['#4db6ac', '#e57373', '#9575cd', '#ffb74d', '#64b5f6'],
  belt: ['#777', '#5e5e5e'],
  star: ['#ffffff', '#ffe9a8', '#a8c8ff', '#ffb3a8'],
  dust: ['#0d0b22', '#120f2c'],
  fil: ['#b69cff', '#8fb4ff'],
  void: ['#03030a', '#05050e'],
  clus: ['#fff2c4'],
  universe: ['#5b4f9e', '#4f7a9e'], // only for player-added universes; generated ones use hsl() in gen()
};
export const NAMES = {
  road: 'road',
  bld: 'building',
  grass: 'park',
  water: 'canal',
  ocean: 'ocean',
  sand: 'coast',
  forest: 'forest',
  hills: 'hills',
  mtn: 'mountains',
  ice: 'ice cap',
  space: 'deep space',
  sun: 'sun',
  orbit: 'orbit lane',
  planet: 'planet',
  belt: 'asteroid belt',
  star: 'star',
  dust: 'nebula',
  fil: 'filament',
  void: 'cosmic void',
  clus: 'galaxy cluster',
  universe: 'universe',
};

// What fills a liquid tile (canal, sea, planet ocean): 'water' carries boats and swimmers; 'lava' and 'acid' nobody
// enters on foot or by boat (flyers cross); 'ice' is a frozen sea people walk on. A tile's `liquid` says which; untagged = water.
export const liquidOf = (cell) =>
  cell?.n === NAMES.water || cell?.n === NAMES.ocean ? (cell.liquid ?? 'water') : null;
export const UNSAFE_LIQUIDS = new Set(['lava', 'acid']);
// Galaxy rows are 1.5 units apart: the 2D map squashes the disc to fit 26 rows.
export const GALAXY_ROW = 1.5;

// How crowded with stars a galaxy is at (dx, dz) from its centre: two spiral arms fading outward, a bright core.
// The Galaxy map and the 3D star cloud both use it.
export function spiralDensity(dx, dz) {
  const r = Math.hypot(dx, dz);
  const th = Math.atan2(dz, dx);
  return Math.exp(-r / 11) * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(2 * th - r * 0.45))) + (r < 3 ? 0.5 : 0);
}

// The 14 points a Multiverse map grows its universes from (one Voronoi cell each), with each one's hue.
export function multiverseSeeds(seed) {
  const r = rng(hs(seed));
  return Array.from({ length: 14 }, () => ({ x: r() * W, y: r() * H, hue: r() * 360 }));
}

// Streets are windows onto one planet-wide street layout, so neighbouring streets join without seams. A street's
// seed key ends in its planet tile ('…/x,y'): `base` is the planet's key, (gx0, gy0) the street's corner in
// planet-wide street tiles, and `wrap` the planet's width in them (the globe wraps east-west). A key without a plain
// tile at the end (a realm erased and added again, '@gen') keeps a layout of its own.
export function streetFrame(seed) {
  const m = /^(.*)\/(\d+),(\d+)$/.exec(seed);
  if (!m) return { base: seed, gx0: 0, gy0: 0, wrap: 0 };
  return { base: m[1], gx0: Number(m[2]) * W, gy0: Number(m[3]) * H, wrap: W * W };
}
// Roads run in a grid whose blocks are picked at random from 16, 32 or 64 tiles from one road to the next (about
// 48, 96 or 192 m: a tile is 3 m), the same on every planet. Each axis repeats every ROAD_PERIOD roads, which span
// ROAD_SPAN tiles (the planet's width in street tiles, 40 × 40, so roads meet where the globe wraps): 16 blocks of
// 48 m, 22 of 96 m and 10 of 192 m, shuffled. ROAD_PERIOD divides by 16, so main roads (every eighth) and the
// elevated highways and railways (every sixteenth) line up all the way round. Every eighth road is a main road,
// four 3 m lanes wide (two each way); the side streets between them inside that 8-block square have two. A main
// road takes one tile more on each side of where a side street would be. Road k is main when k is a multiple of 8.
// ROAD_EVERY_X / ROAD_EVERY_Y name the axis (columns across, rows down) for the functions below.
export const ROAD_EVERY_X = 'x';
export const ROAD_EVERY_Y = 'y';
export const BLOCK_TILES = [16, 32, 64];
export const ROAD_PERIOD = 48;
export const ROAD_SPAN = W * W;
const BLOCK_MIX = [
  [16, 16],
  [32, 22],
  [64, 10],
];
// Where road 0 starts: x near the planet's west edge; y near the equator, so the east-west highway (road 0, and
// every sixteenth road from it) runs across the middle of the map rather than over an ice cap.
export const ROAD_AT = 4;
const ORIGIN = { x: ROAD_AT, y: ROAD_AT + 336 };
export const MAIN_WIDTH = 4;
export const SIDE_WIDTH = 2;
export const MAIN_EVERY = 8;
// Which main roads have an elevated highway over them (highways.js): every how many roads north-south and east-west.
export const HIGHWAY_EVERY = { ns: 16, ew: 8 };
// The widest road: twelve lanes and the island down its middle (medianOf).
export const MAX_WIDTH = 14;
// Tiles of a road `width` tiles wide that are a planted island between the two ways, 6 m: from six lanes with one up. People
// crossing wait there for the next green.
export const medianOf = (width) => (width >= 8 ? 2 : 0);
const modOf = (v, n) => ((v % n) + n) % n;
function roadTable(axis) {
  const pitches = BLOCK_MIX.flatMap(([size, count]) => Array(count).fill(size));
  const r = rng(hs('roads:' + axis));
  for (let i = pitches.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [pitches[i], pitches[j]] = [pitches[j], pitches[i]];
  }
  const pos = [0];
  for (const p of pitches) pos.push(pos.at(-1) + p); // pos[ROAD_PERIOD] = ROAD_SPAN
  const floor = new Int16Array(ROAD_SPAN); // the last road at or before each offset
  for (let v = 0, i = 0; v < ROAD_SPAN; v++) {
    while (pos[i + 1] <= v) i++;
    floor[v] = i;
  }
  return { pos, floor, origin: ORIGIN[axis] };
}
const ROAD_TABLES = { x: roadTable('x'), y: roadTable('y') };
const tableOf = (axis) => {
  const t = ROAD_TABLES[axis];
  if (!t) throw new Error(`unknown road axis ${axis}`);
  return t;
};
export const roadWidth = (index) => (modOf(index, MAIN_EVERY) === 0 ? MAIN_WIDTH : SIDE_WIDTH);
// Where a side street of road `index` would start (a main road starts one tile before), planet-wide.
export function roadPos(index, axis) {
  const t = tableOf(axis);
  const q = Math.floor(index / ROAD_PERIOD);
  return t.origin + t.pos[index - q * ROAD_PERIOD] + q * ROAD_SPAN;
}
// The last road whose side-street position is at or before planet-wide coordinate v.
export function roadFloor(v, axis) {
  const t = tableOf(axis);
  const off = Math.floor(v) - t.origin;
  const q = Math.floor(off / ROAD_SPAN);
  return t.floor[off - q * ROAD_SPAN] + q * ROAD_PERIOD;
}
// The first planet-wide column (or row) of road `index`, and the road nearest to a road start (or any coordinate).
export const roadStart = (index, axis) => roadPos(index, axis) - (roadWidth(index) - SIDE_WIDTH) / 2;
export function roadIndexOf(v, axis) {
  const i = roadFloor(v, axis);
  return v - roadPos(i, axis) <= roadPos(i + 1, axis) - v ? i : i + 1;
}
// The road planet-wide column gx (or row gy) is part of: { index, start, width, lane } (lane 0 = west/north, counting the tiles of
// the island in the middle, `isMedian`, too), or null.
// With `u` (the planet-wide row for a column, the column for a row) and the planet `base`, city roads are as wide as
// they are there (roadWidthAt); without, every road has its plain width (what a road's centre line, its index and
// the highways and railways over it go by).
export function roadAt(v, axis, u = null, base = null) {
  if (u === null || !base) {
    const index = roadFloor(v + 1, axis); // a main road starts one tile before its side-street position
    const start = roadStart(index, axis);
    const width = roadWidth(index);
    const lane = v - start;
    return lane >= 0 && lane < width ? { index, start, width, lane } : null;
  }
  const near = roadFloor(v + (MAX_WIDTH - SIDE_WIDTH) / 2, axis); // a wide road starts that many tiles before its place
  for (const index of [near, near - 1]) {
    const width = roadWidthAt(index, axis, u, base);
    const start = roadPos(index, axis) - (width - SIDE_WIDTH) / 2;
    const lane = v - start;
    if (lane < 0 || lane >= width) continue;
    const road = { index, start, width, lane };
    if (isMedian(lane, width)) road.isMedian = true;
    return road;
  }
  return null;
}
// Port highways (2026-12-30, portRoutes.js): the road from each airport's and sea port's gate to the nearest highway is 10 or
// 12 tiles wide, and open and straight all the way. Airports and ports are planned from the roads (airports.js entranceOf), and
// the roads then widen for them, so they plan on the roads as they would be without (withPlainRoads), and what is worked out
// either way is kept apart (modeOf). ports.js hands world.js the routes (usePortRoutes): world.js never asks airports or ports.
let routesFor = null; // (base) → [{ axis, index, from, to, width, dest }]
let plainDepth = 0;
export function usePortRoutes(fn) {
  routesFor = fn;
  routeIndex.clear();
  lastRoutes = { base: null, known: null };
}
export function withPlainRoads(fn) {
  plainDepth++;
  try {
    return fn();
  } finally {
    plainDepth--;
  }
}
const modeOf = (base) => (plainDepth ? '\u0000' + base : base);
const routeIndex = new Map(); // a window → axis,index → its port roads
let lastRoutes = { base: null, known: null };
const routeKey = (axis, index) =>
  (axis === ROAD_EVERY_X ? modOf(index, ROAD_PERIOD) : index) * 2 + (axis === ROAD_EVERY_X ? 0 : 1);
function routesOf(base) {
  if (base === lastRoutes.base) return lastRoutes.known;
  if (!routeIndex.has(base)) {
    routeIndex.set(base, new Map()); // none while they are planned
    const known = new Map();
    for (const route of withPlainRoads(() => routesFor(base))) {
      const id = routeKey(route.axis, route.index);
      if (!known.has(id)) known.set(id, []);
      known.get(id).push(route);
    }
    routeIndex.set(base, known);
  }
  lastRoutes = { base, known: routeIndex.get(base) };
  return lastRoutes.known;
}
// The port road on road `index` (axis) between crossing roads m and m + 1, or null.
export function portRoadAt(base, axis, index, m) {
  if (plainDepth || !routesFor || !base || !isWindow(base)) return null;
  const routes = routesOf(base).get(routeKey(axis, index));
  if (!routes) return null;
  const span = axis === ROAD_EVERY_X ? null : ROAD_PERIOD; // east-west roads' stretches count columns, which wrap
  for (const route of routes) {
    const off = span ? modOf(m - route.from, span) : m - route.from;
    if (off >= 0 && off <= route.to - route.from) return route;
  }
  return null;
}
// Every port road of a window (none on a small planet).
export const portRoadsOf = (base) =>
  plainDepth || !routesFor || !base || !isWindow(base) ? [] : [...routesOf(base).values()].flat();
// Whether road `index` (axis) is a port road that leads to the highway over road `dest` (the other axis).
export function isPortRoadTo(base, axis, index, dest) {
  if (plainDepth || !routesFor || !base || !isWindow(base)) return false;
  const same = (a, b) => (axis === ROAD_EVERY_Y ? modOf(a - b, ROAD_PERIOD) === 0 : a === b); // its stretches count columns
  return (routesOf(base).get(routeKey(axis, index)) ?? []).some((route) => same(route.dest, dest));
}
// Whether road `index` may be wider than a side street anywhere: a main road or a port road.
export const mayBeWide = (base, axis, index) =>
  modOf(index, MAIN_EVERY) === 0 ||
  Boolean(routesFor && base && isWindow(base) && !plainDepth && routesOf(base).get(routeKey(axis, index)));
export const isMedian = (lane, width) => Math.abs(lane + 0.5 - width / 2) < medianOf(width) / 2;
// Which lane of a road planet-wide column gx (or row gy) is: 0 … width − 1, else -1 (u and base as for roadAt).
export const roadLane = (v, every, u = null, base = null) => roadAt(v, every, u, base)?.lane ?? -1;

// City roads (2026-11-01): in a city a side street has four lanes, one more each side, so its centre line stays where it was. A
// city is one of the planet's city areas at the planetary level (planetCityClusters with civ 1), so the layout depends on the
// planet alone and every street agrees on it; more advanced civilizations build more cities on top, with plain roads. A road is a
// city road along a stretch between two crossing roads when the stretch's middle is in a city street, so its width only ever
// changes inside a junction box, which takes the wider width. Main roads: mainWidth below; on a small planet of the old kind six lanes in a city.
export const CITY_EXTRA = 2;
const otherAxis = (axis) => (axis === ROAD_EVERY_X ? ROAD_EVERY_Y : ROAD_EVERY_X);
const centreOf = (index, axis) => roadPos(index, axis) + SIDE_WIDTH / 2; // the same at any width
const citySets = new Map();
function citySet(base, civ) {
  const key = `${civ}:${base}`;
  if (!citySets.has(key)) {
    // on the map as the planet shows it, its lowlands flooded on an ocean world: no city lies under the sea
    const type = planetTypeOfSeed(base);
    const g = gen(1, base).map((cell) => ({ n: floodedKind(type, cell.n) }));
    const tiles = planetCityClusters(g, base, civ).flatMap((c) => c.tiles.map((t) => t.y * W + t.x));
    citySets.set(key, new Set(tiles));
  }
  return citySets.get(key);
}
// Whether planet-wide street tile (gx, gy) of planet `base` is in a city street: one of the cities the roads go by, or,
// with `civ`, of all that such a civilization builds.
export function cityStreetAt(base, gx, gy, civ = 1) {
  const py = cellRow(base, gy);
  if (!base || py < 0 || py >= rowCount(base)) return false;
  return citySet(base, civ).has(py * W + modOf(Math.floor(gx / W), W));
}
// Whether road `index` (axis) is a city road on its stretch between crossing roads m and m + 1 (the other axis).
// Kept per planet: every road tile asks, about the same few stretches.
const stretches = new Map();
const ROAD_IDS = 65536; // more than a planet has roads
function cityStretch(base, axis, index, m) {
  let known = stretches.get(base);
  if (!known) stretches.set(base, (known = { [ROAD_EVERY_X]: new Map(), [ROAD_EVERY_Y]: new Map() }));
  const id = index * ROAD_IDS + m; // a number: text keys took longer than the answer
  let isCity = known[axis].get(id);
  if (isCity === undefined) known[axis].set(id, (isCity = isCityStretch(base, axis, index, m)));
  return isCity;
}
function isCityStretch(base, axis, index, m) {
  const other = otherAxis(axis);
  const along = (centreOf(m, other) + centreOf(m + 1, other)) / 2;
  const across = centreOf(index, axis);
  return axis === ROAD_EVERY_X ? cityStreetAt(base, across, along) : cityStreetAt(base, along, across);
}
// How many tiles wide road `index` (axis) is between crossing roads m and m + 1, gaps aside; and in its junction box with road c.
const stretchWidth = (base, axis, index, m) =>
  portRoadAt(base, axis, index, m)?.width ??
  (modOf(index, MAIN_EVERY) === 0 && isWindow(base)
    ? mainWidth(base, axis, index, m)
    : roadWidth(index) +
      (cityStretch(base, axis, index, m) || partOf(base, axis, index, m) & PART.wide ? CITY_EXTRA : 0));
const boxWidth = (base, axis, index, c) =>
  Math.max(stretchWidth(base, axis, index, c - 1), stretchWidth(base, axis, index, c));

// Main roads grow with the city round them (2026-12-29, ROAD-LANES.md): the least width in tiles, by how many land cells deep in a
// city they are (cityDepth). 4 in the country, 6 in towns and suburbs, then 8, 10 and 12 lanes with an island between the two ways.
const BY_DEPTH = [
  [5, MAX_WIDTH],
  [4, 12],
  [2, 10],
];
const TOWN_WIDTH = 6;
const STEP = 2; // tiles a road may gain or lose at a junction: one lane each way, or an island for one
const STACK_ROOM = 40; // tiles from the crossing of two highways within which its ramps come down on roads of plain width
const cityDepth = (base, gx, gy) => {
  const most = BY_DEPTH[0][0];
  for (let d = 0; d < most; d++)
    for (let j = -d; j <= d; j++)
      for (let i = -d; i <= d; i++)
        if (Math.max(Math.abs(i), Math.abs(j)) === d && !cityStreetAt(base, gx + i * W, gy + j * H)) return d;
  return most;
};
function wantedWidth(base, axis, index, m) {
  const other = otherAxis(axis);
  const along = (centreOf(m, other) + centreOf(m + 1, other)) / 2;
  const across = centreOf(index, axis);
  const placeAt = (u) => (axis === ROAD_EVERY_X ? [across, u] : [u, across]);
  // out of the cities two highways may meet in a stack, whose ramps know the roads below at their plain width only
  const [own, crossing] = axis === ROAD_EVERY_X ? ['ns', 'ew'] : ['ew', 'ns'];
  if (modOf(index, HIGHWAY_EVERY[own]) === 0) {
    const every = HIGHWAY_EVERY[crossing];
    const near = Math.floor(m / every) * every;
    for (const c of [near, near + every]) {
      const at = centreOf(c, other);
      const isNear = at > centreOf(m, other) - STACK_ROOM && at < centreOf(m + 1, other) + STACK_ROOM;
      if (isNear && !cityStreetAt(base, ...placeAt(at))) return MAIN_WIDTH;
    }
  }
  return widthFor(base, ...placeAt(along));
}
function widthFor(base, gx, gy) {
  const depth = cityDepth(base, gx, gy);
  const found = BY_DEPTH.find(([least]) => depth >= least);
  if (found) return found[1];
  return depth || isInTown(base, Math.floor(gx), Math.floor(gy)) ? TOWN_WIDTH : MAIN_WIDTH;
}
// How many lanes each way a highway would like at planet-wide tile (gx, gy) of a window: as many as a main road (highwayLanes.js).
export function lanesWanted(base, gx, gy) {
  const width = widthFor(base, gx, gy);
  return (width - medianOf(width)) / 2;
}
// Whether main road `index` has a crossing road on both sides at c. Only there it may change its width: whoever is on a lane that
// ends has to turn off, to the left or the right.
const isFullCrossing = (base, axis, index, c) =>
  hasArm(base, otherAxis(axis), c, index, -1) && hasArm(base, otherAxis(axis), c, index, 1);
const mainWidths = new Map(); // a window → axis,index → { runs by their first crossing, the width of each }
function mainWidth(base, axis, index, m) {
  const mode = modeOf(base);
  let known = mainWidths.get(mode);
  if (!known) mainWidths.set(mode, (known = new Map()));
  const id = axis + index;
  if (!known.has(id)) known.set(id, { runs: new Map(), widths: new Map() });
  const road = known.get(id);
  if (road.widths.has(m)) return road.widths.get(m);
  // the run of stretches from one full crossing to the next that stretch m is in: { from, to, wanted }, the least any wants
  const runAt = (at) => {
    if (road.runs.has(at)) return road.runs.get(at);
    let [from, to] = [at, at + 1];
    while (!isFullCrossing(base, axis, index, from)) from--;
    while (!isFullCrossing(base, axis, index, to)) to++;
    let wanted = Infinity;
    for (let k = from; k < to; k++) wanted = Math.min(wanted, wantedWidth(base, axis, index, k));
    const run = { from, to, wanted };
    for (let k = from; k < to; k++) road.runs.set(k, run);
    return run;
  };
  const here = runAt(m);
  let width = here.wanted;
  // no wider than the runs up and down the road allow, one step a junction
  for (const step of [-1, 1])
    for (let run = here, more = STEP; MAIN_WIDTH + more < width; more += STEP) {
      run = runAt(step < 0 ? run.from - 1 : run.to);
      width = Math.min(width, run.wanted + more);
    }
  for (let k = here.from; k < here.to; k++) road.widths.set(k, width);
  return width;
}
// Roads leave gaps in the grid (2026-12-28): between the main roads, side roads are open on some stretches only
// (roadPlan.js), few of them in the country and most in towns; out of town winding roads take their place (countryRoads.js). A small planet
// of the old kind keeps its whole grid.
// Main roads carry the highways and monorails and stay open, as do the side roads under the suspended trains
// (subway.js ELEVATED_AT), whose pylons stand on them.
const HAS_TRAINS = { every: 16, at: 4 };
// Sea and mountains near planet-wide tile (gx, gy) of a window, `pad` tiles round it: a road out of town keeps off both. The coast wanders
// some way into the land.
const OFF_SEA = 18;
const OFF_ROCK = 8;
export function isDryLand(base, gx, gy) {
  if (isInland(base, gx, gy)) return true;
  const cellAt = (dx, dy) => landUnder(base, gx + dx, gy + dy);
  for (const dy of [-1, 0, 1])
    for (const dx of [-1, 0, 1])
      if (cellAt(dx * OFF_SEA, dy * OFF_SEA) === 'ocean' || cellAt(dx * OFF_ROCK, dy * OFF_ROCK) === 'mtn')
        return false;
  return true;
}
const inland = new Map(); // a window → planet-wide cell → whether it and the eight round it are dry land
function isInland(base, gx, gy) {
  if (!inland.has(base)) inland.set(base, new Map());
  const known = inland.get(base);
  const [col, row] = [Math.floor(gx / W), Math.floor(gy / H)];
  const id = row * ROAD_IDS + modOf(col, W);
  let isDry = known.get(id);
  if (isDry === undefined) {
    const isRough = (dx, dy) => ['ocean', 'mtn'].includes(landUnder(base, (col + dx) * W, (row + dy) * H));
    isDry = [-1, 0, 1].every((dy) => [-1, 0, 1].every((dx) => !isRough(dx, dy)));
    known.set(id, isDry);
  }
  return isDry;
}
// The kind of land ('sand', 'forest', 'ocean', 'mtn'…, NAMES' keys) of the planet's own cell under planet-wide tile (gx, gy) of a window,
// the sea in, also past the window's edge: the same from every window.
export const landKindAt = (base, gx, gy) => landUnder(base, gx, gy);
const landsUnder = new Map(); // a window → planet-wide cell → the kind of its land, the sea in
function landUnder(base, gx, gy) {
  if (!landsUnder.has(base)) landsUnder.set(base, new Map());
  const known = landsUnder.get(base);
  // the cell of the planet's own, also past the window's last row
  const { col } = landCell(base, modOf(Math.floor(gx / W), W));
  const row = Math.floor(gy / H);
  const id = row * ROAD_IDS + col;
  if (!known.has(id)) {
    const { plain: key, made: tiles } = windowOf(base);
    const isPastPole = row < 0 || row >= LAND_ROWS;
    const { kind, made } = isPastPole ? { kind: 'ocean' } : landKind(key, tiles, col, row);
    known.set(id, made ? kind : KEY_OF[floodedKind(planetTypeOfSeed(key), NAMES[kind])]);
  }
  return known.get(id);
}
const plans = new Map(); // a window (its seed) → its squares between main roads, as they are asked for
let lastPlans = { base: null, known: null };
function planOf(base, across, down) {
  const mode = modeOf(base);
  if (mode !== lastPlans.base) {
    if (!plans.has(mode)) plans.set(mode, new Map());
    lastPlans = { base: mode, known: plans.get(mode) };
  }
  const { known } = lastPlans;
  const square = modOf(across, ROAD_PERIOD / SQUARE); // as a window counts columns
  const id = down * (ROAD_PERIOD / SQUARE) + square;
  if (!known.has(id)) {
    const key = plainBase(base);
    const west = square * SQUARE;
    const { col } = landCell(base, Math.floor(roadPos(west, ROAD_EVERY_X) / W)); // the planet's own column
    const isTown = townMap(key);
    const middle = (index, axis) => (centreOf(index, axis) + centreOf(index + 1, axis)) / 2;
    // the cell of land at a place in the square, `col` being the one its first road is in
    const isTownAt = (x, y) => {
      const c = col + Math.floor(x / W) - Math.floor(roadPos(west, ROAD_EVERY_X) / W);
      return isTown(modOf(c, W * SPAN), Math.floor(y / H));
    };
    const first = down * SQUARE;
    const seed = `${key}:roads:${col},${down}`;
    const nodes = Array.from({ length: SQUARE + 1 }, (_, k) => k);
    const [x0, y0] = [centreOf(west, ROAD_EVERY_X), centreOf(first, ROAD_EVERY_Y)];
    const xs = nodes.map((k) => centreOf(west + k, ROAD_EVERY_X) - x0);
    const ys = nodes.map((k) => centreOf(first + k, ROAD_EVERY_Y) - y0);
    const isDry = (x, y) => isDryLand(base, x0 + x, y0 + y);
    const wet = new Map(); // curves are tried over the same tiles again and again
    const isWetTile = (x, y) => {
      const at = Math.floor(y) * ROAD_IDS + Math.floor(x);
      if (!wet.has(at)) wet.set(at, isWetAt(base, x0 + Math.floor(x), y0 + Math.floor(y)));
      return wet.get(at);
    };
    const isDryAlong = (axis, road, m) => {
      const [at, along] = axis === ROAD_EVERY_X ? [xs, ys] : [ys, xs];
      for (let u = along[m]; ; u = Math.min(u + OFF_ROCK, along[m + 1])) {
        if (!(axis === ROAD_EVERY_X ? isDry(at[road], u) : isDry(u, at[road]))) return false;
        if (u === along[m + 1]) return true;
      }
    };
    const isStack = (i, j) =>
      modOf(west + i, HIGHWAY_EVERY.ns) === 0 && modOf(first + j, HIGHWAY_EVERY.ew) === 0;
    const corners = [0, SQUARE].flatMap((i) => [0, SQUARE].map((j) => [i, j]));
    const wind = winder({
      seed,
      xs,
      ys,
      stacks: corners.filter(([i, j]) => isStack(i, j)).map(([i, j]) => [xs[i], ys[j]]),
      isLand: (x, y, half) =>
        isDry(x, y) &&
        [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => !isWetTile(x + dx * (half + 2), y + dy * (half + 2))),
    }); // prettier-ignore
    known.set(
      id,
      planSquare({
        seed,
        wind,
        isShut: (axis, road, m) => !isDryAlong(axis, road, m),
        // the main road there goes on, one way or the other
        isRim: (i, j) =>
          (i % SQUARE === 0 &&
            ((j > 0 && isDryAlong(ROAD_EVERY_X, i, j - 1)) ||
              (j < SQUARE && isDryAlong(ROAD_EVERY_X, i, j)))) ||
          (j % SQUARE === 0 &&
            ((i > 0 && isDryAlong(ROAD_EVERY_Y, j, i - 1)) ||
              (i < SQUARE && isDryAlong(ROAD_EVERY_Y, j, i)))),
        inTown: (axis, road, m) =>
          axis === ROAD_EVERY_X
            ? isTownAt(centreOf(west + road, axis), middle(first + m, ROAD_EVERY_Y))
            : isTownAt(middle(west + m, ROAD_EVERY_X), centreOf(first + road, axis)),
        isKept: (axis, road, m) =>
          (axis === ROAD_EVERY_Y && modOf(first + road, HAS_TRAINS.every) === HAS_TRAINS.at) ||
          (axis === ROAD_EVERY_X
            ? Boolean(portRoadAt(base, axis, west + road, first + m))
            : Boolean(portRoadAt(base, axis, first + road, west + m))),
      }),
    );
  }
  return known.get(id);
}
// What there is of road `index` (axis) between crossing roads m and m + 1 (the other axis): PART (roadPlan.js).
function partOf(base, axis, index, m) {
  const road = modOf(index, SQUARE);
  if (!road || !isWindow(base)) return PART.whole;
  const [i, j] = [Math.floor(index / SQUARE), Math.floor(m / SQUARE)];
  const plan = axis === ROAD_EVERY_X ? planOf(base, i, j) : planOf(base, j, i);
  return plan[axis][road * SQUARE + modOf(m, SQUARE)];
}
// Whether it is there all the way.
export const isRoadOpen = (base, axis, index, m) => partOf(base, axis, index, m) === PART.whole;
// Whether it leads away from crossing road c, onward (`way` 1) or back (-1): to the next crossing, or as the start of a winding road.
export const hasArm = (base, axis, index, c, way) =>
  (partOf(base, axis, index, way > 0 ? c : c - 1) & (PART.whole | (way > 0 ? PART.start : PART.end))) > 0;

// The winding roads in or near a rectangle of a window's tiles: [{ id, points [[gx, gy]], width }], `points` a tile apart along the middle.
export function windingRoads(base, gx0, gy0, cols, rows) {
  if (!isWindow(base)) return [];
  const squareOf = (v, axis) => Math.floor(roadFloor(v, axis) / SQUARE);
  const out = [];
  for (let j = squareOf(gy0, ROAD_EVERY_Y); j <= squareOf(gy0 + rows, ROAD_EVERY_Y); j++)
    for (let i = squareOf(gx0, ROAD_EVERY_X); i <= squareOf(gx0 + cols, ROAD_EVERY_X); i++) {
      const [x0, y0] = [centreOf(i * SQUARE, ROAD_EVERY_X), centreOf(j * SQUARE, ROAD_EVERY_Y)];
      planOf(base, i, j).curves.forEach(
        ({ points, width, ends }, k) =>
        out.push({ id: `${modOf(i, ROAD_PERIOD / SQUARE)},${j}:${k}`, square: [i, j], k, points: points.map(([x, y]) => [x0 + x, y0 + y]), width, ends }), // prettier-ignore
      );
    }
  return out;
}
// Tiles past a winding road's edge where a tile's middle may be for it to be road still: its outer lanes run over such tiles too.
const EDGE = 0.35;
// The winding road by planet-wide tile (gx, gy): { k, far, width }, which of its square's and how far its middle line is, or null past BY_ROAD tiles.
const BY_ROAD = 9; // as ALONG_ROAD
export function windingAt(base, gx, gy) {
  if (!isWindow(base)) return null;
  const [i, j] = [roadFloor(gx, ROAD_EVERY_X), roadFloor(gy, ROAD_EVERY_Y)].map((r) =>
    Math.floor(r / SQUARE),
  );
  const plan = planOf(base, i, j);
  if (!plan.curves.length) return null;
  if (!plan.tiles) {
    plan.tiles = new Map();
    plan.curves.forEach(({ points, width }, k) =>
      eachTileBy(points, BY_ROAD, (x, y, far) => {
        const id = y * ROAD_IDS + x;
        if (!(plan.tiles.get(id)?.far <= far)) plan.tiles.set(id, { k, far, width });
      }),
    );
  }
  const x = gx - centreOf(i * SQUARE, ROAD_EVERY_X);
  const y = gy - centreOf(j * SQUARE, ROAD_EVERY_Y);
  return plan.tiles.get(y * ROAD_IDS + x) ?? null;
}

// Which arms the crossing of north-south road i and east-west road j has: { n, s, w, e }.
export const armsAt = (base, i, j) => ({
  n: hasArm(base, ROAD_EVERY_X, i, j, -1),
  s: hasArm(base, ROAD_EVERY_X, i, j, 1),
  w: hasArm(base, ROAD_EVERY_Y, j, i, -1),
  e: hasArm(base, ROAD_EVERY_Y, j, i, 1),
});
// Whether one road only turns there (an L), into the other: nobody meets, so it has no lights and no crossings.
export function isBendAt(base, i, j) {
  const { n, s, w, e } = armsAt(base, i, j);
  return n !== s && w !== e;
}

// How wide road `index` (axis) is where it passes planet-wide coordinate u on the other axis, on planet `base`: 0 where it has
// a gap. In the junction box with a crossing road it is there if it is on either side of it. Where that road goes on both ways,
// each half of the box is as wide as the arm on its side, so that every arm runs straight into its corners; else all of it is as wide
// as the wider arm.
export function roadWidthAt(index, axis, u, base) {
  if (!base) return roadWidth(index);
  const known = widthsOf(base)[axis];
  const near = roadFloor(u + (MAX_WIDTH - SIDE_WIDTH) / 2, otherAxis(axis));
  for (let c = near; c >= near - 1; c--) {
    const id = index * ROAD_IDS + c;
    let box = known.boxes.get(id);
    if (!box) known.boxes.set(id, (box = boxAt(base, axis, index, c)));
    if (u >= box.start && u < box.end) return u < box.middle ? box.before : box.after;
  }
  const m = roadFloor(u, otherAxis(axis)); // past crossing m's box
  const id = index * ROAD_IDS + m;
  let stretch = known.stretches.get(id);
  if (!stretch) known.stretches.set(id, (stretch = stretchAt(base, axis, index, m)));
  return u < stretch.until || u >= stretch.from ? stretch.width : 0;
}
// How wide road `index` is between crossing roads m and m + 1, and where: before `until` and from `from` on.
function stretchAt(base, axis, index, m) {
  const part = partOf(base, axis, index, m);
  const other = otherAxis(axis);
  return {
    width: part ? stretchWidth(base, axis, index, m) : 0,
    until: part === PART.whole ? Infinity : part & PART.start ? centreOf(m, other) + STUB : -Infinity,
    from: part & PART.end ? centreOf(m + 1, other) - STUB : Infinity,
  };
}
// The junction box of road `index` with crossing road c along `index`: { start, middle, end } and how wide `index` is in either half.
function boxAt(base, axis, index, c) {
  const other = otherAxis(axis);
  // the crossing road's box rows, at its width beside this road
  const across = boxWidth(base, other, c, index);
  const start = roadPos(c, other) - (across - SIDE_WIDTH) / 2;
  const at = { start, middle: centreOf(c, other), end: start + across };
  const [isBefore, isAfter] = [-1, 1].map((way) => hasArm(base, axis, index, c, way));
  if (!isBefore && !isAfter) return { ...at, before: 0, after: 0 };
  if (!isFullCrossing(base, axis, index, c)) {
    const width = boxWidth(base, axis, index, c);
    return { ...at, before: width, after: width };
  }
  return {
    ...at,
    before: stretchWidth(base, axis, index, isBefore ? c - 1 : c),
    after: stretchWidth(base, axis, index, isAfter ? c : c - 1),
  };
}
// What roadWidthAt has worked out for a planet or window: every road tile asks, about the same few places.
const widths = new Map();
let lastWidths = { base: null, known: null };
function widthsOf(base) {
  const mode = modeOf(base);
  if (mode !== lastWidths.base) {
    if (!widths.has(mode)) {
      const empty = () => ({ boxes: new Map(), stretches: new Map() });
      widths.set(mode, { [ROAD_EVERY_X]: empty(), [ROAD_EVERY_Y]: empty() });
    }
    lastWidths = { base: mode, known: widths.get(mode) };
  }
  return lastWidths.known;
}
// The planet a street frame's city roads come from (streetFrame): null off a planet's street layout.
export const cityBase = (frame) => (frame.wrap ? frame.base : null);
// Where road `index` starts (column or row) where it passes u, on planet `base` (plain without them).
export const roadStartAt = (index, axis, u, base) =>
  roadPos(index, axis) - (roadWidthAt(index, axis, u, base) - SIDE_WIDTH) / 2;
const STREET_NOISE = 5; // also divides it, for the same reason

// Planet sizes: the globe is drawn this much bigger or smaller. Bigger planets carry more cities on their land.
// (Here rather than in planetTypes.js, which re-exports them: the road layout needs the cities.)
export const PLANET_SIZES = {
  small: { scale: 0.75, cities: 0 },
  medium: { scale: 1, cities: 2 },
  large: { scale: 1.35, cities: 5 },
  giant: { scale: 1.75, cities: 9 },
};
const SIZE_NAMES = Object.keys(PLANET_SIZES);
export const planetSize = (key) => SIZE_NAMES[hs(plainBase(key) + ':size') % SIZE_NAMES.length];
const CITY_GROUND = new Set([NAMES.sand, NAMES.forest, NAMES.hills]);
const CITY_SPREAD = 0.55; // chance each neighbour of a city tile is built up too
// How many cities a civilization builds, against the planet's size: a pre-planetary world has a few towns, a
// planetary one has the full count, and more advanced ones grow further. Even a small planet has some.
const CITY_FACTOR = [0.4, 1, 1.6, 2, 2.2, 2.4];

// Designated urban/city areas on a planet: each cluster has an id, a centre tile, and its member tiles.
export function planetCityClusters(g, key, civ = 1) {
  if (civ === null) return []; // a natural world builds nothing
  if (isWindow(key)) return windowCities(g, key, civ);
  const r = rng(hs(key + ':cities'));
  const land = [];
  g.forEach((cell, i) => CITY_GROUND.has(cell.n) && land.push(i));
  const clusters = [];
  const count = Math.max(civ, Math.round(PLANET_SIZES[planetSize(key)].cities * CITY_FACTOR[civ]));
  for (let c = 0; c < count && land.length; c++) {
    const centre = land[Math.floor(r() * land.length)];
    const clusterTiles = [centre];
    const cx = centre % W,
      cy = Math.floor(centre / W);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = (cx + dx + W) % W, // the globe wraps east-west
          y = cy + dy;
        if (y < 0 || y >= H || r() >= CITY_SPREAD) continue;
        if (CITY_GROUND.has(g[y * W + x].n)) clusterTiles.push(y * W + x);
      }
    clusters.push({
      id: c,
      centre: { x: cx, y: cy },
      tiles: clusterTiles.map((i) => ({ x: i % W, y: Math.floor(i / W) })),
    });
  }
  return clusters;
}

// What the planet's street layout has at planet-wide tile (gx, gy), before a street is dressed for its place: 'road',
// 'water', 'bld' or 'grass'; 'winding': road that no grid knows of (windingAt).
export function streetLayout({ base, wrap }, gx, gy) {
  const city = cityBase({ base, wrap });
  if (roadLane(gx, ROAD_EVERY_X, gy, city) >= 0 || roadLane(gy, ROAD_EVERY_Y, gx, city) >= 0) return 'road';
  const winding = city && windingAt(base, gx, gy);
  if (winding && winding.far <= winding.width / 2 + EDGE) return 'winding';
  const kind = wildLayout({ base, wrap }, gx, gy);
  return kind === 'bld' && isWindow(base) && !isBuildable(base, gx, gy, winding) ? 'grass' : kind;
}
// Whether a building may stand there: only along a road, so every building is reached by one (Rex, 2026-12-31: towns had
// buildings deep inside big blocks with no road to them). In a town a lot may reach a little deeper; the middle of a big
// block is left open, and urbanParks.js lays a park there.
const ALONG_ROAD = 9; // tiles from the road's middle: a house deep
export const TOWN_ALONG_ROAD = 12; // in a town: a deeper house and its yard
const VERGE = 1.6; // tiles beside a winding road where nothing is built
function isBuildable(base, gx, gy, winding) {
  if (winding) return winding.far > winding.width / 2 + VERGE;
  return isByRoad(base, gx, gy, isInTown(base, gx, gy) ? TOWN_ALONG_ROAD : ALONG_ROAD);
}
// Whether planet-wide tile (gx, gy) lies within `reach` tiles of the middle of a grid road that is there.
export function isByRoad(base, gx, gy, reach) {
  const isBeside = (v, axis, u) => {
    const near = roadFloor(v, axis);
    return [near, near + 1].some(
      (index) => Math.abs(centreOf(index, axis) - v - 0.5) <= reach && roadWidthAt(index, axis, u, base) > 0,
    );
  };
  return isBeside(gx, ROAD_EVERY_X, gy) || isBeside(gy, ROAD_EVERY_Y, gx);
}
// Water on dry land is rare: here and there a lake (slow noise, so it is broad and round), and a few small ponds. An old small planet
// keeps a pond in every hollow.
const LAKE_NOISE = 32; // divides the planet's width, as STREET_NOISE does; so do the next two
const SHORE_NOISE = [20, 8]; // bends a lake's shore, broadly and finely, by up to SHORE_BEND tiles: plain noise makes boxes
const SHORE_BEND = [16, 5];
const [LAKES, PONDS, OLD_PONDS] = [0.07, 0.04, 0.3]; // about 1.5% of the land, both together
function isWet(base, gx, gy, wrap, v) {
  if (!isWindow(base)) return v < OLD_PONDS;
  if (v < PONDS) return true;
  const key = plainBase(base) + ':lakes';
  if (noise(key, gx, gy, LAKE_NOISE, wrap) > LAKES * 3) return false; // nowhere near one
  const bend = (axis) =>
    SHORE_NOISE.reduce(
      (sum, step, k) => sum + (noise(key + axis + k, gx, gy, step, wrap) - 0.5) * 2 * SHORE_BEND[k],
      0,
    );
  return noise(key, gx + bend('x'), gy + bend('y'), LAKE_NOISE, wrap) < LAKES;
}
// The hollows that are no ponds are meadows: open ground among the woods, which would otherwise close in on whoever is there.
const isMeadow = ({ base, wrap }, gx, gy) =>
  isWindow(base) && noise(plainBase(base) + ':streets', gx, gy, STREET_NOISE, wrap) < OLD_PONDS;
const isWetAt = (base, gx, gy) =>
  isWet(base, gx, gy, W * W, noise(plainBase(base) + ':streets', gx, gy, STREET_NOISE, W * W));
// …and what it would have there without any road.
export function wildLayout({ base, wrap }, gx, gy) {
  const v = noise(plainBase(base) + ':streets', gx, gy, STREET_NOISE, wrap);
  return isWet(base, gx, gy, wrap, v) ? 'water' : v > 0.58 ? 'bld' : 'grass';
}

// A planet tile is one street of SPAN × SPAN land cells, each W × H tiles (440 × 286 tiles, 1,320 × 858 m), so a planet has
// SPAN times as many land cells each way as map tiles. Everything laid out planet-wide (roads, coasts, highways,
// mountains, airports) is worked out from land cells, for one street at a time: over a window of W columns and WINDOW_ROWS
// rows of cells with the street in the middle. Such a window's `base` is the planet's seed key + '~x,y', the street's tile, and
// '!x,y=kind' for each tile near it that the player made anew (windowBase).
// Rows and columns of tiles count planet-wide, columns modulo W * W (roads and noise repeat after that many), so streets
// next to each other agree at their edges. A base without the mark is a small planet of its own, one cell to a map tile.
export const SPAN = 11;
export const MIDDLE = (SPAN - 1) / 2; // the cell in the middle of a street, along either side
export const LAND_ROWS = H * SPAN;
const WINDOW_ROWS = SPAN + 24;
const windows = new Map();
// `made`: [{ x, y, kind }], the planet's tiles that the player gave another kind of land.
export const windowBase = (planet, { x, y }, made = []) =>
  `${planet}~${x},${y}${made.map((t) => `!${t.x},${t.y}=${t.kind}`).join('')}`;
const madeTiles = (marks) =>
  new Map([...marks.matchAll(/!(\d+),(\d+)=(\w+)/g)].map(([, x, y, kind]) => [y * W + Number(x), kind]));
let lastWindow = { base: null, found: null }; // asked for the same one thousands of times in a row
function windowOf(base) {
  if (base === lastWindow.base) return lastWindow.found;
  if (!windows.has(base)) {
    const m = /^(.*)~(\d+),(\d+)((?:!\d+,\d+=\w+)*)$/.exec(base ?? '');
    const [x, y] = m ? [Number(m[2]), Number(m[3])] : [0, 0];
    const top = Math.min(Math.max(y * SPAN - (WINDOW_ROWS - SPAN) / 2, 0), LAND_ROWS - WINDOW_ROWS);
    windows.set(
      base,
      m
        ? { plain: m[1], x, y, top, rows: WINDOW_ROWS, made: madeTiles(m[4]) }
        : { plain: base, top: 0, rows: H },
    );
  }
  lastWindow = { base, found: windows.get(base) };
  return lastWindow.found;
}
export const isWindow = (base) => windowOf(base).x !== undefined;
// The planet's own key, the same for all its windows: what seeds anything that streets must agree on.
export const plainBase = (base) => windowOf(base).plain;
// The window's first row of cells, how many it has, and its first and last + 1 row of tiles.
export const topRow = (base) => windowOf(base).top;
export const rowCount = (base) => windowOf(base).rows;
export const groundTop = (base) => windowOf(base).top * H;
export const groundEnd = (base) => (windowOf(base).top + windowOf(base).rows) * H;
// The window's row of cells that planet-wide tile row gy is in (outside 0 … rowCount − 1: past its edge).
export const cellRow = (base, gy) => Math.floor(gy / H) - windowOf(base).top;
// The planet-wide land cell { col, row } of cell i of a window's map.
export function landCell(base, i) {
  const { x, top } = windowOf(base);
  const [c, row] = [i % W, top + Math.floor(i / W)];
  if (x === undefined) return { col: c, row };
  const middle = x * SPAN + MIDDLE;
  return { col: modOf(middle + modOf(c - middle + W / 2, W) - W / 2, W * SPAN), row };
}

// The tile of the planet's own map (a street) that planet-wide tile (gx, gy) of a window lies in.
export function mapTileAt(base, gx, gy) {
  const { col, row } = landCell(base, cellRow(base, gy) * W + modOf(Math.floor(gx / W), W));
  return { x: Math.floor(col / SPAN), y: Math.floor(row / SPAN) };
}

// A name for a street cell's land, the same from every window: what seeds all that stands on it, so it looks alike from
// the next street. `seed`: the cell's ('…~x,y/c,r').
const landNames = new Map();
export function landName(seed) {
  if (!landNames.has(seed)) {
    const { base, gx0, gy0 } = streetFrame(seed);
    if (!isWindow(base)) return seed;
    const { col, row } = landCell(base, cellRow(base, gy0) * W + gx0 / W);
    landNames.set(seed, `${plainBase(base)}/${col},${row}`);
  }
  return landNames.get(seed);
}

const plainMaps = new Map(); // a planet's map before its type tints and floods it
function plainMap(key) {
  if (!plainMaps.has(key)) plainMaps.set(key, gen(1, key));
  return plainMaps.get(key);
}
const KEY_OF = Object.fromEntries(Object.entries(NAMES).map(([key, name]) => [name, key]));
const DRIFT = 4; // cells the border between two map tiles wanders
// Valleys in the mountains, tops among the hills, woods and clearings: [the other kind, its share].
const MIXED = {
  mtn: [['hills', 0.36], ['forest', 0.44]],
  hills: [['forest', 0.4]],
  forest: [['hills', 0.36]],
}; // prettier-ignore
// The kind of land (key of NAMES) at planet-wide cell (col, row): its map tile's, with borders that wander and some of
// another kind mixed in. The middle of a street is always the kind its map tile shows.
// Returns { kind, made }: `made` when the player made that tile, so no flood takes it (planetTypes.js tintPlanet).
function landKind(key, made, col, row) {
  const tile = driftedTile(key, col, row);
  const land = made.has(tile)
    ? { kind: made.get(tile), made: true }
    : { kind: KEY_OF[plainMap(key)[tile].n] };
  if (isMiddle(col, row)) return land;
  const v = noise(key + ':mixed', col, row, 4, W * SPAN);
  return { ...land, kind: MIXED[land.kind]?.find(([, share]) => v < share)?.[0] ?? land.kind };
}
const isMiddle = (col, row) =>
  Math.max(Math.abs((col % SPAN) - MIDDLE), Math.abs((row % SPAN) - MIDDLE)) <= 1;
// The map tile (its number) that planet-wide cell (col, row) takes its land from: its own, or past a wandering border the next.
function driftedTile(key, col, row) {
  const off = (axis) =>
    isMiddle(col, row) ? 0 : (noise(key + ':drift' + axis, col, row, 5, W * SPAN) - 0.5) * 2 * DRIFT;
  const y = Math.min(H - 1, Math.max(0, Math.floor((row + off('y')) / SPAN)));
  return y * W + modOf(Math.floor((col + off('x')) / SPAN), W);
}
// The same for cell i of a window's map, and the planet's whole map as that window knows it, the player's own tiles in it.
export function sourceTile(base, i) {
  const { col, row } = landCell(base, i);
  return driftedTile(plainBase(base), col, row);
}
export const planetMap = (base) =>
  plainMap(plainBase(base)).map((cell, tile) => {
    const kind = windowOf(base).made?.get(tile);
    return kind ? { n: NAMES[kind], made: true } : cell;
  });
const windowMaps = new Map();
function windowMap(base) {
  if (!windowMaps.has(base)) {
    const { plain: key, made: tiles } = windowOf(base);
    const cells = Array.from({ length: W * rowCount(base) }, (_, i) => {
      const { col, row } = landCell(base, i);
      const { kind, made } = landKind(key, tiles, col, row);
      const c = P[kind][hs(`${key}:land${col}_${row}`) % P[kind].length];
      return { c, n: NAMES[kind], ...(made && { made }) };
    });
    windowMaps.set(base, cells);
  }
  return windowMaps.get(base);
}

const TOWNS = 0.3; // chance that a map tile without a city has a town, times CITY_FACTOR
// Where a planet's cities and towns are: { cities (map tiles that are one whole), townAt(tile) → its middle cell [i, j] or null }.
function townsOf(key, civ) {
  const type = planetTypeOfSeed(key);
  const shown = plainMap(key).map((cell) => ({ n: floodedKind(type, cell.n) }));
  const cities = new Set(
    planetCityClusters(shown, key, civ).flatMap((c) => c.tiles.map((t) => t.y * W + t.x)),
  );
  const chance = (what) => (hs(`${key}:${what}`) % 1000) / 1000;
  const townAt = (tile, share = TOWNS * CITY_FACTOR[civ]) =>
    chance('town' + tile) >= share
      ? null
      : ['i', 'j'].map((axis) => 2 + (hs(`${key}:town${axis}${tile}`) % (SPAN - 4)));
  return { cities, townAt, chance };
}
// Built-up land reaches further than the cities and towns that get wide roads and interchanges: suburbs round every city, whole
// quarters round a town, and towns of their own on more map tiles. There roads are a grid and buildings fill the blocks.
const SUBURBS = 3; // cells past a city's edge
const TOWN_REACH = 3; // cells each way from a town's middle
const BUILT_UP = 0.6; // chance that a map tile without a city has a built-up town (TOWNS of them are full towns)
// Whether land cell (col, row) of a planet is built up, at the planetary level.
const townMaps = new Map();
function townMap(key) {
  if (!townMaps.has(key)) {
    const { cities, townAt } = townsOf(key, 1);
    const tileOf = (col, row) => Math.floor(row / SPAN) * W + modOf(Math.floor(col / SPAN), W);
    const near = [-SUBURBS, 0, SUBURBS];
    townMaps.set(key, (col, row) => {
      if (near.some((dy) => near.some((dx) => cities.has(tileOf(col + dx, row + dy))))) return true;
      const town = townAt(tileOf(col, row), BUILT_UP);
      return (
        Boolean(town) &&
        Math.max(Math.abs((col % SPAN) - town[0]), Math.abs((row % SPAN) - town[1])) <= TOWN_REACH
      );
    });
  }
  return townMaps.get(key);
}
// Whether planet-wide tile (gx, gy) of a window is built up (townMap): the same from every window.
export function isInTown(base, gx, gy) {
  const { col, row } = landCell(base, cellRow(base, gy) * W + modOf(Math.floor(gx / W), W));
  return townMap(plainBase(base))(col, row);
}
// The cities of a window: every map tile the planet shows as a city, whole, and small towns between them.
function windowCities(g, base, civ) {
  const { cities, townAt, chance } = townsOf(plainBase(base), civ);
  const byTile = new Map(); // the buildable cells of each map tile
  g.forEach((cell, i) => {
    if (!CITY_GROUND.has(cell.n)) return;
    const { col, row } = landCell(base, i);
    const tile = Math.floor(row / SPAN) * W + Math.floor(col / SPAN);
    if (!byTile.has(tile)) byTile.set(tile, []);
    byTile.get(tile).push({ x: i % W, y: Math.floor(i / W), i: col % SPAN, j: row % SPAN });
  });
  const clusters = [];
  for (const [tile, cells] of byTile) {
    let tiles = cells;
    if (!cities.has(tile)) {
      const town = townAt(tile);
      if (!town) continue;
      const [ti, tj] = town;
      tiles = cells.filter(
        ({ i, j }) =>
          (i === ti && j === tj) ||
          (Math.max(Math.abs(i - ti), Math.abs(j - tj)) === 1 &&
            chance(`town${tile}:${i},${j}`) < CITY_SPREAD),
      );
    }
    if (!tiles.length) continue;
    const mean = (axis) => tiles.reduce((sum, t) => sum + t[axis], 0) / tiles.length;
    const [mi, mj] = [mean('i'), mean('j')];
    const centre = tiles.reduce((a, b) =>
      Math.hypot(b.i - mi, b.j - mj) < Math.hypot(a.i - mi, a.j - mj) ? b : a,
    );
    clusters.push({
      id: clusters.length,
      centre: { x: centre.x, y: centre.y },
      tiles: tiles.map(({ x, y }) => ({ x, y })),
    });
  }
  return clusters;
}

// A star system holds up to MAX_BODIES planets and companion stars round its one giant sun (Rex, 2027-01-01). The
// four first orbits keep the planets they always had (so every planet and street below stays), and the rest are
// drawn from a stream of their own: most systems have a few dozen, a few nearly a hundred. Each takes a tile of its
// own with no other body round it, on an orbit of its own between the sun and the map's edge, off the asteroid belt.
export const MAX_BODIES = 100;
export const COMPANION = 2; // a body that is a smaller star, not a planet
const BODY_ORBITS = { from: 3.3, to: 19.4, belt: 12.5, beltRoom: 0.9 };
const BODY_TRIES = 60;
function moreBodies(pl, seed) {
  const r = rng(hs(seed + ':bodies'));
  const wanted = Math.min(MAX_BODIES, 1 + Math.floor(MAX_BODIES * r() ** 2.5));
  const taken = (x, y) => {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if (pl[x + dx + ',' + (y + dy)]) return true;
    return false;
  };
  let bodies = Object.keys(pl).length;
  let companions = 0;
  while (bodies < wanted) {
    let placed = false;
    for (let t = 0; t < BODY_TRIES && !placed; t++) {
      const q = BODY_ORBITS.from + r() * (BODY_ORBITS.to - BODY_ORBITS.from);
      const a = r() * 2 * Math.PI;
      const x = Math.round(20 + q * Math.cos(a));
      const y = Math.round(13 + q * 0.7 * Math.sin(a));
      const d = Math.hypot(x - 20, (y - 13) / 0.7);
      if (x < 1 || x > W - 2 || y < 1 || y > H - 2 || d < BODY_ORBITS.from) continue;
      if (Math.abs(d - BODY_ORBITS.belt) < BODY_ORBITS.beltRoom || taken(x, y)) continue;
      const isStar = companions < 3 && r() < 0.05;
      pl[x + ',' + y] = isStar ? COMPANION : 1;
      companions += isStar;
      placed = true;
    }
    if (!placed) break; // the map is full round this system's sun
    bodies++;
  }
}

export function gen(L, seed) {
  if (L > TOP_LAYER) return genBeyond(L, seed);
  if (L === 1 && isWindow(seed)) return windowMap(seed);
  const g = [],
    R = (x, y, k) => hs(seed + k + x + '_' + y),
    pl = {},
    pts = [];
  if (L === 2) {
    const r = rng(hs(seed));
    [5, 8, 11, 14].forEach((q) => {
      if (r() < 0.85) {
        const a = r() * 6.28;
        pl[Math.round(20 + q * Math.cos(a)) + ',' + Math.round(13 + q * 0.7 * Math.sin(a))] = 1;
      }
    });
    moreBodies(pl, seed);
  }
  if (L === 5) for (const p of multiverseSeeds(seed)) pts.push([p.x, p.y, p.hue]);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let t, c, n, pv, isOpen, isWinding;
      if (L === 0) {
        const { base, gx0, gy0, wrap } = streetFrame(seed);
        const gx = gx0 + x,
          gy = gy0 + y;
        t = streetLayout({ base, wrap }, gx, gy);
        isOpen = t === 'grass' && isMeadow({ base, wrap }, gx, gy);
        if (t === 'winding') [t, isWinding] = ['road', true];
        pv = hs(plainBase(base) + 'p' + gx + '_' + gy); // colour variant from the planet-wide position too
      } else if (L === 1) {
        const lat = Math.abs(y - H / 2) / (H / 2),
          v = noise(seed, x, y, 8) * 0.7 + noise(seed + 'b', x, y, 3) * 0.3;
        t =
          lat > 0.86
            ? 'ice'
            : v < 0.44
              ? 'ocean'
              : v < 0.5
                ? 'sand'
                : v < 0.66
                  ? 'forest'
                  : v < 0.78
                    ? 'hills'
                    : 'mtn';
      } else if (L === 2) {
        const r = Math.hypot(x - 20, (y - 13) / 0.7);
        t =
          r < 2.2
            ? 'sun'
            : pl[x + ',' + y]
              ? pl[x + ',' + y] === COMPANION
                ? 'sun'
                : 'planet'
              : Math.abs(r - 12.5) < 0.7 && R(x, y, 'b') % 3 === 0
                ? 'belt'
                : [5, 8, 11, 14].some((q) => Math.abs(r - q) < 0.4)
                  ? 'orbit'
                  : 'space';
      } else if (L === 3) {
        const d = spiralDensity(x - 20, (y - 13) * GALAXY_ROW);
        t = (R(x, y, 's') % 1000) / 1000 < d * 0.55 ? 'star' : d > 0.25 ? 'dust' : 'space';
      } else if (L === 4) {
        const v = noise(seed, x, y, 5);
        t = Math.abs(v - 0.5) < 0.05 ? 'fil' : v > 0.72 && R(x, y, 'c') % 2 ? 'clus' : 'void';
      } else {
        let d1 = 1e9,
          d2 = 1e9,
          h = 0;
        for (const p of pts) {
          const d = Math.hypot(p[0] - x, (p[1] - y) * 1.2);
          if (d < d1) {
            d2 = d1;
            d1 = d;
            h = p[2];
          } else if (d < d2) d2 = d;
        }
        if (d2 - d1 < 1.1) {
          c = '#cfd0ff';
          n = 'membrane';
        } else {
          c = 'hsl(' + h + ',45%,' + (20 + (R(x, y, 'q') % 5)) + '%)';
          n = 'universe';
        }
      }
      if (t) {
        c = P[t][(pv ?? R(x, y, 'p')) % P[t].length];
        n = NAMES[t];
      }
      g.push({ c, n, ...(isOpen && { noTree: true }), ...(isWinding && { winding: true }) });
    }
  return L >= 2 ? addOddities(g, L, seed) : g; // hidden realms, anomalies and megastructures in space
}
export const SYL = ['ka', 'ri', 'to', 've', 'lun', 'mar', 'zel', 'dra', 'si', 'or', 'ex', 'an', 'thu', 'vi'],
  FC = ['#e0533d', '#3d8be0', '#e0c13d', '#8e5be0', '#3dc98e', '#e07fb0'];
export const FLAV = [
  ['spill into the market in a brawl', 'shutter their stalls early, wary of what is coming'],
  ['raise banners along the border', 'send a fleet across the sea'],
  ['watch a comet shadow the system', 'repair outposts scorched by a solar flare'],
  ['sign a fragile pact between stars', 'mourn a star that winked out'],
  ['watch a galactic cluster drift apart', 'feel dark matter ripple through their archives'],
  ['feel their universe flicker', 'notice timelines brushing against their own'],
];
// Past the Multiverse each layer's flavour comes from its level of the stack: its medium and the realms in it.
for (let L = FLAV.length; L <= OUTER_TOP; L++) {
  const [level, child] = [STACK[LAYER_RANK[L]], STACK[LAYER_RANK[L - 1]]];
  FLAV.push([
    `feel the ${level.medium} stir beneath their claims`,
    `watch a hidden ${child.name} surface and sink again`,
  ]);
}
export const PS = [
    ['Quarter', 'Ward', 'Row'],
    ['Prime', 'Terra', 'World'],
    ['System', 'Reach', 'Expanse'],
    ['Galaxy', 'Spiral', 'Veil'],
    ['Universe', 'Cosmos', 'Domain'],
    ['Nexus', 'Multiverse', 'Omniverse'],
  ],
  TR = ['Ruthless', 'Curious', 'Loyal', 'Proud', 'Cunning', 'Gentle'],
  GL = [
    'To unite every faction under one banner',
    'To avenge an ancient betrayal',
    'To find the door between worlds',
    'To outlive the stars',
    'To protect a secret',
    'To surpass their own tier',
  ],
  CR = [
    'Strength is the only law',
    'All paths lead home',
    'We remember everything',
    'Order from chaos',
    'The old gods sleep lightly',
    'No one climbs alone',
  ];
// The default world (the original multiverse's top) goes by the name the setting gives it.
export function placeName(L, key) {
  if (L === TOP_LAYER && key === 'root') return HOME_NAME;
  if (L > TOP_LAYER) return beyondName(L, key);
  const r = rng(hs(key + 'pn'));
  let s = '';
  for (let i = 0; i < 2 + (r() < 0.5); i++) s += SYL[Math.floor(r() * 14)];
  return cap(s) + ' ' + PS[L][Math.floor(r() * 3)];
}
export const cap = (s) => s[0].toUpperCase() + s.slice(1);
// Generated characters per view. Streets have more people; the extra four are drawn after the first six, so those six
// (and saves made before streets had ten) stay exactly as they were.
export const NPCS = 6;
export const STREET_NPCS = 10;
export const npcCount = (L) => (L === 0 ? STREET_NPCS : NPCS);
// `map: false`: without the tiles, for a caller that has its own.
export function mk(L, key, { map = true } = {}) {
  const r = rng(hs(key + 'n')),
    used = [];
  // Factions now come from factions.js. These are the draws the old 6×6 faction names took; keeping them keeps
  // every NPC's name, place and stats (and so old saves) exactly as before.
  for (let i = 0; i < 3; i++) {
    let k;
    do {
      k = Math.floor(r() * 6);
    } while (used.includes(k));
    used.push(k);
    r();
    r();
  }
  const fac = factionsFor(L, key);
  const npcs = [];
  for (let i = 0; i < npcCount(L); i++) {
    const nm = cap(
      SYL[Math.floor(r() * 14)] + SYL[Math.floor(r() * 14)] + (r() < 0.5 ? SYL[Math.floor(r() * 14)] : ''),
    );
    const t = BASE[L] + Math.floor(r() * 3),
      s = () => 20 + Math.floor(r() * 60);
    npcs.push({
      name: nm,
      f: i % 3,
      x: Math.floor(r() * W),
      y: Math.floor(r() * H),
      t,
      rel: 0,
      tx: null,
      ty: null,
      hurt: 0,
      st: { pow: s(), spd: s(), dur: s(), int: s(), cha: s() },
      trait: TR[Math.floor(r() * 6)],
      goal: GL[Math.floor(r() * 6)],
      home: placeName(L, key),
    });
  }
  joinFactions(npcs, fac, L, key);
  return {
    L,
    seed: key,
    g: map ? gen(L, key) : null,
    npcs,
    fac,
    name: placeName(L, key),
    setting: settingOf(L, key),
  };
}
