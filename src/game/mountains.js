// Mountains on a street's horizon, the way real distant mountains look: a panorama round the viewer (the 3D view
// keeps it centred on the camera and draws it behind everything, like a sky), so the ranges always sit on the
// horizon however high the camera goes. Its summits come from the planet's real mountain tiles round the street,
// each tile its own few peaks in its true direction (seeded by the tile, so neighbouring streets see the same peaks
// from their own side), in layers by distance: forested foothills in front, then near, middle and far ranges, each
// paler toward the sky like real haze, their feet sinking into the haze below the horizon. Peaks have concave slopes
// of their own steepness on each side, one side lit by the sun and the other in shadow; forest up to a ragged tree
// line, bare rock, and snow over a ragged snow line (no snow in deserts; volcanic worlds are rock to the foot).
// All sizes are angles in degrees above the horizon. A street with no mountains or hills round it sees none.
// No DOM; nothing here is saved.
import { W, H, NAMES, hs, rng, noise, streetFrame } from './world.js';
import { withPeaks, PEAK_MIN, PEAK_MAX } from './space.js';
import { getPlanetSea } from './coastalLine.js';

export const HORIZON_REACH = 6; // planet tiles out each way that show on the horizon
export const SLICES = 720; // directions round the viewer: half a degree each
export const FOOT = -10; // degrees: every range's foot reaches this far below the horizon, fading into the haze
export const SUN = Math.atan2(15, -20); // the street's sun direction on the ground (ui/three/env.js daylight)
// The layers, near to far: the highest a summit rises (`tilt`, degrees), how far the colours have faded into the
// sky (`haze`) and the planet distances (street tiles) whose mountains stand in it (`upTo`).
export const LAYERS = [
  { name: 'foothills', tilt: 3, haze: 0.12, upTo: Infinity },
  { name: 'near', tilt: 13, haze: 0.2, upTo: 100 },
  { name: 'middle', tilt: 8, haze: 0.38, upTo: 180 },
  { name: 'far', tilt: 5, haze: 0.56, upTo: Infinity },
];
const TREE_LINE = 0.3; // share of a layer's tilt where forest gives way to rock…
const SNOW_LINE = 0.55; // …and rock to snow
const RAGGED = 0.1; // how far those lines wander up and down, as a share of the tilt
const ROUGH = 0.12; // jagged detail along a ridge, as a share of its height
const SHADE = 0.32; // how much darker the side away from the sun is
const SNOW_SHADE = '#8a9cb8'; // snow in shadow turns blue-grey

const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const rgb = (c) => [16, 8, 0].map((s) => (parseInt(c.slice(1), 16) >> s) & 255);
// Colour c faded a share t of the way to colour to.
export function fade(c, to, t) {
  const a = rgb(c),
    b = rgb(to);
  return hex(a.reduce((n, v, k) => (n << 8) | Math.round(v + (b[k] - v) * t), 0));
}
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a)); // -π…π
const TAU = 2 * Math.PI;

// The planet round the street at `seed`, with mountain heights, or null when the street has no planet round it.
function planetOf(seed) {
  const frame = streetFrame(seed);
  if (!frame.wrap) return null;
  const g = withPeaks(getPlanetSea(frame.base, frame.wrap).planetG, frame.base);
  return { g, frame, px: Math.floor(frame.gx0 / W), py: Math.floor(frame.gy0 / H) };
}

// The mountain and hill tiles round the street: { dx, dy, tx, ty, n, h } (planet tiles from its own tile, and where).
function tilesAround(planet) {
  const out = [];
  for (let dy = -HORIZON_REACH; dy <= HORIZON_REACH; dy++)
    for (let dx = -HORIZON_REACH; dx <= HORIZON_REACH; dx++) {
      const ty = planet.py + dy,
        tx = (((planet.px + dx) % W) + W) % W;
      if ((!dx && !dy) || ty < 0 || ty >= H) continue;
      const cell = planet.g[ty * W + tx];
      if (cell.n === NAMES.mtn || cell.n === NAMES.hills)
        out.push({ dx, dy, tx, ty, n: cell.n, h: cell.h ?? PEAK_MIN });
    }
  return out;
}

// The mountain tiles of the planet round the street at `seed`: { dx, dy, h } in planet tiles from its own tile.
export function nearbyMountains(seed) {
  const planet = planetOf(seed);
  if (!planet) return [];
  return tilesAround(planet)
    .filter((t) => t.n === NAMES.mtn)
    .map(({ dx, dy, h }) => ({ dx, dy, h }));
}

