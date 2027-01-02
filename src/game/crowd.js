// The crowd on a civilized street: passers-by with no story who walk the sidewalks, turn at corners and cross at the
// zebra crossings, waiting at the kerb until the traffic they cross has red (game/traffic.js signals).
// Sidewalks are lines a sixth of a tile in from each road's edge (the middle of the 1 m kerbed strip); every place
// where two of them meet is a block corner. Walking straight on from a corner across a road is a crossing.
// Nobody ever vanishes: over the edge of their map people walk on into the next one's crowd (joinCrowds), or turn back where
// there is none. Now and then someone stops for a while beside the lots, out of the way (PAUSES).
// Units: map tiles and seconds. Like traffic, the crowd is animation state: built from the street, never saved.
import {
  hs,
  rng,
  W,
  NAMES,
  streetFrame,
  roadAt,
  roadPos,
  roadWidthAt,
  cityBase,
  isWindow,
  isInTown,
  ROAD_EVERY_X,
  ROAD_EVERY_Y,
  MAIN_WIDTH,
  MAX_WIDTH,
  SIDE_WIDTH,
} from './world.js';
import { junctionOffset, roadKind, roadCorners, crossingTiles, KERB_W } from './roads.js';
import { BIG_R, CORNER_R, SETBACK } from './cornerShape.js';
import { signalAt } from './traffic.js';
import { CAR_PARK } from './parking.js';
import { solidsOnMap, BODY } from './solids.js';
import { rampsBeside, WALK_ROOM, DECK } from './highways.js';
import { RAMP_W } from './interchange.js';

const IN = KERB_W / 2; // a sidewalk line's distance in from the road's edge (middle of the sidewalk strip)
const BY_CIV = [24, 32, 40]; // passers-by for Type 0, Type I, Type II and up
const IN_TOWN = 1.5; // times as many on built-up land
const PACE = [0.35, 0.55]; // walking speed range, tiles a second (about 1.0–1.65 m/s)
const CROSS_NEEDS = 6; // seconds of red still to come, at least, before anyone steps off the kerb
const HURRY = 0.6; // tiles a second people walk at least on the road (1.8 m/s)
const STRAIGHT = 0.5; // chance to keep going straight at a corner when that is possible
const EDGE = 0.01; // how close to the edge of the map people come before they are over it
// Ordinary things people stop for, and for how many seconds (poses: game/poses.js). A chat takes two.
const PAUSES = { phone: [5, 14], look: [2, 5], stretch: [2, 3] };
const CHAT = [8, 20];
const CHATTY = 0.3; // chance that someone who stops looks for company
const STOPS = 0.03; // chances a second that someone walking along stops
const STAND_IN = 0.3; // they stand this far in from the line, by the lots: people walking by on that side still have room
const CLEAR_WAY = 0.8; // …and at least this far from corners and the map's edge
const CHAT_GAP = [0.35, 1.2]; // how far apart two people may be to stop for a chat
const SIDEWAYS = 0.4; // tiles a second, stepping aside to stand
export const SHIRTS = [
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
// Keeping apart (tiles): people keep right on the sidewalk, so two going opposite ways pass KEEP * 2 apart; nobody
// steps closer than PERSON to another passer-by or CHARACTER to a story character, and a follower keeps FOLLOW behind
// the one ahead going the same way. Someone kept waiting longer than GIVE_UP seconds turns back.
const KEEP = 0.09;
const PERSON = 0.15;
const CHARACTER = 0.22; // story characters stand at tile centres, a third of a tile from the sidewalk line
const FOLLOW = 0.3;
const GIVE_UP = 1.5;
// Corners are where people cross each other's way: one person at a time uses the small square round a corner
// point (ZONE each way), and someone waiting to cross stands WAIT_BACK before it, out of the way.
// Someone held up steps aside (up to SIDE_MAX off their usual place on the line, DODGE a step), and drifts back once
// past.
const SIDE_MAX = 0.12;
const DODGE = 0.04;
const ZONE = 0.3;
const WAIT_BACK = 0.4;
// Block corners are round (roads.js roadCorners), so near one people keep this much further in, both ways, easing in
// over ROUND tiles either side of the corner point.
const CORNER_IN = 0.12;
const ROUND = 0.6;
const POLE_ROOM = 0.2; // …and how far aside they step for one: just short of the walls along the pavement
const SHOULDER = 0.1; // half a passer-by's width squeezing past a pole, arms in
const LOOK_AHEAD = [0, 0.1, 0.2, 0.3]; // tiles ahead at which people see a pole in their way and step round it

// Where a highway's ramp comes down beside the road, the pavement goes round behind it (Rex, 2026-12-29): under the ramp where it is
// high, along its outer side and back to the kerb past its foot. `BEHIND`: from the ramp's middle to the way behind it;
// `UNDER` tiles to pass below, `BACK` past the foot to come back.
const BEHIND = RAMP_W / 2 + 0.45;
const UNDER = 5;
const BACK = 1.2;
const AROUND_STEP = 0.25;
const ease = (k) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, k)))) / 2;

// How far aside of itself a sidewalk line runs, every AROUND_STEP tiles along it, or null: `vertical` for a north-south one.
function wayAround(line, vertical, length, ramps) {
  let out = null;
  for (const { pts, kind, dir } of ramps) {
    if (vertical !== (dir[0] === 0)) continue;
    const [along, across] = vertical ? ['y', 'x'] : ['x', 'y'];
    const away = -line.side;
    // the ramp from its foot up, as places along the road and how far out from the line it is
    const up = (kind === 'up' ? pts : pts.toReversed()).map((p) => ({
      at: p[along],
      off: (p[across] - line.at) * away,
      isLow: p.h - DECK.slab < WALK_ROOM,
    }));
    const [foot, top] = [up[0], up.findLast((p) => p.isLow)];
    if (top.off < 0 || top.off > MAIN_WIDTH) continue; // the other side of the road, or another road's
    const on = Math.sign(top.at - foot.at);
    out ??= new Float32Array(Math.ceil(length / AROUND_STEP) + 2);
    for (let i = 0; i < out.length; i++) {
      const far = (i * AROUND_STEP - foot.at) * on; // from the foot, up along the ramp
      const low = (top.at - foot.at) * on;
      let off = 0;
      if (far > -BACK && far <= 0) off = (foot.off + BEHIND) * ease(1 + far / BACK);
      else if (far > 0 && far <= low) off = up.find((p) => (p.at - foot.at) * on >= far - 1e-6).off + BEHIND;
      else if (far > low && far < low + UNDER) off = (top.off + BEHIND) * ease(1 - (far - low) / UNDER);
      out[i] = Math.max(out[i], off);
    }
  }
  return out?.some((v) => v > 0) ? out : null;
}
// How far aside of its line p walks at `pos`, away from the road, and how fast that changes along it.
function aroundAt(line, pos) {
  if (!line.around) return [0, 0];
  const at = Math.min(line.around.length - 1.001, Math.max(0, pos / AROUND_STEP));
  const i = Math.floor(at);
  const [a, b] = [line.around[i], line.around[i + 1]];
  return [a + (b - a) * (at - i), (b - a) / AROUND_STEP];
}

