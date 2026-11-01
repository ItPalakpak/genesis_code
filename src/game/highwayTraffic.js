// Traffic on the elevated highways (game/highways.js): vehicles keep a safe gap on each lane and ramp, slow down
// before taking a ramp, and wait at a ramp's end until there is room to merge. On the outer lane a driver may plan
// to leave at an interchange's exit; at each split they pick a branch (right, left over the flyover, or down the
// helix to the street, where they join its traffic). Vehicles drive off the street's edges and come back in where
// there is room, as on the roads below (game/traffic.js).
// No bicycles on a highway. Animation state: never saved.
import { hs, rng, W, H } from './world.js';
import { VEHICLES, handOver, takeFromGround } from './traffic.js';
import { pathPoint } from './highways.js';

const TYPES = Object.keys(VEHICLES).filter((type) => type !== 'bicycle');
const TOTAL = TYPES.reduce((sum, type) => sum + VEHICLES[type].weight, 0);
const ACCEL = 2; // tiles/s²
const BRAKE = 3;
const GAP = 0.6;
const DENSITY = 1 / 6;
const LEAVE = 0.4; // share of drivers who take a ramp at the interchange ahead
const BACK_IN = 0.5; // chances a second that a vehicle off the street comes back in
const FOOT_WAIT = 100; // steps (10 s) a vehicle waits at a helix's foot for room on the road below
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
    r: rng(id),
  };
}

const fits = (tr, path, s, len, self) =>
  tr.vehicles.every(
    (o) => o === self || o.off || o.path !== path || Math.abs(o.s - s) >= (len + o.len) / 2 + GAP,
  );

// A driver on a main lane picks, now and then, a ramp further along it to leave by.
function plan(v) {
  const ahead = v.path.diverges.filter((d) => d.at > v.s + 4);
  v.plan = ahead.length && v.r() < LEAVE ? ahead[Math.floor(v.r() * ahead.length)] : null;
}

function put(v, path, s) {
  Object.assign(v, { path, s, off: false });
  v.plan = null;
  v.branch = path.next.length ? path.next[Math.floor(v.r() * path.next.length)] : null; // where a split takes them
  if (path.kind === 'main') plan(v);
}

export function makeHighwayTraffic(hw, seed) {
  const tr = { hw, vehicles: [] };
  const r = rng(hs(seed + ':highway'));
  hw.lanes.forEach((lane, li) => {
    for (let s = 1; s < lane.length - 1; s += 1) {
      if (r() >= DENSITY) continue;
      const v = newVehicle(r, hs(`${seed}:hwv:${li}:${s}`));
      if (!fits(tr, lane, s, v.len, null)) continue;
      put(v, lane, s);
      v.v = v.top * 0.8;
      tr.vehicles.push(v);
    }
  });
  hw.ramps.forEach((ramp, ri) => {
    if (!ramp.fromGround) return;
    for (let s = 2; s < ramp.length - 2; s += 2) {
      if (r() >= DENSITY) continue;
      const v = newVehicle(r, hs(`${seed}:hwr:${ri}:${s}`));
      if (!fits(tr, ramp, s, v.len, null)) continue;
      put(v, ramp, s);
      v.v = ramp.speed * 0.8;
      tr.vehicles.push(v);
    }
  });
  return tr;
}

// Where a ramp vehicle's body reaches into a main lane (ramps leave and join the decks at an angle, so a long
// vehicle's corners can reach one or even two lanes over): [{ lane, s, len }], the stretch of the lane it covers.
// Main lanes are straight and level, two points each.
const LANE_HALF = 0.45; // half a lane's width: wide enough for the widest vehicle
function lanesUnder(tr, body) {
  const out = [];
  const corners = [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ].map(([a, b]) => [
    body.x + Math.cos(body.yaw) * body.hl * a - Math.sin(body.yaw) * body.hw * b,
    body.y + Math.sin(body.yaw) * body.hl * a + Math.cos(body.yaw) * body.hw * b,
  ]);
  for (const lane of tr.hw.lanes) {
    const [a, b] = [lane.pts[0], lane.pts[1]];
    if (Math.abs(a.h - body.h0) > 0.5) continue; // another deck level
    const [ux, uy] = [(b.x - a.x) / lane.length, (b.y - a.y) / lane.length];
    const along = corners.map(([x, y]) => (x - a.x) * ux + (y - a.y) * uy);
    const across = corners.map(([x, y]) => (y - a.y) * ux - (x - a.x) * uy);
    if (Math.min(...across) >= LANE_HALF || Math.max(...across) <= -LANE_HALF) continue;
    const [s0, s1] = [Math.min(...along), Math.max(...along)];
    if (s1 < -1 || s0 > lane.length + 1) continue;
    out.push({ lane, s: (s0 + s1) / 2, len: s1 - s0 });
  }
  return out;
}

