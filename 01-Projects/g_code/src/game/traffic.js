// Road traffic on a civilized street, after real roads: vehicles keep to the right-hand lane of each two-lane road,
// keep a safe gap to the one ahead, brake smoothly, stop for red (and for amber when they can), never block a
// junction, turn left or right at junctions (left turns yield to oncoming traffic), stop for people on the road and
// turn round where a road ends at water. Each junction runs a fixed signal cycle; its offset comes from the
// junction's planet-wide place, so neighbouring streets agree on every light.
// Units: map tiles (1 tile = 3 m) and seconds. Traffic is animation state: built from the street, never saved.
// A lane's position `p` is the distance travelled along it from the edge it enters at; a vehicle's `p` is its centre.
import { hs, rng, W, NAMES, streetFrame, roadLane, ROAD_EVERY_X, ROAD_EVERY_Y } from './world.js';
import { roadKind } from './roads.js';

// size: [length, height, width] in tiles; speed: top speed in tiles a second (4.6 ≈ 50 km/h).
export const VEHICLES = {
  car: {
    size: [1.5, 0.5, 0.6],
    speed: 4.6,
    weight: 40,
    colours: ['#c8ccd2', '#2b2f36', '#9a2a2a', '#2f4f8f', '#e9e6df'],
  },
  taxi: { size: [1.5, 0.5, 0.6], speed: 4.6, weight: 10, colours: ['#f0c419'] },
  van: { size: [1.8, 0.73, 0.67], speed: 4.2, weight: 12, colours: ['#f2f2ee', '#5d6670', '#3d6b4a'] },
  bus: { size: [4, 1.07, 0.83], speed: 3.5, weight: 6, colours: ['#c0392b', '#2e6fb5', '#2f8a4c'] },
  truck: { size: [3.3, 1.17, 0.83], speed: 3.5, weight: 8, colours: ['#d9822b', '#6b6f78', '#f2f2ee'] },
  motorbike: { size: [0.7, 0.4, 0.27], speed: 5, weight: 12, colours: ['#1e1e22', '#b3261e', '#2b6cb0'] },
  bicycle: { size: [0.6, 0.37, 0.2], speed: 1.7, weight: 12, colours: ['#3aa04a', '#e8b030', '#4a4a52'] },
};
const TYPES = Object.keys(VEHICLES);
const TOTAL_WEIGHT = TYPES.reduce((sum, type) => sum + VEHICLES[type].weight, 0);

const ACCEL = 1.5; // tiles/s²
const BRAKE = 3; // comfortable braking, tiles/s²
const GAP = 0.5; // 1.5 m between bumpers when stopped
const STOP_LINE = 0.15; // where the front stops before a junction
const DENSITY = 1 / 7; // about one vehicle per 7 lane tiles (21 m)
const DECIDE = 4; // tiles before a junction where a driver picks straight, left or right
const YIELD = 6; // a left turn waits for oncoming traffic closer than this
const MAX_DT = 0.1; // longer frames are run in steps, so nothing jumps through anything

// One signal cycle (seconds): north-south green, amber, all red; then the same for east-west.
export const CYCLE = 30;
export function signalAt(offset, t) {
  const s = (((t + offset) % CYCLE) + CYCLE) % CYCLE;
  const phase = (from) => (s < from ? 'red' : s < from + 10 ? 'green' : s < from + 13 ? 'amber' : 'red');
  return { ns: phase(0), ew: phase(15) };
}

// Signal offset of the junction holding planet-wide street tile (gx, gy): from where its two roads start, so every
// tile of a junction, on any street, gets the same lights.
export function junctionOffset(base, gx, gy) {
  const x = gx - roadLane(gx, ROAD_EVERY_X),
    y = gy - roadLane(gy, ROAD_EVERY_Y);
  return hs(`${base}:signal:${x},${y}`) % CYCLE;
}

// People may cross a road at a junction while that road's traffic has red.
export const canWalk = (offset, roadAxis, t) => signalAt(offset, t)[roadAxis] === 'red';