// The sidewalk lines across one axis: [{ at, road, side }] with `road` the first row/column of the road it runs
// beside and `side` the way to that road (+1 / −1). A city road is wider on some stretches (world.js roadWidthAt),
// so it gets a pair of lines for each width it has along the street (`along`: the first tile and length along).
function sidewalkLines(first, count, every, city, along) {
  const lines = [];
  for (let k = -MAX_WIDTH; k <= count + MAX_WIDTH; k++) {
    const road = roadAt(first + k, every);
    if (road?.lane !== 0) continue;
    const widths = new Set([road.width]);
    if (city)
      for (let u = 0; u < along.length; u++)
        widths.add(roadWidthAt(road.index, every, along.first + u, city));
    widths.delete(0); // where it has a gap
    for (const width of widths) {
      const start = roadPos(road.index, every) - (width - SIDE_WIDTH) / 2 - first;
      for (const [at, side] of [
        [start - IN, 1],
        [start + width + IN, -1],
      ])
        // `middle`: a tile of the road that is there at any width
        if (at > 0 && at < count)
          lines.push({
            at,
            road: start,
            side,
            index: road.index,
            width,
            middle: roadPos(road.index, every) - first,
          });
    }
  }
  return lines.sort((a, b) => a.at - b.at);
}

// Car parks are paved like roads, but people walk across them like pavement.
const isRoad = (cell) => cell?.n === NAMES.road && cell.label !== CAR_PARK;
// Whether a person at `at` would touch a vehicle (its box plus half a person's width).
const PERSON_HALF = 0.1;
const touchesVehicle = (at, vehicles) =>
  vehicles.some(
    (b) =>
      Math.abs(at.x - b.x) < b.hx + PERSON_HALF &&
      Math.abs(at.y - b.y) < b.hy + PERSON_HALF &&
      (!b.parts || b.parts.some((part) => isInPart(at.x - b.x - part.dx, at.y - b.y - part.dy, part))),
  );
// Whether a step from `here` to `there`, both touching vehicles, takes a person further from every one they touch.
const movesAway = (here, there, vehicles) =>
  vehicles.every(
    (b) =>
      !touchesVehicle(there, [b]) ||
      (touchesVehicle(here, [b]) &&
        Math.hypot(there.x - b.x, there.y - b.y) > Math.hypot(here.x - b.x, here.y - b.y)),
  );
const isInPart = (x, y, { hl, hw, cos, sin }) =>
  Math.abs(x * cos + y * sin) < hl + PERSON_HALF && Math.abs(y * cos - x * sin) < hw + PERSON_HALF;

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
    solids: solidsOnMap(g), // lamps, traffic lights, walls (game/solids.js); null on a map not on screen
    shut: new Map(), // places where the pavement is closed (isShut)
    base: frame.base,
    city: cityBase(frame),
    gx0: frame.gx0,
    gy0: frame.gy0,
    // vertical lines (people on them walk north-south), then horizontal ones
    xs: sidewalkLines(frame.gx0, W, ROAD_EVERY_X, cityBase(frame), { first: frame.gy0, length: rows }),
    ys: sidewalkLines(frame.gy0, rows, ROAD_EVERY_Y, cityBase(frame), { first: frame.gx0, length: W }),
    corners: cornersOf(g, seed),
    crossings: crossingTiles(g, seed).tiles, // the only road people step on: zebra crossings and their refuges (offCrossings)
    people: [], // who is on this map now
    natives: [], // who started out here
    goesOn: new Map(), // whether a pavement leads on over the edge of the map (leadsOver)
    beside: [], // the crowds of the maps next door, as { crowd, dx, dy }: how far on their map lies (joinCrowds)
    strangers: [], // their people close to the edge between, as { q, x, y } in this map's tiles
  };
  if (civ === null || civ === undefined || isTrail(g)) return crowd;
  const ramps = rampsBeside(seed, rows, civ);
  if (ramps.length)
    for (const vertical of [true, false])
      for (const line of vertical ? crowd.xs : crowd.ys)
        line.around = wayAround(line, vertical, vertical ? rows : W, ramps);
  const r = rng(hs(seed + ':crowd'));
  const isTown = isWindow(frame.base) && isInTown(frame.base, frame.gx0 + W / 2, frame.gy0 + rows / 2);
  const want = BY_CIV[Math.min(civ, BY_CIV.length - 1)] * (isTown ? IN_TOWN : 1);
  for (let tries = 0; crowd.people.length < want && tries < want * 20; tries++) {
    const vertical = r() < 0.5;
    const lines = vertical ? crowd.xs : crowd.ys;
    if (!lines.length) continue;
    const line = Math.floor(r() * lines.length);
    const pos = r() * (vertical ? rows : W);
    const person = newPerson(r, hs(`${seed}:walker:${crowd.people.length}`));
    Object.assign(person, { vertical, line, pos, dir: r() < 0.5 ? 1 : -1 });
    if (!onSidewalk(crowd, person) || crowded(crowd, person)) continue;
    aim(crowd, person);
    if (isTrapped(crowd, person) || roomRound(crowd, person) < 2 * STUB) continue;
    person.home = person.crowd = crowd;
    crowd.people.push(person);
  }
  crowd.natives = [...crowd.people];
  return crowd;
}

function newPerson(r, id) {
  return {
    id,
    shirt: SHIRTS[Math.floor(r() * SHIRTS.length)],
    pace: PACE[0] + r() * (PACE[1] - PACE[0]),
    side: 0, // stepped aside from their usual place (see dodge)
    jitter: (r() - 0.5) * 0.02, // a touch off their side of the line, so people waiting together don't stand in one spot
    held: 0, // seconds kept waiting by someone in the way
    vertical: true,
    line: 0,
    pos: 0,
    dir: 1,
    to: 0, // the corner (or the map's edge) this person is walking to
    isEnd: false, // …or where the pavement ends before that, to turn back
    crossing: null, // { road, axis } while on, or waiting at, a crossing
    waiting: false,
    walking: false, // moving this step (for limb swing)
    pause: null, // { kind, face, side, left, length } while standing about
    home: null, // the crowd they started out in, and the one they are in now
    crowd: null,
    r: rng(id),
  };
}

const lineOf = (crowd, p) => (p.vertical ? crowd.xs : crowd.ys)[p.line];
const lengthOf = (crowd, p) => (p.vertical ? crowd.rows : W);

const keepRight = (p) => (p.vertical ? -KEEP : KEEP) * p.dir;
// p turned round on the spot: `side` makes up for the other side of the line now being theirs.
const turnedBack = (p) => ({ ...p, dir: -p.dir, side: p.side + 2 * keepRight(p) });

// Where person p is: map tile units, and the way they face ([dx, dy]). Everyone keeps to the right of the line:
// heading south (+y) that is west (−x), heading east (+x) it is south (+y).
// `onLine` gives the point on the line itself (for finding the lines that meet at a corner).
export function spotOf(crowd, p, onLine = false) {
  const line = lineOf(crowd, p);
  const [aside, bend] = onLine ? [0, 0] : aroundAt(line, p.pos);
  const across = line.at - line.side * aside;
  const right = onLine ? 0 : keepRight(p) + p.side + (p.jitter ?? 0);
  const [inX, inY] = onLine ? [0, 0] : roundCorner(crowd, p);
  const turn = bend ? -line.side * bend * p.dir : 0; // facing along the bend round a ramp
  const long = Math.hypot(1, turn);
  const [x, y] = p.vertical ? [across + right + inX, p.pos + inY] : [p.pos + inX, across + right + inY];
  const ahead = p.vertical ? [turn / long, p.dir / long] : [p.dir / long, turn / long];
  return { x, y, dir: p.pause?.face ?? ahead };
}
// The same for someone of the crowd, remembered until they move: everybody looks where everybody else is.
function placeOf(crowd, q) {
  const { was } = q;
  if (was && was.pos === q.pos && was.side === q.side && was.dir === q.dir && was.line === q.line)
    if (was.vertical === q.vertical && was.crowd === crowd) return was.at;
  const { pos, side, dir, line, vertical } = q;
  q.was = { pos, side, dir, line, vertical, crowd, at: spotOf(crowd, q) };
  return q.was.at;
}

