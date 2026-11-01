// Mountains on a street's horizon: the real mountain ranges of its planet (the mountain tiles round the street's
// planet tile, each its own height from withPeaks) drawn as stepped peaks in their true direction, on a ring out past
// the fog (the 3D view draws them without fog, like the sky islands). Nearer ranges sit nearer on the ring and taller
// ones stand higher; snow from 60% up on the big ones; the colours fade toward the sky with distance and toward each
// peak's foot. A street with no mountains round it on its planet sees none. No DOM; nothing here is saved.
// Boxes are { x, y, z, w, h, d, kind, c } in the street's map tiles, as farLand.js boxes.
import { W, H, NAMES, hs, rng, streetFrame } from './world.js';
import { withPeaks, PEAK_MIN, PEAK_MAX } from './space.js';
import { getPlanetSea } from './coastalLine.js';

export const HORIZON = { near: 160, far: 260 }; // tiles from the street's middle (the camera's far limit is 400)
export const HORIZON_REACH = 6; // planet tiles out each way that show on the horizon
export const PEAK_HEIGHT = { min: 30, max: 80 }; // blocks
const STEPS = 7; // layers a peak steps in by
const SNOW_FROM = 0.6; // share of a peak's height where the snow starts…
const SNOW_PEAK = 40; // …on peaks at least this tall
const PEAKS_PER_TILE = 2;
const HAZE = { near: 0.08, far: 0.3 }; // how far a peak's colour has faded into the sky…
const FOOT_HAZE = 0.75; // …and how much more at its foot, which rises out of the hazy far land

const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const rgb = (c) => [16, 8, 0].map((s) => (parseInt(c.slice(1), 16) >> s) & 255);
// Colour c faded a share t of the way to colour to.
function fade(c, to, t) {
  const a = rgb(c),
    b = rgb(to);
  return hex(a.reduce((n, v, k) => (n << 8) | Math.round(v + (b[k] - v) * t), 0));
}

// The mountain tiles of the planet round the street at `seed`: { dx, dy, h } in planet tiles from its own tile.
export function nearbyMountains(seed) {
  const frame = streetFrame(seed);
  if (!frame.wrap) return []; // a map with no planet round it
  const planetG = withPeaks(getPlanetSea(frame.base, frame.wrap).planetG, frame.base);
  const px = Math.floor(frame.gx0 / W),
    py = Math.floor(frame.gy0 / H);
  const out = [];
  for (let dy = -HORIZON_REACH; dy <= HORIZON_REACH; dy++)
    for (let dx = -HORIZON_REACH; dx <= HORIZON_REACH; dx++) {
      const y = py + dy;
      if ((!dx && !dy) || y < 0 || y >= H) continue;
      const cell = planetG[y * W + ((((px + dx) % W) + W) % W)];
      if (cell.n === NAMES.mtn) out.push({ dx, dy, h: cell.h ?? PEAK_MIN });
    }
  return out;
}

// The peaks on the street's horizon as boxes, coloured from the street's look (rock, peakColour, sky).
export function horizonMountains(seed, look, rows = H) {
  const sky = hex(look.sky);
  const nearest = H,
    farthest = Math.hypot(HORIZON_REACH * W, HORIZON_REACH * H);
  const boxes = [];
  for (const m of nearbyMountains(seed)) {
    const r = rng(hs(`${seed}:range${m.dx},${m.dy}`));
    const away = Math.hypot(m.dx * W, m.dy * H);
    const t = (away - nearest) / (farthest - nearest); // 0 on the nearest planet tile, 1 at the reach
    const angle = Math.atan2(m.dy * H, m.dx * W);
    const tall = (m.h - PEAK_MIN) / (PEAK_MAX - PEAK_MIN);
    for (let k = 0; k < PEAKS_PER_TILE; k++) {
      const dist = HORIZON.near + t * (HORIZON.far - HORIZON.near) + (r() - 0.5) * 16;
      const a = angle + (r() - 0.5) * (W / Math.max(away, W)); // spread across the tile's width
      const height = PEAK_HEIGHT.min + (tall * 0.8 + r() * 0.2) * (PEAK_HEIGHT.max - PEAK_HEIGHT.min);
      const half = height * (0.3 + r() * 0.2);
      const haze = HAZE.near + t * (HAZE.far - HAZE.near);
      const x = W / 2 + Math.cos(a) * dist,
        z = rows / 2 + Math.sin(a) * dist;
      for (let i = 0; i < STEPS; i++) {
        const snowy = height >= SNOW_PEAK && (i + 1) / STEPS > SNOW_FROM;
        const w = 2 * half * (1 - i / STEPS);
        const low = (1 - i / (STEPS - 1)) ** 2; // 1 at the foot, 0 at the top
        const c = fade(snowy ? look.peakColour : look.rock, sky, haze + (1 - haze) * FOOT_HAZE * low);
        boxes.push({ x, y: (i * height) / STEPS, z, w, h: height / STEPS, d: w, kind: 'mountain', c });
      }
    }
  }
  return boxes;
}
