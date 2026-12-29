// The winding roads of a sky island's open country (islandLand.js), by the ground's rules (countryRoads.js): a straight run of
// road from one junction to the next, out of town, swings aside in one long curve between the two, S, U or a wave. It leaves
// both ends straight, on the first STUB blocks of the grid's own road, so junctions, corners and turns know nothing new, never
// bends tighter than the ground's MIN_RADIUS, and keeps CLEAR of every other road. The road keeps its cells and nodes: a
// curve only moves what lies on it aside (`bend`), so traffic keeps its timetable and people their pavement. Pure sums.
import { hs, rng } from './world.js';
import { SHAPES } from './winding.js';
import { STUB, TRIES, LEAST_WAY, MIN_RADIUS, SWING, MOST_SWING, CLEAR } from './countryRoads.js';
import { SIDEWALK_W } from './structures.js';

const KINDS = Object.values(SHAPES);
const STEP = 1; // blocks between the points a curve is looked at, and drawn, by
const MOST = 40; // blocks a curve swings aside at most: an island is not the ground's open country
const LEAST = 4; // blocks: a smaller swing is not worth the curve, and looks like a kink
export const reachOf = (width) => width / 2 + SIDEWALK_W + 1.5; // blocks to the side of its middle line that a curve moves

// How far aside the middle line of `wind` lies at `u` along its run, and how steeply it goes aside there: [off, slope].
function sideOf({ a0, a1, aside, shape }, u) {
  if (u <= a0 || u >= a1) return [0, 0];
  const long = a1 - a0;
  const t = (u - a0) / long;
  const h = 1e-4;
  return [aside * shape(t), (aside * (shape(t + h) - shape(t - h))) / (2 * h * long)];
}

// Where a place `v` blocks to the right-hand (+z or +x) side of the run's straight line at `u` along it lies once the road winds: [x, z].
export function onWind(wind, u, v) {
  const [off, slope] = sideOf(wind, u);
  const s = Math.hypot(1, slope);
  return wind.axis === 'x'
    ? [u - (slope * v) / s, wind.at + off + v / s]
    : [wind.at + off + v / s, u - (slope * v) / s];
}

// The radius of the tightest bend of a curve, in blocks.
function tightest(wind) {
  let least = Infinity;
  for (let u = wind.a0; u <= wind.a1; u += 1) {
    const [, s0] = sideOf(wind, u - 0.5);
    const [, s1] = sideOf(wind, u + 0.5);
    const bend = Math.abs(s1 - s0) / Math.hypot(1, (s0 + s1) / 2) ** 3;
    if (bend > 0) least = Math.min(least, 1 / bend);
  }
  return least;
}

// A curve for one straight run, or null where none fits: `run` { id, axis ('x': it runs east-west along z = at; 'z': north-south
// along x = at), at, u0, u1 (its ends, the middles of its two junctions), width }; `isLand(x, z)`: level dry open land; `isOff(x, z)`:
// clear of every other road and curve.
export function windRun(seed, run, isLand, isOff) {
  const [a0, a1] = [run.u0 + STUB, run.u1 - STUB];
  const long = a1 - a0;
  if (long < LEAST_WAY) return null;
  const r = rng(hs(`${seed}:wind:${run.id}`));
  const reach = reachOf(run.width);
  for (let n = 0; n < TRIES; n++) {
    const calm = 1 - n / TRIES; // the wildest first
    const swing = Math.min(MOST_SWING, MOST, long * (SWING[0] + r() * (SWING[1] - SWING[0]))) * calm;
    const wind = { ...run, a0, a1, reach, aside: swing * (r() < 0.5 ? 1 : -1), shape: KINDS[Math.floor(r() * KINDS.length)] }; // prettier-ignore
    if (swing < LEAST) break;
    if (tightest(wind) < MIN_RADIUS) continue;
    let fits = true;
    // where it has hardly left the grid's line it still lies on the old road
    for (let u = a0; u <= a1 && fits; u += STEP)
      fits = Math.abs(sideOf(wind, u)[0]) < 0.25 || ([-reach, 0, reach].every((v) => isLand(...onWind(wind, u, v))) && isOff(...onWind(wind, u, 0))); // prettier-ignore
    if (fits) return { ...wind, points: pointsOf(wind) };
  }
  return null;
}

// The middle line of a curve from stub to stub, every STEP blocks: [x, z].
const pointsOf = (wind) => {
  const out = [];
  for (let u = wind.a0; u <= wind.a1; u += STEP) out.push(onWind(wind, u, 0));
  return out;
};

// Squares of CELL blocks → the curves whose reach falls in them, for quick looking up.
function indexOf(winds, cell) {
  const by = new Map();
  const add = (x, z, wind) => {
    const id = Math.floor(x / cell) + ',' + Math.floor(z / cell);
    if (!by.has(id)) by.set(id, new Set());
    by.get(id).add(wind);
  };
  for (const wind of winds)
    for (let u = wind.u0; u <= wind.u1; u += cell / 2)
      for (const v of [-wind.reach - 1, wind.reach + 1]) {
        const [x, z] = wind.axis === 'x' ? [u, wind.at + v] : [wind.at + v, u];
        add(x, z, wind);
      }
  return (x, z) => by.get(Math.floor(x / cell) + ',' + Math.floor(z / cell)) ?? [];
}

// `bend(x, z)`: where something on the straight line of a winding road, or on its pavement, is once the road winds: { x, z }. Anything
// else stays where it is.
export function bender(winds, cell) {
  if (!winds.length) return (x, z) => ({ x, z });
  const near = indexOf(winds, cell);
  return (x, z) => {
    for (const wind of near(x, z)) {
      const [u, v] = wind.axis === 'x' ? [x, z - wind.at] : [z, x - wind.at];
      if (u > wind.a0 && u < wind.a1 && Math.abs(v) <= wind.reach) {
        const [bx, bz] = onWind(wind, u, v);
        return { x: bx, z: bz };
      }
    }
    return { x, z };
  };
}

// `isOnWinding(x, z, hx, hz)`: whether a rectangle (middle, half sizes) reaches onto a winding road or its pavement, where it has left the
// grid's line (before that it is the grid's own road, which the cells beside keep off already).
export function onWinding(winds, cell) {
  if (!winds.length) return () => false;
  const by = new Map();
  for (const wind of winds)
    for (const [x, z] of wind.points) {
      if (Math.abs(wind.axis === 'x' ? z - wind.at : x - wind.at) < 0.25) continue; // still on the grid's own road
      const id = Math.floor(x / cell) + ',' + Math.floor(z / cell);
      if (!by.has(id)) by.set(id, []);
      by.get(id).push({ x, z, keep: wind.width / 2 + SIDEWALK_W + 0.3 });
    }
  return (x, z, hx = 0, hz = 0) => {
    const [i0, i1, j0, j1] = [x - hx - 4, x + hx + 4, z - hz - 4, z + hz + 4].map((v) =>
      Math.floor(v / cell),
    );
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++)
        for (const p of by.get(i + ',' + j) ?? []) {
          const [dx, dz] = [Math.max(0, Math.abs(p.x - x) - hx), Math.max(0, Math.abs(p.z - z) - hz)];
          if (Math.hypot(dx, dz) < p.keep) return true;
        }
    return false;
  };
}

export { CLEAR, STUB, MIN_RADIUS };
