// Traffic on the elevated highways (game/highways.js): vehicles keep a safe gap on each lane and ramp, slow down
// before taking a ramp, and wait at a ramp's end until there is room to merge. On the outer lane a driver may plan
// to leave at an interchange's exit; at each split they pick a branch (right, left over the flyover, or down the
// helix to the street, where they join its traffic). Vehicles drive off the street's edges and come back in where
// there is room, as on the roads below (game/traffic.js).
// No bicycles on a highway. Animation state: never saved.
import { hs, rng, W, H } from './world.js';
import {
  VEHICLES,
  rampFoot,
  closeUnderRamp,
  mayJoin,
  laneGap,
  landFromRamp,
  footLeadsOn,
  takeFromGround,
  nextUp,
  streetSpot,
} from './traffic.js';
import { pathPoint } from './highways.js';
import { LANE, LANES } from './interchange.js';

const TYPES = Object.keys(VEHICLES).filter((type) => type !== 'bicycle');
const TOTAL = TYPES.reduce((sum, type) => sum + VEHICLES[type].weight, 0);
const ACCEL = 2; // tiles/s²
const BRAKE = 3;
const GAP = 0.6;
const DENSITY = 1 / 6; // vehicles a tile of a plain highway's lane…
// …and less on more lanes: whoever is on them has to fit on the plain stretches they come from and lead to.
const densityOn = (lanes) => (DENSITY * 3) / Math.max(3, lanes + 1);
const LEAVE = 0.4; // share of drivers who take a ramp at the interchange ahead
const BACK_IN = 0.5; // chances a second that a vehicle off the street comes back in
const MAX_DT = 0.1;
const TOP_SPEED = 1.6; // a highway lets vehicles go this much faster than in town

function pickType(roll) {
  let left = roll * TOTAL;
  for (const type of TYPES) {
    left -= VEHICLES[type].weight;
    if (left < 0) return type;
  }
  return 'car';
}

function newVehicle(r, id) {
  const type = pickType(r());
  const { size, speed, colours } = VEHICLES[type];
  return {
    id,
    type,
    colour: colours[Math.floor(r() * colours.length)],
    len: size[0],
    top: speed * TOP_SPEED * (0.85 + r() * 0.15),
    path: null,
    s: 0,
    v: 0,
    plan: null, // the diverge { at, ramp } this driver will take
    off: false,
    wait: 0,
    r: rng(id),
  };
}

const fits = (tr, path, s, len, self) =>
  thoseOn(tr, path).every((o) => o.v === self || Math.abs(o.s - s) >= (len + o.len) / 2 + GAP);

// Everyone on `path`, as [{ v, s, len }], those still partly in it as they change lane (`leaves`) too. While a network steps, each
// street keeps its vehicles sorted by path (`byPath`): asking all of them each time took most of a step.
const thoseOn = (tr, path) =>
  (tr.byPath ? (tr.byPath.get(path) ?? []) : tr.vehicles.filter((o) => isOn(o, path))).map((o) => ({
    v: o,
    s: o.path === path ? o.s : o.s + o.leaves.by,
    len: o.len,
  }));
const isOn = (v, path) => !v.off && (v.path === path || v.leaves?.path === path);
const pathsOf = (v) => (v.off ? [] : v.leaves ? [v.path, v.leaves.path] : [v.path]);
function sortByPath(tr) {
  tr.byPath = new Map();
  for (const v of tr.vehicles) join(tr, v, pathsOf(v));
}
function join(tr, v, paths) {
  for (const path of paths) {
    if (!tr.byPath.has(path)) tr.byPath.set(path, []);
    tr.byPath.get(path).push(v);
  }
}
// After v's turn: it may have gone on to another path, or off.
function resort(tr, v, was) {
  const now = pathsOf(v);
  if (now.length === was.length && now.every((path, i) => path === was[i])) return;
  for (const path of was) {
    const list = tr.byPath.get(path);
    list.splice(list.indexOf(v), 1);
  }
  join(tr, v, now);
}

// Whether v could stand at s on `path`, or on the copy of it another street runs (see linkHighways).
const fitsOn = (tr, path, s, len, self) =>
  path.canon ? fits(path.canon.tr, path.canon.path, s, len, self) : fits(tr, path, s, len, self);

// Whether a driver at s on `path` gets anywhere: it doesn't end in a road that leads nowhere (`cut`, markDeadEnds), or
// there is an exit ahead that does.
const leadsFrom = (path, s = 0) => !path.cut || path.diverges.some((d) => d.at >= s && leadsFrom(d.ramp));

// A driver on a main lane picks, now and then, a ramp further along it to leave by; on a wide deck they made up their mind on the way
// to it (`v.exit`, changeLane).
function plan(v, from = v.s + 4) {
  const ahead = v.path.diverges.filter(
    (d) => d.at > from && leadsFrom(d.ramp) && !(isExitOf(v, d) && !v.exit.isTaken),
  );
  const exit = ahead.find((d) => isExitOf(v, d));
  if (exit) return (v.plan = exit);
  const leaves = v.r() < LEAVE || v.path.cut; // where the highway is cut off ahead, everyone takes an exit
  v.plan = ahead.length && leaves ? ahead[Math.floor(v.r() * ahead.length)] : null;
}

// Puts v on `path` at s. Coming from another path, which led on into this one at `entry`, its rear axle is still there for
// a while: `v.tail` (highwaySpot), `shift` tiles away when that path is another street's.
function put(v, path, s, entry = null, shift = [0, 0]) {
  v.tail = entry === null ? null : { path: v.path, s: v.s, entry, shift };
  Object.assign(v, { path, s, off: false, aside: 0, leaves: null });
  v.plan = null;
  const open = path.next.filter((p) => leadsFrom(p));
  const ways = open.length ? open : path.next;
  v.branch = ways.length ? ways[Math.floor(v.r() * ways.length)] : null; // where a split takes them
  if (path.kind === 'main') plan(v);
}

// v drives on onto `path`, `over` tiles past the point `at` where its own leads into it; when another street runs that
// ramp, it waits a moment for stepHighways to pass it on.
function driveOn(v, path, at, over) {
  if (!path.canon) return put(v, path, at + over, at);
  v.atSeam = true;
  v.seamTo = { ...path.canon, s: at + over };
}

// Changing lane, where a highway has three lanes a way or more: out to the outermost for an exit they mean to take, in from a lane that soon
// ends, else to where there is more room ahead, or now and then for no reason one can see. The rules move them at once; `aside` is how
// much of a lane they are still drawn to the right (1) or left (-1) of it, until SLIDE tiles on, and `leaves` the lane they are still
// partly in: { path, by }, by = how much further along that one they are.
const SLIDE = 8;
const LOOK_EVERY = [0.4, 1]; // seconds between two looks, at the least and more by chance
const BEFORE_EXIT = 100; // tiles before an exit within which drivers make up their minds
const LANE_ENDS = 60; // tiles before a lane's end from which they look for a place further in, and nobody comes onto it
const CROWDED = 9; // tiles to the one ahead: with less they look for a freer lane…
const MORE_ROOM = 4; // …with this much more
const NO_REASON = 0.06; // of the looks
const SLOWEST = 0.3; // tiles/s: nobody comes over standing
function changeLane(tr, v, step) {
  const { path } = v;
  if (path.kind !== 'main' || path.inCoastalCurve || v.aside || v.plan || v.v < SLOWEST) return;
  v.look = (v.look ?? v.r()) - step;
  if (v.look > 0) return;
  v.look = LOOK_EVERY[0] + v.r() * LOOK_EVERY[1];
  const sides = sidesOf(tr, path);
  if (sides.lanes < 3 || path.length - v.s < SLIDE + 3 || v.s < (v.tail?.entry ?? 0) + v.len) return;
  if (nextExit(tr, v)?.isTaken) return void moveTo(tr, v, sides.out, 1);
  if (endsSoon(tr, path, v.s)) return void moveTo(tr, v, sides.in, -1);
  const here = roomAhead(tr, path, v.s, v);
  const ways = [
    [sides.in, -1],
    [sides.out, 1],
  ].filter(([list]) => list.length);
  if (here > CROWDED)
    return void (v.r() < NO_REASON && moveTo(tr, v, ...ways[Math.floor(v.r() * ways.length)]));
  const freer = ways
    .map(([list, way]) => ({
      list,
      way,
      room: Math.max(0, ...list.map((o) => roomAhead(tr, o.path, v.s + o.by, v))),
    }))
    .filter(({ room }) => room > here + MORE_ROOM)
    .sort((a, b) => b.room - a.room);
  for (const { list, way } of freer) if (moveTo(tr, v, list, way)) return;
}

