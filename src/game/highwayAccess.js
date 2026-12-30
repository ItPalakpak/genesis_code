// Ways on and off an elevated highway between its interchanges (highways.js): round a crossing with a side road below, each way
// has a ramp down to the main road under the highway before the crossing and a ramp up from it after the crossing.
// Every highway has at most one such access from one main road to the next, in towns and in the country, picked from what
// every street of the planet sees the same; where a port highway (portRoutes.js) meets the highway's road, there. Planet-wide tiles;
// heights in blocks. No Three.js, tested.
import {
  hs,
  ROAD_EVERY_X,
  ROAD_EVERY_Y,
  isPortRoadTo,
  roadIndexOf,
  roadStart,
  roadWidth,
  roadWidthAt,
} from './world.js';
import { deckHalf } from './highwayLanes.js';
import { LANE, LANES, RAMP_W, pen, rampRun, withHeights } from './interchange.js';
import { ELEVATED_AT } from './subway.js';
import { SQUARE } from './roadPlan.js';

const TO_BOX = 5; // tiles between a ramp's foot and the crossing: room for those who wait at its lights
const BESIDE = 1.2; // tiles from the ground road's edge to the middle of a ramp: the pavement runs on between them
const OFF_DECK = 0.8; // tiles from the edge of the highway's deck to the middle of a ramp beside it, at the least
const BEFORE = 4.5; // tiles before a ramp leaves the deck, or past where it joins, without a lane that ends or begins
const LONGEST = 60; // tiles: more than any ramp
const SWEEP = 4; // tiles along for each tile a ramp swings aside: one long curve, never a kink
const OVER_ROAD = 2; // blocks a ramp is up where it passes over a side road: a truck and some air
const TRAINS_EVERY = 16; // roads from one elevated line to the next (elevated.js)

// The two ramps of one way, in its own frame (u along the way, w to its right of the highway's middle line), each with its foot at
// u = 0: { down, up }, lists of points { u, w, th, h, s }. `level`: the highway's deck; `aside`: how far out they run; `lane`:
// the middle of the ground road's outer lane; `outer`: the middle of the highway's.
export function accessRamps({ level, aside, lane, outer = LANE.outer }) {
  const [top, low] = [(aside - outer) * SWEEP, (aside - lane) * SWEEP];
  const run = rampRun(level);
  const long = top + run + low;
  const down = pen(-long, outer)
    .shift(top, aside - outer)
    .line(run)
    .shift(low, lane - aside).pts;
  const up = pen(0, lane)
    .shift(low, aside - lane)
    .line(run)
    .shift(top, outer - aside).pts;
  const [topLong, lowLong] = [lengthTo(down, -long + top), lengthTo(up, low)];
  return {
    down: withHeights(down, [
      [0, level],
      [topLong, level],
      [topLong + run, 0],
    ]),
    up: withHeights(up, [
      [0, 0],
      [lowLong, 0],
      [lowLong + run, level],
    ]),
  };
}
// How far along a path it is to the place `u`: a curve is a little longer than its stretch of road.
function lengthTo(pts, u) {
  let sum = 0;
  for (let i = 1; i < pts.length && pts[i].u <= u + 1e-6; i++)
    sum += Math.hypot(pts[i].u - pts[i - 1].u, pts[i].w - pts[i - 1].w);
  return sum;
}