// The round block corners of a street, by the point where the roads' edges meet ('x,y'): { r }, the curve's radius, or { isVertical } for the
// plain pavement across the road from a big one. Also those whose own tile is on the next street.
function cornersOf(g, seed) {
  const corners = new Map([...roadCorners(g, seed).values()].map((c) => [`${c.x},${c.y}`, { r: c.r }]));
  for (const { corner, flat } of g) {
    if (corner) corners.set(`${corner.x},${corner.y}`, { r: corner.r, lag: corner.lag });
    if (flat) corners.set(`${flat.x},${flat.y}`, { isVertical: flat.isVertical });
  }
  return corners;
}
// On a wide corner the pavement's two lines leave the kerb line for one curve round its middle and meet half-way round, where people turn
// from one onto the other. `s`: how far p is from there, back along the pavement (+) or on over the crossing (−). Each returns how much further
// in from the road p is than the lines say, along p's own line and across it.
const halfWay = (r) => r - (r - IN) / Math.SQRT2;
const OFF_KERB = 1.2; // tiles over which people on a crossing come back to its line
function onRing(r, s, lag = 0) {
  const ring = r - IN;
  if (s >= ring) return [0, 0];
  if (s >= 0) {
    const along = halfWay(r) + (s * (r - halfWay(r))) / ring;
    return [along - IN - s, r - Math.sqrt(ring ** 2 - (r - along) ** 2) - IN];
  }
  if (r < BIG_R) {
    const k = Math.max(0, 1 + s / OFF_KERB) * (halfWay(r) - IN);
    return [k, k];
  }
  // a big corner's crossing lies back from the junction: on round the curve to it, then straight over
  const kerb = r - Math.sqrt(ring ** 2 - (r - SETBACK - lag) ** 2); // where the pavement's middle comes to it
  if (s > -IN) {
    const along = halfWay(r) + (s / IN) * (halfWay(r) - kerb);
    return [along - IN - s, r - Math.sqrt(ring ** 2 - (r - along) ** 2) - IN];
  }
  return [kerb * Math.max(0, 1 + (s + IN) / OFF_KERB), SETBACK + lag - IN];
}
// The same across the road from a big corner, where the pavement runs straight on: the crossing comes over at SETBACK, so people on the
// pavement (`isAlong`) get to their turning point that much earlier.
const FADE = 5; // tiles over which they fall back into step with their line
function onFlat(isAlong, s) {
  if (!isAlong) return [0, SETBACK - IN];
  return [(SETBACK - IN) * Math.max(0, s >= 0 ? 1 - s / FADE : 1 + s / OFF_KERB), 0];
}

// How far in from the road p walks near a round block corner, as [dx, dy].
function roundCorner(crowd, p) {
  if (!crowd.corners.size) return [0, 0];
  const own = lineOf(crowd, p);
  // the nearest line across this one that it meets at a corner: a city road has lines for its other widths too, which run in the road here
  // on a crossing the corners at both its ends count all the way over, but no further: past a narrow road that is pavement again
  let [other, corner, off] = [null, null, Infinity];
  for (const line of p.vertical ? crowd.ys : crowd.xs) {
    const far = Math.abs(line.at - p.pos);
    const isOver = (line.at - p.pos) * line.side < 0;
    if (far >= Math.min(off, isOver ? Math.min(line.width + 2 * IN, MAX_WIDTH / 2 + 1) : FADE)) continue;
    const [v, h] = p.vertical ? [own, line] : [line, own];
    const found = crowd.corners.get(`${v.at + v.side * IN},${h.at + h.side * IN}`);
    if (found) [other, corner, off] = [line, found, far];
  }
  if (!corner) return [0, 0];
  const [v, h] = p.vertical ? [own, other] : [other, own];
  let [on, over] = [0, 0];
  if (corner.r === CORNER_R) {
    if (off < ROUND) on = over = CORNER_IN * (1 - off / ROUND);
  } else {
    const s = (other.at - p.pos) * other.side;
    [on, over] = corner.r
      ? onRing(corner.r, s, p.vertical ? corner.lag?.h : corner.lag?.v)
      : onFlat(corner.isVertical === p.vertical, s);
  }
  return p.vertical ? [-v.side * over, -h.side * on] : [-v.side * on, -h.side * over];
}

// The square of the distance between two spots: asked for every pair, and Math.hypot is slow.
const apart = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
// Whether anyone but `self`, on this map or just over its edge, is at a spot that `test` holds for.
const isAnyone = (crowd, self, test) =>
  crowd.people.some((q) => q !== self && test(placeOf(crowd, q))) ||
  crowd.strangers.some((o) => o.q !== self && test(o));

// Whether someone else already stands closer to p than people keep (where p would start, or walk in).
const crowded = (crowd, p, self = null) => {
  const at = spotOf(crowd, p);
  return isAnyone(crowd, self, (s) => apart(s, at) < FOLLOW ** 2);
};

// Whether someone (a passer-by other than `self`, or a story character) stands too close to where `q` would be.
const crowdedAt = (crowd, q, self, others) => {
  const at = spotOf(crowd, q);
  const near = (s, gap) => apart(s, at) < gap * gap;
  return isAnyone(crowd, self, (s) => near(s, PERSON)) || others.some((o) => near(o, CHARACTER));
};

// The corner point whose zone a spot on p's line at `pos` lies in, as 'x,y', or null.
function cornerAt(crowd, p, pos) {
  const across = lineOf(crowd, p).at;
  const stop = (p.vertical ? crowd.ys : crowd.xs).find((l) => Math.abs(l.at - pos) < ZONE);
  if (!stop) return null;
  return p.vertical ? `${across},${stop.at}` : `${stop.at},${across}`;
}

// Steps p a little aside, away from the nearest person or character in the way, if that spot is free and on the
// sidewalk. Returns whether it could.
function dodge(crowd, p, others, vehicles) {
  const here = spotOf(crowd, p);
  const near = crowd.people
    .filter((q) => q !== p)
    .map((q) => placeOf(crowd, q))
    .concat(crowd.strangers, others)
    .map((o) => ({ o, d: Math.hypot(o.x - here.x, o.y - here.y) }))
    .sort((a, b) => a.d - b.d)[0];
  if (!near || near.d > 0.6 || Math.abs(p.side) > SIDE_MAX) return false; // or already well aside, round a pole
  const away = p.vertical ? Math.sign(here.x - near.o.x) : Math.sign(here.y - near.o.y);
  const side = Math.max(-SIDE_MAX, Math.min(SIDE_MAX, p.side + (away || 1) * DODGE));
  if (side === p.side) return false;
  const moved = { ...p, side };
  if (!walkable(crowd, spotOf(crowd, moved)) || crowdedAt(crowd, moved, p, others)) return false;
  if (touchesVehicle(spotOf(crowd, moved), vehicles)) return false;
  p.side = side;
  return true;
}