// The lanes beside a main lane in its street, further in and further out: { in, out, lanes }, each [{ path, by }] with `by` how much
// further along that one a place is, and how many lanes the way has at most.
function sidesOf(tr, path) {
  if (tr.sidesFor !== tr.hw) Object.assign(tr, { sidesFor: tr.hw, sides: new Map() });
  if (tr.sides.has(path)) return tr.sides.get(path);
  const way = tr.hw.lanes.filter((l) => l.road === path.road && l.dir.join() === path.dir.join());
  const rank = (l) => LANES.indexOf(l.which);
  const by = (l) => (path.pts[0].x - l.pts[0].x) * l.dir[0] + (path.pts[0].y - l.pts[0].y) * l.dir[1];
  const at = (step) => way.filter((l) => rank(l) === rank(path) + step).map((l) => ({ path: l, by: by(l) }));
  const sides = { in: at(-1), out: at(1), lanes: new Set(way.map(rank)).size };
  tr.sides.set(path, sides);
  return sides;
}

const roomAhead = (tr, path, s, v) =>
  on(tr, path).reduce((least, o) => (o.v !== v && o.s > s ? Math.min(least, o.s - s) : least), Infinity);

// Moves v into the lane beside it (one of `list`), `way` 1 = to its right, where there is a gap and lane enough to get over; else it stays.
function moveTo(tr, v, list, way) {
  const beside = list.find(({ path, by }) => v.s + by > v.len && path.length - v.s - by > SLIDE + 3);
  if (!beside || !leadsFrom(beside.path, v.s + beside.by)) return false;
  const { path, by } = beside;
  if (way > 0 && !v.exit?.isTaken && endsSoon(tr, path, v.s + by)) return false;
  const s = v.s + by;
  const isSoonAt = (o) => o.v !== v && o.s > s && o.s - s - (v.len + o.len) / 2 - GAP < 1.5 * (v.v - o.v.v);
  if (!gapAt(tr, v, path, s, v.len) || on(tr, path).some(isSoonAt)) return false;
  const leaves = { path: v.path, by: -by };
  put(v, path, s);
  Object.assign(v, { aside: -way, leaves });
  plan(v, s + SLIDE + 2);
  return true;
}

// The next exit on v's way, within BEFORE_EXIT tiles: { key, at, isTaken }, or null. Each driver makes up their mind once for each.
const LEAVE_WIDE = 0.2; // share of drivers on a wide deck who take it
function nextExit(tr, v) {
  const { key, from } = wayOn(tr, v.path);
  const next = tr.exits?.get(key)?.find((at) => at > from + v.s + 4);
  if (next === undefined || next > from + v.s + BEFORE_EXIT) return null;
  if (v.exit?.key !== key || v.exit.at !== next) v.exit = { key, at: next, isTaken: v.r() < LEAVE_WIDE };
  return v.exit;
}
// Which way of which highway a main lane is, the same in every street of the network, and how far along it the lane starts.
function wayOn(tr, path) {
  if (path.way) return path.way;
  const [ox, oy] = tr.offset ?? [0, 0];
  const [dx, dy] = path.dir;
  const [x, y] = [path.pts[0].x + ox, path.pts[0].y + oy];
  const middle = dx ? y - dx * LANE[path.which] : x + dy * LANE[path.which];
  return (path.way = { key: `${dx},${dy}:${middle.toFixed(1)}`, from: x * dx + y * dy });
}
const isExitOf = (v, d) =>
  Boolean(v.exit && v.path.way && !d.ramp.city && v.exit.key === v.path.way.key) &&
  Math.abs(v.path.way.from + d.at - v.exit.at) < 0.1;
// Whether the lane that `path` is a piece of ends within LANE_ENDS tiles of s, in this street or a later one.
function endsSoon(tr, path, s) {
  const { key, from } = wayOn(tr, path);
  const end = tr.ends?.get(key + path.which)?.find((at) => at > from + s);
  return end !== undefined && end - from - s < LANE_ENDS;
}
// Where the exits of a network leave its highways (tr.exits: way → how far along it) and where further lanes end (tr.ends: way and lane
// → how far along), the nearest first.
function findExits(sims) {
  const [exits, ends] = [new Map(), new Map()];
  const add = (list, key, at) => (list.has(key) ? list.get(key).push(at) : list.set(key, [at]));
  for (const { tr } of sims)
    for (const lane of tr.hw.lanes) {
      const { key, from } = wayOn(tr, lane);
      for (const { at, ramp } of lane.diverges) if (!ramp.city && leadsFrom(ramp)) add(exits, key, from + at);
      if (lane.next[0]?.city) add(ends, key + lane.which, from + lane.length);
    }
  for (const list of [...exits.values(), ...ends.values()]) list.sort((a, b) => a - b);
  for (const { tr } of sims) Object.assign(tr, { exits, ends });
}

export function makeHighwayTraffic(hw, seed) {
  const tr = { hw, vehicles: [] };
  const r = rng(hs(seed + ':highway'));
  // only on this street's own stretch: a stub reaching past its edge belongs to the street next door, which seeds it
  const inStreet = (lane, s) => {
    const [a, b] = lane.pts;
    const t = s / lane.length;
    const [x, y] = [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t];
    return x >= 0 && x <= W && y >= 0 && y <= H;
  };
  hw.lanes.forEach((lane, li) => {
    const density = densityOn(sidesOf(tr, lane).lanes);
    for (let s = 1; s < lane.length - 1; s += 1) {
      if (r() >= density || !inStreet(lane, s)) continue;
      const v = newVehicle(r, hs(`${seed}:hwv:${li}:${s}`));
      if (!fits(tr, lane, s, v.len, null)) continue;
      put(v, lane, s);
      v.v = v.top * 0.8;
      tr.vehicles.push(v);
    }
  });
  return tr; // nobody starts on a ramp: drivers reach them from a lane or from the road below
}

// Where a ramp vehicle's body reaches into a main lane (ramps leave and join the decks at an angle, so a long
// vehicle's corners can reach one or even two lanes over): [{ lane, s, len }], the stretch of the lane it covers.
// Main lanes are straight and level, two points each. Bodies are in the network's tiles; tr.offset places tr's street.
const LANE_HALF = 0.45; // half a lane's width: wide enough for the widest vehicle
function lanesUnder(tr, body) {
  const out = [];
  const isOnLevel = (lane) => Math.abs(lane.pts[0].h - body.h0) <= 0.5; // the others are another deck's
  const lanes = tr.hw.lanes.filter(isOnLevel);
  if (!lanes.length) return out;
  const [ox, oy] = tr.offset ?? [0, 0];
  const corners = [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ].map(([a, b]) => [
    body.x - ox + Math.cos(body.yaw) * body.hl * a - Math.sin(body.yaw) * body.hw * b,
    body.y - oy + Math.sin(body.yaw) * body.hl * a + Math.cos(body.yaw) * body.hw * b,
  ]);
  for (const lane of lanes) {
    const [a, b] = [lane.pts[0], lane.pts[1]];
    const [ux, uy] = [(b.x - a.x) / lane.length, (b.y - a.y) / lane.length];
    const along = corners.map(([x, y]) => (x - a.x) * ux + (y - a.y) * uy);
    const across = corners.map(([x, y]) => (y - a.y) * ux - (x - a.x) * uy);
    if (Math.min(...across) >= LANE_HALF || Math.max(...across) <= -LANE_HALF) continue;
    const [s0, s1] = [Math.min(...along), Math.max(...along)];
    if (s1 < 0 || s0 > lane.length) continue;
    out.push({ tr, lane, s: (s0 + s1) / 2, len: s1 - s0 });
  }
  return out;
}

// The front half of a body: where a turning vehicle goes. Its tail may still stick out a little over the lane it leaves.
const frontOf = (b) => ({
  ...b,
  x: b.x + (Math.cos(b.yaw) * b.hl) / 2,
  y: b.y + (Math.sin(b.yaw) * b.hl) / 2,
  hl: b.hl / 2,
});

// Whether v is on a ramp, or already turning onto one: its front axle is past its lane's end.
const isTurning = (v) => v.path?.kind === 'ramp' || Boolean(v.branch && v.path.length - v.s < v.len * AXLE);