const ahead = (from, to, length) => (((to - from) % length) + length) % length;
// A lane coordinate (row for 'ns', column for 'ew') ↔ distance travelled along the lane.
const travel = (lane, coord) => (lane.dir > 0 ? coord : lane.length - coord);
const coordOf = travel; // the same mapping both ways

// Right-hand traffic: on a north-south road lane 0 (west) runs south and lane 1 (east) runs north; on an east-west
// road lane 0 (north) runs west and lane 1 (south) runs east.
function buildLanes(g, frame) {
  const rows = g.length / W;
  const isRoad = (x, y) => g[y * W + x].n === NAMES.road;
  const lanes = [];
  const add = (axis, tile, dir, length, at) => {
    const lane = { axis, tile, dir, length, open: [], junctions: [] };
    for (let k = 0; k < length; k++) {
      const coord = dir > 0 ? k : length - 1 - k;
      const [x, y] = at(coord);
      lane.open.push(isRoad(x, y));
      if (roadKind(frame.gx0 + x, frame.gy0 + y)?.dir !== 'junction') continue;
      const last = lane.junctions.at(-1);
      if (last && last.end === k) last.end = k + 1;
      else
        lane.junctions.push({
          start: k,
          end: k + 1,
          offset: junctionOffset(frame.base, frame.gx0 + x, frame.gy0 + y),
        });
    }
    lanes.push(lane);
  };
  for (let x = 0; x < W; x++) {
    const lane = roadLane(frame.gx0 + x, ROAD_EVERY_X);
    if (lane >= 0) add('ns', x, lane === 0 ? 1 : -1, rows, (y) => [x, y]);
  }
  for (let y = 0; y < rows; y++) {
    const lane = roadLane(frame.gy0 + y, ROAD_EVERY_Y);
    if (lane >= 0) add('ew', y, lane === 0 ? -1 : 1, W, (x) => [x, y]);
  }
  return lanes;
}

const isTrail = (g) => g.some((cell) => cell.n === NAMES.road && cell.label === 'trail');

// The traffic of a street: its lanes and the vehicles on them. None on natural streets (civ null) or trails.
export function makeTraffic(g, seed, civ) {
  if (civ === null || civ === undefined || isTrail(g)) return { lanes: [], vehicles: [] };
  const lanes = buildLanes(g, streetFrame(seed));
  const traffic = { lanes, vehicles: [] };
  const r = rng(hs(seed + ':traffic'));
  lanes.forEach((lane, li) => {
    for (let k = 0; k < lane.length; k++) {
      if (!lane.open[k] || inJunction(lane, k + 0.5) || r() >= DENSITY) continue;
      const vehicle = newVehicle(pickType(r()), r, hs(`${seed}:vehicle:${li}:${k}`));
      vehicle.lane = li;
      vehicle.p = k + 0.5;
      if (fits(traffic, li, vehicle.p, vehicle.len, null) && runAhead(lane, k + 0.5) >= vehicle.len / 2)
        traffic.vehicles.push(vehicle);
    }
  });
  return traffic;
}

function pickType(roll) {
  let left = roll * TOTAL_WEIGHT;
  for (const type of TYPES) {
    left -= VEHICLES[type].weight;
    if (left < 0) return type;
  }
  return 'car';
}

function newVehicle(type, r, id) {
  const { size, speed, colours } = VEHICLES[type];
  return {
    id,
    type,
    colour: colours[Math.floor(r() * colours.length)],
    len: size[0],
    top: speed * (0.85 + r() * 0.15), // drivers differ a little
    v: 0,
    lane: 0,
    p: 0,
    plan: null, // { junction, turn, to, at, entry } once the next junction is decided
    r: rng(id), // this driver's own choices, so a street's traffic replays the same way
  };
}

const inJunction = (lane, p) => lane.junctions.some((j) => p >= j.start && p < j.end);

// Open road ahead of travel point p before the road ends (water or erased land); Infinity on a lane open all round.
function runAhead(lane, p) {
  const k = Math.floor(p);
  for (let step = 1; step <= lane.length; step++) {
    const tile = (k + step) % lane.length;
    if (!lane.open[tile]) return ahead(p, tile, lane.length);
  }
  return Infinity;
}

