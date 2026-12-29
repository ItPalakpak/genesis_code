// The winding roads of open country: each takes the place of a way of the road plan (roadPlan.js), from one junction to the next, in one
// long curve. It leaves both junctions straight, on the first STUB tiles of the road grid's own road there, so junctions, lights and corners are
// like any other's. Pure: works in tiles from the middle of the crossing at the north-west corner of a square between main roads.
import { hs, rng } from './world.js';
import { SHAPES, curveBetween, pointsAlong } from './winding.js';

export const STUB = 14; // tiles of straight road from the middle of a junction: room to stop, to queue and to turn off
const WIDTHS = { narrow: 2, wide: 4 };
const WIDE_SHARE = 0.5; // of the winding roads that may have four lanes
export const TRIES = 40; // curves looked at for a way, the wildest first
export const LEAST_WAY = 30; // tiles from stub to stub: a shorter one just runs straight
export const MIN_RADIUS = 16; // two buses that meet there keep clear of each other
export const SWING = [0.14, 0.32]; // of the way's length: how far it swings aside at least and at most…
export const MOST_SWING = 70; // …and in tiles
const PULLS = [0.7, 1.3];
export const CLEAR = { road: 9, main: 12, stack: 32 }; // tiles between its middle line and that of any other road, and from where two highways cross
const APART = 30; // tiles along it from where it must keep clear of itself
const KINDS = Object.values(SHAPES);

const toSpan = (v, a, b) => Math.max(Math.min(a, b) - v, v - Math.max(a, b), 0);
const isNear = ([ax, ay], [bx, by], far) => Math.abs(ax - bx) < far && Math.abs(ay - by) < far && Math.hypot(ax - bx, ay - by) < far; // prettier-ignore

// Returns planSquare's `wind` for a square: `xs`, `ys`: the middle lines of its roads, main roads first and last; `stacks` [[x, y]]: where two
// highways may cross; `isLand(x, y, half)`: dry level land with room for a road that wide.
export function winder({ seed, xs, ys, stacks, isLand }) {
  const [east, south] = [xs.at(-1), ys.at(-1)];
  const isInside = ([x, y]) =>
    x > CLEAR.main && y > CLEAR.main && x < east - CLEAR.main && y < south - CLEAR.main;
  const isOffStacks = ([x, y]) =>
    stacks.every(([sx, sy]) => Math.max(Math.abs(x - sx), Math.abs(y - sy)) > CLEAR.stack);
  const isOffRoads = ([x, y], stay) =>
    stay.every(({ axis, road, m }) => {
      const [across, along] = axis === 'x' ? [x - xs[road], toSpan(y, ys[m], ys[m + 1])] : [y - ys[road], toSpan(x, xs[m], xs[m + 1])]; // prettier-ignore
      return Math.hypot(across, along) >= CLEAR.road;
    });

  // The curves to try for a way, as they are asked for: [points, or null for one that bends too tight]. The plan asks again for most ways.
  const drafts = new Map();
  const draftsOf = (id, make) => {
    if (!drafts.has(id)) drafts.set(id, { r: rng(hs(`${seed}:${id}`)), list: [] });
    const { r, list } = drafts.get(id);
    return (n) => {
      while (list.length <= n) list.push(make(r, 1 - list.length / TRIES));
      return list[n];
    };
  };

  return ({ ends, stretches }, stay, curves) => {
    const [from, to] = ends.map(({ x, y, dx, dy }) => ({ x: xs[x] + dx * STUB, y: ys[y] + dy * STUB }));
    const long = Math.hypot(to.x - from.x, to.y - from.y);
    const byGrid = stretches.reduce((sum, { axis, m }) => sum + (axis === 'x' ? ys[m + 1] - ys[m] : xs[m + 1] - xs[m]), 0) - 2 * STUB; // prettier-ignore
    if (byGrid < LEAST_WAY || long < 2 * MIN_RADIUS) return null;
    const id = ends.map((e) => [e.x, e.y, e.dx, e.dy]).join(':');
    const isWide = ends.every((e) => e.isWide) && rng(hs(`${seed}:wide:${id}`))() < WIDE_SHARE;
    const width = isWide ? WIDTHS.wide : WIDTHS.narrow;
    const stubs = ends.map((e) =>
      Array.from({ length: STUB / 2 }, (_, k) => [xs[e.x] + e.dx * 2 * k, ys[e.y] + e.dy * 2 * k]),
    );
    const others = curves.flatMap((c) => [...c.points, ...c.stubs.flat()]);
    if (![from, to].every((p) => isOffStacks([p.x, p.y]) && isLand(p.x, p.y, width / 2))) return null;
    if (stubs.flat().some((p) => curves.some((c) => c.points.some((q) => isNear(p, q, CLEAR.road)))))
      return null;
    const draft = draftsOf(id, (r, calm) => {
      const swing = Math.min(MOST_SWING, long * (SWING[0] + r() * (SWING[1] - SWING[0]))) * calm;
      const pull = ((PULLS[0] + r() * (PULLS[1] - PULLS[0])) * byGrid) / long;
      const curve = curveBetween({
        from,
        to,
        out: [ends[0].dx, ends[0].dy],
        into: [-ends[1].dx, -ends[1].dy],
        aside: swing * (r() < 0.5 ? 1 : -1),
        shape: KINDS[Math.floor(r() * KINDS.length)],
        pull,
      });
      const points = pointsAlong(curve, byGrid, 1);
      return isSweeping(points) ? points : null;
    });
    for (let n = 0; n < TRIES; n++) {
      const points = draft(n);
      const isClear =
        points &&
        points.every(
          (p, k) =>
            k % 4 ||
            (isInside(p) &&
              isOffStacks(p) &&
              isOffRoads(p, stay) &&
              !others.some((q) => isNear(p, q, CLEAR.road))),
        ) &&
        points.every((p, k) => k % 3 || isLand(...p, width / 2));
      if (isClear) return { points, width, stubs, ends };
    }
    return null;
  };
}

// Whether a line nowhere bends tighter than MIN_RADIUS nor comes back beside itself.
const OVER = 4; // points a bend is measured over
function isSweeping(points) {
  const headingAt = (k) => Math.atan2(points[k + 1][1] - points[k][1], points[k + 1][0] - points[k][0]);
  for (let k = 0; k + OVER + 1 < points.length; k += 2) {
    const turn = headingAt(k + OVER) - headingAt(k);
    if (Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > OVER / MIN_RADIUS) return false;
  }
  for (let a = 0; a < points.length; a += 4)
    for (let b = a + APART; b < points.length; b += 4)
      if (isNear(points[a], points[b], CLEAR.road)) return false;
  return true;
}

// How far the tiles of a winding road and beside it lie from its middle line, as far as `reach` tiles: calls visit(x, y, distance).
export function eachTileBy(points, reach, visit) {
  const far = new Map();
  for (const [px, py] of points)
    for (let y = Math.floor(py - reach); y <= py + reach; y++)
      for (let x = Math.floor(px - reach); x <= px + reach; x++) {
        const d = Math.hypot(x + 0.5 - px, y + 0.5 - py);
        const id = (y + 64) * 4096 + x + 64;
        if (d <= reach && !(far.get(id) <= d)) far.set(id, d);
      }
  for (const [id, d] of far) visit((id % 4096) - 64, Math.floor(id / 4096) - 64, d);
}
