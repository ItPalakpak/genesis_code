// Traffic on the elevated highways (game/highways.js): vehicles keep a safe gap on each lane and ramp, slow down
// before taking a ramp, and wait at a ramp's end until there is room to merge. On a main lane a driver may plan to
// leave at one of the interchange's ramps; the outer ramps turn right, the loops left. Vehicles drive off the
// street's edges and come back in where there is room, as on the roads below (game/traffic.js).
// No bicycles on a highway. Animation state: never saved.
import { hs, rng } from './world.js';
import { VEHICLES } from './traffic.js';
import { pathPoint } from './highways.js';

const TYPES = Object.keys(VEHICLES).filter((type) => type !== 'bicycle');
const TOTAL = TYPES.reduce((sum, type) => sum + VEHICLES[type].weight, 0);
const ACCEL = 2; // tiles/s²
const BRAKE = 3;
const GAP = 0.6;
const DENSITY = 1 / 6;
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
  if (path.kind === 'main') plan(v);
  else v.plan = null;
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
  return tr;
}

// How far v may move before it must have stopped: the vehicle ahead, or a ramp's end with no room to merge.
function room(tr, v) {
  let limit = Infinity;
  for (const o of tr.vehicles)
    if (o !== v && !o.off && o.path === v.path && o.s > v.s)
      limit = Math.min(limit, o.s - v.s - (v.len + o.len) / 2 - GAP);
  const { merge } = v.path;
  if (v.path.kind === 'ramp' && merge && !fits(tr, merge.lane, merge.at, v.len, v))
    limit = Math.min(limit, v.path.length - v.s);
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

function advance(tr, v, moved) {
  v.s += moved;
  if (v.plan && v.s >= v.plan.at) {
    put(v, v.plan.ramp, v.s - v.plan.at);
    return;
  }
  if (v.s < v.path.length) return;
  const { merge } = v.path;
  if (v.path.kind === 'ramp' && merge && fits(tr, merge.lane, merge.at, v.len, v))
    put(v, merge.lane, merge.at + (v.s - v.path.length));
  else if (v.path.kind === 'main' || !merge)
    v.off = true; // off the street's edge (or a ramp joining off it)
  else v.s = v.path.length; // wait at the ramp's end
}

function comeBack(tr, v, step) {
  if (v.r() >= BACK_IN * step || !tr.hw.lanes.length) return;
  const lane = tr.hw.lanes[Math.floor(v.r() * tr.hw.lanes.length)];
  const s = -v.len / 2;
  if (!fits(tr, lane, s, v.len + GAP, v)) return;
  put(v, lane, s);
  v.v = lane.speed * 0.8;
}

export function stepHighway(tr, dt) {
  for (let done = 0; done < dt; done += MAX_DT) {
    const step = Math.min(MAX_DT, dt - done);
    for (const v of tr.vehicles) {
      if (v.off) {
        comeBack(tr, v, step);
        continue;
      }
      const limit = room(tr, v);
      v.v = Math.min(v.v + ACCEL * step, speedLimit(v), Math.sqrt(2 * BRAKE * limit));
      advance(tr, v, Math.min(v.v * step, limit));
    }
  }
}

// Where v is: map tiles, deck height, heading and slope (game/highways.js pathPoint).
export const highwaySpot = (v) => pathPoint(v.path, v.s);