// A ramp vehicle's body over a lane counts on that lane too: drivers there keep their gap to it as to anyone ahead.
// Map lane -> [{ v, s, len }] (set each step by stepHighway).
function shadows(tr) {
  const out = new Map();
  for (const body of tr.bodies) {
    const { v } = body;
    if (v.path.kind !== 'ramp' || !tr.vehicles.includes(v)) continue;
    for (const { lane, s, len } of lanesUnder(tr, body)) {
      if (!out.has(lane)) out.set(lane, []);
      out.get(lane).push({ v, s, len });
    }
  }
  return out;
}

// Everyone on `path` (and over it from a ramp), as [{ v, s, len }].
const on = (tr, path) =>
  tr.vehicles
    .filter((o) => !o.off && o.path === path)
    .map((o) => ({ v: o, s: o.s, len: o.len }))
    .concat(tr.shadows?.get(path) ?? []);

// Whether a ramp vehicle may reach over `lane` at s (covering len): nobody there, and nobody coming up behind who
// would reach it within MERGE_LOOK.
function gapAt(tr, v, lane, at, len) {
  return on(tr, lane).every(({ v: o, s, len: olen }) => {
    if (o === v) return true;
    const need = (len + olen) / 2 + GAP;
    return s >= at ? s - at >= need : at - s >= need + o.v * MERGE_LOOK;
  });
}
const MERGE_LOOK = 1; // seconds of a lane vehicle's travel a merging driver leaves free behind them

// How far v may move before it must have stopped: the vehicle ahead (on its path, or over it from a ramp), a
// ramp's end with no room further on, those ahead on any lane a ramp vehicle reaches over, and anyone else's body
// across its way (bodiesOf).
function room(tr, v) {
  let limit = Infinity;
  for (const { v: o, s, len } of on(tr, v.path))
    if (o !== v && s > v.s) limit = Math.min(limit, s - v.s - (v.len + len) / 2 - GAP);
  const { merge } = v.path;
  const blocked =
    (v.branch && !fits(tr, v.branch, 0, v.len, v)) || (merge && !fits(tr, merge.lane, merge.at, v.len, v));
  if (v.path.kind === 'ramp' && blocked) limit = Math.min(limit, v.path.length - v.s);
  const me = v.path.kind === 'ramp' && tr.bodies?.find((b) => b.v === v);
  if (me)
    for (const over of lanesUnder(tr, me))
      for (const { v: o, s, len } of on(tr, over.lane))
        if (o !== v && s > over.s) limit = Math.min(limit, s - over.s - (over.len + len) / 2 - GAP);
  limit = Math.min(limit, clearAhead(v, tr.bodies));
  return Math.max(0, limit);
}

// Every vehicle's body over the whole network: centre (network tiles), heading, half length and width, height band.
function bodiesOf(trs) {
  const out = [];
  for (const tr of trs)
    for (const v of tr.vehicles) {
      if (v.off) continue;
      const p = highwaySpot(v);
      const [len, height, width] = VEHICLES[v.type].size;
      const [ox, oy] = v.offset ?? [0, 0];
      out.push({
        v,
        x: p.x + ox,
        y: p.y + oy,
        h0: p.h,
        h1: p.h + height,
        yaw: p.yaw,
        hl: len / 2,
        hw: width / 2,
      });
    }
  return out;
}

// Whether two bodies (bodiesOf) touch, with `pad` tiles to spare: separating axes of two rectangles.
function touch(a, b, pad = 0.05) {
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
  const p = highwaySpot({ path: ramp, s });
  const [ox, oy] = v.offset ?? [0, 0];
  const body = { ...me, x: p.x + ox, y: p.y + oy, h0: p.h, h1: p.h + (me.h1 - me.h0), yaw: p.yaw };
  return lanesUnder(tr, body).every((o) => o.lane === v.path || gapAt(tr, v, o.lane, o.s, o.len));
}