// The same over every street's highway in the network: a ramp near a street's edge reaches the next one's lanes.
const lanesUnderAll = (tr, body) => (tr.network ?? [tr]).flatMap((t) => lanesUnder(t, body));

// A ramp vehicle's body over a lane counts on that lane too: drivers there keep their gap to it as to anyone ahead.
// Map lane -> [{ v, s, len }] (set each step by stepHighway).
function shadows(tr) {
  const out = new Map();
  for (const body of tr.bodies) {
    const { v } = body;
    if (body.ground || !isTurning(v)) continue;
    for (const { lane, s, len } of lanesUnder(tr, body)) {
      if (lane === v.path) continue;
      if (!out.has(lane)) out.set(lane, []);
      out.get(lane).push({ v, s, len });
    }
  }
  return out;
}

// Everyone on `path` (and over it from a ramp), as [{ v, s, len }].
const on = (tr, path) => thoseOn(tr, path).concat(tr.shadows?.get(path) ?? []);

// Whether v, coming from another street's piece of the lane, has room at s: from those on it and those merging over it.
const roomOn = (tr, path, s, v) =>
  on(tr, path).every((o) => o.v === v || Math.abs(o.s - s) >= (v.len + o.len) / 2 + GAP);

// Whether a ramp vehicle may reach over `lane` at s (covering len): nobody there, and nobody coming up behind who
// would reach it within MERGE_LOOK.
function gapAt(tr, v, lane, at, len) {
  // also those about to drive on into the lane, but for anyone behind v on v's own: they keep their distance to it
  const behind = (lane.feeds ?? [])
    .filter((f) => f.path !== v.path)
    .flatMap((f) => on(f.tr, f.path).map((o) => ({ ...o, s: f.at - f.path.length + o.s })));
  return on(tr, lane)
    .concat(behind)
    .every(({ v: o, s, len: olen }) => {
      if (o === v) return true;
      // of two ramps joining side by side the one with the lower id goes first (as in swingsInto), or both would wait
      const beside = Math.abs(s - at) < (len + olen) / 2;
      if (beside && isTurning(o) && isTurning(v) && o.id > v.id) return true;
      const need = (len + olen) / 2 + GAP;
      return s >= at ? s - at >= need : at - s >= need + o.v * MERGE_LOOK;
    });
}
const MERGE_LOOK = 1; // seconds of a lane vehicle's travel a merging driver leaves free behind them

// Whether o, on a ramp and `ahead` tiles further on over v's lane, is really beside v and not ahead of it. Waiting for
// the one beside you to go first is for good when they wait for you too, as two leaving one deck side by side do:
// swingsInto keeps their bodies apart instead.
const isBeside = (v, o, ahead, len, own = v.len) =>
  o.path !== v.path && isTurning(o) && ahead < (own + len) / 2;

// Where drivers on each lane hold back for someone who has long waited to join it from a ramp, as a Map lane → place:
// on a busy lane nobody would ever leave a gap. After GIVE_IN_TO seconds of it the lane goes first again for a while.
const LET_IN_AFTER = 6; // seconds
const GIVE_IN_TO = 20;
function placesToHold(network) {
  const holds = new Map();
  for (const v of network.flatMap((tr) => tr.vehicles)) {
    const joins = v.path.merge ?? v.path.onto;
    if (v.off || !(v.wait > LET_IN_AFTER) || !joins) continue;
    const { lane, at } = joins;
    const place = at - (v.path.length - v.s) - v.len / 2 - 2 * GAP;
    holds.set(lane, place);
    for (const f of lane.feeds ?? []) holds.set(f.path, f.path.length + place - f.at);
  }
  return holds;
}

// How far v may move before it must have stopped: the vehicle ahead (on its path, or over it from a ramp), a
// ramp's end with no room further on, those ahead on any lane a ramp vehicle reaches over, and anyone else's body
// across its way (bodiesOf).
function room(tr, v) {
  let limit = Infinity;
  for (const { v: o, s, len } of on(tr, v.path))
    if (o !== v && s > v.s && !isBeside(v, o, s - v.s, len))
      limit = Math.min(limit, s - v.s - (v.len + len) / 2 - GAP);
  const { merge } = v.path;
  const blocked =
    (v.branch && !fitsOn(tr, v.branch, 0, v.len, v)) ||
    (merge && !fitsOn(tr, merge.lane, merge.at, v.len, v));
  if ((v.path.kind === 'ramp' || v.branch) && blocked) limit = Math.min(limit, v.path.length - v.s);
  const me = v.path.kind === 'ramp' && tr.bodies?.find((b) => b.v === v);
  if (me)
    for (const over of lanesUnderAll(tr, frontOf(me)))
      for (const { v: o, s, len } of on(over.tr, over.lane))
        if (o !== v && s > over.s && !isBeside(v, o, s - over.s, len, over.len))
          limit = Math.min(limit, s - over.s - (over.len + len) / 2 - GAP);
  const info = v.path.ground && tr.ground && footOf(tr, tr.ground, v.path);
  if (info && !v.joining && (info.mode === 'box' || info.mode === 'merge')) {
    const hold = holdOf(v.path, info, v);
    if (v.s <= hold + 0.01) {
      const near = hold - v.s <= (v.v * v.v) / (2 * BRAKE) + 0.5;
      if (near && mayGoDown(tr.ground, info, v)) Object.assign(v, { joining: true, held: 0 });
      else {
        limit = Math.min(limit, hold - v.s);
        v.held = near && info.mode === 'merge' ? (v.held ?? 0) + 1 : 0; // steps without a gap (letDown)
      }
    }
  }
  limit = Math.min(limit, clearAhead(v, tr.bodies));
  const hold = tr.holds?.get(v.path);
  const toHold = hold === undefined ? -1 : hold - v.s - v.len / 2;
  // whoever can still stop there does (a step's travel to spare, or they would give up as they brake)
  if (toHold > -GAP / 2 && toHold >= (v.v * v.v) / (2 * BRAKE) - 2 * v.v * MAX_DT)
    limit = Math.min(limit, Math.max(0, toHold));
  return Math.max(0, limit);
}

// Where each ramp that reaches the ground meets the street's roads (`ground`, game/traffic.js), worked out once:
// { foot, mode, hold } with mode
//   'box'   its foot lands in a junction box (a highway's end comes down at a crossing road): drivers wait at the
//           box's stop line (`hold`: where their front stops) for green and a clear box, then go on from the box
//           straight, left or right as drivers on that lane do;
//   'merge' it runs in beside the lane before its foot (a helix's slip road): drivers wait where it starts to come
//           alongside (`hold`) for a gap on the lane;
//   'end'   it comes down onto the lane's line away from any junction: drivers wait at the foot for room;
//   'up'    it climbs from the foot: drivers on that lane stop at the foot and the ramp takes them up.
// Where a ramp runs low along its foot's lane line, that stretch of road is the ramp's, closed to ground traffic.
// null when the foot is off the street's area.
const LOW = 1.6; // blocks: a ramp lower than this over a road leaves no room for ground traffic under it
const ALONGSIDE = 0.9; // tiles from the lane's centre line within which a ramp vehicle comes alongside the lane
function footOf(tr, ground, ramp) {
  if (tr.feetFor !== ground) Object.assign(tr, { feetFor: ground, feet: new Map() });
  if (tr.feet.has(ramp)) return tr.feet.get(ramp);
  const up = !ramp.ground;
  const link = up ? ramp.fromGround : ramp.ground;
  const where = shiftedLink(tr, link);
  const foot = rampFoot(ground, where);
  let info = null;
  if (foot) {
    const off = (pt) => Math.abs((link.axis === 'ns' ? pt.x : pt.y) - link.across);
    const at = (d) => pathPoint(ramp, up ? d : ramp.length - d); // d tiles along the ramp from its foot
    let low = 0;
    while (low < ramp.length && at(low).h < LOW && off(at(low)) <= 0.5) low += 0.25;
    const aligned = low >= ramp.length || at(low).h >= LOW; // low only along the lane's line
    if (aligned) closeUnderRamp(ground, foot, low, up);
    const mode = up ? 'up' : foot.j ? 'box' : aligned ? 'end' : 'merge';
    let hold = ramp.length;
    if (mode === 'box') hold = ramp.length - (foot.p - foot.j.start) - STOP_LINE;
    if (mode === 'merge') {
      let beside = 0;
      while (beside < ramp.length && off(at(beside)) <= ALONGSIDE) beside += 0.25;
      hold = ramp.length - beside;
    }
    info = { foot, mode, hold, beside: ramp.length - hold, link, where, holds: new Map() };
  }
  tr.feet.set(ramp, info);
  return info;
}
// A ramp's link to the road in the current street's tiles: a neighbouring street's ramp lies tr.offset away.
function shiftedLink(tr, link) {
  const [ox, oy] = tr.offset ?? [0, 0];
  return link.axis === 'ns'
    ? { ...link, across: link.across + ox, along: link.along + oy }
    : { ...link, across: link.across + oy, along: link.along + ox };
}
const STOP_LINE = 0.15; // as on the roads (game/traffic.js): where a front stops before a junction box

