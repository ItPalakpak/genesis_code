// The lanes of winding roads (countryRoads.js) for the street traffic (traffic.js). A lane is a line of points; a vehicle's place on it is the
// distance driven along it, as on the straight lanes, so following, gaps and speeds need no rules of their own. Where the road's straight
// start meets it the lanes run on into each other (`on`), and vehicles go over from one to the other without noticing. Pure.
import { portRoadsOf, windingRoads } from './world.js';
import { stationLoops } from './portStations.js';

const CURVE = 'curve'; // such a lane's `axis`
export const isCurved = (lane) => lane.axis === CURVE;

// The curved lanes over a map of `cols` columns: `isThere(x, y)`: whether that tile is winding road on it. A road that runs off the map and
// back is a lane for each stretch: { axis, id, points [[x, y]], far (distance along it at each), length, open, junctions: [], ends }, `ends`:
// whether its start and its end are at the road's own ends rather than the map's edge.
export function curvedLanes(frame, cols, rows, isThere) {
  const lanes = [];
  for (const { id, points, width } of windingRoads(frame.base, frame.gx0, frame.gy0, cols, rows)) {
    const middle = points.map(([x, y]) => [x - frame.gx0, y - frame.gy0]);
    const isOn = middle.map(([x, y]) => x >= 0 && y >= 0 && x < cols && y < rows);
    for (let from = isOn.indexOf(true); from >= 0; from = isOn.indexOf(true, from)) {
      const next = isOn.indexOf(false, from);
      const to = next < 0 ? middle.length : next;
      const part = middle.slice(from, to);
      const at = part[Math.floor(part.length / 2)].map(Math.floor);
      if (part.length > 1 && isThere(...at))
        for (const way of [1, -1])
          for (let k = 0; k < width / 2; k++) {
            const ends = [from === 0, to === middle.length];
            lanes.push(laneOf(`${id}:${way}:${k}`, part, way, k + 0.5, way > 0 ? ends : ends.reverse()));
          }
      from = to;
    }
  }
  return lanes;
}
// The lanes round the stations where port highways end (portStations.js) whose whole loop is on the map: as curved lanes, from the way in's lane
// to the way out's, with `stops` (distances along them) where vehicles stand at the kerb.
export function stationLanes(frame, cols, rows) {
  const lanes = [];
  for (const route of portRoadsOf(frame.base))
    for (const { id, points, stops } of stationLoops(route)) {
      const local = points.map(([x, y]) => [mod(x - frame.gx0, frame.wrap || Infinity), y - frame.gy0]);
      if (!local.every(([x, y]) => x >= 0 && y >= 0 && x < cols && y < rows)) continue;
      lanes.push({ ...pathLane(id, local, [true, true]), stops });
    }
  return lanes;
}
const mod = (v, n) => (n === Infinity ? v : ((v % n) + n) % n);
function laneOf(id, middle, way, off, ends) {
  const line = way > 0 ? middle : middle.toReversed();
  const points = line.map(([x, y], k) => {
    const [a, b] = [line[Math.max(0, k - 1)], line[Math.min(line.length - 1, k + 1)]];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const long = Math.hypot(dx, dy);
    return [x - (dy / long) * off, y + (dx / long) * off]; // to the right of the way it goes
  });
  return pathLane(id, points, ends);
}
function pathLane(id, points, ends) {
  const far = [0];
  for (let k = 1; k < points.length; k++)
    far.push(far[k - 1] + Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1]));
  const length = far.at(-1);
  const open = new Array(Math.ceil(length)).fill(true);
  return { axis: CURVE, id, dir: 1, road: id, points, far, length, open, junctions: [], ends };
}

// Ties each curved lane to the straight ones it comes from and goes on into: `on` on a lane = [{ at, lane, p }], past `at` it goes on at p of
// `lane`. `laneAt(x, y, dx, dy)`: the straight lane heading that way at a spot, and where on it: { lane, p }.
export function joinLanes(curved, laneAt) {
  for (const lane of curved) {
    for (const [k, isEnd] of lane.ends.entries()) {
      if (!isEnd) continue;
      const { x, y, dir } = curvePoint(lane, k ? lane.length : 0);
      const [dx, dy] = dir.map(Math.round);
      const found = laneAt(x + (k ? dx : -dx) * 0.01, y + (k ? dy : -dy) * 0.01, dx, dy);
      if (!found) continue;
      const [from, to] = k ? [lane, found.lane] : [found.lane, lane];
      const [at, p] = k ? [lane.length, found.p] : [found.p, 0];
      (from.on ??= []).push({ at, lane: to, p });
      to.isFed = to === lane; // nobody comes in there from off the map
    }
  }
}
// Where lane goes on into another past p, with road all the way there: { at, lane, p } or null.
export function goingOn(lane, p) {
  if (!lane.on) return null;
  let best = null;
  for (const o of lane.on) if (o.at >= p - 1e-6 && !(best?.at < o.at)) best = o;
  if (!best) return null;
  for (let tile = Math.max(0, Math.floor(p)); tile < Math.floor(best.at); tile++)
    if (!lane.open[tile]) return null;
  return best;
}

// The place p along a curved lane, straight on past its ends: { x, y, dir }.
export function curvePoint({ points, far, length }, p) {
  let [low, high] = [0, points.length - 1];
  while (high - low > 1) {
    const k = (low + high) >> 1;
    if (far[k] <= p) low = k;
    else high = k;
  }
  if (p >= length) [low, high] = [points.length - 2, points.length - 1];
  const [a, b] = [points[low], points[high]];
  const long = far[high] - far[low];
  const dir = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
  return { x: a[0] + dir[0] * (p - far[low]), y: a[1] + dir[1] * (p - far[low]), dir };
}

// How far ahead of place `front` on a curved lane, up to `reach` tiles, the first of `people` [{ x, y }] stands in it; Infinity for nobody.
const IN_LANE = 0.6;
export function personOnCurve(lane, front, people, reach) {
  const { x, y } = curvePoint(lane, front);
  const near = people.filter((p) => Math.abs(p.x - x) < reach && Math.abs(p.y - y) < reach);
  if (!near.length) return Infinity;
  for (let d = 0; d <= reach; d += 0.5) {
    const at = curvePoint(lane, front + d);
    if (near.some((p) => Math.hypot(p.x - at.x, p.y - at.y) < IN_LANE)) return Math.max(0, d - 0.5);
  }
  return Infinity;
}

// The place on a curved lane nearest to a spot, and how far off that is: { p, off }.
export function nearestOn({ points, far }, x, y) {
  let best = { p: 0, off: Infinity };
  for (let k = 0; k < points.length; k++) {
    const off = Math.hypot(points[k][0] - x, points[k][1] - y);
    if (off < best.off) best = { p: far[k], off };
  }
  return best;
}