// A ramp vehicle angles across lanes as it leaves or joins them, so its corners can swing into a vehicle beside it.
// It only moves on if that touches nobody it doesn't touch already, and it only reaches over a lane it was not over
// yet when there is a gap there (gapAt). Main-lane drivers keep going (they only look ahead, clearAhead, and keep
// their gap to ramp vehicles over their lane); between two ramp vehicles the later one (higher id) gives way, so
// nobody waits in a circle.
function swingsInto(tr, v, moved) {
  const bodies = tr.bodies;
  if (v.path.kind === 'main' || !bodies) return false;
  const me = bodies.find((b) => b.v === v);
  if (!me) return false;
  const p = highwaySpot({ path: v.path, s: v.s + moved });
  const [ox, oy] = v.offset ?? [0, 0];
  const next = { ...me, x: p.x + ox, y: p.y + oy, h0: p.h, h1: p.h + (me.h1 - me.h0), yaw: p.yaw };
  const before = new Set(lanesUnder(tr, me).map((o) => o.lane));
  const newLane = lanesUnder(tr, next).some(
    (o) => !before.has(o.lane) && o.lane !== v.path && !gapAt(tr, v, o.lane, o.s, o.len),
  );
  return (
    newLane ||
    bodies.some(
      (b) =>
        b !== me &&
        b.v.path !== v.path &&
        (b.v.path.kind === 'main' || b.v.id < v.id) &&
        Math.abs(b.x - me.x) < 6 &&
        Math.abs(b.y - me.y) < 6 &&
        touch(next, b) &&
        !touch(me, b),
    )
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
  return best;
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
    put(v, v.plan.ramp, v.s - v.plan.at);
    return;
  }
  if (v.s < v.path.length) return;
  const over = v.s - v.path.length;
  const { merge, kind } = v.path;
  if (v.branch && fits(tr, v.branch, 0, v.len, v)) put(v, v.branch, over);
  else if (merge && fits(tr, merge.lane, merge.at, v.len, v)) put(v, merge.lane, merge.at + over);
  else if (v.path.ground) {
    // the helix's foot: on along the road below once there is room there, else wait at the ramp's end
    const joined = ground ? handOver(ground, v.path.ground, v.type) : false;
    v.footWait = joined === null ? (v.footWait ?? 0) + 1 : 0;
    if (joined === null && v.footWait < FOOT_WAIT)
      v.s = v.path.length; // the road below is full right now
    else v.off = true; // joined it, its foot is on another street's map, or it waited too long
  } else if (kind === 'main' && tr.linked) {
    v.s = v.path.length; // at the street's seam: the network (stepHighways) passes it on to the next street
    v.atSeam = true;
  } else if (kind === 'main' || (!merge && !v.branch)) v.off = true;
  else v.s = v.path.length; // wait at the ramp's end
}

function comeBack(tr, v, step, ground = null) {
  const upRamps = tr.hw.ramps.filter((rp) => rp.fromGround);
  if (ground && upRamps.length) {
    for (const ramp of upRamps) {
      if (!fits(tr, ramp, 0, v.len + GAP, v)) continue;
      const fromG = takeFromGround(ground, ramp.fromGround);
      if (fromG) {
        const { size, speed } = VEHICLES[fromG.type] ?? VEHICLES[v.type];
        v.type = fromG.type;
        v.colour = fromG.colour;
        v.len = size[0];
        v.top = speed * TOP_SPEED * 0.92;
        put(v, ramp, 0);
        v.v = ramp.speed * 0.8;
        return;
      }
    }
  }
  if (v.r() >= BACK_IN * step) return;
  // (up-ramps only take vehicles that drive onto them from the road below, above: nobody appears at their foot)
  const open = tr.fed ? tr.hw.lanes.filter((l) => !tr.fed.has(l)) : tr.hw.lanes; // lanes fed from the next street don't refill
  if (!open.length) return;
  const lane = open[Math.floor(v.r() * open.length)];
  const s = -v.len / 2;
  if (!fits(tr, lane, s, v.len + GAP, v)) return;
  put(v, lane, s);
  v.v = lane.speed * 0.8;
}

// Runs the highway traffic for dt seconds; `ground` is the street's own traffic, which vehicles coming down the
// helix ramps join and from which vehicles enter ascending ground-to-highway ramps.
export function stepHighway(tr, dt, ground = null, network = [tr]) {
  for (let done = 0; done < dt; done += MAX_DT) {
    const step = Math.min(MAX_DT, dt - done);
    tr.bodies = bodiesOf(network);
    tr.shadows = shadows(tr);
    for (const v of tr.vehicles) {
      if (v.off) {
        comeBack(tr, v, step, ground);
        continue;
      }
      if (v.atSeam) continue; // waiting to be passed on to the next street
      const limit = room(tr, v);
      v.v = Math.min(v.v + ACCEL * step, speedLimit(v), Math.sqrt(2 * BRAKE * limit));
      let moved = Math.min(v.v * step, limit);
      if (moved > 0 && swingsInto(tr, v, moved)) {
        moved = 0;
        v.v = 0;
      }
      advance(tr, v, moved, ground);
    }
  }
}