// Whether a vehicle of length len fits at p on lane li without touching anyone (except `self`).
function fits(traffic, li, p, len, self) {
  const length = traffic.lanes[li].length;
  return traffic.vehicles.every((o) => {
    if (o === self || o.lane !== li) return true;
    const d = Math.min(ahead(p, o.p, length), ahead(o.p, p, length));
    return d >= (len + o.len) / 2 + GAP;
  });
}

// The next junction the front of vehicle v has not entered yet, and the distance to its start.
function nextJunction(lane, front) {
  let best = null;
  for (const j of lane.junctions) {
    if (ahead(j.start, front, lane.length) < j.end - j.start) continue; // already in it
    const d = ahead(front, j.start, lane.length);
    if (!best || d < best.d) best = { j, d };
  }
  return best;
}

// The lane that crosses junction j of `lane` going the way a left or right turn leaves, and where the turn happens.
function turnTarget(traffic, lane, j, turn) {
  const right = turn === 'right';
  // Turning right from north-south: southbound goes west, northbound goes east; from east-west: eastbound goes south.
  const dir = lane.axis === 'ns' ? (right ? -lane.dir : lane.dir) : right ? lane.dir : -lane.dir;
  const axis = lane.axis === 'ns' ? 'ew' : 'ns';
  const to = traffic.lanes.findIndex((other) => {
    if (other.axis !== axis || other.dir !== dir) return false;
    const at = travel(lane, other.tile + 0.5);
    return at >= j.start && at < j.end;
  });
  if (to < 0) return null;
  const target = traffic.lanes[to];
  return { to, at: travel(lane, target.tile + 0.5), entry: travel(target, lane.tile + 0.5) };
}

// The lane beside `lane` on the same road, running the other way.
const oppositeOf = (traffic, lane) =>
  traffic.lanes.findIndex(
    (other) => other.axis === lane.axis && other.dir === -lane.dir && Math.abs(other.tile - lane.tile) === 1,
  );

function oncomingNear(traffic, lane, at) {
  const opp = oppositeOf(traffic, lane);
  if (opp < 0) return false;
  const oppLane = traffic.lanes[opp];
  const point = travel(oppLane, coordOf(lane, at));
  return traffic.vehicles.some((o) => {
    if (o.lane !== opp) return false;
    const d = ahead(o.p, point, oppLane.length);
    return d < YIELD || d > oppLane.length - (1 + o.len / 2);
  });
}

// People standing or walking on the road: [{ x, y }] in tile units (centres at .5).
function personAhead(lane, front, people) {
  let best = Infinity;
  for (const { x, y } of people) {
    const across = lane.axis === 'ns' ? x : y,
      along = lane.axis === 'ns' ? y : x;
    if (Math.floor(across) !== lane.tile) continue;
    const back = travel(lane, along) - 0.5; // the near edge of the person's tile
    best = Math.min(best, ahead(front, back, lane.length));
  }
  return best;
}

// How far vehicle v's centre may move before it must have stopped: traffic ahead, red lights, people, road's end.
function room(traffic, v, t, people) {
  const lane = traffic.lanes[v.lane];
  const front = v.p + v.len / 2;
  let limit = runAhead(lane, front) - 0.05;
  let leader = null;
  for (const o of traffic.vehicles) {
    if (o === v || o.lane !== v.lane) continue;
    const d = ahead(v.p, o.p, lane.length);
    if (d === 0) continue;
    const gap = d - (v.len + o.len) / 2 - GAP;
    if (gap < limit) {
      limit = gap;
      leader = { o, d };
    }
  }
  limit = Math.min(limit, personAhead(lane, front, people) - GAP);
  const next = nextJunction(lane, front);
  if (next) {
    const { j, d } = next;
    const light = signalAt(j.offset, t)[lane.axis];
    const canStop = d - STOP_LINE >= (v.v * v.v) / (2 * BRAKE);
    const straight = !v.plan || v.plan.j !== j || v.plan.turn === 'straight';
    // Don't block the box: going straight needs room past the junction for the whole vehicle.
    const boxBlocked =
      straight &&
      leader &&
      leader.o.v < 0.5 &&
      leader.d - leader.o.len / 2 - v.len / 2 < d + (j.end - j.start) + v.len + GAP;
    if (light === 'red' || (light === 'amber' && canStop) || boxBlocked)
      limit = Math.min(limit, d - STOP_LINE);
  }
  return Math.max(0, limit);
}