// Where v's centre waits on its ramp (see footOf): at a box, its front at the stop line; beside a lane, the last
// place back from the foot where its body (angled as the ramp runs) stays wholly off the lane, so drivers on the lane
// never stop for a vehicle that is only waiting. Worked out once per ramp and vehicle type.
function holdOf(ramp, info, v) {
  if (info.mode === 'box') return info.hold - v.len / 2;
  if (info.holds.has(v.type)) return info.holds.get(v.type);
  const [len, , width] = VEHICLES[v.type].size;
  const { link } = info;
  const offLane = (s) => {
    const p = pathPoint(ramp, s);
    const reach =
      Math.abs((link.axis === 'ns' ? Math.cos(p.yaw) : Math.sin(p.yaw)) * len) / 2 +
      Math.abs((link.axis === 'ns' ? Math.sin(p.yaw) : Math.cos(p.yaw)) * width) / 2;
    return Math.abs((link.axis === 'ns' ? p.x : p.y) - link.across) - reach >= LANE_HALF;
  };
  let s = ramp.length;
  while (s > 0 && !offLane(s)) s -= 0.25;
  info.holds.set(v.type, s);
  return s;
}

// Whether a driver coming down `ramp` may go on past its hold point now (see footOf).
function mayGoDown(ground, info, v) {
  if (info.mode === 'box') return mayJoin(ground, info.foot, v.type, v);
  if (info.mode === 'merge')
    return (
      laneGap(ground, info.foot.li, info.foot.p - info.beside, v.len) &&
      laneGap(ground, info.foot.li, info.foot.p, v.len)
    );
  return true;
}

// Where drivers on the ground hold back for someone who has long waited at the foot of a ramp for a gap: lane → place for a front.
// A queue at the next lights would stand beside the ramp at every red, and stream past it at every green.
const LET_DOWN_AFTER = 8 / MAX_DT; // steps
function letDown(network, ground) {
  const places = new Map();
  for (const tr of network)
    for (const v of tr.vehicles) {
      if (v.off || !(v.held > LET_DOWN_AFTER) || !v.path.ground) continue;
      const { foot, beside } = footOf(tr, ground, v.path);
      places.set(foot.li, foot.p - beside - v.len / 2 - 2 * GAP);
    }
  return places;
}

// The ramps this street's simulation runs: all of its own, or in a network those no other street runs (linkHighways).
const rampsOf = (tr) => tr.ramps ?? tr.hw.ramps;

const PERSON = { half: 0.2, tall: 0.58 };
const NOBODY = { path: null }; // a body that is no vehicle
// Ground vehicles near the ramps' feet, as bodies in street tiles (like bodiesOf), so ramp drivers see them.
function groundBodies(tr, ground) {
  const feet = [...(tr.feet?.values() ?? [])].filter(Boolean);
  if (!ground?.lanes?.length || !feet.length) return [];
  const spots = rampsOf(tr)
    .map((ramp) => ramp.ground ?? ramp.fromGround)
    .filter(Boolean)
    .map((link) => shiftedLink(tr, link))
    .map((l) => (l.axis === 'ns' ? [l.across, l.along] : [l.along, l.across]));
  const out = [];
  for (const o of ground.vehicles) {
    if (o.off || o.parked) continue;
    const at = streetSpot(ground, o);
    if (!spots.some(([x, y]) => Math.abs(at.x - x) < 10 && Math.abs(at.y - y) < 10)) continue;
    out.push(groundBody(ground, o));
  }
  // and people there: nobody drives on into someone in the way
  for (const { x, y } of ground.people ?? [])
    if (spots.some(([sx, sy]) => Math.abs(x - sx) < 12 && Math.abs(y - sy) < 12))
      out.push({
        v: NOBODY,
        ground: true,
        x,
        y,
        h0: 0,
        h1: PERSON.tall,
        yaw: 0,
        hl: PERSON.half,
        hw: PERSON.half,
      });
  return out;
}

function groundBody(ground, o) {
  const at = streetSpot(ground, o);
  const [len, height, width] = VEHICLES[o.type].size;
  const yaw = Math.atan2(at.dir[1], at.dir[0]);
  return { v: o, ground: true, x: at.x, y: at.y, h0: 0, h1: height, yaw, hl: len / 2, hw: width / 2 };
}

// This street's ramp vehicles low enough to meet ground traffic, for the roads (traffic.extras): boxes square to the
// map in the ground traffic's own tiles, with the road axis they drive along.
function lowBodies(tr, ground) {
  const [ox, oy] = ground.origin ?? [0, 0];
  return bodiesOf([tr]) // where they are now, after this step's moves
    .filter((b) => b.h0 < LOW - 0.3)
    .map((b) => {
      const [c, sn] = [Math.abs(Math.cos(b.yaw)), Math.abs(Math.sin(b.yaw))];
      return {
        o: b.v,
        x: b.x + ox,
        y: b.y + oy,
        hx: c * b.hl + sn * b.hw,
        hy: sn * b.hl + c * b.hw,
        axis: c >= sn ? 'ew' : 'ns',
      };
    });
}

// A driver coming to the foot of an ascending ramp drives on up it when the ramp has room, without stopping: the same
// vehicle (type, colour, speed, place) leaves the street's traffic and comes on here, still short of the foot.
function takeUp(tr, ground, ramp) {
  const info = footOf(tr, ground, ramp);
  const next = info && nextUp(ground, info.where);
  if (!next || !fits(tr, ramp, 0, next.len + GAP, null)) return;
  const start = pathPoint(ramp, 0); // room for it there, clear of anyone on the ramps beside it
  const [ox, oy] = tr.offset ?? [0, 0];
  const spot = {
    x: start.x + ox,
    y: start.y + oy,
    yaw: start.yaw,
    hl: next.len / 2,
    hw: VEHICLES[next.type].size[2] / 2,
    h0: start.h,
    h1: start.h + 1.2,
  };
  if (tr.bodies.some((b) => !b.ground && touch(spot, b))) return;
  const fromG = takeFromGround(ground, info.where);
  if (!fromG) return;
  let v = tr.vehicles.find((o) => o.off);
  if (!v) {
    v = newVehicle(rng(hs(`up:${ramp.id}:${tr.vehicles.length}`)), hs(`up:${ramp.id}:${tr.vehicles.length}`));
    tr.vehicles.push(v);
  }
  const { size, speed } = VEHICLES[fromG.type];
  Object.assign(v, { type: fromG.type, colour: fromG.colour, len: size[0], top: speed * TOP_SPEED * 0.92 });
  put(v, ramp, -fromG.behind);
  join(tr, v, [ramp]);
  Object.assign(v, { v: fromG.v, offset: tr.offset ?? [0, 0], atSeam: false, joining: false });
}

// Every vehicle's body over the whole network: centre (network tiles), heading, half length and width, height band.
const bodiesOf = (trs) => trs.flatMap((tr) => tr.vehicles.filter((v) => !v.off).map(bodyOf));
// A vehicle's own is worked out again only once it has moved: in a network every street's step asks for all of them.
function bodyOf(v) {
  const { s, path, branch, tail, offset, len: reach, aside } = v;
  const known = bodies.get(v);
  if (known && [s, path, branch, tail, offset, reach, aside].every((now, k) => now === known.from[k]))
    return known.body;
  const p = highwaySpot(v);
  const [len, height, width] = VEHICLES[v.type].size;
  const [ox, oy] = offset ?? [0, 0];
  const body = {
    v,
    x: p.x + ox,
    y: p.y + oy,
    h0: p.h,
    h1: p.h + height,
    yaw: p.yaw,
    hl: len / 2,
    hw: width / 2,
  };
  bodies.set(v, { from: [s, path, branch, tail, offset, reach, aside], body });
  return body;
}
const bodies = new WeakMap();

