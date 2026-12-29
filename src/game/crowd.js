// The crowd on a civilized street: passers-by with no story who walk the sidewalks, turn at corners and cross at the
// zebra crossings, waiting at the kerb until the traffic they cross has red (game/traffic.js signals).
// Sidewalks are lines a sixth of a tile in from each road's edge (the middle of the 1 m kerbed strip); every place
// where two of them meet is a block corner. Walking straight on from a corner across a road is a crossing.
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
  SIDE_WIDTH,
} from './world.js';
import { junctionOffset, roadKind, roadCorners, KERB_W } from './roads.js';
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
const CROSS_NEEDS = 6; // seconds of red still to come before anyone steps off the kerb
const STRAIGHT = 0.5; // chance to keep going straight at a corner when that is possible
const BACK_IN = 0.4; // chances a second that someone who walked off the street comes back in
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
  for (let k = -MAIN_WIDTH; k <= count; k++) {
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
        if (at > 0 && at < count) lines.push({ at, road: start, side });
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
    (b) => Math.abs(at.x - b.x) < b.hx + PERSON_HALF && Math.abs(at.y - b.y) < b.hy + PERSON_HALF,
  );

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
    people: [],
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
    person.to = nextCorner(crowd, person);
    if (isTrapped(crowd, person)) continue;
    crowd.people.push(person);
  }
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
    crossing: null, // { road, axis } while on, or waiting at, a crossing
    waiting: false,
    walking: false, // moving this step (for limb swing)
    off: false, // walked off the street; comes back in at an edge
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
  return p.vertical
    ? { x: across + right + inX, y: p.pos + inY, dir: [turn / long, p.dir / long] }
    : { x: p.pos + inX, y: across + right + inY, dir: [p.dir / long, turn / long] };
}

// The round block corners of a street, by the point where the roads' edges meet ('x,y'): { r }, the curve's radius, or { isVertical } for the
// plain pavement across the road from a big one. Also those whose own tile is on the next street.
function cornersOf(g, seed) {
  const corners = new Map([...roadCorners(g, seed).values()].map((c) => [`${c.x},${c.y}`, { r: c.r }]));
  for (const { corner, flat } of g) {
    if (corner) corners.set(`${corner.x},${corner.y}`, { r: corner.r });
    if (flat) corners.set(`${flat.x},${flat.y}`, { isVertical: flat.isVertical });
  }
  return corners;
}
// On a wide corner the pavement's two lines leave the kerb line for one curve round its middle and meet half-way round, where people turn
// from one onto the other. `s`: how far p is from there, back along the pavement (+) or on over the crossing (−). Each returns how much further
// in from the road p is than the lines say, along p's own line and across it.
const halfWay = (r) => r - (r - IN) / Math.SQRT2;
const OFF_KERB = 1.2; // tiles over which people on a crossing come back to its line
function onRing(r, s) {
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
  const kerb = r - Math.sqrt(ring ** 2 - (r - SETBACK) ** 2); // where the pavement's middle comes to it
  if (s > -IN) {
    const along = halfWay(r) + (s / IN) * (halfWay(r) - kerb);
    return [along - IN - s, r - Math.sqrt(ring ** 2 - (r - along) ** 2) - IN];
  }
  return [kerb * Math.max(0, 1 + (s + IN) / OFF_KERB), SETBACK - IN];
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
  let [other, corner, off] = [null, null, FADE];
  for (const line of p.vertical ? crowd.ys : crowd.xs) {
    const far = Math.abs(line.at - p.pos);
    if (far >= off) continue;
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
    [on, over] = corner.r ? onRing(corner.r, s) : onFlat(corner.isVertical === p.vertical, s);
  }
  return p.vertical ? [-v.side * over, -h.side * on] : [-v.side * on, -h.side * over];
}

// Whether someone else already stands closer to p than people keep (where p would start, or walk back in).
const crowded = (crowd, p, self = null) => {
  const at = spotOf(crowd, p);
  return crowd.people.some((q) => {
    if (q === self || q.off) return false;
    const s = spotOf(crowd, q);
    return Math.hypot(s.x - at.x, s.y - at.y) < FOLLOW;
  });
};

