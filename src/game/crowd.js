// The crowd on a civilized street: passers-by with no story who walk the sidewalks, turn at corners and cross at the
// zebra crossings, waiting at the kerb until the traffic they cross has red (game/traffic.js signals).
// Sidewalks are lines a sixth of a tile in from each road's edge (the middle of the 1 m kerbed strip); every place
// where two of them meet is a block corner. Walking straight on from a corner across a road is a crossing.
// Units: map tiles and seconds. Like traffic, the crowd is animation state: built from the street, never saved.
import { hs, rng, W, NAMES, streetFrame, roadAt, ROAD_EVERY_X, ROAD_EVERY_Y, MAIN_WIDTH } from './world.js';
import { junctionOffset, KERB_W } from './roads.js';
import { signalAt } from './traffic.js';

const IN = KERB_W / 2; // a sidewalk line's distance in from the road's edge (middle of the sidewalk strip)
const BY_CIV = [24, 32, 40]; // passers-by for Type 0, Type I, Type II and up
const PACE = [0.35, 0.55]; // walking speed range, tiles a second (about 1.0–1.65 m/s)
const CROSS_NEEDS = 6; // seconds of red still to come before anyone steps off the kerb
const STRAIGHT = 0.5; // chance to keep going straight at a corner when that is possible
const BACK_IN = 0.4; // chances a second that someone who walked off the street comes back in
const SHIRTS = [
  '#c0392b',
  '#2e6fb5',
  '#2f8a4c',
  '#e8b030',
  '#7a4a9a',
  '#e9e6df',
  '#2b2f36',
  '#d9822b',
  '#4aa3a2',
];
const MAX_DT = 0.1;

// The sidewalk lines across one axis: [{ at, road }] with `road` the first row/column of the road it runs beside.
function sidewalkLines(first, count, every) {
  const lines = [];
  for (let k = -MAIN_WIDTH; k <= count; k++) {
    const road = roadAt(first + k, every);
    if (road?.lane !== 0) continue;
    for (const at of [k - IN, k + road.width + IN]) if (at > 0 && at < count) lines.push({ at, road: k });
  }
  return lines.sort((a, b) => a.at - b.at);
}

const isTrail = (g) => g.some((cell) => cell.n === NAMES.road && cell.label === 'trail');

// Passers-by on a street: none on natural streets (civ null) or trails.
// `blocked`: tiles with something on them that fills the tile at people's height (game/obstacles.js lowObstacles).
export function makeCrowd(g, seed, civ, blocked = new Set()) {
  const rows = g.length / W;
  const frame = streetFrame(seed);
  const crowd = {
    rows,
    g,
    blocked,
    base: frame.base,
    gx0: frame.gx0,
    gy0: frame.gy0,
    xs: sidewalkLines(frame.gx0, W, ROAD_EVERY_X), // vertical lines (people on them walk north-south)
    ys: sidewalkLines(frame.gy0, rows, ROAD_EVERY_Y), // horizontal lines
    people: [],
  };
  if (civ === null || civ === undefined || isTrail(g)) return crowd;
  const r = rng(hs(seed + ':crowd'));
  const want = BY_CIV[Math.min(civ, BY_CIV.length - 1)];
  for (let tries = 0; crowd.people.length < want && tries < want * 20; tries++) {
    const vertical = r() < 0.5;
    const lines = vertical ? crowd.xs : crowd.ys;
    if (!lines.length) continue;
    const line = Math.floor(r() * lines.length);
    const pos = r() * (vertical ? rows : W);
    const person = newPerson(r, hs(`${seed}:walker:${crowd.people.length}`));
    Object.assign(person, { vertical, line, pos, dir: r() < 0.5 ? 1 : -1 });
    if (!onSidewalk(crowd, person)) continue;
    person.to = nextCorner(crowd, person);
    crowd.people.push(person);
  }
  return crowd;
}

function newPerson(r, id) {
  return {
    id,
    shirt: SHIRTS[Math.floor(r() * SHIRTS.length)],
    pace: PACE[0] + r() * (PACE[1] - PACE[0]),
    side: (r() - 0.5) * 0.16, // a little to one side of the line, so people waiting together don't stand in one spot
    vertical: true,
    line: 0,
    pos: 0,
    dir: 1,
    to: 0, // the corner (or the map's edge) this person is walking to
    crossing: null, // { road, axis } while on, or waiting at, a crossing
    waiting: false,
    walking: false, // moving this step (for limb swing)
    off: false, // walked off the street; comes back in at an edge
    r: rng(id),
  };
}

const lineOf = (crowd, p) => (p.vertical ? crowd.xs : crowd.ys)[p.line];
const lengthOf = (crowd, p) => (p.vertical ? crowd.rows : W);

// Where person p is: map tile units, and the way they face ([dx, dy]).
export function spotOf(crowd, p) {
  const across = lineOf(crowd, p).at;
  return p.vertical
    ? { x: across + p.side, y: p.pos, dir: [0, p.dir] }
    : { x: p.pos, y: across + p.side, dir: [p.dir, 0] };
}

const cellAt = (crowd, x, y) => {
  const tx = Math.floor(x),
    ty = Math.floor(y);
  return tx < 0 || ty < 0 || tx >= W || ty >= crowd.rows ? null : crowd.g[ty * W + tx];
};
// A sidewalk spot: on the map, not water, not the road itself and not through a bush or a fountain.
function walkable(crowd, { x, y }) {
  const cell = cellAt(crowd, x, y);
  if (!cell || cell.n === NAMES.water || cell.n === NAMES.road) return false;
  return !crowd.blocked.has(Math.floor(y) * W + Math.floor(x));
}