// Whether two bodies (bodiesOf) touch, with `pad` tiles to spare: separating axes of two rectangles.
function touch(a, b, pad = a.v?.path?.bend && b.v?.path?.bend ? 0 : 0.05) {
  if (a.h1 <= b.h0 || b.h1 <= a.h0) return false;
  for (const yaw of [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2]) {
    const [ux, uy] = [Math.cos(yaw), Math.sin(yaw)];
    const reach = (r) =>
      Math.abs(r.hl * (Math.cos(r.yaw) * ux + Math.sin(r.yaw) * uy)) +
      Math.abs(r.hw * (Math.cos(r.yaw) * uy - Math.sin(r.yaw) * ux));
    if (Math.abs((b.x - a.x) * ux + (b.y - a.y) * uy) >= reach(a) + reach(b) + pad) return false;
  }
  return true;
}

// Whether v, leaving its lane, can stand at s on `ramp`: every other lane its body would reach over there has a gap.
function rampClear(tr, v, ramp, s) {
  const me = tr.bodies?.find((b) => b.v === v);
  if (!me) return true;
  const tail = { path: v.path, s: v.s - s, entry: 0, shift: [0, 0] };
  const p = highwaySpot({ path: ramp, s, len: v.len, tail });
  const [ox, oy] = v.offset ?? [0, 0];
  const body = { ...me, x: p.x + ox, y: p.y + oy, h0: p.h, h1: p.h + (me.h1 - me.h0), yaw: p.yaw };
  return lanesUnderAll(tr, body).every((o) => o.lane === v.path || gapAt(o.tr, v, o.lane, o.s, o.len));
}

// A ramp vehicle angles across lanes as it leaves or joins them, so its corners can swing into a vehicle beside it.
// It only moves on if that touches nobody it doesn't touch already, and it only reaches over a lane it was not over
// yet when there is a gap there (gapAt; a curve that only carries lanes on round a bend crosses none). Main-lane drivers
// keep going past someone beside them unless they would touch; between two ramp vehicles the later one (higher id) gives way, so
// nobody waits in a circle.
function swingsInto(tr, v, moved) {
  const onMain = !isTurning(v);
  if (onMain && !tr.shadows?.get(v.path)?.some((o) => isBeside(v, o.v, o.s - v.s, o.len))) return false;
  const bodies = tr.bodies;
  const me = bodies?.find((b) => b.v === v);
  if (!me) return false;
  const p = spotFurther(v, moved);
  const [ox, oy] = v.offset ?? [0, 0];
  const next = { ...me, x: p.x + ox, y: p.y + oy, h0: p.h, h1: p.h + (me.h1 - me.h0), yaw: p.yaw };
  const before = new Set(lanesUnderAll(tr, me).map((o) => o.lane));
  const newLane =
    !onMain &&
    !v.path.bend &&
    !v.branch?.bend &&
    lanesUnderAll(tr, frontOf(next)).some(
      (o) => !before.has(o.lane) && o.lane !== v.path && !gapAt(o.tr, v, o.lane, o.s, o.len),
    );
  if (newLane) {
    v.noGap = true;
    return true;
  }
  return bodies.some(
    (b) =>
      b !== me &&
      b.v.path !== v.path &&
      (onMain ? !b.ground && isTurning(b.v) : b.ground || !isTurning(b.v) || b.v.id < v.id) &&
      Math.abs(b.x - me.x) < 6 &&
      Math.abs(b.y - me.y) < 6 &&
      touch(next, b, onMain ? 0 : undefined) &&
      !touch(me, b),
  );
}

// How far v may drive before its front meets someone else's body across its way: a car on the next street's lane
// past a seam, a ramp crossing close by. Bodies v already touches don't count, so two that touch can drive apart.
function clearAhead(v, bodies) {
  const me = bodies?.find((b) => b.v === v);
  if (!me) return Infinity;
  const [cx, cy] = [Math.cos(me.yaw), Math.sin(me.yaw)];
  let best = Infinity;
  for (const b of bodies) {
    if (b === me || b.v.path === v.path || b.h1 <= me.h0 || me.h1 <= b.h0) continue;
    const dx = b.x - me.x,
      dy = b.y - me.y;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) continue;
    const along = dx * cx + dy * cy,
      across = dy * cx - dx * cy;
    const c = Math.abs(Math.cos(b.yaw - me.yaw)),
      sn = Math.abs(Math.sin(b.yaw - me.yaw));
    const reachAlong = b.hl * c + b.hw * sn,
      reachAcross = b.hl * sn + b.hw * c;
    if (Math.abs(across) >= me.hw + reachAcross) continue; // beside v's way
    const near = along - reachAlong;
    if (near < me.hl) continue; // behind, or already touching
    best = Math.min(best, near - me.hl - GAP);
  }
  // in a bend straight ahead is the oncoming lane: there it counts who is on v's own way
  const turning = v.path.kind === 'ramp' || (v.branch && v.path.length - v.s < BEND_LOOK);
  return best < BEND_LOOK && turning ? clearRound(v, me, bodies) : best;
}

// Where v will be `far` tiles further on along its way.
function spotFurther(v, far) {
  const over = v.s + far - v.path.length;
  if (over <= 0 || !v.branch) return highwaySpot({ ...v, s: v.s + far, aside: asideAfter(v, far) });
  const tail = { path: v.path, s: v.path.length, entry: 0, shift: [0, 0] };
  return highwaySpot({ path: v.branch, s: over, len: v.len, tail });
}

// clearAhead along v's own path: how far it can go before its body would touch someone's.
const BEND_LOOK = 3; // tiles: more than a vehicle at ramp speed needs to stop
const LOOK_STEP = 0.25;
function clearRound(v, me, bodies) {
  const [ox, oy] = v.offset ?? [0, 0];
  const near = bodies.filter(
    (b) => b.v.path !== v.path && Math.abs(b.x - me.x) < 8 && Math.abs(b.y - me.y) < 8 && !touch(me, b),
  );
  for (let far = LOOK_STEP; far <= BEND_LOOK; far += LOOK_STEP) {
    const p = spotFurther(v, far);
    const there = { ...me, x: p.x + ox, y: p.y + oy, h0: p.h, h1: p.h + (me.h1 - me.h0), yaw: p.yaw };
    if (near.some((b) => touch(there, b, 0))) return far - LOOK_STEP;
  }
  return Infinity;
}

// Top speed here: the road's limit, eased down ahead of a planned ramp so the driver takes it at ramp speed.
function speedLimit(v) {
  let limit = Math.min(v.top, v.path.speed);
  if (v.plan) {
    const ramp = v.plan.ramp.speed;
    limit = Math.min(limit, Math.sqrt(ramp * ramp + 2 * BRAKE * Math.max(0, v.plan.at - v.s)));
  }
  return limit;
}

// At a path's end: on into the branch picked at the split, into the lane a ramp joins, down onto the street's
// traffic (`ground`, game/traffic.js) at a helix's foot, or off the street's edge.
function advance(tr, v, moved, ground) {
  v.s += moved;
  if (v.plan && v.s >= v.plan.at) {
    if (!rampClear(tr, v, v.plan.ramp, v.s - v.plan.at)) {
      // its body on the ramp would reach over the next lane beside someone: wait at the exit for a gap
      Object.assign(v, { s: v.plan.at, v: 0 });
      return;
    }
    const over = v.s - v.plan.at;
    v.s = v.plan.at;
    driveOn(v, v.plan.ramp, 0, over);
    return;
  }
  if (v.s < v.path.length) return;
  const over = v.s - v.path.length;
  const { merge, kind } = v.path;
  if (v.branch && fitsOn(tr, v.branch, 0, v.len, v)) {
    v.s = v.path.length;
    driveOn(v, v.branch, 0, over);
  } else if (merge && fitsOn(tr, merge.lane, merge.at, v.len, v)) {
    v.s = v.path.length;
    driveOn(v, merge.lane, merge.at, over);
  } else if (v.path.ground) {
    // the foot: onto the road below, where it goes on as a driver on that lane does; else wait at the ramp's end
    const info = ground && footOf(tr, ground, v.path);
    const joined =
      info &&
      (v.joining || mayJoin(ground, info.foot, v.type, v)) &&
      landFromRamp(ground, info.foot, v.type, v.v, v);
    if (joined) tr.bodies.push(groundBody(ground, joined)); // drivers behind it see it from now on, not next step
    if (joined || !info)
      Object.assign(v, { off: true, joining: false }); // joined, or its foot is off the area
    else v.s = v.path.length;
  } else if (v.branch) {
    v.s = v.path.length; // the ramp ahead is full: wait at the lane's end
  } else if (v.path.onto) {
    // its own street has nothing further, but the network does: on into that lane
    v.s = v.path.length;
    v.atSeam = true;
    v.seamTo = { tr: v.path.onto.tr, path: v.path.onto.lane, s: v.path.onto.at };
  } else if (kind === 'main' && tr.linked) {
    v.s = v.path.length; // at the street's seam: the network (stepHighways) passes it on to the next street
    v.atSeam = true;
  } else if (kind === 'main' || (!merge && !v.branch)) v.off = true;
  else v.s = v.path.length; // wait at the ramp's end
}

