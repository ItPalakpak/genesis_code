// Roundabouts (Rex, 2027-01-02): some crossings of side streets, in town and out in the country, are roundabouts. Cars go round
// a planted island in the middle, counter-clockwise as right-hand traffic does, and leave by the arm they want. Only a crossing
// of four arms whose corners have the 12 m curve (corners.js) has the room: the island and the ring round it lie in the open
// middle those curves leave. The lights stay, on the crossings of the arms, so people on foot cross as safely as anywhere.
// Pure, no DOM: which crossings (isRoundaboutSpot), their size (ringOf), the way round (ringPath, ringPose) and what is drawn
// (roundaboutBoxes). Tiles (3 m), x east and y south, as the rest of the street.
import { MAIN_EVERY, hs, plainBase } from './world.js';

const SHARE = { town: 1 / 2, country: 2 / 3 }; // of the crossings that have the room
const NO_RING = { every: 16, at: 4 }; // east-west roads with a railway over them (world.js HAS_TRAINS, subway.js ELEVATED_AT.ew)
const MARGIN = 0.2; // tiles between the ring's outer edge and the nearest corner's kerb
const RING = { least: 1.5, most: 2.4 }; // tiles across the ring's road: one lane, two on wide roads
const ISLAND_LEAST = 1; // tiles: the island's radius at the least
const mod = (v, n) => ((v % n) + n) % n;

// Whether the crossing of north-south road i and east-west road j on planet `base` is one that is a roundabout where it has
// the room. `isTown`: it stands among buildings. Main roads keep their crossings: highways, railways and subways run along them.
export function isRoundaboutSpot(base, i, j, isTown) {
  if (mod(i, MAIN_EVERY) === 0 || mod(j, MAIN_EVERY) === 0) return false;
  if (mod(j, NO_RING.every) === NO_RING.at) return false;
  const roll = hs(`${plainBase(base)}:roundabout:${i},${j}`) / 4294967296;
  return roll < SHARE[isTown ? 'town' : 'country'];
}

// The ring of a roundabout whose open middle reaches `room` tiles from its middle: { outer, island, middle, width }, or null where
// that is too small.
export function ringOf(room) {
  const outer = room - MARGIN;
  const width = Math.max(RING.least, Math.min(RING.most, outer / 2));
  const island = outer - width;
  if (island < ISLAND_LEAST) return null;
  return { outer, island, width, middle: island + width * 0.55 };
}

// How far past its middle, along an arm, the way round a roundabout begins and ends: from there on it leaves the lane.
export const zoneOf = (round) => round.outer + 1;

// The way round roundabout `round` with its middle at (cx, cy), in from heading `from` ([dx, dy], a unit step of the grid) on a lane
// `inOff` tiles right of the middle and out along heading `to` on a lane `outOff` right of it (`isLong`: for a bus or a truck): [x, y] points from zoneOf before the
// middle to as far past it, a smooth curve, and its length. Round the island it keeps the island on its left.
const SMOOTH = 3; // rounds of corner cutting
const ARC_STEP = Math.PI / 16;
const SLIP = 0.35; // radians round the ring…
const LEAD = 0.8; // …and tiles along the lane, over which it bears on or off
const CLEAR_IN = 0.7; // tiles from the island's kerb to the middle of the lane next to it…
const LONG_IN = 0.95; // …for a bus or a truck
const SPACING = 1.15; // tiles between the middles of two lanes side by side on the ring: room for a bus beside a car
const CLEAR_OUT = 0.35; // …and from the outer lane's middle to the ring's outer edge
export function ringPath(cx, cy, round, from, to, inOff, outOff, isLong = false) {
  const zone = zoneOf(round);
  // each lane keeps its place on the ring: the one next to the middle line goes round nearest the island; a bus or a truck a little
  // further out, its long body clear of the island's kerb
  const radiusOf = (off) =>
    Math.min(
      round.outer - CLEAR_OUT,
      round.island + Math.max(isLong ? LONG_IN : CLEAR_IN, CLEAR_IN + (off - 0.5) * SPACING),
    );
  const [rIn, rOut] = [radiusOf(inOff), radiusOf(outOff)];
  const right = ([dx, dy]) => [-dy, dx]; // a heading's right hand (y runs south)
  const lineAt = ([dx, dy], off, along) => {
    const [rx, ry] = right([dx, dy]);
    return [cx + dx * along + rx * off, cy + dy * along + ry * off];
  };
  // where a lane meets the ring: `along` < 0 on the way in, > 0 on the way out
  const meet = (heading, off, r, way) => {
    const along = way * Math.sqrt(Math.max(0, r * r - off * off));
    const [x, y] = lineAt(heading, off, along);
    return { x, y, a: Math.atan2(y - cy, x - cx), along };
  };
  const inAt = meet(from, inOff, rIn, -1);
  const outAt = meet(to, outOff, rOut, 1);
  // round with the angle falling: counter-clockwise as the map is seen, y running south
  // (it bears round onto the ring a little way past where its lane meets it, and off it a little before the lane out: no sharp swerve)
  const [start, end] = [inAt.a - SLIP, outAt.a + SLIP];
  let turn = start - end;
  while (turn <= 0.05) turn += 2 * Math.PI;
  const points = [lineAt(from, inOff, -zone), lineAt(from, inOff, inAt.along - LEAD)];
  for (let k = 0, n = Math.max(2, Math.ceil(turn / ARC_STEP)); k <= n; k++) {
    const a = start - (turn * k) / n;
    const r = rIn + ((rOut - rIn) * k) / n;
    points.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  points.push(lineAt(to, outOff, outAt.along + LEAD), lineAt(to, outOff, zone));
  const line = smooth(points, SMOOTH);
  let length = 0;
  const at = [0];
  for (let k = 1; k < line.length; k++)
    at.push((length += Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1])));
  // where it leaves its lane and comes onto the next, along each from the middle: outside those it is on the lane, as the rules have it
  const [onAt, offAt] = [inAt.along - LEAD, outAt.along + LEAD];
  return { points: line, at, length, zone, onAt, offAt, arc: [zone + onAt, length - (zone - offAt)] };
}
// Corner cutting (Chaikin): each round turns every bend into two gentler ones; the ends stay where they are.
function smooth(points, rounds) {
  let line = points;
  for (let n = 0; n < rounds; n++) {
    const next = [line[0]];
    for (let k = 0; k < line.length - 1; k++) {
      const [a, b] = [line[k], line[k + 1]];
      next.push(
        [0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]],
        [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]],
      );
    }
    next.push(line.at(-1));
    line = next;
  }
  return line;
}