// Where v is: map tiles, deck height, heading and slope (game/highways.js pathPoint). A vehicle driving in at a
// lane's start or waiting at its end stands partly past it, on the line of the lane's end segment.
export function highwaySpot(v) {
  const { path, s } = v;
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

// The lane of `tr` that carries on the main lane `lane` from the street `shift` [dx, dy] streets away, and where.
function laneAcross(tr, lane, shift, point) {
  const key = laneKey(lane);
  const [x, y] = [point.x - shift[0] * W, point.y - shift[1] * H]; // the point in tr's street
  for (const other of tr.hw.lanes) {
    if (laneKey(other) !== key) continue;
    const [a] = ends(other);
    const ns = key.startsWith('ns');
    if (Math.abs((ns ? a.x : a.y) - (ns ? x : y)) > 0.05) continue; // not the same line across the road
    if (Math.hypot(a.x - x, a.y - y) > 0.6) continue; // it does not start where this one left off
    return other;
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

export function linkHighways(sims) {
  const at = new Map(sims.map((s) => [s.dx + ',' + s.dy, s]));
  for (const sim of sims) {
    sim.tr.linked = true;
    sim.tr.fed = new Set();
    for (const v of sim.tr.vehicles) v.offset = [sim.dx * W, sim.dy * H];
  }
  // a lane is fed when the street it comes from has the lane that leads into it
  for (const sim of sims)
    for (const lane of sim.tr.hw.lanes) {
      const out = exitOf(lane);
      if (!out) continue;
      const next = at.get(sim.dx + out[0] + ',' + (sim.dy + out[1]));
      const into = next && laneAcross(next.tr, lane, out, ends(lane)[1]);
      if (into) next.tr.fed.add(into);
    }
  return { sims, at };
}

// Runs every street's highway for dt seconds (`ground`: the current street's road traffic, for the helixes), then
// passes on the cars waiting at a seam: into the next street's lane when there is room, off the map at the edge.
export function stepHighways(net, dt, ground = null) {
  const network = net.sims.map((sim) => sim.tr);
  for (const sim of net.sims) stepHighway(sim.tr, dt, sim.dx === 0 && sim.dy === 0 ? ground : null, network);
  for (const sim of net.sims)
    for (const v of sim.tr.vehicles.slice()) {
      if (!v.atSeam) continue;
      const out = exitOf(v.path);
      const next = out && net.at.get(sim.dx + out[0] + ',' + (sim.dy + out[1]));
      const into = next && laneAcross(next.tr, v.path, out, ends(v.path)[1]);
      if (!into) {
        Object.assign(v, { atSeam: false, off: true }); // the network's edge: gone into the haze
        continue;
      }
      if (!fits(next.tr, into, 0, v.len, null)) continue; // the next street's lane is full: wait at the seam
      sim.tr.vehicles.splice(sim.tr.vehicles.indexOf(v), 1);
      next.tr.vehicles.push(v);
      v.atSeam = false;
      v.offset = [next.dx * W, next.dy * H];
      put(v, into, 0);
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
      if (v.off || v.path.kind !== 'main') continue;
      const p = highwaySpot(v);
      // where it is in the new network's street coordinates
      const gx = p.x + (sim.dx - shift[0]) * W,
        gy = p.y + (sim.dy - shift[1]) * H;
      const [dx, dy] = [Math.floor(gx / W), Math.floor(gy / H)];
      const target = to.at.get(dx + ',' + dy);
      if (!target) continue;
      const [lx, ly] = [gx - dx * W, gy - dy * H];
      const lane = target.tr.hw.lanes.find((l) => {
        if (laneKey(l) !== laneKey(v.path)) return false;
        const [a] = ends(l);
        return Math.abs(l.id.startsWith('ns') ? a.x - lx : a.y - ly) < 0.05;
      });
      if (!lane) continue;
      const s = Math.hypot(lx - ends(lane)[0].x, ly - ends(lane)[0].y);
      if (s > lane.length || !fits(target.tr, lane, s, v.len, null)) continue;
      put(v, lane, s);
      v.offset = [dx * W, dy * H];
      target.tr.vehicles.push(v);
    }
  for (const sim of to.sims) for (const v of sim.tr.vehicles) v.offset ??= [sim.dx * W, sim.dy * H];
  return to;
}