// Whether a main lane starts on its street's edge, where a car can drive in from next door.
function startsAtEdge(lane) {
  const { x, y } = pathPoint(lane, 0);
  return [x, W - x, y, H - y].some((d) => Math.abs(d) <= EDGE);
}

function comeBack(tr, v, step) {
  if (v.r() >= BACK_IN * step) return;
  // (up-ramps only take vehicles that drive onto them from the road below, above: nobody appears at their foot)
  // lanes fed from the next street, or by a city lane's diverge (they start mid-street), don't refill
  // nor do lanes that start at an interchange, over the street: only ramps feed those
  const open = tr.hw.lanes.filter(
    (l) =>
      !l.fromLink &&
      leadsFrom(l) &&
      !tr.fed?.has(l) &&
      (!tr.linked || (startsAtEdge(l) && !endsSoon(tr, l, 0))),
  );
  if (!open.length) return;
  const lane = open[Math.floor(v.r() * open.length)];
  const s = -v.len / 2;
  // room at the lane's start, also from ramp vehicles over it and anyone else's body there
  if (
    !on(tr, lane).every(
      ({ v: o, s: at, len }) => o === v || Math.abs(at - s) >= (v.len + GAP + len) / 2 + GAP,
    )
  )
    return;
  const start = highwaySpot({ path: lane, s, len: v.len });
  const [ox, oy] = tr.offset ?? [0, 0];
  const near = (b) => Math.hypot(b.x - start.x - ox, b.y - start.y - oy) < v.len / 2 + b.hl + GAP;
  if ((tr.bodies ?? []).some((b) => b.v !== v && Math.abs(b.h0 - start.h) < 1.2 && near(b))) return;
  put(v, lane, s);
  v.v = lane.speed * 0.8;
}

// Runs the highway traffic for dt seconds; `ground` is the street's own traffic, which vehicles coming down the
// helix ramps join and from which vehicles enter ascending ground-to-highway ramps.
export function stepHighway(tr, dt, ground = null, network = [tr]) {
  tr.ground = ground?.lanes?.length ? ground : null;
  tr.network = network;
  if (tr.ground)
    for (const ramp of rampsOf(tr)) if (ramp.ground || ramp.fromGround) footOf(tr, tr.ground, ramp);
  for (const street of network) if (!street.byPath) sortByPath(street);
  for (let done = 0; done < dt; done += MAX_DT) {
    const step = Math.min(MAX_DT, dt - done);
    tr.bodies = bodiesOf(network).concat(groundBodies(tr, tr.ground));
    tr.shadows = shadows(tr);
    tr.holds = placesToHold(network);
    if (tr.ground) for (const ramp of rampsOf(tr)) if (ramp.fromGround) takeUp(tr, tr.ground, ramp);
    for (const v of tr.vehicles) {
      const was = pathsOf(v);
      stepVehicle(tr, v, step);
      resort(tr, v, was);
    }
    if (tr.ground && !tr.linked) tr.ground.extras = lowBodies(tr, tr.ground);
  }
  if (!tr.linked) tr.byPath = null; // whatever comes between steps does not keep it up
}

function stepVehicle(tr, v, step) {
  if (v.off) return comeBack(tr, v, step);
  if (v.atSeam) return; // waiting to be passed on to the next street
  changeLane(tr, v, step);
  const limit = room(tr, v);
  v.v = Math.min(v.v + ACCEL * step, speedLimit(v), Math.sqrt(2 * BRAKE * limit));
  let moved = Math.min(v.v * step, limit);
  v.noGap = false;
  if (moved > 0 && swingsInto(tr, v, moved)) {
    moved = 0;
    v.v = 0;
  }
  v.wait = v.noGap && v.wait < GIVE_IN_TO ? v.wait + step : 0; // seconds without a gap to join in (placesToHold)
  if (v.aside) v.aside = asideAfter(v, moved);
  if (!v.aside) v.leaves = null;
  advance(tr, v, moved, tr.ground);
}

// Where v is: map tiles, deck height, heading and slope (game/highways.js pathPoint). A vehicle driving in at a
// lane's start or waiting at its end stands partly past it, on the line of the lane's end segment.
// Both axles keep to the path, as a real vehicle's do: turned about its middle instead, a bus leaving a lane would swing
// its tail into the lane beside it, and in a bend its nose, and wait for the driver there, who waits for it.
const AXLE = 0.36; // of its length each axle is from a vehicle's middle
export function highwaySpot(v) {
  const reach = (v.len ?? 0) * AXLE;
  const front = besideLane(frontAxle(v, v.s + reach), v, reach);
  const rear = besideLane(rearAxle(v, v.s - reach), v, -reach);
  const run = Math.hypot(front.x - rear.x, front.y - rear.y);
  if (run < 0.01) return front;
  return {
    x: (rear.x + front.x) / 2,
    y: (rear.y + front.y) / 2,
    h: (rear.h + front.h) / 2,
    yaw: Math.atan2(front.y - rear.y, front.x - rear.x),
    pitch: Math.atan2(front.h - rear.h, run),
  };
}

// Changing lane (changeLane), an axle `far` tiles before v's middle comes over from the lane beside in one smooth curve.
const asideAfter = (v, far) => Math.sign(v.aside ?? 0) * Math.max(0, Math.abs(v.aside ?? 0) - far / SLIDE);
function besideLane(p, v, far) {
  if (!v.aside) return p;
  const share = Math.min(1, Math.abs(asideAfter(v, far)));
  const off = Math.sign(v.aside) * share * share * (3 - 2 * share);
  const [dx, dy] = v.path.dir;
  return { ...p, x: p.x - dy * off, y: p.y + dx * off };
}

// Past its path's end the front axle is already on the way v takes from there; before the point v came in at, the rear
// one is still on the path it came by.
function frontAxle({ path, branch }, s) {
  const past = s - path.length;
  if (past > 0 && branch) return placeOn(branch, past);
  if (past > 0 && path.merge) return placeOn(path.merge.lane, path.merge.at + past);
  return placeOn(path, s);
}
function rearAxle({ path, tail }, s) {
  if (!tail || s >= tail.entry) return placeOn(path, s);
  const p = placeOn(tail.path, tail.s + s - tail.entry);
  return { ...p, x: p.x + tail.shift[0], y: p.y + tail.shift[1] };
}

// The point `s` along a path, or on the line of its end segment past either end.
function placeOn(path, s) {
  if (s >= 0 && s <= path.length) return pathPoint(path, s);
  const end = s < 0 ? 0 : path.length;
  const p = pathPoint(path, end);
  const over = s - end;
  return { ...p, x: p.x + Math.cos(p.yaw) * over, y: p.y + Math.sin(p.yaw) * over };
}

// Highways over several streets as one network: [{ dx, dy, tr }] simulations (the current street at 0, 0 with its
// ramps; its neighbours' main lanes), so cars drive on from one street's highway into the next one's, and only come
// and go at the network's outer edge. Main lanes are matched across a seam by way, lane and place across the road.
const laneKey = (lane) => {
  const [axis, , name, which] = lane.id.split(':');
  return `${axis}:${name}:${which}`;
};
const ends = (lane) => [pathPoint(lane, 0), pathPoint(lane, lane.length)];
const EDGE = 0.01; // how near a street's edge a lane must start or end to carry on next door