// Whether someone (a passer-by other than `self`, or a story character) stands too close to where `q` would be.
const crowdedAt = (crowd, q, self, others) => {
  const at = spotOf(crowd, q);
  const near = (s, gap) => Math.hypot(s.x - at.x, s.y - at.y) < gap;
  return (
    crowd.people.some((o) => o !== self && !o.off && near(spotOf(crowd, o), PERSON)) ||
    others.some((o) => near(o, CHARACTER))
  );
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
    .filter((q) => q !== p && !q.off)
    .map((q) => spotOf(crowd, q))
    .concat(others)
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
  return isRoad(cell) || isPastKerb(cell, s);
};

// Whether p may move on to `pos`: nobody (passer-by or character) would be too close or closer than now, the one
// ahead going the same way is far enough on, and no vehicle stands on the road there.
function clear(crowd, p, pos, others, vehicles) {
  const here = spotOf(crowd, p),
    there = spotOf(crowd, { ...p, pos });
  if (touchesVehicle(there, vehicles)) return false;
  if (bumps(crowd, there) && !bumps(crowd, here)) return false; // a pole or a wall
  // stepping into a corner's zone: only when nobody else is in it. Someone coming off the road doesn't wait for that:
  // held up, they would stay on the road, and the traffic with them
  const corner = onRoad(crowd, p, p.pos) ? null : cornerAt(crowd, p, pos);
  if (corner && corner !== cornerAt(crowd, p, p.pos))
    if (crowd.people.some((q) => q !== p && !q.off && cornerAt(crowd, q, q.pos) === corner)) return false;
  const near = (o, gap) => {
    const now = Math.hypot(o.x - here.x, o.y - here.y),
      next = Math.hypot(o.x - there.x, o.y - there.y);
    return next < gap && next < now;
  };
  for (const q of crowd.people) {
    if (q === p || q.off) continue;
    if (q.vertical === p.vertical && q.line === p.line && q.dir === p.dir) {
      const ahead = (q.pos - pos) * p.dir;
      if (ahead > -1e-9 && ahead < FOLLOW && (q.pos - p.pos) * p.dir > 0) return false;
    }
    if (near(spotOf(crowd, q), PERSON)) return false;
  }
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
  const isFree = (side, ahead) => !bumps(crowd, spotOf(crowd, { ...p, side, pos: p.pos + ahead * p.dir }));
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

// The next corner along p's line in its direction, or just past the map's edge if there is none.
function nextCorner(crowd, p) {
  // where the lines meet out on a road there is no corner (a city road's line for its other width)
  const { at } = lineOf(crowd, p);
  const isCorner = (l) => !isRoad(p.vertical ? cellAt(crowd, at, l.at) : cellAt(crowd, l.at, at));
  const stops = p.vertical ? crowd.ys : crowd.xs;
  const ahead =
    p.dir > 0
      ? stops.find((l) => l.at > p.pos + 1e-6 && isCorner(l))
      : stops.findLast((l) => l.at < p.pos - 1e-6 && isCorner(l));
  return ahead?.at ?? (p.dir > 0 ? lengthOf(crowd, p) + 0.5 : -0.5);
}

const isInRoad = (crowd, line, isVertical, pos) =>
  isRoad(isVertical ? cellAt(crowd, line.at, pos) : cellAt(crowd, pos, line.at));

// What lies between p's corner and the next one if p walked on that way: 'walk', 'cross' (a road with its
// crossing), 'out' (off the map) or null (water, or a road with no sidewalk past it).
function segment(crowd, p) {
  const to = nextCorner(crowd, p);
  const line = lineOf(crowd, p);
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
  const samples = Math.ceil(Math.abs(to - p.pos) * 4); // every quarter tile, so no single tile is missed
  for (let k = 1; k <= samples; k++) {
    const pos = p.pos + ((to - p.pos) * k) / samples;
    const cell = cellAt(crowd, along(pos).x, along(pos).y);
    if (!cell) return road ? null : 'out'; // nobody walks off the map across a road with no crossing
    // the line itself runs in the road here, even if a way round a ramp takes it off it
    if (isInRoad(crowd, line, p.vertical, pos) && lengthwise(pos)) return null;
    // no way through water or private premises, nor over the end of a highway's ramp
    if (cell.n === NAMES.water || isClosed(cell, along(pos), crowd)) return null;
    if (crowd.blocked.has(Math.floor(along(pos).y) * W + Math.floor(along(pos).x))) return null;
    if (isShut(crowd, p, pos)) return null;
    if (isRoad(cell)) {
      if (lengthwise(pos)) return null;
      road = true;
    } else if (!aroundAt(line, pos)[0] && !besideRoad(pos)) offSidewalk = true; // a line of the road's other width runs through a lot here
  }
  if (!road && offSidewalk) return null;
  if (road && isBend(crowd, p)) return null; // no crossing where a road only turns
  return road ? 'cross' : 'walk';
}

// Whether p stands on a sidewalk with sidewalk (or the map's edge) ahead: where people may start out.
const onSidewalk = (crowd, p) =>
  !isInRoad(crowd, lineOf(crowd, p), p.vertical, p.pos) &&
  walkable(crowd, spotOf(crowd, p)) &&
  ['walk', 'out'].includes(segment(crowd, p));

// The road a crossing from p's corner goes over: its first row/column across p's way, and the signal axis that
// stops its traffic (crossing an east-west road means walking north-south).
function crossingOf(crowd, p) {
  const corner = (p.vertical ? crowd.ys : crowd.xs).find((l) => Math.abs(l.at - p.pos) < 1e-6);
  return { road: corner.road, axis: p.vertical ? 'ew' : 'ns', line: lineOf(crowd, p).road };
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

function canCross(crowd, p, t) {
  const { axis } = p.crossing;
  const offset = offsetOf(crowd, p, p.crossing);
  return signalAt(offset, t)[axis] === 'red' && signalAt(offset, t + CROSS_NEEDS)[axis] === 'red';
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
    const kind = segment(crowd, way);
    if (kind) options.push({ way, kind, straight });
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
  const options = waysOn(crowd, p);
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
  if (!onSidewalk(crowd, way) || crowded(crowd, way, p)) return;
  Object.assign(p, way, { off: false, crossing: null, waiting: false });
  p.to = nextCorner(crowd, p);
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
    for (const p of crowd.people) {
      p.walking = false;
      if (p.off) {
        comeBack(crowd, p, step);
        continue;
      }
      if (p.waiting && !canCross(crowd, p, t + done)) continue; // still waiting until the first step is taken
      // back towards their usual place on the pavement, or round a pole ahead, once that is clear
      const wish = freeSide(crowd, p, Math.sign(p.side) * Math.max(0, Math.abs(p.side) - DODGE / 4));
      const side = p.side + Math.max(-DODGE, Math.min(DODGE, wish - p.side));
      const aside = { ...p, side };
      if (side !== p.side && !crowdedAt(crowd, aside, p, others) && !bumps(crowd, spotOf(crowd, aside)))
        p.side = side;
      const left = (p.to - p.pos) * p.dir;
      const move = Math.min(left, (p.pace * step) / stretch(crowd, p));
      // reaching a corner turns p onto another line (and so the other side of it): look at where that puts p first
      const atCorner = move >= left && p.to >= 0 && p.to <= lengthOf(crowd, p);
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
          ['walk', 'out', ...(p.crossing ? ['cross'] : [])].includes(segment(crowd, back));
        if (p.held > GIVE_UP && canTurn && !crowdedAt(crowd, back, p, others)) {
          Object.assign(p, back); // someone is in the way for good: go back
          p.to = nextCorner(crowd, p);
          p.held = 0;
        } else if (!p.crossing) dodge(crowd, p, others, vehicles); // step aside and try again next step
        continue;
      }
      p.held = 0;
      p.waiting = false;
      p.pos += move * p.dir;
      p.walking = move > 0;
      if (move < left) continue;
      if (turned) Object.assign(p, turned);
      else p.off = true; // walked off the map's edge
    }
  }
}

// Everyone on the street as { x, y } (for drivers, who stop for people in the road).
export const crowdSpots = (crowd) => crowd.people.filter((p) => !p.off).map((p) => spotOf(crowd, p));