// The peaks one planet tile raises, fixed by the tile (the same seen from any street): each { at, size, left,
// right, layer? } with `at` a share of the tile's width across it (-0.5…0.5), `size` 0…1 of its layer's tilt and the
// steepness of each side (degrees of rise per degree across); `layer` 0 puts it among the foothills. Mountains get
// 1–4 tall peaks (one main summit, lower shoulders) and a forested foothill; hills a few gentle swells.
export function tilePeaks(base, tx, ty, kind, h = PEAK_MIN) {
  const r = rng(hs(`${base}:peaks${tx},${ty}`));
  if (kind === NAMES.hills)
    return Array.from({ length: 1 + Math.floor(r() * 3) }, () => ({
      at: r() - 0.5,
      size: 0.4 + r() * 0.6,
      left: 0.15 + r() * 0.2,
      right: 0.15 + r() * 0.2,
      layer: 0,
    }));
  const tall = (h - PEAK_MIN) / (PEAK_MAX - PEAK_MIN);
  const count = 1 + Math.floor(r() * 2) + (tall > 0.5 ? 1 : 0) + (tall > 0.85 ? 1 : 0);
  const peaks = Array.from({ length: count }, (_, i) => ({
    at: r() - 0.5,
    size: (0.45 + 0.55 * tall) * (i ? 0.55 + r() * 0.35 : 0.85 + r() * 0.15),
    left: 0.5 + r() * 0.6,
    right: 0.5 + r() * 0.6,
  }));
  peaks.push({ at: r() - 0.5, size: 0.6 + r() * 0.4, left: 0.25, right: 0.25, layer: 0 });
  return peaks;
}

// A peak's height (degrees) `off` radians to its side: foothills swell, mountains taper with concave slopes that
// steepen toward the summit.
function peakAt(p, off) {
  const run = (Math.abs(off) * 180) / Math.PI;
  const x = (run * (off < 0 ? p.left : p.right)) / p.height;
  if (x >= 1) return 0;
  return p.layer === 0 ? p.height * (1 - x * x) : p.height * (1 - x) ** 1.4;
}

// The skyline round the street: per layer (far to near, the order they are drawn in) its slices, each { angle, top,
// lit, bands: [{ from, to, c, low? }] } in degrees, bottom band first; `low` is the colour at a band's bottom when it
// shades upward (the foot, out of the haze).
export function horizonSkyline(seed, look) {
  const planet = planetOf(seed);
  if (!planet) return [];
  const tiles = tilesAround(planet);
  if (!tiles.length) return [];
  const { base } = planet.frame;
  const sky = hex(look.sky);
  const peaksBy = LAYERS.map(() => []);
  for (const t of tiles) {
    const dist = Math.hypot(t.dx * W, t.dy * H);
    const dir = Math.atan2(t.dy * H, t.dx * W);
    const spread = Math.atan(W / 2 / dist) * 2; // the tile's width seen from here
    const mountainLayer = LAYERS.findIndex((l, i) => i > 0 && dist < l.upTo);
    for (const p of tilePeaks(base, t.tx, t.ty, t.n, t.h)) {
      const k = p.layer ?? mountainLayer;
      peaksBy[k].push({ ...p, layer: k, angle: dir + p.at * spread, height: p.size * LAYERS[k].tilt });
    }
  }
  const step = TAU / SLICES;
  const bare = look.biome === 'volcanic' || look.biome === 'desert'; // rock down to the foot
  const forest = bare ? look.rock : look.park[0];
  const snows = look.biome !== 'desert';
  const out = [];
  LAYERS.forEach((layer, k) => {
    const peaks = peaksBy[k];
    if (!peaks.length) return;
    const tops = new Array(SLICES).fill(0);
    for (const p of peaks) {
      // only the slices under the peak's slopes
      const reach = Math.ceil(((p.height / Math.min(p.left, p.right)) * Math.PI) / 180 / step) + 1;
      const middle = Math.floor(p.angle / step);
      for (let i = middle - reach; i <= middle + reach; i++) {
        const s = ((i % SLICES) + SLICES) % SLICES;
        tops[s] = Math.max(tops[s], peakAt(p, wrapAngle((s + 0.5) * step - p.angle)));
      }
    }
    tops.forEach((top, s) => {
      if (top) tops[s] = top * (1 + (noise(`${base}:rough${k}`, s, 0, 3, SLICES) - 0.5) * 2 * ROUGH);
    });
    const slices = [];
    tops.forEach((top, s) => {
      if (top < 0.05) return;
      const angle = (s + 0.5) * step;
      const rising = tops[(s + 1) % SLICES] - tops[(s + SLICES - 1) % SLICES];
      const lit = rising * Math.sin(angle - SUN) <= 0; // the slope faces the sun
      const tone = (c, shadow = '#000000') => fade(lit ? c : fade(c, shadow, SHADE), sky, layer.haze);
      const wobble = (noise(`${base}:lines${k}`, s, 0, 8, SLICES) - 0.5) * 2 * RAGGED * layer.tilt;
      const treeLine = k === 0 ? top : bare ? 0 : Math.min(top, TREE_LINE * layer.tilt + wobble);
      const snowLine = snows && k > 0 ? SNOW_LINE * layer.tilt + wobble : Infinity;
      const foot = fade(treeLine > 0 ? forest : look.rock, sky, layer.haze); // unshaded: no stripes in the haze
      const bands = [{ from: FOOT, to: 0, c: foot, low: sky }];
      if (treeLine > 0) bands.push({ from: 0, to: treeLine, c: tone(forest) });
      bands.push({ from: Math.max(0, treeLine), to: Math.min(top, snowLine), c: tone(look.rock) });
      bands.push({ from: snowLine, to: top, c: tone(look.peakColour, SNOW_SHADE) });
      slices.push({ angle, top, lit, bands: bands.filter((b) => b.to > b.from) });
    });
    out.push({ layer: layer.name, haze: layer.haze, slices });
  });
  return out.reverse();
}