// The lane of `tr` that carries on the main lane `lane` from the street `shift` [dx, dy] streets away, and where on
// it ({ lane, s }): at its start, or further along where the lane came as a stub past its street's edge.
function laneAcross(tr, lane, shift, point) {
  const key = laneKey(lane);
  const [x, y] = [point.x - shift[0] * W, point.y - shift[1] * H]; // the point in tr's street
  for (const other of tr.hw.lanes) {
    if (laneKey(other) !== key) continue;
    const [a] = ends(other);
    const ns = key.startsWith('ns');
    if (Math.abs((ns ? a.x : a.y) - (ns ? x : y)) > 0.05) continue; // not the same line across the road
    const s = ns ? (y - a.y) * other.dir[1] : (x - a.x) * other.dir[0];
    if (s < -0.6 || s > other.length) continue; // the lane is not there
    return { lane: other, s: Math.max(0, s) };
  }
  return null;
}

// Which way out of its street a main lane ends: [dx, dy] streets, or null if it ends inside the street.
const exitOf = (lane) => {
  const [, b] = ends(lane);
  const rows = H;
  if (b.x >= W - EDGE) return [1, 0];
  if (b.x <= EDGE) return [-1, 0];
  if (b.y >= rows - EDGE) return [0, 1];
  if (b.y <= EDGE) return [0, -1];
  return null;
};

// A neighbour's highway for the network, its own copy so the paths are re-pointed at each other: main lanes, the city
// lanes' connectors and the interchange ramps, whose traffic runs like the current street's.
export function mainLanesOf(hw) {
  const copies = new Map([...hw.lanes, ...(hw.links ?? []), ...hw.ramps].map((p) => [p, { ...p }]));
  const to = (p) => copies.get(p) ?? p;
  for (const p of copies.values()) {
    p.diverges = p.diverges.map((d) => ({ ...d, ramp: to(d.ramp) }));
    p.next = p.next.map(to);
    if (p.merge) p.merge = { ...p.merge, lane: to(p.merge.lane) };
  }
  const copied = (list) => (list ?? []).map(to);
  return { ...hw, lanes: copied(hw.lanes), links: copied(hw.links), ramps: copied(hw.ramps) };
}

// A ramp's place in the network's tiles, the same from whichever street's copy (dx, dy streets from the current one).
const rampKey = (ramp, dx, dy) =>
  [ramp.pts[0], ramp.pts.at(-1)]
    .map((p) => `${(p.x + dx * W).toFixed(1)},${(p.y + dy * H).toFixed(1)},${p.h.toFixed(1)}`)
    .join('>');

// Streets near an interchange each list its ramps, so one ramp comes in several copies. One street's simulation runs
// each ramp, the first (the current street's, if it has one) whose copy leads somewhere at its end: a copy made for a
// street without the lane it joins would have its drivers vanish at the top. Lanes that lead to another copy hand
// their drivers on to that street (path.canon, stepHighways).
function ownRamps(sims) {
  const byKey = new Map();
  for (const sim of sims) {
    sim.tr.ramps = [];
    for (const ramp of sim.tr.hw.ramps) {
      const key = rampKey(ramp, sim.dx, sim.dy);
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key).push({ sim, ramp });
    }
  }
  const index = new Map();
  for (const [key, copies] of byKey) {
    const leads = ({ ramp }) => ramp.ground || ramp.merge || ramp.next.length;
    const owner = copies.find(leads) ?? copies[0];
    for (const { ramp } of copies)
      ramp.canon = ramp === owner.ramp ? null : { tr: owner.sim.tr, path: owner.ramp };
    owner.sim.tr.ramps.push(owner.ramp);
    index.set(key, owner);
  }
  return index;
}

// A highway's pieces meet where no street's own links say so: a ramp ending just past its street's edge, a parkway cut
// in two at a T-junction. A path that ends with nothing further (no branch, merge, foot or next street's lane) carries
// on into the main lane under its end: { tr, lane, at } in path.onto, the street's own lane first.
function joinDeadEnds(sims, at) {
  const lanes = sims.flatMap((sim) => sim.tr.hw.lanes.map((lane) => ({ sim, lane })));
  const laneUnder = (path, sim) => {
    const end = pathPoint(path, path.length);
    const [x, y] = [end.x + sim.dx * W, end.y + sim.dy * H];
    const found = [];
    for (const c of lanes) {
      if (c.lane === path) continue;
      const a = pathPoint(c.lane, 0);
      if (Math.abs(a.h - end.h) > 0.1) continue;
      const [ax, ay] = [a.x + c.sim.dx * W, a.y + c.sim.dy * H];
      const [ux, uy] = c.lane.dir;
      if (ux * Math.cos(end.yaw) + uy * Math.sin(end.yaw) < 0.5) continue; // the other way
      const along = (x - ax) * ux + (y - ay) * uy;
      if (Math.abs((y - ay) * ux - (x - ax) * uy) > 0.35) continue;
      if (along < -0.35 || along >= c.lane.length) continue;
      const home =
        x >= c.sim.dx * W && x <= (c.sim.dx + 1) * W && y >= c.sim.dy * H && y <= (c.sim.dy + 1) * H;
      found.push({ ...c, along: Math.max(0, along), rank: (c.sim === sim ? 0 : 2) + (home ? 0 : 1) });
    }
    return found.sort((p, q) => p.rank - q.rank)[0] ?? null;
  };
  for (const sim of sims)
    for (const path of [...sim.tr.hw.lanes, ...sim.tr.hw.ramps]) {
      path.onto = null;
      if (path.canon || path.next.length || path.merge || path.ground) continue;
      if (path.kind === 'main') {
        const out = exitOf(path);
        const next = out && at.get(sim.dx + out[0] + ',' + (sim.dy + out[1]));
        if (next && laneAcross(next.tr, path, out, ends(path)[1])) continue;
      }
      const under = laneUnder(path, sim);
      if (under) {
        path.onto = { tr: under.sim.tr, lane: under.lane, at: under.along };
        under.sim.tr.fed.add(under.lane);
        under.lane.feeds.push({ tr: sim.tr, path, at: under.along });
      }
    }
}

// A highway that runs along the edge between two streets is on both their lists. Only the street its middle line is on runs its
// traffic: with two copies of a lane, one on the other, drivers would wait for ever for a gap beside the queue behind them.
function shareOut(sims, at) {
  for (const sim of sims) {
    const { hw } = sim.tr;
    const isOthers = (lane) => {
      const [dx, dy] = lane.dir;
      const { x, y } = lane.pts[0];
      // the middle line is LANE tiles to the left of the way
      const [mx, my] = [x + dy * LANE[lane.which], y - dx * LANE[lane.which]];
      const [ex, ey] = dx ? [0, Math.floor(my / H)] : [Math.floor(mx / W), 0];
      const next = (ex || ey) && at.get(sim.dx + ex + ',' + (sim.dy + ey));
      return Boolean(next && next.all.some((o) => isSameLine(o, lane, ex, ey)));
    };
    const others = new Set(sim.all.filter(isOthers));
    if (!others.size) continue;
    const wayOf = (path) => (path.dir[0] ? 'ew:' : 'ns:') + path.road;
    const roads = new Set([...others].map(wayOf));
    sim.tr.hw = {
      ...hw,
      lanes: hw.lanes.filter((lane) => !others.has(lane)),
      links: (hw.links ?? []).filter((link) => !roads.has(wayOf(link))),
    };
    sim.tr.vehicles = sim.tr.vehicles.filter((v) => !others.has(v.path));
    for (const ramp of hw.ramps) if (others.has(ramp.merge?.lane)) ramp.merge = null; // joinDeadEnds finds the other
  }
}
// Whether lane `o` of the street [ex, ey] streets away runs on the same line as `lane`, the same way.
const isSameLine = (o, lane, ex, ey) =>
  laneKey(o) === laneKey(lane) &&
  Math.abs(ex ? o.pts[0].x + ex * W - lane.pts[0].x : o.pts[0].y + ey * H - lane.pts[0].y) < 0.05;

