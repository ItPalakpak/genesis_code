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

// How far v may move before it must have stopped: the vehicle ahead, or a ramp's end with no room further on.
function room(tr, v) {
  let limit = Infinity;
  for (const o of tr.vehicles)
    if (o !== v && !o.off && o.path === v.path && o.s > v.s)
      limit = Math.min(limit, o.s - v.s - (v.len + o.len) / 2 - GAP);
  const { merge } = v.path;
  const blocked =
    (v.branch && !fits(tr, v.branch, 0, v.len, v)) || (merge && !fits(tr, merge.lane, merge.at, v.len, v));
  if (v.path.kind === 'ramp' && blocked) limit = Math.min(limit, v.path.length - v.s);
  return Math.max(0, limit);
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
export function stepHighway(tr, dt, ground = null) {
  for (let done = 0; done < dt; done += MAX_DT) {
    const step = Math.min(MAX_DT, dt - done);
    for (const v of tr.vehicles) {
      if (v.off) {
        comeBack(tr, v, step, ground);
        continue;
      }
      if (v.atSeam) continue; // waiting to be passed on to the next street
      const limit = room(tr, v);
      v.v = Math.min(v.v + ACCEL * step, speedLimit(v), Math.sqrt(2 * BRAKE * limit));
      advance(tr, v, Math.min(v.v * step, limit), ground);
    }
  }
}

// Where v is: map tiles, deck height, heading and slope (game/highways.js pathPoint).
export const highwaySpot = (v) => pathPoint(v.path, v.s);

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
  for (const sim of net.sims) stepHighway(sim.tr, dt, sim.dx === 0 && sim.dy === 0 ? ground : null);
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