// Whether a spot on a wide corner's tile is on the road there, past the kerb.
function isPastKerb(cell, { x, y }) {
  if (!cell?.corner) return false;
  const { corner: c } = cell;
  const [u, v] = [(c.x - x) * c.dx, (c.y - y) * c.dy];
  return u < c.r && v < c.r && Math.hypot(c.r - u, c.r - v) > c.r;
}
// Whether p's spot at `pos` is on the road.
const onRoad = (crowd, p, pos) => {
  const s = spotOf(crowd, { ...p, pos });
  const cell = cellAt(crowd, s.x, s.y);
  return (isRoad(cell) && !cell.isMedian) || isPastKerb(cell, s);
};

// Whether p may move on to `pos`: nobody (passer-by or character) would be too close or closer than now, the one
// ahead going the same way is far enough on, and no vehicle stands on the road there.
function clear(crowd, p, pos, others, vehicles) {
  const here = spotOf(crowd, p),
    there = spotOf(crowd, { ...p, pos });
  // (someone a vehicle has stopped right against may always step away from it: it waits for them, and they for it, for
  // good otherwise)
  if (touchesVehicle(there, vehicles) && !movesAway(here, there, vehicles)) return false;
  if (bumps(crowd, there) && !bumps(crowd, here)) return false; // a pole or a wall
  // stepping into a corner's zone: only when nobody else is in it. Someone coming off the road doesn't wait for that:
  // held up, they would stay on the road, and the traffic with them
  const corner = onRoad(crowd, p, p.pos) ? null : cornerAt(crowd, p, pos);
  if (corner && corner !== cornerAt(crowd, p, p.pos))
    if (crowd.people.some((q) => q !== p && cornerAt(crowd, q, q.pos) === corner)) return false;
  const near = (o, gap) => {
    const next = apart(o, there);
    return next < gap * gap && next < apart(o, here);
  };
  for (const q of crowd.people) {
    if (q === p) continue;
    // someone standing about is passed, not followed
    if (!q.pause && q.vertical === p.vertical && q.line === p.line && q.dir === p.dir) {
      const ahead = (q.pos - pos) * p.dir;
      if (ahead > -1e-9 && ahead < FOLLOW && (q.pos - p.pos) * p.dir > 0) return false;
    }
    if (near(placeOf(crowd, q), PERSON)) return false;
  }
  if (crowd.strangers.some((o) => o.q !== p && near(o, PERSON))) return false;
  return !others.some((o) => near(o, CHARACTER));
}

const cellAt = (crowd, x, y) => {
  const tx = Math.floor(x),
    ty = Math.floor(y);
  return tx < 0 || ty < 0 || tx >= W || ty >= crowd.rows ? null : crowd.g[ty * W + tx];
};
// Private premises, the end of a highway's ramp, and the way of vehicles on one: the last only where the ramp really is, as the
// way round behind it shares some of its tiles.
const isClosed = (cell, { x, y }, crowd) =>
  cell.private || cell.rampArm || (cell.rampWay && !isBehind(crowd, x, y));
const isBehind = (crowd, x, y) =>
  [
    [crowd.xs, x, y],
    [crowd.ys, y, x],
  ].some(([lines, across, along]) =>
    lines.some((line) => {
      const [aside] = aroundAt(line, along);
      return aside > 0 && Math.abs(line.at - line.side * aside - across) < SIDE_MAX + POLE_ROOM + KEEP;
    }),
  );
// A sidewalk spot: on the map, not water, not the road itself, not through a bush or a fountain, and not on an
// airport's or port's private ground (game/airports.js, game/ports.js).
function walkable(crowd, { x, y }) {
  const cell = cellAt(crowd, x, y);
  if (
    !cell ||
    cell.n === NAMES.water ||
    isClosed(cell, { x, y }, crowd) ||
    isRoad(cell) ||
    isPastKerb(cell, { x, y })
  )
    return false;
  return !crowd.blocked.has(Math.floor(y) * W + Math.floor(x)) && !bumps(crowd, { x, y });
}
// Whether a spot is on the road, but not on a crossing (Rex, 2027-01-02: nobody walks there).
function onBareRoad(crowd, { x, y }) {
  const cell = cellAt(crowd, x, y);
  return isRoad(cell) && !crowd.crossings.has(Math.floor(y) * W + Math.floor(x));
}
// Whether someone at a spot is in a pole, a bench or a wall.
function bumps({ solids, g }, { x, y }) {
  if (!solids || x < 0 || y < 0 || x >= W || y >= g.length / W) return false;
  const ground = solids.groundOf[Math.floor(y) * W + Math.floor(x)];
  return solids.touches(x, y, ground, ground + BODY.tall, true, SHOULDER);
}

// The place across the pavement (p.side) nearest `wish` that is free from here to a little way ahead; `wish` when
// none is.
const SIDES = Array.from({ length: 21 }, (_, n) => (n - 10) * (POLE_ROOM / 10));
function freeSide(crowd, p, wish) {
  if (!crowd.solids) return wish;
  const isFree = (side, ahead) => {
    const at = spotOf(crowd, { ...p, side, pos: p.pos + ahead * p.dir });
    return !bumps(crowd, at) && !onBareRoad(crowd, at); // round a lamp, not off the kerb
  };
  const isFreeOn = (side) => LOOK_AHEAD.every((ahead) => isFree(side, ahead));
  if (isFreeOn(wish)) return wish;
  const nearest = SIDES.toSorted((a, b) => Math.abs(a - wish) - Math.abs(b - wish));
  return nearest.find(isFreeOn) ?? nearest.find((side) => isFree(side, 0)) ?? wish;
}

// Whether something fills the pavement at `pos` on p's line from side to side (a subway entrance): no way past.
// Remembered per place, since nothing solid moves.
function isShut(crowd, p, pos) {
  if (!crowd.solids) return false;
  const key = `${p.vertical},${p.line},${p.dir},${Math.round(pos * 10)}`;
  if (!crowd.shut.has(key))
    crowd.shut.set(
      key,
      SIDES.every((side) => bumps(crowd, spotOf(crowd, { ...p, side, pos }))),
    );
  return crowd.shut.get(key);
}

// How wide the road is that a line runs beside, at `pos` along it: 0 where it has a gap. A line is a pavement only where that is its width.
function widthThere(crowd, line, vertical, pos) {
  if (!crowd.city) return line.width;
  const u = Math.floor(pos) + (vertical ? crowd.gy0 : crowd.gx0);
  return roadWidthAt(line.index, vertical ? ROAD_EVERY_X : ROAD_EVERY_Y, u, crowd.city);
}
// The line of the pavement p is on where it is at `pos`: past a junction their road may go on wider or narrower, and its pavement
// with it, on a line of its own.
function lineThere(crowd, p, pos) {
  const line = lineOf(crowd, p);
  const width = widthThere(crowd, line, p.vertical, pos);
  if (!width || width === line.width) return line;
  const lines = p.vertical ? crowd.xs : crowd.ys;
  return lines.find((l) => l.index === line.index && l.side === line.side && l.width === width) ?? line;
}
// Half-way over a road p changes to the line their pavement has on the other side, on the spot.
function changeLine(crowd, p) {
  const { crossing } = p;
  if (!crossing || (p.pos - crossing.road - 1) * p.dir < 0) return;
  const line = (p.vertical ? crowd.xs : crowd.ys).indexOf(lineThere(crowd, p, p.to));
  if (line === p.line) return;
  const before = spotOf(crowd, p);
  p.line = line;
  const after = spotOf(crowd, p);
  p.side += p.vertical ? before.x - after.x : before.y - after.y;
}

