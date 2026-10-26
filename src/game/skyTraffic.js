// Flying cars over Type II and higher streets. Sky lanes run above the roads, where no building stands, high over the
// elevated railways and highways: north-south lanes at one height, east-west lanes higher, so crossing traffic
// never meets; Type III and up add a second, higher tier. As on the ground, cars keep right (one lane each way over
// each road) and keep a safe gap. Over a crossing a car may turn into the crossing lane, climbing or dropping to its
// height on the way. They fly off the street's edges and come back in where there is room. Never saved.
// Units: map tiles along, blocks (3 m) above the street's ground for heights.
import { hs, rng, W, NAMES, streetFrame, roadAt, ROAD_EVERY_X, ROAD_EVERY_Y, MAIN_WIDTH } from './world.js';

export const SKY_FROM = 2; // Type II
export const SKY_LEVEL = { ns: 13.5, ew: 15.5 }; // 40.5 m and 46.5 m: over the interchanges' top flyovers (34.5 m)
export const TIER_STEP = 4; // a second tier 12 m higher, from Type III
const TIERS_BY_CIV = (civ) => (civ >= 3 ? 2 : 1);
export const SKY_VEHICLES = {
  skycar: {
    size: [1.6, 0.45, 0.7],
    speed: 9,
    weight: 50,
    colours: ['#e9e6df', '#2b2f36', '#2e6fb5', '#9a2a2a'],
  },
  skytaxi: { size: [1.6, 0.45, 0.7], speed: 9, weight: 15, colours: ['#f0c419'] },
  skyvan: { size: [2.1, 0.7, 0.8], speed: 8, weight: 15, colours: ['#f2f2ee', '#5d6670'] },
  skybus: { size: [3.6, 0.9, 0.9], speed: 7, weight: 8, colours: ['#2f8a4c', '#4aa3a2'] },
};
// [forward, up, length, height, width, look] in tiles, like traffic.js VEHICLE_PARTS; `glow` is the lift field under
// the hull, `body` the vehicle's colour.
const skyParts = ([len, h, width]) => [
  [0, 0, len * 0.8, 0.06, width * 0.7, 'glow'],
  [0, 0.06, len, h * 0.55, width, 'body'],
  [-len * 0.05, 0.06 + h * 0.55, len * 0.6, h * 0.4, width * 0.85, 'glass'],
  [-len * 0.45, 0.06 + h * 0.3, len * 0.1, h * 0.6, width * 0.1, 'body'], // tail fin
];
export const SKY_PARTS = Object.fromEntries(
  Object.entries(SKY_VEHICLES).map(([k, v]) => [k, skyParts(v.size)]),
);
export const SKY_COLOURS = { glow: '#7fe8ff', glass: '#2a3644' };

const TYPES = Object.keys(SKY_VEHICLES);
const TOTAL = TYPES.reduce((sum, t) => sum + SKY_VEHICLES[t].weight, 0);
const ACCEL = 2.5;
const BRAKE = 3;
const GAP = 1;
const DENSITY = 1 / 8;
const TURN = 0.12; // chance to turn at each crossing lane
const CLIMB = 1.5; // blocks a second up or down
const BACK_IN = 0.5;
const MAX_DT = 0.1;

const isTrail = (g) => g.some((cell) => cell.n === NAMES.road && cell.label === 'trail');
const travel = (lane, coord) => (lane.dir > 0 ? coord : lane.length - coord);

function buildLanes(rows, frame, tiers) {
  const lanes = [];
  for (let tier = 0; tier < tiers; tier++) {
    for (let c = 1 - MAIN_WIDTH; c < W; c++) {
      const road = roadAt(frame.gx0 + c, ROAD_EVERY_X);
      if (road?.lane !== 0) continue;
      for (const dir of [1, -1])
        lanes.push({
          axis: 'ns',
          dir,
          across: c + road.width / 2 + (dir > 0 ? -0.5 : 0.5),
          length: rows,
          tier,
          h: SKY_LEVEL.ns + tier * TIER_STEP,
        });
    }
    for (let r = 1 - MAIN_WIDTH; r < rows; r++) {
      const road = roadAt(frame.gy0 + r, ROAD_EVERY_Y);
      if (road?.lane !== 0) continue;
      for (const dir of [1, -1])
        lanes.push({
          axis: 'ew',
          dir,
          across: r + road.width / 2 + (dir > 0 ? 0.5 : -0.5),
          length: W,
          tier,
          h: SKY_LEVEL.ew + tier * TIER_STEP,
        });
    }
  }
  return lanes.filter((l) => l.across > 0 && l.across < (l.axis === 'ns' ? W : rows));
}

