// The land round a street out to the horizon, with its planet's mountains as real 3D terrain: a polar grid centred
// on the street, finest near it and coarser outward, out past where the haze turns everything to sky. Heights come
// from where the planet's mountain tiles really are (blended between tile centres, so neighbouring tiles join into
// ranges; each rises from its border with level land), shaped by ridged noise in planet-wide coordinates (crests, saddles, summits; the
// same land seen from any street). The same height lifts the streets on mountain and hill tiles (groundLift,
// streetLift): under the drawn streets the terrain runs just below their terraced ground, out of sight, and past them
// it is the ground, so the mountains and the streets on their slopes are one landscape. Colours from the street's look and the
// planet tile under each point: sea, beach, fields and woods on the flats; forest up the slopes, bare rock above a
// ragged tree line and on steep faces, snow over a ragged snow line (none in deserts; volcanic worlds bare rock).
// The 3D view lights it (sun and shadow sides) and fogs it with the street's long haze. No DOM; nothing is saved.
import { W, H, NAMES, noise, streetFrame } from './world.js';
import { withPeaks, PEAK_MIN, PEAK_MAX } from './space.js';
import { getPlanetSea } from './coastalLine.js';
import { roadKind } from './roads.js';

export const HORIZON_REACH = 6; // planet tiles out each way counted as "round the street" (nearbyMountains)
export const TERRAIN = { inner: 90, outer: 1100, rings: 96, segments: 320 }; // tiles from the street's middle
export const MOUNTAIN_HEIGHT = 160; // blocks: the tallest summits could reach (480 m)
export const URBAN_MAX = 50; // blocks: towns climb no higher; above it is wild mountainside (Rex's choice)
export const ROAD_GRADE = 0.5; // blocks of rise per tile: a road steeper than this is cut (a 50% grade)
const ROAD_BLUR = 4; // tiles each way a road's height is averaged over, so it ramps instead of stepping
// The drawn streets (the street and two rings round it), whose own ground hides the terrain under them.
export const DRAWN = { x: 2.5 * W, z: 2.5 * H };
export const LAND_Y = 1.9; // flat land just under the far land's tops (GROUND = 2)…
export const SEA_Y = 0.9; // …sea just under its water (1)…
export const UNDER = -1.5; // …and under the drawn streets this far below the lift (below canals, and below terraces)
const PEAK_FLOOR = 0.15; // the share of a range's height its lowest saddles keep
const SHARP = 1.6; // above 1 lifts the summits clear of the saddles
const TREE_LINE = 40; // blocks: forest gives way to rock…
const SNOW_LINE = 62; // …and rock to snow…
const RAGGED = 9; // …each line wandering this much up and down
const STEEP = 1.1; // rise per tile above which a face is bare rock (and too steep for snow)

const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const rgb = (c) => [16, 8, 0].map((s) => (parseInt(c.slice(1), 16) >> s) & 255);
// Colour c faded a share t of the way to colour to.
export function fade(c, to, t) {
  const a = rgb(c),
    b = rgb(to);
  return hex(a.reduce((n, v, k) => (n << 8) | Math.round(v + (b[k] - v) * t), 0));
}
const smooth = (t) => t * t * (3 - 2 * t);

// A planet's map with mountain heights and its mountain field, kept per planet.
const lands = new Map();
function landOf(base, wrap) {
  if (!lands.has(base)) {
    const g = withPeaks(getPlanetSea(base, wrap).planetG, base);
    lands.set(base, { g, field: mountainField(g) });
  }
  return lands.get(base);
}

// The planet round the street at `seed`, with mountain heights, or null when the street has no planet round it.
function planetOf(seed) {
  const frame = streetFrame(seed);
  if (!frame.wrap) return null;
  const { g, field } = landOf(frame.base, frame.wrap);
  return { g, field, frame, px: Math.floor(frame.gx0 / W), py: Math.floor(frame.gy0 / H) };
}

// How high the ground stands (blocks above the flat land) at planet-wide street tile (gx, gy) on planet `base`:
// 0 off mountain and hill tiles, up to MOUNTAIN_HEIGHT on the tallest summits. The same from every street.
export function groundLift(base, gx, gy, wrap = W * W) {
  const m = landOf(base, wrap).field(gx, gy);
  if (m <= 0) return 0;
  const crest = ridges(base, gx, gy, wrap) ** SHARP;
  return MOUNTAIN_HEIGHT * m ** 1.2 * (PEAK_FLOOR + (1 - PEAK_FLOOR) * crest);
}

// The horizon terrain's height at (x, z) blocks from the street's middle (the flat land plus groundLift), so sky
// islands can keep clear of the mountains. Null when the street has no planet round it.
export function terrainHeightAt(seed) {
  const planet = planetOf(seed);
  if (!planet) return null;
  const { frame } = planet;
  const cx = frame.gx0 + W / 2,
    cy = frame.gy0 + H / 2;
  return (x, z) => LAND_Y + groundLift(frame.base, cx + x, cy + z, frame.wrap);
}