// The next corner along p's line in its direction, or just past the map's edge if there is none.
function nextCorner(crowd, p) {
  // where the lines meet out on a road there is no corner (a city road's line for its other width)
  const isCorner = (l) => {
    const { at, middle } = lineThere(crowd, p, l.at);
    // across from a road that comes from the other side only: as wide as that is
    const width = widthThere(crowd, l, !p.vertical, at) || widthThere(crowd, l, !p.vertical, middle);
    if (width && width !== l.width) return false; // that road's pavement lies elsewhere here
    return !isRoad(p.vertical ? cellAt(crowd, at, l.at) : cellAt(crowd, l.at, at));
  };
  const stops = p.vertical ? crowd.ys : crowd.xs;
  const ahead =
    p.dir > 0
      ? stops.find((l) => l.at > p.pos + 1e-6 && isCorner(l))
      : stops.findLast((l) => l.at < p.pos - 1e-6 && isCorner(l));
  return ahead?.at ?? (p.dir > 0 ? lengthOf(crowd, p) + 0.5 : -0.5);
}

const isOut = (crowd, p) => p.to < 0 || p.to > lengthOf(crowd, p);

const isInRoad = (crowd, line, isVertical, pos) =>
  isRoad(isVertical ? cellAt(crowd, line.at, pos) : cellAt(crowd, pos, line.at));

// What lies between p and the next corner if p walked on that way, as { kind, to }, `to` being how far they can go: 'walk', 'cross' (a
// road with its crossing), 'out' (off the map), 'stub' (pavement that ends on the way, at water, a bush, a fence or the edge of a
// map with no way on past it: people turn back there) or null (a road with no way over it, or nowhere to go at all).
const STUB = 3; // tiles: a shorter one is not worth walking down
const END_ROOM = 0.6; // people turn back this far before what is in the way
// The middle of the road between p and `to`, where the line changes.
const middleBetween = (crowd, p, to) => {
  const roads = (p.vertical ? crowd.ys : crowd.xs).map((l) => l.middle + 1);
  return roads.find((m) => (m - p.pos) * p.dir > 0 && (to - m) * p.dir > 0) ?? null;
};
function wayAhead(crowd, p) {
  const to = nextCorner(crowd, p);
  const [near, far] = [lineOf(crowd, p), lineThere(crowd, p, to)];
  const half = near === far ? null : middleBetween(crowd, p, to);
  let line = near;
  const along = (pos) => {
    const across = line.at - line.side * aroundAt(line, pos)[0];
    return p.vertical ? { x: across, y: pos } : { x: pos, y: across };
  };
  const besideRoad = (pos) => {
    const at = along(pos);
    return isRoad(cellAt(crowd, at.x + (p.vertical ? line.side : 0), at.y + (p.vertical ? 0 : line.side)));
  };
  // a road tile of a road running the way p walks: down a lane (a line of a city road's other width), not across
  const lengthwise = (pos) => {
    const at = p.vertical ? { x: line.at, y: pos } : { x: pos, y: line.at };
    const kind = roadKind(crowd.gx0 + Math.floor(at.x), crowd.gy0 + Math.floor(at.y), crowd.city);
    return kind?.dir === (p.vertical ? 'ns' : 'ew');
  };
  let road = false;
  let offSidewalk = false;
  const none = { kind: null, to };
  // a way on which p would set foot on the road anywhere but on a crossing ends before there
  const onFoot = (way) => {
    const off = way.kind ? offCrossings(crowd, p, way.to, half, far) : null;
    return off === null ? way : stub(off - END_ROOM * p.dir);
  };
  const stub = (end) => {
    const last = p.dir > 0 ? Math.max(p.pos, end) : Math.min(p.pos, end);
    return road || offSidewalk || last === p.pos ? none : onFoot({ kind: 'stub', to: last });
  };
  const samples = Math.ceil(Math.abs(to - p.pos) * 4); // every quarter tile, so no single tile is missed
  for (let k = 1; k <= samples; k++) {
    const pos = p.pos + ((to - p.pos) * k) / samples;
    if (half !== null && (pos - half) * p.dir > 0) line = far;
    const cell = cellAt(crowd, along(pos).x, along(pos).y);
    if (!cell) {
      if (road || offSidewalk) return none; // nobody walks off the map across a road with no crossing, or through a lot
      return leadsOver(crowd, p) ? onFoot({ kind: 'out', to }) : stub(atEdge(crowd, p));
    }
    // the line itself runs in the road here, even if a way round a ramp takes it off it
    if (isInRoad(crowd, line, p.vertical, pos) && lengthwise(pos)) return none;
    // no way through water or private premises, nor over the end of a highway's ramp
    if (cell.n === NAMES.water || isClosed(cell, along(pos), crowd)) return stub(pos - END_ROOM * p.dir);
    if (crowd.blocked.has(Math.floor(along(pos).y) * W + Math.floor(along(pos).x)))
      return stub(pos - END_ROOM * p.dir);
    if (isShut(crowd, p, pos)) return stub(pos - END_ROOM * p.dir);
    if (isRoad(cell)) {
      if (lengthwise(pos)) return none;
      road = true;
    } else if (!aroundAt(line, pos)[0] && !besideRoad(pos)) offSidewalk = true; // a line of the road's other width runs through a lot here
  }
  if (!road && offSidewalk) return none;
  if (road && isBend(crowd, p)) return none; // no crossing where a road only turns
  return onFoot({ kind: road ? 'cross' : 'walk', to });
}
// Whether every bit of road on p's way to `to` is a zebra crossing or the refuge half-way over one (Rex, 2027-01-02): nobody walks
// over a junction's middle, the bare road before a big junction's crossing, a road with no crossing at all or along a country road
// where the pavement's line meets it. Looked at where p would really walk, round the corners, in the middle of their side of the
// way; past `half` on the line `far` has there.
const OVER_STEP = 0.1; // tiles
// Returns null if so, else where p would first step on other road.
function offCrossings(crowd, p, to, half, far) {
  const lines = p.vertical ? crowd.xs : crowd.ys;
  const walker = { ...p, side: 0, jitter: 0, pause: null };
  const steps = Math.ceil(Math.abs(to - p.pos) / OVER_STEP);
  for (let k = 0; k <= steps; k++) {
    const pos = p.pos + ((to - p.pos) * k) / steps;
    const line = half !== null && (pos - half) * p.dir > 0 ? lines.indexOf(far) : p.line;
    const { x, y } = spotOf(crowd, { ...walker, pos, line });
    const cell = cellAt(crowd, x, y);
    if (isRoad(cell) && !crowd.crossings.has(Math.floor(y) * W + Math.floor(x))) return pos;
  }
  return null;
}
// Sends p on their way: to the next corner, off the map or to where the pavement ends (`isEnd`). Returns the kind.
function aim(crowd, p) {
  const { kind, to } = wayAhead(crowd, p);
  Object.assign(p, { to, isEnd: kind === 'stub' });
  // no way on there, but back the way they came at a dead end they go all the same: not out onto the road, though
  const off = kind ? null : offCrossings(crowd, p, to, null, null);
  if (off !== null) {
    const end = off - END_ROOM * p.dir;
    Object.assign(p, { to: (end - p.pos) * p.dir > 0 ? end : p.pos, isEnd: true });
  }
  return kind;
}
const lengthAhead = (crowd, p) => {
  const { kind, to } = wayAhead(crowd, p);
  return kind ? Math.abs(to - p.pos) : 0;
};
const isWorthIt = (crowd, p) => {
  const { kind, to } = wayAhead(crowd, p);
  return ['walk', 'out'].includes(kind) || (kind === 'stub' && Math.abs(to - p.pos) >= STUB);
};
// How long the pavement p is on is, both ways: too short, and they would only turn round and round.
const roomRound = (crowd, p) => lengthAhead(crowd, p) + lengthAhead(crowd, turnedBack(p));
function turnBack(crowd, p) {
  Object.assign(p, turnedBack(p), { held: 0 });
  if (p.crossing) p.crossing.ways = null; // the lanes ahead are others now
  aim(crowd, p);
}