// The accesses of one highway on `axis` along `line` (its middle), `from` … `to` along it: [{ at, from, to, ramps }], `at` being the
// middle of the crossing road and each ramp { way: 1 | -1, kind: 'down' | 'up', foot, pts } with `foot` its place along the
// highway. `nameOf(road)`: a crossing road's name, the same from every street. `isGround(p)`: whether there is dry level land,
// which every street sees the same: it picks the place. `isFree(p)`: whether anything built is in the way, which they may see
// differently: then there is no access, rather than one somewhere else. `deck`: the highway's lanes (highwayLanes.js).
export function accessesOn({ axis, line, from, to, level, base, deck, nameOf, isGround, isFree }) {
  const ns = axis === 'ns';
  const [own, across] = ns ? [ROAD_EVERY_X, ROAD_EVERY_Y] : [ROAD_EVERY_Y, ROAD_EVERY_X];
  const road = roadIndexOf(Math.floor(line), own);
  const mod = (v, n) => ((v % n) + n) % n;
  // a main road (a highway or a monorail may run on it) or one with suspended trains over it
  const hasLine = (i) => !mod(i, SQUARE) || mod(i, TRAINS_EVERY) === ELEVATED_AT[ns ? 'ew' : 'ns'];
  const widthOf = (i, side) => roadWidthAt(i, across, Math.floor(line + side * 4), base);

  // A ramp's points, from the deck's outermost lane as it is up there: no lane begins or ends just before the ramp leaves it (or past where it
  // joins), nor does the deck widen until the ramp is clear of it. null where there is no such place.
  const rampPts = (kind, foot, onward, groundHalf) => {
    const between = (a, b) => deck.range(Math.min(a, b), Math.max(a, b));
    const { most } = between(foot, foot + onward * LONGEST);
    for (let lanes = 2; lanes <= LANES.length; lanes++) {
      const outer = LANE[LANES[lanes - 1]];
      const widest = Math.max(lanes, Math.min(most, lanes + 1)); // the deck may widen further down the ramp
      const aside = Math.max(groundHalf + BESIDE, deckHalf(widest) + OFF_DECK);
      const pts = accessRamps({ level, aside, outer, lane: groundHalf - 0.5 })[kind];
      const joint = foot + onward * Math.abs(pts[0].u - pts.at(-1).u);
      const atJoint = between(joint + onward * BEFORE, joint - onward);
      const isClear = between(joint, joint - onward * (aside - outer) * SWEEP).most <= lanes;
      if (atJoint.least === lanes && atJoint.most === lanes && isClear) return pts;
    }
    return null;
  };

  const accessAt = (i) => {
    const at = roadStart(i, across) + roadWidth(i) / 2;
    const half = Math.max(roadWidth(i), widthOf(i, -1), widthOf(i, 1)) / 2;
    const ramps = [];
    const widths = new Set();
    for (const way of [1, -1])
      for (const kind of ['down', 'up']) {
        const onward = way * (kind === 'up' ? 1 : -1); // the way along the highway from the crossing to this ramp
        const foot = at + onward * (half + TO_BOX);
        const groundHalf = roadWidthAt(road, own, Math.floor(foot), base) / 2;
        widths.add(groundHalf);
        const pts = rampPts(kind, foot, onward, groundHalf);
        if (!pts) return null;
        ramps.push({ way, kind, foot, pts, side: ns ? -way : way, onward });
      }
    return { at, ramps, isEven: widths.size === 1, isPort: isPortRoadTo(base, across, i, road) };
  };
  const placeOf = (ramp, p) => {
    const [along, off] = [ramp.foot + ramp.way * p.u, line + ramp.side * p.w];
    return ns ? { gx: off, gy: along, rx: 1, ry: 0 } : { gx: along, gy: off, rx: 0, ry: 1 };
  };
  const fits = ({ ramps }) =>
    ramps.every((ramp) => {
      const end =
        ramp.foot + ramp.onward * Math.abs(ramp.pts[ramp.kind === 'up' ? ramp.pts.length - 1 : 0].u);
      const [lo, hi] = [Math.min(ramp.foot, end), Math.max(ramp.foot, end)];
      if (lo < from + 1 || hi > to - 1) return false;
      for (let i = roadIndexOf(Math.floor(lo), across) - 1; roadStart(i, across) - 1 <= hi; i++) {
        const middle = roadStart(i, across) + roadWidth(i) / 2;
        const reach = Math.max(hasLine(i) ? 4 : 0, widthOf(i, ramp.side) / 2) + RAMP_W / 2;
        if (middle + reach < lo || middle - reach > hi) continue;
        if (hasLine(i)) return false;
        if (!widthOf(i, ramp.side)) continue; // that road has a gap here
        const over = ramp.pts.filter((p) => Math.abs(ramp.foot + ramp.way * p.u - middle) <= reach);
        if (over.some((p) => p.h < OVER_ROAD)) return false;
      }
      return ramp.pts.every((p, n) => n % 3 || isGround(placeOf(ramp, p)));
    });

  const out = [];
  const first = Math.floor(roadIndexOf(Math.floor(from), across) / SQUARE) * SQUARE;
  for (let main = first; roadStart(main, across) < to; main += SQUARE) {
    const roll = (i) => hs(`${nameOf(main)}:access:${i - main}`);
    const isCrossed = (i) => widthOf(i, -1) > 0 || widthOf(i, 1) > 0;
    const found = Array.from({ length: SQUARE - 1 }, (_, k) => main + k + 1)
      .filter((i) => !hasLine(i))
      .sort((a, b) => isCrossed(b) - isCrossed(a) || roll(a) - roll(b)) // where a side road leads on, if there is one
      .map(accessAt)
      .filter(Boolean);
    // best where a port highway (portRoutes.js) meets it, then where the road below is as wide before the crossing as past it: else one
    // way down comes to a lane that soon ends, and one way up starts from a lane that has only begun
    const access =
      found.find((a) => a.isPort && fits(a)) ?? found.find((a) => a.isEven && fits(a)) ?? found.find(fits);
    if (!access || !access.ramps.every((r) => r.pts.every((p, n) => n % 3 || isFree(placeOf(r, p)))))
      continue;
    const ends = access.ramps.map((r) => r.foot + r.onward * Math.abs(r.pts[0].u - r.pts.at(-1).u));
    out.push({ ...access, from: Math.min(...ends), to: Math.max(...ends) });
  }
  return out;
}
