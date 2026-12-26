// Smooth movement. Characters still stand on whole tiles (that is what the rules, clicks and saves use), but a step
// takes time: it remembers the tile it left and the world tick it started on, so the views can draw a character
// part-way between two tiles instead of jumping. Paces are world ticks per tile at the street's real scale
// (one tile is 3 m): a walk, a run, a flight, a swim.
export const PACE = { walk: 2, run: 1, fly: 1, swim: 3, player: 1 };

// Moves `c` one step to (x, y), starting at world tick `frame` and lasting `ticks`. `motion` says how the step is
// taken ('walk', 'run', 'fly', 'swim', 'wadeIn', 'climbOut', 'row'), for the views to pose the character. `way` (game/solids.js route): the path between the tiles, round
// whatever stands there, and where the ground steps up or down on it.
export function startStep(c, x, y, frame, ticks, motion = 'walk', way = null) {
  c.step = { x: c.x, y: c.y, at: frame, ticks, motion, ...way };
  c.x = x;
  c.y = y;
}

// Whether `c` has finished its last step by world tick `frame` (and may take another).
export const stepDone = (c, frame) => !c.step || frame - c.step.at >= c.step.ticks;

// The point `k` (0…1) of the way along a path of [x, z] points.
export function alongPath(path, k) {
  const lengths = path.slice(1).map((p, n) => Math.hypot(p[0] - path[n][0], p[1] - path[n][1]));
  let left = k * lengths.reduce((a, b) => a + b, 0);
  for (let n = 0; n < lengths.length; n++) {
    if (left <= lengths[n] || n === lengths.length - 1) {
      const share = lengths[n] ? Math.min(1, left / lengths[n]) : 1;
      return path[n].map((v, axis) => v + (path[n + 1][axis] - v) * share);
    }
    left -= lengths[n];
  }
  return path[0];
}

const ease = (v) => {
  const s = Math.max(0, Math.min(1, v));
  return s * s * (3 - 2 * s);
};
const LEAP = [0.3, 0.7]; // a leap goes straight up until the first share of it, over, and down from the second
const CLIMB_FROM = 0.3; // share of the way to the edge walked before climbing starts

// The height share `k` along a step from height `from` to `to`. Where the ground steps (`step.edge`: the shares at
// which the body reaches the new tile and has left the old one) it climbs before the edge and drops after it, so
// nobody passes through the bank; without an edge it is a slope. With `step.over` it is a leap up to that height.
export function stepHeight(step, k, from, to) {
  if (step?.over !== undefined)
    return k < 0.5
      ? from + (step.over - from) * ease(k / LEAP[0])
      : step.over + (to - step.over) * ease((k - LEAP[1]) / (1 - LEAP[1]));
  if (!step?.edge) return from + (to - from) * k;
  const [reached, left] = step.edge;
  const share =
    to > from
      ? ease((k - reached * CLIMB_FROM) / (reached * (1 - CLIMB_FROM) || 1e-6))
      : ease((k - left) / ((1 - left) * (1 - CLIMB_FROM) || 1e-6));
  return from + (to - from) * share;
}

// Where `c` is at world time `t` (ticks, with a fraction): on its way from the step's start tile to its tile, k = 0…1.
// Standing, that is its place on the tile (`c.spot`, the point it stands on: beside a lamp rather than in it).
export function stepPosition(c, t) {
  const s = c.step;
  if (!s || (s.x === c.x && s.y === c.y)) {
    const [x, y] = c.spot ? c.spot.map((v) => v - 0.5) : [c.x, c.y];
    return { x, y, fromX: c.x, fromY: c.y, k: 1, moving: false };
  }
  const k = Math.max(0, Math.min(1, (t - s.at) / s.ticks));
  const [x, y] = s.path
    ? alongPath(s.path, s.over === undefined ? k : ease((k - LEAP[0]) / (LEAP[1] - LEAP[0]))).map(
        (v) => v - 0.5,
      )
    : [s.x + (c.x - s.x) * k, s.y + (c.y - s.y) * k];
  return { x, y, fromX: s.x, fromY: s.y, k, moving: k < 1 };
}
