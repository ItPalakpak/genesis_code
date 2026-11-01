// Mountains on a street's horizon: the real mountain ranges of its planet drawn as one skyline round the street, out
// past the fog (the 3D view draws them without fog, like the sky islands). The skyline is a polar grid: SLICES
// directions × LAYERS distances, one tall column per cell, turned to face the street. A column's height comes from
// the planet's mountain tiles at that direction and distance (blended between tiles, so neighbouring mountain tiles
// make one range; hills make foothills), shaped by ridged noise in planet-wide coordinates: sharp crests, saddles,
// several summits, and neighbouring streets see the same range from their own side. Sizes follow how big real
// mountains look: a near range rises up to ~10° over the horizon, the farthest ~3°, many times wider than tall.
// Colours from the street's look: forest at the foot, bare rock above the tree line, snow over a ragged snow line
// (none in a desert), each farther layer paler toward the sky like real haze. A street with no mountains or hills
// round it on its planet sees none. No DOM; nothing here is saved.
// Boxes are { x, y, z, w, h, d, yaw, kind, c } in the street's map tiles, as farLand.js boxes (w along `yaw`).
import { W, H, NAMES, noise, streetFrame } from './world.js';
import { withPeaks, PEAK_MIN, PEAK_MAX } from './space.js';
import { getPlanetSea } from './coastalLine.js';

export const HORIZON_REACH = 6; // planet tiles out each way that show on the horizon
export const SLICES = 360; // directions round the street
// The distance layers, near to far: where each stands on screen (`at`, tiles from the street's middle; the camera's
// far limit is 400 and it can be 90 out), how far out on the planet it shows (`real`, street tiles), the most it rises
// over the horizon (`tilt`, degrees) and how far it has faded into the sky (`haze`).
export const LAYERS = [
  { at: 165, real: 55, tilt: 14, haze: 0.08 },
  { at: 195, real: 95, tilt: 10, haze: 0.22 },
  { at: 225, real: 150, tilt: 6.5, haze: 0.36 },
  { at: 255, real: 215, tilt: 4, haze: 0.5 },
];
const PEAK_FLOOR = 0.12; // the share of a range's height its lowest saddles keep
const SHARP = 1.6; // above 1 lifts the summits clear of the saddles
const BAND = 0.35; // a layer looks over planet distances this share either side of its `real` distance
const HILLS = 0.3; // how high hills reach against the tallest mountains
const TREE_LINE = 0.25; // share of a layer's highest rise where forest gives way to rock…
const SNOW_LINE = 0.45; // …and rock to snow
const RAGGED = 0.12; // how far the tree and snow lines wander up and down
const FOOT_HAZE = 0.25; // how much more the forest at the foot has faded (it rises out of the hazy far land)
const DEPTH = 8; // a column's depth toward the street, in tiles
const MIN_RISE = 0.6; // columns lower than this (blocks) are left out

const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const rgb = (c) => [16, 8, 0].map((s) => (parseInt(c.slice(1), 16) >> s) & 255);
// Colour c faded a share t of the way to colour to.
function fade(c, to, t) {
  const a = rgb(c),
    b = rgb(to);
  return hex(a.reduce((n, v, k) => (n << 8) | Math.round(v + (b[k] - v) * t), 0));
}
const smooth = (t) => t * t * (3 - 2 * t);

// The planet round the street at `seed`: its map with mountain heights and the street's planet tile, or null when
// the street has no planet round it.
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

// How mountainous the planet is at planet-wide street tile (gx, gy), 0…1: a mountain tile by its height, hills a
// little, blended smoothly between tile centres.
function mountainField(g) {
  const at = (px, py) => {
    if (py < 0 || py >= H) return 0;
    const cell = g[py * W + (((px % W) + W) % W)];
    if (cell.n === NAMES.mtn)
      return 0.55 + (0.45 * ((cell.h ?? PEAK_MIN) - PEAK_MIN)) / (PEAK_MAX - PEAK_MIN);
    return cell.n === NAMES.hills ? HILLS : 0;
  };
  return (gx, gy) => {
    const u = gx / W - 0.5,
      v = gy / H - 0.5;
    const i = Math.floor(u),
      j = Math.floor(v),
      a = smooth(u - i),
      b = smooth(v - j);
    const top = at(i, j) * (1 - a) + at(i + 1, j) * a;
    const bottom = at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a;
    return top * (1 - b) + bottom * b;
  };
}