// How far along ringPath `path` a vehicle is drawn that the rules have `past` tiles past the middle along its lane (in, before
// the middle; out, after): on its lanes' lines as far as it keeps to them, and between, round the ring at the same pace.
export function ringAlong(path, past) {
  const { onAt, offAt, arc, zone } = path;
  if (past <= onAt) return past + zone;
  if (past >= offAt) return arc[1] + past - offAt;
  const k = past < 0 ? (0.5 * (past - onAt)) / -onAt : 0.5 + (0.5 * past) / offAt;
  return arc[0] + k * (arc[1] - arc[0]);
}
// How much further the way round is than the rules count for it, where it leaves the lanes.
export const ringStretch = (path) => (path.arc[1] - path.arc[0]) / (path.offAt - path.onAt);

// The place `d` along a ringPath (0 … its length), facing the way it goes: { x, y, yaw }.
export function ringPose(path, d) {
  const { points, at } = path;
  const s = Math.max(0, Math.min(path.length, d));
  let k = 1;
  while (k < at.length - 1 && at[k] < s) k++;
  const [a, b] = [points[k - 1], points[k]];
  const span = at[k] - at[k - 1] || 1;
  const f = (s - at[k - 1]) / span;
  return {
    x: a[0] + (b[0] - a[0]) * f,
    y: a[1] + (b[1] - a[1]) * f,
    yaw: Math.atan2(b[1] - a[1], b[0] - a[0]),
  };
}

// What a roundabout looks like, as roads.js boxes in the street's tiles ({ x, y (bottom), z, w, h, d, yaw, mat, c }), with its middle at
// (x, z): a planted island in a kerb, a stone plinth with a lamp on it in the middle, and a dashed line round the ring's outer edge,
// where those coming in give way.
const STRIPS = 12;
const SIDES = 24; // the island and the line round it are drawn as this many straight pieces
const KERB_H = 0.05; // as roads.js
const PAINT = 0.004;
export function roundaboutBoxes({ x, z, round }, { lawn, kerb, paint, stone, pole, lamp }) {
  const out = [];
  const put = ([mat, c], px, py, pz, w, h, d, yaw = 0) =>
    out.push({ x: px, y: py, z: pz, w, h, d, yaw, mat, c });
  const { island, outer } = round;
  // the lawn: a disc, as strips across it (the kerb hides their steps)
  for (let k = 0; k < STRIPS; k++) {
    const across = island * (((k + 0.5) * 2) / STRIPS - 1);
    const half = Math.sqrt(island ** 2 - across ** 2);
    put(lawn, x, KERB_H * 0.6, z + across, 2 * half, KERB_H * 1.4, (2 * island) / STRIPS + 0.01);
  }
  // its kerb, and the give-way line round the outside
  const side = (r) => 2 * r * Math.sin(Math.PI / SIDES);
  for (let k = 0; k < SIDES; k++) {
    const a = ((k + 0.5) * 2 * Math.PI) / SIDES;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    put(
      kerb,
      x + c * (island - 0.08),
      0,
      z + s * (island - 0.08),
      0.16,
      KERB_H * 2.2,
      side(island) + 0.02,
      a,
    );
    if (k % 2 === 0)
      put(paint, x + c * (outer - 0.15), 0, z + s * (outer - 0.15), 0.06, PAINT, side(outer) * 0.6, a);
  }
  // the plinth in the middle, and a lamp over the ring
  const foot = Math.min(0.5, island * 0.35);
  put(stone, x, 0, z, foot * 2, 0.35, foot * 2, Math.PI / 4);
  put(stone, x, 0.35, z, foot * 1.2, 0.5, foot * 1.2, Math.PI / 4);
  put(pole, x, 0.85, z, 0.06, 1.6, 0.06);
  put(lamp, x, 2.45, z, 0.22, 0.08, 0.22);
  return out;
}