function decide(traffic, v) {
  const lane = traffic.lanes[v.lane];
  const next = nextJunction(lane, v.p + v.len / 2);
  if (!next || next.d > DECIDE || v.plan?.j === next.j) return;
  const roll = v.r();
  const turn = roll < 0.6 ? 'straight' : roll < 0.8 ? 'right' : 'left';
  const target = turn === 'straight' ? null : turnTarget(traffic, lane, next.j, turn);
  v.plan = target ? { j: next.j, turn, ...target } : { j: next.j, turn: 'straight' };
}

// Moves v by `moved` along its lane, taking its planned turn if it passes the turn point and the turn is safe.
function advance(traffic, v, moved) {
  const lane = traffic.lanes[v.lane];
  const plan = v.plan;
  if (plan && plan.turn !== 'straight') {
    const toTurn = ahead(v.p, plan.at, lane.length);
    if (toTurn <= moved) {
      const safe =
        fits(traffic, plan.to, plan.entry, v.len + 1, v) &&
        (plan.turn !== 'left' || !oncomingNear(traffic, lane, plan.at));
      v.plan = { j: plan.j, turn: 'straight' };
      if (safe) {
        v.lane = plan.to;
        v.p = (plan.entry + (moved - toTurn)) % traffic.lanes[plan.to].length;
        v.plan = null;
        return;
      }
    }
  }
  v.p = (v.p + moved) % lane.length;
}

// At the end of a road: turn round into the other lane, or, with no room there, leave and come back elsewhere.
function turnRound(traffic, v) {
  const lane = traffic.lanes[v.lane];
  if (runAhead(lane, v.p + v.len / 2) > 0.1) return;
  const opp = oppositeOf(traffic, lane);
  const back = opp >= 0 ? lane.length - v.p : 0;
  if (opp >= 0 && traffic.lanes[opp].open[Math.floor(back)] && fits(traffic, opp, back, v.len, v)) {
    Object.assign(v, { lane: opp, p: back, v: 0, plan: null });
    return;
  }
  for (let tries = 0; tries < 20; tries++) {
    const li = Math.floor(v.r() * traffic.lanes.length);
    const p = Math.floor(v.r() * traffic.lanes[li].length) + 0.5;
    const target = traffic.lanes[li];
    if (
      target.open[Math.floor(p)] &&
      !inJunction(target, p) &&
      runAhead(target, p) > v.len &&
      fits(traffic, li, p, v.len, v)
    ) {
      Object.assign(v, { lane: li, p, v: 0, plan: null });
      return;
    }
  }
}

// Runs the traffic from time t for dt seconds. `people` are characters on the map ({ x, y } tile centres).
export function stepTraffic(traffic, t, dt, people = []) {
  for (let done = 0; done < dt; done += MAX_DT) {
    const step = Math.min(MAX_DT, dt - done);
    for (const v of traffic.vehicles) {
      decide(traffic, v);
      const limit = room(traffic, v, t + done, people);
      v.v = Math.min(v.v + ACCEL * step, v.top, Math.sqrt(2 * BRAKE * limit));
      advance(traffic, v, Math.min(v.v * step, limit));
      turnRound(traffic, v);
    }
  }
}

// Where vehicle v is on the map: its centre in tile units and the way it faces ([dx, dy], one of the four axes).
export function vehicleSpot(traffic, v) {
  const lane = traffic.lanes[v.lane];
  const along = coordOf(lane, v.p),
    across = lane.tile + 0.5;
  return lane.axis === 'ns'
    ? { x: across, y: along, dir: [0, lane.dir] }
    : { x: along, y: across, dir: [lane.dir, 0] };
}