// Whether p stands on a sidewalk with sidewalk (or the map's edge) ahead: where people may start out.
const onSidewalk = (crowd, p) =>
  !isInRoad(crowd, lineOf(crowd, p), p.vertical, p.pos) &&
  walkable(crowd, spotOf(crowd, p)) &&
  Boolean(wayAhead(crowd, p).kind);

// The road a crossing from p's corner goes over: a middle row/column of it across p's way, and the signal axis that
// stops its traffic (crossing an east-west road means walking north-south).
function crossingOf(crowd, p) {
  const corner = (p.vertical ? crowd.ys : crowd.xs).find((l) => Math.abs(l.at - p.pos) < 1e-6);
  return { road: corner.middle, axis: p.vertical ? 'ew' : 'ns', line: lineOf(crowd, p).middle };
}

// The signal cycle of the junction p's crossing is at; null at a bend.
function offsetOf(crowd, p, { road, line }) {
  const [gx, gy] = p.vertical ? [crowd.gx0 + line, crowd.gy0 + road] : [crowd.gx0 + road, crowd.gy0 + line];
  return junctionOffset(crowd.base, gx, gy, crowd.city);
}
function isBend(crowd, p) {
  const isCorner = (p.vertical ? crowd.ys : crowd.xs).some((l) => Math.abs(l.at - p.pos) < 1e-6);
  return isCorner && offsetOf(crowd, p, crossingOf(crowd, p)) === null;
}

// Whether p may step out now: the traffic has red for as long as it takes to the far kerb, or to the island in the middle of a wide
// road, where they wait again.
function canCross(crowd, p, t) {
  const { axis } = p.crossing;
  const offset = offsetOf(crowd, p, p.crossing);
  return signalAt(offset, t)[axis] === 'red' && signalAt(offset, t + secondsOver(crowd, p))[axis] === 'red';
}

// How long p needs for the lanes ahead. Remembered for the way they are on: whoever waits asks at every step.
function secondsOver(crowd, p) {
  const { crossing } = p;
  crossing.ways ??= lanesAhead(crowd, p);
  const next = crossing.ways.find(([, to]) => (to - p.pos) * p.dir > 0);
  return Math.max(CROSS_NEEDS, next ? Math.abs(next[1] - next[0]) / HURRY + 1 : 0);
}
// The stretches of road [from, to] on p's way to the corner across.
function lanesAhead(crowd, p) {
  const ways = [];
  const STEP = 0.25;
  for (let pos = p.pos, was = false; (p.to - pos) * p.dir >= -STEP; pos += STEP * p.dir) {
    const is = onRoad(crowd, p, pos);
    if (is && !was) ways.push([pos, pos]);
    if (is) ways.at(-1)[1] = pos + STEP * p.dir;
    was = is;
  }
  return ways;
}

// The ways on from the corner p stands at: straight on and to either side, as [{ way, kind, straight }].
function waysOn(crowd, p) {
  const here = { ...p };
  const options = [];
  const consider = (vertical, dir, straight) => {
    const lines = vertical ? crowd.xs : crowd.ys;
    const point = spotOf(crowd, here, true);
    const line = lines.findIndex((l) => Math.abs(l.at - (vertical ? point.x : point.y)) < 1e-6);
    if (line < 0) return;
    const pos = vertical ? point.y : point.x;
    const way = { ...here, vertical, line, pos, dir };
    const { kind } = wayAhead(crowd, way);
    if (kind === 'cross' || isWorthIt(crowd, way)) options.push({ way, kind, straight });
  };
  consider(p.vertical, p.dir, true);
  consider(!p.vertical, 1, false);
  consider(!p.vertical, -1, false);
  return options;
}

// Whether p, walking to a corner, could do nothing from there but cross roads (the pavement ends at water all round):
// they would go to and fro over the crossing for ever, and hold up the traffic.
function isTrapped(crowd, p) {
  const corners = [{ ...p, pos: p.to }];
  const seen = new Set();
  for (const at of corners) {
    if (at.pos < 0 || at.pos > lengthOf(crowd, at)) return false; // off the map's edge
    const { x, y } = spotOf(crowd, at, true);
    if (seen.has(`${x},${y}`)) continue;
    seen.add(`${x},${y}`);
    // back the way they are facing away from counts as well
    const ways = [...waysOn(crowd, at), ...waysOn(crowd, { ...at, dir: -at.dir }).filter((o) => o.straight)];
    if (ways.some((o) => o.kind !== 'cross')) return false;
    for (const { way } of ways) corners.push({ ...way, pos: nextCorner(crowd, way) });
  }
  return true;
}

// At a corner: go straight on, turn either way or, with no other way, turn back. A road ahead means a crossing.
function chooseWay(crowd, p) {
  const ways = waysOn(crowd, p);
  // not where the pavement soon ends, unless there is nothing else but crossing roads
  const onward = ways.filter((o) => o.kind !== 'stub');
  const options = onward.some((o) => o.kind !== 'cross') ? onward : ways;
  const straight = options.find((o) => o.straight);
  let pick = null;
  if (straight && p.r() < STRAIGHT) pick = straight;
  else if (options.length) pick = options[Math.floor(p.r() * options.length)];
  if (pick) {
    const { vertical, line, pos, dir } = pick.way;
    Object.assign(p, { vertical, line, pos, dir });
  } else p.dir = -p.dir; // a dead end: back the way they came
  p.crossing = aim(crowd, p) === 'cross' ? crossingOf(crowd, p) : null;
  p.waiting = !!p.crossing;
}