function pickType(roll) {
  let left = roll * TOTAL;
  for (const t of TYPES) {
    left -= SKY_VEHICLES[t].weight;
    if (left < 0) return t;
  }
  return 'skycar';
}

const fits = (sky, li, p, len, self) =>
  sky.vehicles.every(
    (o) => o === self || o.off || o.lane !== li || Math.abs(o.p - p) >= (len + o.len) / 2 + GAP,
  );

export function makeSkyTraffic(g, seed, civ) {
  const sky = { lanes: [], vehicles: [] };
  if (civ === null || civ === undefined || civ < SKY_FROM || isTrail(g)) return sky;
  sky.lanes = buildLanes(g.length / W, streetFrame(seed), TIERS_BY_CIV(civ));
  const r = rng(hs(seed + ':sky'));
  sky.lanes.forEach((lane, li) => {
    for (let k = 1; k < lane.length - 1; k++) {
      if (r() >= DENSITY) continue;
      const type = pickType(r());
      const { size, speed, colours } = SKY_VEHICLES[type];
      const id = hs(`${seed}:sky:${li}:${k}`);
      const v = {
        id,
        type,
        colour: colours[Math.floor(r() * colours.length)],
        len: size[0],
        top: speed * (0.85 + r() * 0.15),
        lane: li,
        p: k,
        v: speed * 0.8,
        h: lane.h,
        off: false,
        r: rng(id),
      };
      if (fits(sky, li, k, v.len, null)) sky.vehicles.push(v);
    }
  });
  return sky;
}

// The crossing lanes (same tier, other axis) that v's lane passes between p and p + moved: [{ at, to }].
function crossingsAhead(sky, lane, p, moved) {
  const out = [];
  sky.lanes.forEach((other, to) => {
    if (other.axis === lane.axis || other.tier !== lane.tier) return;
    const at = travel(lane, other.across);
    if (at > p && at <= p + moved) out.push({ at, to });
  });
  return out.sort((a, b) => a.at - b.at);
}

function step(sky, v, dt) {
  const lane = sky.lanes[v.lane];
  let limit = Infinity;
  for (const o of sky.vehicles)
    if (o !== v && !o.off && o.lane === v.lane && o.p > v.p)
      limit = Math.min(limit, o.p - v.p - (v.len + o.len) / 2 - GAP);
  limit = Math.max(0, limit);
  v.v = Math.min(v.v + ACCEL * dt, v.top, Math.sqrt(2 * BRAKE * limit));
  const moved = Math.min(v.v * dt, limit);
  for (const { at, to } of crossingsAhead(sky, lane, v.p, moved)) {
    if (v.r() >= TURN) continue;
    const target = sky.lanes[to];
    const entry = travel(target, lane.across);
    if (!fits(sky, to, entry, v.len, v)) continue;
    Object.assign(v, { lane: to, p: entry + (v.p + moved - at) });
    return;
  }
  v.p += moved;
  if (v.p - v.len / 2 >= lane.length) v.off = true;
}

function comeBack(sky, v, dt) {
  if (v.r() >= BACK_IN * dt || !sky.lanes.length) return;
  const li = Math.floor(v.r() * sky.lanes.length);
  const p = -v.len / 2;
  if (!fits(sky, li, p, v.len + GAP, v)) return;
  Object.assign(v, { lane: li, p, h: sky.lanes[li].h, off: false });
}

export function stepSky(sky, dt) {
  for (let done = 0; done < dt; done += MAX_DT) {
    const s = Math.min(MAX_DT, dt - done);
    for (const v of sky.vehicles) {
      if (v.off) {
        comeBack(sky, v, s);
        continue;
      }
      step(sky, v, s);
      if (v.off) continue;
      const target = sky.lanes[v.lane].h; // climb or drop to a new lane's height after a turn
      v.h += Math.sign(target - v.h) * Math.min(Math.abs(target - v.h), CLIMB * s);
    }
  }
}

// Where v is: map tiles, height above the ground, heading (map angle).
export function skySpot(sky, v) {
  const lane = sky.lanes[v.lane];
  const along = lane.dir > 0 ? v.p : lane.length - v.p;
  const [x, y] = lane.axis === 'ns' ? [lane.across, along] : [along, lane.across];
  const yaw = lane.axis === 'ns' ? (lane.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : lane.dir > 0 ? 0 : Math.PI;
  return { x, y, h: v.h, yaw };
}
