// The land round a street out to the horizon, with its planet's mountains as real 3D terrain: a polar grid centred
// on the street, finest near it and coarser outward, out past where the haze turns everything to sky. Heights come
// from where the planet's mountain tiles really are (blended between tile centres, so neighbouring tiles join into
// ranges; hills make foothills), shaped by ridged noise in planet-wide coordinates (crests, saddles, summits; the
// same land seen from any street). Under the drawn streets it lies flat and low, out of sight; past them it rises
// out of the far land, so the mountains stand on the same ground as the city. Colours from the street's look and the
// planet tile under each point: sea, beach, fields and woods on the flats; forest up the slopes, bare rock above a
// ragged tree line and on steep faces, snow over a ragged snow line (none in deserts; volcanic worlds bare rock).
// The 3D view lights it (sun and shadow sides) and fogs it with the street's long haze. No DOM; nothing is saved.
import { W, H, NAMES, noise, streetFrame } from './world.js';
import { withPeaks, PEAK_MIN, PEAK_MAX } from './space.js';
import { getPlanetSea } from './coastalLine.js';

export const HORIZON_REACH = 6; // planet tiles out each way counted as "round the street" (nearbyMountains)
export const TERRAIN = { inner: 90, outer: 1100, rings: 96, segments: 320 }; // tiles from the street's middle
export const MOUNTAIN_HEIGHT = 160; // blocks: the tallest summits could reach (480 m)
// The drawn streets (the street and two rings round it): the terrain stays flat under them and rises past them.
export const DRAWN = { x: 2.5 * W, z: 2.5 * H, ramp: 60 };
export const LAND_Y = 1.9; // flat land just under the far land's tops (GROUND = 2)…
export const SEA_Y = 0.9; // …sea just under its water (1)…
export const UNDER_Y = 0.5; // …and under the drawn streets, below their canals
const PEAK_FLOOR = 0.15; // the share of a range's height its lowest saddles keep
const SHARP = 1.6; // above 1 lifts the summits clear of the saddles
const HILLS = 0.3; // how high hills reach against the tallest mountains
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

// The planet round the street at `seed`, with mountain heights, or null when the street has no planet round it.
function planetOf(seed) {
  const frame = streetFrame(seed);
  if (!frame.wrap) return null;
  const g = withPeaks(getPlanetSea(frame.base, frame.wrap).planetG, frame.base);
  return { g, frame, px: Math.floor(frame.gx0 / W), py: Math.floor(frame.gy0 / H) };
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

// How mountainous the planet is at planet-wide street tile (gx, gy), 0…1: a mountain tile by its height, hills a
// little, blended smoothly between neighbouring mountain and hill tiles. It is 0 on every other tile and rises from
// 0 over EDGE tiles in from a mountain tile's border with flat land, so slopes never spill onto the flat tiles where
// the far land lays roads, highways and railways.
const EDGE = 12;
const rises = (cell) => cell?.n === NAMES.mtn || cell?.n === NAMES.hills;
function mountainField(g) {
  const cellAt = (px, py) => (py < 0 || py >= H ? null : g[py * W + (((px % W) + W) % W)]);
  const at = (px, py) => {
    const cell = cellAt(px, py);
    if (cell?.n === NAMES.mtn)
      return 0.55 + (0.45 * ((cell.h ?? PEAK_MIN) - PEAK_MIN)) / (PEAK_MAX - PEAK_MIN);
    return cell?.n === NAMES.hills ? HILLS : 0;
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

// 0 inside the drawn streets, rising to 1 a ramp's width past them.
export function pastDrawn(x, z) {
  const out = Math.max(Math.abs(x) - DRAWN.x, (Math.abs(z) - DRAWN.z) * (DRAWN.x / DRAWN.z));
  return smooth(Math.min(1, Math.max(0, out / DRAWN.ramp)));
}

// The terrain round the street: { positions, colours (0…1 rgb), index, rise } for an indexed triangle mesh, in world
// units centred on the street's middle (x east, z south, y up; `rise` = each point's height above the flat land),
// or null when the street has no planet round it.
export function horizonTerrain(seed, look) {
  const planet = planetOf(seed);
  if (!planet) return null;
  const { g, frame } = planet;
  const field = mountainField(g);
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
      const m = field(gx, gy);
      const out = pastDrawn(x, z);
      let h = 0;
      if (m > 0 && out > 0) {
        const crest = ridges(frame.base, gx, gy, frame.wrap) ** SHARP;
        h = MOUNTAIN_HEIGHT * m ** 1.2 * (PEAK_FLOOR + (1 - PEAK_FLOOR) * crest) * out;
      }
      const flat = out > 0 ? (cell?.n === NAMES.ocean ? SEA_Y : LAND_Y) : UNDER_Y;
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