// Joins the crowds of maps lying side by side: `parts` = [{ crowd, origin }], `origin` where a map's corner lies on the land
// they share. People then walk on from one into the next. Call it again when crowds come or go.
export function joinCrowds(parts) {
  for (const { crowd } of parts) crowd.goesOn.clear();
  for (const { crowd, origin } of parts)
    crowd.beside = parts
      .map((o) => ({ crowd: o.crowd, dx: o.origin[0] - origin[0], dy: o.origin[1] - origin[1] }))
      .filter(({ dx, dy }) => (Math.abs(dx) === W && !dy) || (!dx && Math.abs(dy) === crowd.rows));
}
const NEAR_EDGE = 1; // tiles from the edge at which people on both sides of it mind each other
function strangersOf({ beside, rows }) {
  const list = [];
  for (const { crowd, dx, dy } of beside)
    for (const q of crowd.people) {
      const at = placeOf(crowd, q);
      const [x, y] = [at.x + dx, at.y + dy];
      if (x > -NEAR_EDGE && y > -NEAR_EDGE && x < W + NEAR_EDGE && y < rows + NEAR_EDGE)
        list.push({ q, x, y });
    }
  return list;
}

// Where p, at the edge of the map, walks on in the next one: { crowd, way }, on the very same spot of the same pavement, or null
// when nobody is out there, or the pavement does not go on.
const SAME_SPOT = 0.03;
const atEdge = (crowd, p) => (p.dir > 0 ? lengthOf(crowd, p) - EDGE : EDGE);
// Whether people going p's way can walk on over the edge, as far as anyone knows. Remembered: the land does not change.
function leadsOver(crowd, p) {
  const key = `${p.vertical},${p.line},${p.dir}`;
  if (!crowd.goesOn.has(key)) {
    const walker = { ...p, side: 0, jitter: 0, pos: atEdge(crowd, p) };
    const isEnd = crowd.beside.some((next) => isAhead(next, p)) && !wayOver(crowd, walker);
    crowd.goesOn.set(key, !isEnd);
  }
  return crowd.goesOn.get(key);
}
const isAhead = ({ dx, dy }, p) => Math.sign(p.vertical ? dy : dx) === p.dir;
function wayOver(crowd, p) {
  const next = crowd.beside.find((o) => isAhead(o, p));
  if (!next) return null;
  const from = lineOf(crowd, p);
  const line = (p.vertical ? next.crowd.xs : next.crowd.ys).findIndex(
    (l) => Math.abs(l.at - from.at) < 1e-6 && l.side === from.side,
  );
  if (line < 0) return null;
  const here = spotOf(crowd, p);
  const goal = [here.x - next.dx, here.y - next.dy];
  goal[p.vertical ? 1 : 0] += 2 * EDGE * p.dir; // from just this side of the edge to just past it
  const way = { ...p, line, pos: atEdge(next.crowd, { ...p, dir: -p.dir }) };
  // near a corner the pavement bends, and each map only knows its own corners: find the place that matches
  const [along, across] = p.vertical ? [1, 0] : [0, 1];
  let off = [0, 0];
  for (let tries = 0; tries < 8; tries++) {
    const at = spotOf(next.crowd, way);
    off = [goal[0] - at.x, goal[1] - at.y];
    way.pos += off[along];
    way.side += off[across];
  }
  const isSame = Math.hypot(...off) < SAME_SPOT && Math.abs(way.side) < STAND_IN + 2 * KEEP;
  if (!isSame || way.pos <= 0 || way.pos >= lengthOf(next.crowd, way)) return null;
  return onSidewalk(next.crowd, way) && isWorthIt(next.crowd, way) ? { ...next, way } : null;
}

// p has come to the edge of the map: over it, or back the way they came once that is clear.
function leaveMap(crowd, p, step, others, vehicles) {
  const over = wayOver(crowd, p);
  const moved = (list) => list.map((o) => ({ ...o, x: o.x - over.dx, y: o.y - over.dy }));
  if (over && !crowdedAt(over.crowd, over.way, p, moved(others))) {
    if (!touchesVehicle(spotOf(over.crowd, over.way), moved(vehicles))) {
      Object.assign(p, over.way, { crowd: over.crowd, held: 0 });
      aim(p.crowd, p);
      crowd.people.splice(crowd.people.indexOf(p), 1);
      p.crowd.people.push(p);
      return;
    }
  }
  p.held += step;
  if (over && p.held < GIVE_UP) return; // someone is in the way there
  turnBack(crowd, p);
}

// Where p would stand about at their place on the pavement, as p.side, or null where people should keep walking: near a corner, a
// crossing, a gate or the edge, beside a ramp, or with no room by the lots.
function standAside(crowd, p, others) {
  if (p.crossing || p.pause || p.held) return null;
  const line = lineOf(crowd, p);
  const isNear = (at) => Math.abs(at - p.pos) < CLEAR_WAY;
  if (isNear(0) || isNear(lengthOf(crowd, p)) || (p.vertical ? crowd.ys : crowd.xs).some((l) => isNear(l.at)))
    return null;
  if (aroundAt(line, p.pos)[0]) return null;
  const side = -line.side * STAND_IN - keepRight(p);
  const there = { ...p, side };
  for (const ahead of [-CLEAR_WAY, 0, CLEAR_WAY]) {
    const pos = p.pos + ahead;
    for (const q of [
      { ...p, side: 0, pos },
      { ...there, pos },
    ]) {
      const at = spotOf(crowd, q);
      if (!walkable(crowd, at) || cellAt(crowd, at.x, at.y).n === NAMES.road) return null; // a car park's gate is road too
    }
  }
  return crowdedAt(crowd, there, p, others) ? null : side;
}

// p stops for a while: for a chat when somebody on the same pavement is close by and can stop too, else on their own.
function stopFor(crowd, p, others) {
  const side = standAside(crowd, p, others);
  if (side === null) return;
  const between = ([lo, hi]) => lo + p.r() * (hi - lo);
  const stand = (q, kind, place, length, face) =>
    (q.pause = { kind, side: place, length, left: length, face, late: 0 });
  const near = (q) => {
    const gap = Math.abs(q.pos - p.pos);
    return (
      q !== p && q.vertical === p.vertical && q.line === p.line && gap > CHAT_GAP[0] && gap < CHAT_GAP[1]
    );
  };
  for (const friend of p.r() < CHATTY ? crowd.people.filter(near) : []) {
    const theirs = standAside(crowd, friend, others);
    if (theirs === null) continue;
    const on = Math.sign(friend.pos - p.pos);
    const length = between(CHAT);
    const towards = (way) => (p.vertical ? [0, way] : [way, 0]);
    stand(p, 'chat', side, length, towards(on));
    return void stand(friend, 'chat', theirs, length, towards(-on));
  }
  const kinds = Object.keys(PAUSES);
  const kind = kinds[Math.floor(p.r() * kinds.length)];
  const { side: road } = lineOf(crowd, p);
  stand(p, kind, side, between(PAUSES[kind]), p.vertical ? [road, 0] : [0, road]);
}

// p stands about: first the step aside, then what they stopped for. With no room to get there they walk on.
function standAbout(crowd, p, step, others) {
  const { pause } = p;
  const by = pause.side - p.side;
  if (Math.abs(by) > 1e-6) {
    const moved = { ...p, side: p.side + Math.sign(by) * Math.min(Math.abs(by), SIDEWAYS * step) };
    if (crowdedAt(crowd, moved, p, others) || bumps(crowd, spotOf(crowd, moved))) {
      pause.late += step;
      if (pause.late > GIVE_UP) p.pause = null;
    } else {
      p.side = moved.side;
      p.walking = true;
    }
    return;
  }
  pause.left -= step;
  if (pause.left <= 0) p.pause = null;
}