// The ground's lift at the middle of planet-wide tile (tx, ty), kept per planet: roads ask for many tiles, often.
const tileLifts = new Map();
function tileLift(base, tx, ty, wrap) {
  if (!tileLifts.has(base)) tileLifts.set(base, new Map());
  const cache = tileLifts.get(base);
  const key = tx * 4096 + ty;
  if (!cache.has(key)) {
    if (cache.size > 200000) cache.clear();
    cache.set(key, groundLift(base, tx + 0.5, ty + 0.5, wrap));
  }
  return cache.get(key);
}

// The smooth height (blocks, not rounded) a road takes at planet-wide tile (tx, ty): the ground averaged over the
// tiles round it, so roads ramp up a mountain instead of stepping with its terraces. The same from every street.
export function roadLift(base, tx, ty, wrap = W * W) {
  let sum = 0,
    n = 0;
  for (let dy = -ROAD_BLUR; dy <= ROAD_BLUR; dy += 2)
    for (let dx = -ROAD_BLUR; dx <= ROAD_BLUR; dx += 2) {
      sum += tileLift(base, tx + dx, ty + dy, wrap);
      n++;
    }
  return sum / n;
}

// A street's smooth road heights, roadLift at every tile (a Float32Array, y * W + x), or null where the roads lie
// level (nothing near rises). Kept per street.
const roadLifts = new Map();
export function streetRoadLift(seed, rows = H) {
  const key = seed + '|' + rows;
  if (roadLifts.has(key)) return roadLifts.get(key);
  const frame = streetFrame(seed);
  let out = null;
  if (frame.wrap) {
    const heights = new Float32Array(W * rows);
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < W; x++)
        heights[y * W + x] = roadLift(frame.base, frame.gx0 + x, frame.gy0 + y, frame.wrap);
    if (heights.some((h) => h > 0.01)) out = heights;
  }
  if (roadLifts.size > 400) roadLifts.delete(roadLifts.keys().next().value);
  roadLifts.set(key, out);
  return out;
}

// The road height at any point (x, y) in the street at `seed`'s tiles, its neighbours' too, blended between tile
// middles: what cars and passers-by ride on. A function, or null when the street has no planet round it.
export function roadHeightAt(seed) {
  const frame = streetFrame(seed);
  if (!frame.wrap) return null;
  const at = (tx, ty) => roadLift(frame.base, frame.gx0 + tx, frame.gy0 + ty, frame.wrap);
  return (x, y) => {
    const [u, v] = [x - 0.5, y - 0.5];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [a, b] = [u - i, v - j];
    const top = at(i, j) * (1 - a) + at(i + 1, j) * a,
      bottom = at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a;
    return top * (1 - b) + bottom * b;
  };
}

// A street's lift per tile in whole blocks (3 m terraces), measured at each tile's middle: an Int16Array indexed
// y * W + x, or null where nothing rises (most streets, and streets with no planet round them). Kept per street.
const lifts = new Map();
export function streetLift(seed, rows = H) {
  const key = seed + '|' + rows;
  if (lifts.has(key)) return lifts.get(key);
  const frame = streetFrame(seed);
  let out = null;
  if (frame.wrap)
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < W; x++) {
        const lift = Math.round(groundLift(frame.base, frame.gx0 + x + 0.5, frame.gy0 + y + 0.5, frame.wrap));
        if (!lift) continue;
        out ??= new Int16Array(W * rows);
        out[y * W + x] = lift;
      }
  if (lifts.size > 400) lifts.delete(lifts.keys().next().value);
  lifts.set(key, out);
  return out;
}

// The mountain tiles of the planet round the street at `seed`: { dx, dy, h } in planet tiles from its own tile.
export function nearbyMountains(seed) {
  const planet = planetOf(seed);
  if (!planet) return [];
  const out = [];
  for (let dy = -HORIZON_REACH; dy <= HORIZON_REACH; dy++)
    for (let dx = -HORIZON_REACH; dx <= HORIZON_REACH; dx++) {
      const y = planet.py + dy;
      if ((!dx && !dy) || y < 0 || y >= H) continue;
      const cell = planet.g[y * W + ((((planet.px + dx) % W) + W) % W)];
      if (cell.n === NAMES.mtn) out.push({ dx, dy, h: cell.h ?? PEAK_MIN });
    }
  return out;
}

// The planet tile under planet-wide street tile (gx, gy), or null past a pole.
const tileAt = (g, gx, gy) => {
  const py = Math.floor(gy / H);
  return py < 0 || py >= H ? null : g[py * W + (((Math.floor(gx / W) % W) + W) % W)];
};