export function linkHighways(sims) {
  const at = new Map(sims.map((s) => [s.dx + ',' + s.dy, s]));
  for (const sim of sims) sim.all = sim.tr.hw.lanes;
  shareOut(sims, at);
  for (const sim of sims) {
    sim.tr.linked = true;
    sim.tr.fed = new Set();
    sim.tr.offset = [sim.dx * W, sim.dy * H];
    for (const v of sim.tr.vehicles) v.offset = [sim.dx * W, sim.dy * H];
    for (const lane of sim.tr.hw.lanes) lane.feeds = []; // the paths that run on into it: { tr, path, at }
  }
  // each street's cars were placed without knowing the next one's: at a seam two may stand in one spot
  const placed = bodiesOf(sims.map((sim) => sim.tr));
  placed.forEach((b, i) => {
    if (placed.some((o, j) => j < i && !o.v.off && touch(b, o))) b.v.off = true;
  });
  // a lane is fed when the street it comes from has the lane that leads into it
  for (const sim of sims)
    for (const lane of sim.tr.hw.lanes) {
      const out = exitOf(lane);
      if (!out) continue;
      const next = at.get(sim.dx + out[0] + ',' + (sim.dy + out[1]));
      const into = next && laneAcross(next.tr, lane, out, ends(lane)[1]);
      if (into) {
        next.tr.fed.add(into.lane);
        into.lane.feeds.push({ tr: sim.tr, path: lane, at: into.s });
      }
    }
  const ramps = ownRamps(sims);
  joinDeadEnds(sims, at);
  findExits(sims);
  return { sims, at, ramps };
}

// A highway that is cut off ends in ramps down to the road below. Where that road leads nowhere either (the sea or a
// mountain took it), nobody drives that way: marks every path that ends so as `cut` (drivers on a cut main lane leave
// by an exit before its end, see plan), and takes anyone with no exit ahead off, before they are seen.
function markDeadEnds(net, ground) {
  const paths = net.sims.flatMap((sim) =>
    [...sim.tr.hw.lanes, ...(sim.tr.hw.links ?? []), ...sim.tr.hw.ramps].map((path) => ({ sim, path })),
  );
  const acrossSeam = (sim, path) => {
    const out = path.kind === 'main' && exitOf(path);
    const next = out && net.at.get(sim.dx + out[0] + ',' + (sim.dy + out[1]));
    const into = next && laneAcross(next.tr, path, out, ends(path)[1]);
    return into ? [{ path: into.lane, s: into.s }] : [];
  };
  // where each path's end leads: [{ path, s }], or null for off the map or onto a road that goes on
  const waysOn = paths.map(({ sim, path }) => {
    path.cut = false;
    const foot = path.ground && footOf(sim.tr, ground, path);
    if (path.ground) return { path, on: foot && !footLeadsOn(ground, foot.foot, 'car') ? [] : null };
    const on = [
      ...(path.canon ? [{ path: path.canon.path, s: 0 }] : path.next.map((p) => ({ path: p, s: 0 }))),
      ...(path.merge ? [{ path: path.merge.lane, s: path.merge.at }] : []),
      ...(path.onto ? [{ path: path.onto.lane, s: path.onto.at }] : []),
      ...acrossSeam(sim, path),
    ];
    return { path, on: on.length ? on : null };
  });
  for (let changed = true; changed;) {
    changed = false;
    for (const { path, on } of waysOn) {
      if (path.cut || !on || on.some((way) => leadsFrom(way.path, way.s))) continue;
      path.cut = true;
      changed = true;
    }
  }
  findExits(net.sims);
  for (const { tr } of net.sims)
    for (const v of tr.vehicles) {
      if (v.off) continue;
      put(v, v.path, v.s); // picks its way again, now that some are cut off
      if (v.path.cut && !v.plan) v.off = true;
    }
}

// Moves v from one street's simulation to another's, onto `path` at s.
function hand(from, to, v, path, s) {
  from.tr.vehicles.splice(from.tr.vehicles.indexOf(v), 1);
  to.tr.vehicles.push(v);
  Object.assign(v, { atSeam: false, seamTo: null, offset: [to.dx * W, to.dy * H] });
  put(v, path, s, s, [(from.dx - to.dx) * W, (from.dy - to.dy) * H]);
}

// Runs every street's highway for dt seconds (`ground`: the road traffic of the street and those round it, where
// ramps of any of them come down and start up), then passes on the cars waiting at a seam or for a ramp another
// street runs: on into that street's lane or ramp when there is room, off the map at the edge.
export function stepHighways(net, dt, ground = null) {
  const network = net.sims.map((sim) => sim.tr);
  if (ground?.lanes?.length && net.deadFor !== ground) {
    net.deadFor = ground;
    markDeadEnds(net, ground);
  }
  for (const sim of net.sims) stepHighway(sim.tr, dt, ground, network);
  for (const tr of network) tr.byPath = null; // whatever comes between steps does not keep it up
  if (ground?.lanes?.length) {
    ground.extras = network.flatMap((tr) => lowBodies(tr, ground));
    ground.holds = letDown(network, ground);
  }
  for (const sim of net.sims)
    for (const v of sim.tr.vehicles.slice()) {
      if (!v.atSeam) continue;
      if (v.seamTo) {
        const { tr, path, s } = v.seamTo;
        const to = net.sims.find((o) => o.tr === tr);
        if (roomOn(tr, path, s, v)) hand(sim, to, v, path, s);
        continue; // no room there yet: it waits where it is
      }
      const out = exitOf(v.path);
      const next = out && net.at.get(sim.dx + out[0] + ',' + (sim.dy + out[1]));
      const into = next && laneAcross(next.tr, v.path, out, ends(v.path)[1]);
      if (!into) {
        Object.assign(v, { atSeam: false, off: true }); // the network's edge: gone into the haze
        continue;
      }
      if (!roomOn(next.tr, into.lane, into.s, v)) continue; // the next street's lane is full: wait at the seam
      hand(sim, next, v, into.lane, into.s);
    }
}

// After walking into a neighbouring street: the highway cars of `from` carry on in `to` at the same place on the
// planet (`shift`: [dx, dy] of the new street from the old one). The new network's streets that the old one also had
// start empty, so nothing is doubled; only the newly reached streets bring cars of their own.
export function carryHighways(from, to, shift) {
  const old = new Set(from.sims.map((s) => s.dx - shift[0] + ',' + (s.dy - shift[1])));
  for (const sim of to.sims) if (old.has(sim.dx + ',' + sim.dy)) sim.tr.vehicles = [];
  for (const sim of from.sims)
    for (const v of sim.tr.vehicles) {
      if (v.off) continue;
      if (v.path.kind === 'ramp') {
        // still on its ramp, whichever street runs it now
        const owner = to.ramps?.get(rampKey(v.path, sim.dx - shift[0], sim.dy - shift[1]));
        if (!owner || !fits(owner.sim.tr, owner.ramp, v.s, v.len, null)) continue;
        put(v, owner.ramp, v.s);
        Object.assign(v, { atSeam: false, seamTo: null, offset: [owner.sim.dx * W, owner.sim.dy * H] });
        owner.sim.tr.vehicles.push(v);
        continue;
      }
      if (v.path.kind !== 'main') continue;
      const p = highwaySpot(v);
      // where it is in the new network's street coordinates
      const gx = p.x + (sim.dx - shift[0]) * W,
        gy = p.y + (sim.dy - shift[1]) * H;
      const [dx, dy] = [Math.floor(gx / W), Math.floor(gy / H)];
      const ns = v.path.id.startsWith('ns');
      // the lane may be the next street's, whose highway reaches over the edge between them (shareOut)
      for (const beside of [0, 1, -1]) {
        const target = to.at.get(ns ? dx + beside + ',' + dy : dx + ',' + (dy + beside));
        if (!target) continue;
        const [lx, ly] = [gx - target.dx * W, gy - target.dy * H];
        const lane = target.tr.hw.lanes.find((l) => {
          if (laneKey(l) !== laneKey(v.path)) return false;
          const [a, b] = ends(l);
          const inside = ns ? (ly - a.y) * (ly - b.y) <= 0 : (lx - a.x) * (lx - b.x) <= 0; // a street may have two third lanes
          return Math.abs(ns ? a.x - lx : a.y - ly) < 0.05 && inside;
        });
        if (!lane) continue;
        const s = Math.hypot(lx - ends(lane)[0].x, ly - ends(lane)[0].y);
        if (s > lane.length || !fits(target.tr, lane, s, v.len, null)) break;
        put(v, lane, s);
        Object.assign(v, { atSeam: false, seamTo: null, offset: [target.dx * W, target.dy * H] });
        target.tr.vehicles.push(v);
        break;
      }
    }
  for (const sim of to.sims) for (const v of sim.tr.vehicles) v.offset ??= [sim.dx * W, sim.dy * H];
  return to;
}