// How many tiles p really goes for each tile along their line: more round a corner or a ramp.
function stretch(crowd, p) {
  const [a, b] = [p.pos, p.pos + p.dir * 0.05].map((pos) => spotOf(crowd, { ...p, pos }));
  return Math.max(1, Math.hypot(b.x - a.x, b.y - a.y) / 0.05);
}
function isBigCorner(crowd, p) {
  const { x, y } = spotOf(crowd, p, true);
  const [v, h] = [
    crowd.xs.find((l) => Math.abs(l.at - x) < 1e-6),
    crowd.ys.find((l) => Math.abs(l.at - y) < 1e-6),
  ];
  const corner = v && h && crowd.corners.get(`${v.at + v.side * IN},${h.at + h.side * IN}`);
  return Boolean(corner) && (corner.r === BIG_R || !corner.r);
}

// Runs the crowd from time t for dt seconds. `others`: story characters as { x, y } (map tile units, centres at .5);
// `vehicles`: what every vehicle covers, as boxes { x, y, hx, hy } (game/traffic.js vehicleBoxes). People wait for both.
export function stepCrowd(crowd, t, dt, others = [], vehicles = []) {
  for (let done = 0; done < dt; done += MAX_DT) {
    const step = Math.min(MAX_DT, dt - done);
    crowd.strangers = strangersOf(crowd);
    for (const p of [...crowd.people]) {
      p.walking = false;
      if (!p.pause && p.r() < STOPS * step) stopFor(crowd, p, others);
      if (p.pause) {
        standAbout(crowd, p, step, others);
        continue;
      }
      if (p.waiting && !canCross(crowd, p, t + done)) continue; // still waiting until the first step is taken
      // back towards their usual place on the pavement, or round a pole ahead, once that is clear
      const back = Math.abs(p.side) > SIDE_MAX + DODGE ? DODGE : DODGE / 4; // far off it after a road that changes width
      const wish = freeSide(crowd, p, Math.sign(p.side) * Math.max(0, Math.abs(p.side) - back));
      const side = p.side + Math.max(-DODGE, Math.min(DODGE, wish - p.side));
      const aside = { ...p, side };
      const isOff = (q) => onBareRoad(crowd, spotOf(crowd, q));
      if (side !== p.side && !crowdedAt(crowd, aside, p, others) && !bumps(crowd, spotOf(crowd, aside)))
        if (!isOff(aside) || isOff(p)) p.side = side;
      const isLeaving = isOut(crowd, p);
      const goal = isLeaving ? atEdge(crowd, p) : p.to;
      const left = Math.max(0, (goal - p.pos) * p.dir);
      const pace = p.crossing && onRoad(crowd, p, p.pos) ? Math.max(p.pace, HURRY) : p.pace;
      const move = Math.min(left, (pace * step) / stretch(crowd, p));
      // reaching a corner turns p onto another line (and so the other side of it): look at where that puts p first
      const atCorner = move >= left && !isLeaving && !p.isEnd;
      const turned = atCorner ? { ...p, pos: p.to } : null;
      if (turned) {
        chooseWay(crowd, turned);
        turned.side = freeSide(crowd, turned, turned.side);
        // someone about to cross waits a little back from the corner, leaving it free for people walking past, unless
        // somebody already stands there: then at the corner itself, until the light lets them go
        if (isBigCorner(crowd, turned)) turned.waiting = false; // they go on to the crossing and wait at its kerb
        const back = turned.waiting && { ...turned, pos: turned.pos - turned.dir * WAIT_BACK };
        if (back && !crowdedAt(crowd, back, p, others)) turned.pos = back.pos;
      }
      // stepping off the kerb onto the road: only while the light still says so (they may have been held up)
      const next = p.pos + move * p.dir;
      if (p.crossing && onRoad(crowd, p, next) && !onRoad(crowd, p, p.pos) && !canCross(crowd, p, t + done))
        continue;
      if (
        !clear(crowd, p, next, others, vehicles) ||
        (turned &&
          (crowdedAt(crowd, turned, p, others) ||
            touchesVehicle(spotOf(crowd, turned), vehicles) ||
            bumps(crowd, spotOf(crowd, turned))))
      ) {
        p.held += step;
        const back = turnedBack(p);
        // back the way they came: along sidewalk, or off the road to the kerb they left (always open: they came that
        // way)
        const canTurn =
          onRoad(crowd, p, p.pos) ||
          ['walk', 'out', 'stub', ...(p.crossing ? ['cross'] : [])].includes(wayAhead(crowd, back).kind);
        if (p.held > GIVE_UP && canTurn && !crowdedAt(crowd, back, p, others)) {
          turnBack(crowd, p); // someone is in the way for good
        } else if (!p.crossing) dodge(crowd, p, others, vehicles); // step aside and try again next step
        continue;
      }
      p.waiting = false;
      p.pos += move * p.dir;
      p.walking = move > 0;
      changeLine(crowd, p);
      if (isLeaving && move >= left) {
        leaveMap(crowd, p, step, others, vehicles);
        continue;
      }
      p.held = 0;
      if (turned) Object.assign(p, turned);
      else if (p.isEnd && move >= left) turnBack(crowd, p);
    }
  }
}

// Turns everyone of the crowd to face the way they really go: p.face, a map angle (x east, y south) for the 3D figures. Rex
// (2026-12-31): no sidesteps and no moonwalks. The way someone goes is judged from where they are drawn over a moment
// (`GAIT`), so they face round a corner as they walk round it, and the way they drift across the pavement, but not every
// little dodge; while they stand, wait or are held up they face the way their line runs (or the way they turned to stand
// about). Turns swing round at `rate` radians a second, never snapping.
const GAIT = 0.3; // seconds over which the way someone goes is judged
const GOING = 0.15; // tiles a second: slower than this they are going nowhere
const LEAP = 2.5; // tiles a second: faster than anyone walks, so a jump
export function turnCrowd(crowd, dt, rate) {
  const k = dt > 0 ? Math.min(1, dt / GAIT) : 0;
  for (const p of crowd.people) {
    const { x, y, dir } = spotOf(crowd, p);
    const was = p.seen;
    p.seen = { crowd, x, y };
    const going = p.going ?? [0, 0];
    // over to another crowd's tiles, or put a little back to wait at a corner: no step, so the way they went holds
    if (k && was?.crowd === crowd && Math.hypot(x - was.x, y - was.y) < LEAP * dt) {
      going[0] += ((x - was.x) / dt - going[0]) * k;
      going[1] += ((y - was.y) / dt - going[1]) * k;
    }
    p.going = going;
    const isGoing = p.walking && Math.hypot(going[0], going[1]) > GOING;
    const target = isGoing ? Math.atan2(going[1], going[0]) : Math.atan2(dir[1], dir[0]);
    if (p.face === undefined) p.face = target;
    const off = Math.atan2(Math.sin(target - p.face), Math.cos(target - p.face));
    p.face += Math.sign(off) * Math.min(Math.abs(off), rate * dt);
  }
}

// Everyone on the street as { x, y } (for drivers, who stop for people in the road).
export const crowdSpots = (crowd) => crowd.people.map((p) => spotOf(crowd, p));