// How mountainous the planet is at planet-wide street tile (gx, gy), 0…1: a mountain tile by its height, blended
// smoothly between neighbouring mountain tiles. It is 0 on every other tile (hills too: level ground, as roads and
// railways cross them) and rises from 0 over EDGE tiles in from a mountain tile's border with level land, so slopes
// never spill onto the tiles where roads, highways and railways run.
const EDGE = 12;
const rises = (cell) => cell?.n === NAMES.mtn; // hills stay level ground: roads and railways cross them
function mountainField(g) {
  const cellAt = (px, py) => (py < 0 || py >= H ? null : g[py * W + (((px % W) + W) % W)]);
  const at = (px, py) => {
    const cell = cellAt(px, py);
    if (cell?.n === NAMES.mtn)
      return 0.55 + (0.45 * ((cell.h ?? PEAK_MIN) - PEAK_MIN)) / (PEAK_MAX - PEAK_MIN);
    return 0;
  };
  return (gx, gy) => {
    const px = Math.floor(gx / W),
      py = Math.floor(gy / H);
    if (!rises(cellAt(px, py))) return 0;
    // how far in from the nearest border with land that stays flat (edges and corners), in tiles
    const [fx, fy] = [gx - px * W, gy - py * H];
    let inside = Infinity;
    for (const [dx, dy] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      if (rises(cellAt(px + dx, py + dy))) continue;
      const ex = dx < 0 ? fx : dx > 0 ? W - fx : 0,
        ey = dy < 0 ? fy : dy > 0 ? H - fy : 0;
      inside = Math.min(inside, dx && dy ? Math.hypot(ex, ey) : ex + ey);
    }
    const u = gx / W - 0.5,
      v = gy / H - 0.5;
    const i = Math.floor(u),
      j = Math.floor(v),
      a = smooth(u - i),
      b = smooth(v - j);
    const top = at(i, j) * (1 - a) + at(i + 1, j) * a;
    const bottom = at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a;
    const blend = Math.max(top * (1 - b) + bottom * b, at(px, py) * 0.5); // a lone tile still stands up
    return blend * smooth(Math.min(1, inside / EDGE));
  };
}

// Ridged noise at planet-wide (gx, gy), 0…1: sharp crests where value noise crosses its middle, four octaves (big
// ranges, their summits, spurs, jagged detail). Scales divide the planet's width, so it wraps round the globe.
export function ridges(base, gx, gy, wrap) {
  let sum = 0,
    weight = 0;
  for (const [scale, w] of [
    [64, 0.45],
    [32, 0.3],
    [16, 0.17],
    [8, 0.08],
  ]) {
    const n = noise(base + ':ridge' + scale, gx, gy, scale, wrap);
    sum += (1 - Math.abs(2 * n - 1)) ** 2 * w;
    weight += w;
  }
  return sum / weight;
}

// A street's lift with every building lot (`rects`, { x, y, w, h }) levelled to its lowest tile, so a building
// stands whole on one level, cut into the slope; null stays null.
export function levelLots(lift, rects) {
  if (!lift) return null;
  const out = lift.slice();
  for (const r of rects) {
    let low = Infinity;
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) low = Math.min(low, lift[y * W + x]);
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) out[y * W + x] = low;
  }
  return out;
}

// A civilized street's map with towns kept below URBAN_MAX: on tiles where the ground stands higher, buildings,
// roads and car parks give way to wild mountainside (park land in the street's colours, where trees grow). Below it,
// a road too steep to drive (rising more than ROAD_GRADE from one road tile to the next, by roadLift) becomes a
// stone stairway on the same line, for people on foot, as in a mountain village. Canals and ponds on rising ground
// (water can't stand on a slope) become mountainside too. The road stubs this leaves are trimmed back to their
// junctions later (roads.js trimRoadStubs). Level streets: unchanged. A `natural` street has no town to stop
// and its trails go anywhere on foot; only its water leaves the slopes.
export const MOUNTAINSIDE = 'mountainside';
export const STAIRS = { c: '#9a968c', label: 'stairs' };
export function climbLimits(g, seed, look, natural = false) {
  const rows = g.length / W;
  const lift = streetLift(seed, rows);
  if (!lift) return g;
  const frame = streetFrame(seed);
  const road = (x, y) => roadLift(frame.base, frame.gx0 + x, frame.gy0 + y, frame.wrap);
  const isRoad = (x, y) =>
    x >= 0 && y >= 0 && x < W && y < rows
      ? g[y * W + x].n === NAMES.road
      : Boolean(roadKind(frame.gx0 + x, frame.gy0 + y));
  const steep = (x, y) => {
    const h = road(x, y);
    return [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ].some(([dx, dy]) => isRoad(x + dx, y + dy) && Math.abs(road(x + dx, y + dy) - h) > ROAD_GRADE);
  };
  const wild = (i) => ({
    n: NAMES.grass,
    c: look.park[i % look.park.length],
    label: MOUNTAINSIDE,
    noFeature: true,
  });
  return g.map((cell, i) => {
    const x = i % W,
      y = (i - x) / W;
    if (!lift[i]) return cell;
    if (cell.n === NAMES.water) return wild(i);
    if (natural) return cell;
    if (cell.n === NAMES.bld && lift[i] > URBAN_MAX) return wild(i);
    if (cell.n !== NAMES.road) return cell;
    if (lift[i] > URBAN_MAX) return wild(i);
    return steep(x, y) ? { n: NAMES.grass, ...STAIRS, noPlant: true, noFeature: true } : cell;
  });
}

