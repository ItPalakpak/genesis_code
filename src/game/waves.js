// The waves of a street's sea. Out at sea several swells of their own length, height and direction add up; near land they turn
// to the shore, rise, break and run up the beach. For show only, like the tide (tide.js). three/waves.js writes the same sums for
// the graphics card from the numbers here: change both together.
// Units: tiles across, in the scene's place; heights in blocks (3 m) from the sea's level; time in seconds.
import { NAMES } from './world.js';

export const LOOP = 240; // seconds after which the sea repeats itself: every wave fits in a whole number of times
// `long`: tiles from crest to crest; `beats`: waves in a LOOP, as deep water has them (51 m: one in 5.7 s); `toward`: degrees.
export const SWELLS = [
  { long: 17, high: 0.09, toward: 20, beats: 42 },
  { long: 11, high: 0.06, toward: 58, beats: 52 },
  { long: 7.4, high: 0.04, toward: -17, beats: 64 },
  { long: 5.1, high: 0.025, toward: 83, beats: 77 },
];
export const SHORE = {
  reach: 6, // tiles from land where the swells begin to turn to it
  turned: 1.5, // …and where they have
  long: 3.6, // crest to crest: shorter than at sea, as shallow water slows them
  beats: 40,
  runUp: 0.13, // how high they climb the beach
  peak: 0.19, // how high they stand before they break
  lean: 0.5, // they come up fast and slide back slowly
};
export const WAVE_MAX = SWELLS.reduce((sum, { high }) => sum + high, 0); // with the highest tide they stay under a bridge's deck
const SHELTER = { waters: 0.5 }; // the open water before a port; the rest of a port has HARBOUR
const HARBOUR = 0.15;
const STILL = new Set(['ice']);
const PACE = { lava: { speed: 0.25, high: 0.4 } }; // thick: slow and low

const TURN = Math.PI * 2;
const rise = (from, to, v) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

export const hasWaves = (liquid = 'water') => !STILL.has(liquid);
export const wavePace = (liquid) => PACE[liquid] ?? { speed: 1, high: 1 };

// How much of the sea's waves a water tile gets, 0 (a canal, ice) to 1.
export function openness(cell) {
  if (cell.n !== NAMES.water || !cell.label || cell.label === 'canal' || !hasWaves(cell.liquid)) return 0;
  return cell.port ? (SHELTER[cell.port] ?? HARBOUR) : 1;
}

const swellAt = (x, y, time) =>
  SWELLS.reduce((sum, { long, high, toward, beats }) => {
    const angle = (toward * Math.PI) / 180;
    const along = (x * Math.cos(angle) + y * Math.sin(angle)) / long;
    return sum + high * Math.sin(TURN * (along - (beats * time) / LOOP));
  }, 0);

// Where in its wave the water is, `far` tiles from land. The bends keep a beach from breaking all at once.
const shorePhase = (x, y, far, time) =>
  TURN * (far / SHORE.long + (SHORE.beats * time) / LOOP) +
  1.3 * Math.sin(x * 0.21 + y * 0.13) +
  0.9 * Math.sin(y * 0.27 - x * 0.11);

// Where in its wave a crest is, for whoever draws foam.
export const CREST = 1.2;
// How far from land the next wave to break there has its crest: the nearest one, 0 to SHORE.long tiles out.
export function crestFrom(x, y, time) {
  const waves = (CREST - shorePhase(x, y, 0, time)) / TURN;
  return SHORE.long * (waves - Math.floor(waves));
}

// The sea's height at one spot. `far`: tiles to the nearest land; `open`: see openness.
export function waveAt(x, y, { far, open }, time) {
  if (!open) return 0;
  const phase = shorePhase(x, y, far, time);
  const high = SHORE.runUp + (SHORE.peak - SHORE.runUp) * rise(0, SHORE.turned, far);
  const breaker = high * Math.sin(phase + SHORE.lean * Math.sin(phase));
  const swell = swellAt(x, y, time);
  return open * (breaker + (swell - breaker) * rise(SHORE.turned, SHORE.reach, far));
}

// The height as it is drawn, at (u, v) of the tile whose corner is (x, y): worked out at the tile's four corners and blended
// between them. Meshes of any fineness so agree along a tile's edges, and no cracks open. `corners`: far and open at each.
// `isSquare`: a tile of open water, drawn as two flat triangles (three/smoothStreet.js).
export function waveIn(x, y, u, v, corners, time, isSquare = false) {
  const [a, b, c, d] = corners.map((coast, k) => waveAt(x + (k % 2), y + (k >> 1), coast, time));
  if (isSquare) return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

// How something afloat lies on the waves: { rise, east, south }, blocks up and the slopes of its deck. A hull rests on all the
// water under it, so a long ship hardly feels what tosses a boat. `heightAt(x, y)`: the waves; `heading`: 0 = east, π/2 = south.
const APART = 4; // tiles between the spots asked along a hull
export function rideOn(heightAt, { x, y, heading = 0, len, beam }) {
  const [c, s] = [Math.cos(heading), Math.sin(heading)];
  const spots = Math.max(2, Math.ceil(len / APART) + 1);
  let rise = 0,
    lever = 0,
    turn = 0;
  for (let k = 0; k < spots; k++) {
    const along = len * (k / (spots - 1) - 0.5);
    const h = heightAt(x + c * along, y + s * along);
    rise += h / spots;
    turn += h * along;
    lever += along * along;
  }
  const ahead = turn / lever;
  const side = beam / 2;
  const aside = (heightAt(x - s * side, y + c * side) - heightAt(x + s * side, y - c * side)) / beam;
  return { rise, east: ahead * c - aside * s, south: ahead * s + aside * c };
}

// How far from land every corner of a w × h block of tiles is, in tiles, SHORE.reach at most. `isLand(x, y)` is asked for the
// tiles round it too, so blocks side by side agree. Returns (x, y) → tiles, for x 0…w and y 0…h.
export function landDistance(w, h, isLand) {
  const most = SHORE.reach;
  const wide = w + 1 + most * 2;
  const deep = h + 1 + most * 2;
  const far = new Float32Array(wide * deep).fill(most);
  // Plain loops: this runs thousands of times for every cell of a street.
  const nearer = (x, y, long) => {
    if (x >= 0 && y >= 0 && x < wide && y < deep && far[y * wide + x] > long) far[y * wide + x] = long;
  };
  for (let j = 0; j <= deep; j++)
    for (let i = 0; i <= wide; i++) {
      if (!isLand(i - most - 1, j - most - 1)) continue;
      nearer(i - 1, j - 1, 0);
      nearer(i, j - 1, 0);
      nearer(i - 1, j, 0);
      nearer(i, j, 0);
    }
  // two sweeps, each corner telling those still to come: across a tile's side 1, across the tile √2
  const tell = (x, y, step) => {
    const own = far[y * wide + x];
    if (own >= most) return;
    nearer(x + step, y, own + 1);
    nearer(x, y + step, own + 1);
    nearer(x + step, y + step, own + Math.SQRT2);
    nearer(x - step, y + step, own + Math.SQRT2);
  };
  for (let y = 0; y < deep; y++) for (let x = 0; x < wide; x++) tell(x, y, 1);
  for (let y = deep - 1; y >= 0; y--) for (let x = wide - 1; x >= 0; x--) tell(x, y, -1);
  return (x, y) => far[(y + most) * wide + x + most];
}