// Ridged noise at planet-wide (gx, gy), 0…1: sharp crests where value noise crosses its middle, four octaves (big
// ranges, their summits, the jagged detail). Scales divide the planet's width, so it wraps round the globe.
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

// The skyline round the street as boxes, coloured from the street's look (park, rock, peakColour, sky).
export function horizonMountains(seed, look, rows = H) {
  const planet = planetOf(seed);
  if (!planet) return [];
  const { frame } = planet;
  const field = mountainField(planet.g);
  const sky = hex(look.sky);
  const forest = look.biome === 'volcanic' || look.biome === 'desert' ? look.rock : look.park[0];
  const snowy = look.biome !== 'desert';
  const cx = frame.gx0 + W / 2,
    cy = frame.gy0 + rows / 2;
  const boxes = [];
  LAYERS.forEach((layer, k) => {
    const top = layer.at * Math.tan((layer.tilt * Math.PI) / 180); // the highest a column of this layer rises
    const width = ((2 * Math.PI * layer.at) / SLICES) * 1.05; // a little overlap: no slits between columns
    for (let s = 0; s < SLICES; s++) {
      const angle = (s / SLICES) * 2 * Math.PI;
      const [ux, uz] = [Math.cos(angle), Math.sin(angle)];
      // the highest the land rises across this layer's band of distances, so a range stands where it is on the planet
      let rise = 0;
      for (const share of [-BAND, 0, BAND]) {
        const d = layer.real * (1 + share);
        const gx = cx + ux * d,
          gy = cy + uz * d;
        const m = field(gx, gy);
        if (m > 0) {
          const crest = ridges(frame.base, gx, gy, frame.wrap) ** SHARP;
          rise = Math.max(rise, m * (PEAK_FLOOR + (1 - PEAK_FLOOR) * crest));
        }
      }
      const h = top * rise;
      if (h < MIN_RISE) continue;
      const wobble = (noise(frame.base + ':lines' + k, s, 0, 6) - 0.5) * 2 * RAGGED * top;
      const treeLine = Math.min(h, TREE_LINE * top + wobble);
      const snowLine = snowy ? SNOW_LINE * top + wobble : Infinity;
      const x = W / 2 + ux * layer.at,
        z = rows / 2 + uz * layer.at;
      const put = (from, to, colour, haze) => {
        if (to - from <= 0) return;
        const c = fade(colour, sky, haze);
        boxes.push({
          x,
          y: from,
          z,
          w: width,
          h: to - from,
          d: DEPTH,
          yaw: angle + Math.PI / 2,
          kind: 'mountain',
          c,
        });
      };
      put(0, treeLine, forest, Math.min(1, layer.haze + FOOT_HAZE));
      put(Math.max(0, treeLine), Math.min(h, snowLine), look.rock, layer.haze);
      put(Math.max(treeLine, snowLine), h, look.peakColour, layer.haze);
    }
  });
  return boxes;
}

// The plain the ranges stand on: a flat ring under all the land (below the canals' water), seen only where the land
// past the fog's end is cut away, so the mountains rise from hazy land instead of from bare sky. Its colour runs from
// the street's land deep in haze at its inner edge to land less hazy under the ranges.
export const PLAIN = { inner: 120, outer: 300, y: 0.5 };
export function horizonPlain(look) {
  const sky = hex(look.sky);
  const land = look.sea ? look.water : look.groundColour;
  return { ...PLAIN, near: fade(land, sky, 0.55), far: fade(land, sky, LAYERS.at(-1).haze - 0.15) };
}