// Whether (x, z) from the street's middle lies under the drawn streets.
export const underDrawn = (x, z) => Math.abs(x) < DRAWN.x && Math.abs(z) < DRAWN.z;

// The terrain round the street: { positions, colours (0…1 rgb), index, rise } for an indexed triangle mesh, in world
// units centred on the street's middle (x east, z south, y up; `rise` = each point's height above the flat land),
// or null when the street has no planet round it.
export function horizonTerrain(seed, look) {
  const planet = planetOf(seed);
  if (!planet) return null;
  const { g, frame } = planet;
  const cx = frame.gx0 + W / 2,
    cy = frame.gy0 + H / 2;
  const { inner, outer, rings, segments } = TERRAIN;
  const radius = (i) => inner * (outer / inner) ** (i / (rings - 1)); // finer near the street
  const count = rings * segments;
  const positions = new Float32Array(count * 3);
  const rise = new Float32Array(count);
  const kinds = new Array(count);
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < segments; j++) {
      const k = i * segments + j;
      const a = (j / segments) * 2 * Math.PI,
        r = radius(i);
      const x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      const gx = cx + x,
        gy = cy + z;
      const cell = tileAt(g, gx, gy);
      const h = groundLift(frame.base, gx, gy, frame.wrap);
      const flat = underDrawn(x, z) ? UNDER : cell?.n === NAMES.ocean ? SEA_Y : LAND_Y;
      positions.set([x, flat + h, z], k * 3);
      rise[k] = h;
      kinds[k] = cell?.n ?? NAMES.ice; // past a pole: the ice cap
    }
  const colours = colourTerrain(frame.base, look, positions, rise, kinds);
  const index = [];
  for (let i = 0; i < rings - 1; i++)
    for (let j = 0; j < segments; j++) {
      const a = i * segments + j,
        b = i * segments + ((j + 1) % segments),
        c = a + segments,
        d = b + segments;
      index.push(a, b, c, b, d, c); // counter-clockwise seen from above: the faces look up
    }
  return { positions, colours, index, rise };
}

// Each point's colour: what grows or lies there by height, steepness and the planet tile under it.
function colourTerrain(base, look, positions, rise, kinds) {
  const { rings, segments } = TERRAIN;
  const bare = look.biome === 'volcanic' || look.biome === 'desert';
  const snows = look.biome !== 'desert';
  const flatColour = {
    [NAMES.ocean]: look.water,
    [NAMES.sand]: look.sand,
    [NAMES.forest]: fade(look.park[0], '#000000', 0.15),
    [NAMES.hills]: look.park[1] ?? look.park[0],
    [NAMES.mtn]: look.rock,
    [NAMES.ice]: look.peakColour,
  };
  const forest = bare ? look.rock : fade(look.park[0], '#000000', 0.3);
  const colours = new Float32Array(rings * segments * 3);
  const y = (k) => positions[k * 3 + 1];
  const apart = (k1, k2) =>
    Math.hypot(positions[k1 * 3] - positions[k2 * 3], positions[k1 * 3 + 2] - positions[k2 * 3 + 2]);
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < segments; j++) {
      const k = i * segments + j;
      const out = i < rings - 1 ? k + segments : k - segments;
      const side = i * segments + ((j + 1) % segments);
      const slope = Math.max(
        Math.abs(y(out) - y(k)) / apart(out, k),
        Math.abs(y(side) - y(k)) / apart(side, k),
      );
      const wobble = (noise(base + ':lines', positions[k * 3], positions[k * 3 + 2], 40) - 0.5) * 2 * RAGGED;
      const h = rise[k];
      let c;
      if (h < 2) c = flatColour[kinds[k]] ?? look.groundColour;
      else if (snows && h > SNOW_LINE + wobble && slope < STEEP) c = look.peakColour;
      else if (h > TREE_LINE + wobble || slope > STEEP) c = look.rock;
      else c = forest;
      colours.set(
        rgb(c).map((v) => v / 255),
        k * 3,
      );
    }
  return colours;
}