// The next corner along p's line in its direction, or just past the map's edge if there is none.
function nextCorner(crowd, p) {
  const stops = (p.vertical ? crowd.ys : crowd.xs).map((l) => l.at);
  const ahead = p.dir > 0 ? stops.find((s) => s > p.pos + 1e-6) : stops.findLast((s) => s < p.pos - 1e-6);
  return ahead ?? (p.dir > 0 ? lengthOf(crowd, p) + 0.5 : -0.5);
}

// What lies between p's corner and the next one if p walked on that way: 'walk', 'cross' (a road with its
// crossing), 'out' (off the map) or null (water, or a road with no sidewalk past it).
function segment(crowd, p) {
  const to = nextCorner(crowd, p);
  const along = (pos) =>
    p.vertical ? { x: lineOf(crowd, p).at, y: pos } : { x: pos, y: lineOf(crowd, p).at };
  let road = false;
  const samples = Math.ceil(Math.abs(to - p.pos) * 4); // every quarter tile, so no single tile is missed
  for (let k = 1; k <= samples; k++) {
    const pos = p.pos + ((to - p.pos) * k) / samples;
    const cell = cellAt(crowd, along(pos).x, along(pos).y);
    if (!cell) return road ? null : 'out'; // nobody walks off the map across a road with no crossing
    if (cell.n === NAMES.water) return null;
    if (crowd.blocked.has(Math.floor(along(pos).y) * W + Math.floor(along(pos).x))) return null;
    if (cell.n === NAMES.road) road = true;
  }
  return road ? 'cross' : 'walk';
}

// Whether p stands on a sidewalk with sidewalk (or the map's edge) ahead: where people may start out.
const onSidewalk = (crowd, p) =>
  walkable(crowd, spotOf(crowd, p)) && ['walk', 'out'].includes(segment(crowd, p));

// The road a crossing from p's corner goes over: its first row/column across p's way, and the signal axis that
// stops its traffic (crossing an east-west road means walking north-south).
function crossingOf(crowd, p) {
  const corner = (p.vertical ? crowd.ys : crowd.xs).find((l) => Math.abs(l.at - p.pos) < 1e-6);
  return { road: corner.road, axis: p.vertical ? 'ew' : 'ns', line: lineOf(crowd, p).road };
}

function canCross(crowd, p, t) {
  const { road, axis, line } = p.crossing;
  const [gx, gy] = p.vertical ? [crowd.gx0 + line, crowd.gy0 + road] : [crowd.gx0 + road, crowd.gy0 + line];
  const offset = junctionOffset(crowd.base, gx, gy);
  return signalAt(offset, t)[axis] === 'red' && signalAt(offset, t + CROSS_NEEDS)[axis] === 'red';
}

// At a corner: go straight on, turn either way or, with no other way, turn back. A road ahead means a crossing.
function chooseWay(crowd, p) {
  const here = { ...p };
  const options = [];
  const consider = (vertical, dir, straight) => {
    const lines = vertical ? crowd.xs : crowd.ys;
    const point = spotOf(crowd, { ...here, side: 0 });
    const line = lines.findIndex((l) => Math.abs(l.at - (vertical ? point.x : point.y)) < 1e-6);
    if (line < 0) return;
    const pos = vertical ? point.y : point.x;
    const way = { ...here, vertical, line, pos, dir };
    const kind = segment(crowd, way);
    if (kind) options.push({ way, kind, straight });
  };
  consider(p.vertical, p.dir, true);
  consider(!p.vertical, 1, false);
  consider(!p.vertical, -1, false);
  const straight = options.find((o) => o.straight);
  let pick = null;
  if (straight && p.r() < STRAIGHT) pick = straight;
  else if (options.length) pick = options[Math.floor(p.r() * options.length)];
  if (pick) {
    const { vertical, line, pos, dir } = pick.way;
    Object.assign(p, { vertical, line, pos, dir });
  } else p.dir = -p.dir; // a dead end: back the way they came
  p.to = nextCorner(crowd, p);
  p.crossing = segment(crowd, p) === 'cross' ? crossingOf(crowd, p) : null;
  p.waiting = !!p.crossing;
}

// Someone off the street walks back in along a sidewalk that starts at the map's edge.
function comeBack(crowd, p, step) {
  if (p.r() >= BACK_IN * step) return;
  const vertical = p.r() < 0.5;
  const lines = vertical ? crowd.xs : crowd.ys;
  if (!lines.length) return;
  const dir = p.r() < 0.5 ? 1 : -1;
  const length = vertical ? crowd.rows : W;
  const way = {
    ...p,
    vertical,
    line: Math.floor(p.r() * lines.length),
    dir,
    pos: dir > 0 ? 0.05 : length - 0.05,
  };
  if (!onSidewalk(crowd, way)) return;
  Object.assign(p, way, { off: false, crossing: null, waiting: false });
  p.to = nextCorner(crowd, p);
}

// Runs the crowd from time t for dt seconds.
export function stepCrowd(crowd, t, dt) {
  for (let done = 0; done < dt; done += MAX_DT) {
    const step = Math.min(MAX_DT, dt - done);
    for (const p of crowd.people) {
      p.walking = false;
      if (p.off) {
        comeBack(crowd, p, step);
        continue;
      }
      if (p.waiting) {
        if (!canCross(crowd, p, t + done)) continue;
        p.waiting = false;
      }
      const left = (p.to - p.pos) * p.dir;
      const move = Math.min(left, p.pace * step);
      p.pos += move * p.dir;
      p.walking = move > 0;
      if (move < left) continue;
      if (p.to < 0 || p.to > lengthOf(crowd, p)) p.off = true;
      else chooseWay(crowd, p);
    }
  }
}

// Everyone on the street as { x, y } (for drivers, who stop for people in the road).
export const crowdSpots = (crowd) => crowd.people.filter((p) => !p.off).map((p) => spotOf(crowd, p));
