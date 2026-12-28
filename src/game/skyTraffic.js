// Flying cars over Type II and higher streets, as the films have them: a Type II sky is nearly empty, a few cars far
// apart (Blade Runner); from Type III a few tidy, layered streams cross it (Star Wars' skylanes, The Fifth Element).
// Sky lanes run above every LANE_EVERY-th road, where no building stands, high over the
// elevated railways and highways: north-south lanes at one height, east-west lanes higher, so crossing traffic
// never meets; Type III and up add a second, higher tier. As on the ground, cars keep right (one lane each way over
// each road) and keep a safe gap. Over a crossing a car may turn into the crossing lane: it climbs or drops to that
// lane's height in place over the crossing, holding up the traffic behind it in both lanes, so it never passes
// through another lane on the way. A few vehicles fly free instead: straight across the street on its
// own heading, each at its own height above every lane and building, so free flyers never meet anything. They fly
// off the street's edges and come back in where there is room. Mountains (game/mountains.js): every lane flies
// level; where the ground rises to within CLEARANCE of a lane, that stretch is walled off, and a car with a wall
// anywhere ahead turns off at the next crossing onto a lane that can take it on, so the traffic goes round the
// mountain. Free flyers only take straight lines that clear every mountain. Never saved.
// Units: map tiles along, blocks (3 m) above the street's ground for heights.
import {
  hs,
  rng,
  W,
  NAMES,
  streetFrame,
  cityBase,
  roadAt,
  roadWidthAt,
  ROAD_EVERY_X,
  ROAD_EVERY_Y,
  MAIN_WIDTH,
} from './world.js';
import { groundLift } from './mountains.js';
import { cableCarsNear, onLine, ropeAt } from './cableCar.js';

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
  [0, 0.06, len, h * 0.55, width, 'body', 'car'],
  [-len * 0.05, 0.06 + h * 0.55, len * 0.6, h * 0.4, width * 0.85, 'glass', 'cabin'],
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
const GAP = 1; // to a car hovering over a crossing, or a wall
const SPACING = 6; // tiles between two cars in one lane: a stream of single cars, never a queue
const LANE_EVERY = 2; // roads: lanes run over every second one, with open sky between the streams
const DENSITY_BY_CIV = (civ) => (civ >= 3 ? 1 / 28 : 1 / 55); // cars a lane tile
const TURN = 0.05; // chance to turn at each crossing lane
const CLIMB = 3; // blocks a second up or down, while hovering over the crossing
export const FREE_SHARE = 0.2; // of the vehicles fly free of the lanes
export const FREE_MAX = 5; // each has its own height, so their number is capped
export const FREE_FROM = 26; // the lowest free flyer: over the tallest buildings (23.25) and the top lane
const FREE_STEP = 1; // free flyers' heights apart: more than the tallest vehicle (0.9)
const FREE_TURN = Math.PI / 3; // a free flyer's heading: up to 60° off straight in from its edge
const BACK_IN = 0.5;
export const CLEARANCE = 3; // blocks a flying car keeps above the ground; nearer, a mountain walls the lane off
const WALL_SIDE = 2; // tiles either side of a lane (or a free flyer's line) the ground is checked under
const SAMPLE = 0.5; // tiles between the checks along a lane
const LEAVE_GAP = 2; // tiles a car needs between a crossing and a wall to stop there and turn
const MAX_DT = 0.1;

const isTrail = (g) => g.some((cell) => cell.n === NAMES.road && cell.label === 'trail');
const travel = (lane, coord) => (lane.dir > 0 ? coord : lane.length - coord);

// Whether road `index` is there all the way over the area: where it has a gap, buildings stand under the lane.
const runsThrough = (index, axis, first, length, base) => {
  for (let u = 0; u < length; u += 4) if (!roadWidthAt(index, axis, first + u, base)) return false;
  return true;
};

function buildLanes(rows, frame, tiers, cols = W) {
  const lanes = [];
  const city = cityBase(frame);
  for (let tier = 0; tier < tiers; tier++) {
    for (let c = 1 - MAIN_WIDTH; c < cols; c++) {
      const road = roadAt(frame.gx0 + c, ROAD_EVERY_X);
      if (road?.lane !== 0 || road.index % LANE_EVERY) continue;
      if (!runsThrough(road.index, ROAD_EVERY_X, frame.gy0, rows, city)) continue;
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
      if (road?.lane !== 0 || road.index % LANE_EVERY) continue;
      if (!runsThrough(road.index, ROAD_EVERY_Y, frame.gx0, cols, city)) continue;
      for (const dir of [1, -1])
        lanes.push({
          axis: 'ew',
          dir,
          across: r + road.width / 2 + (dir > 0 ? 0.5 : -0.5),
          length: cols,
          tier,
          h: SKY_LEVEL.ew + tier * TIER_STEP,
        });
    }
  }
  return lanes.filter((l) => l.across > 0 && l.across < (l.axis === 'ns' ? cols : rows));
}

// The highest ground (blocks) within WALL_SIDE tiles of each tile of the area round the street, as a grid (row by
// row, `cols` wide), or null where nothing rises (every street off the mountains). It reaches MARGIN tiles past the
// area, where free flyers start and end their pass. Computed once per sky.
const MARGIN = Math.ceil(Math.max(...Object.values(SKY_VEHICLES).map((t) => t.size[0])));
function highGround(frame, areaCols, areaRows) {
  if (!frame?.wrap) return null;
  const [cols, rows] = [areaCols + 2 * MARGIN, areaRows + 2 * MARGIN];
  const ground = new Float32Array(cols * rows);
  let any = false;
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const h = groundLift(
        frame.base,
        frame.gx0 + x - MARGIN + 0.5,
        frame.gy0 + y - MARGIN + 0.5,
        frame.wrap,
      );
      ground[y * cols + x] = h;
      if (h > 0) any = true;
    }
  if (!any) return null;
  // a cable car's ropes and towers count as ground: flying cars go round or over them
  for (const line of cableCarsNear(frame, Math.ceil(areaCols / W)))
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        const [along, across] = onLine(line, x - MARGIN + 0.5, y - MARGIN + 0.5);
        if (Math.abs(across) > 2.5 || along < line.from || along > line.to) continue;
        const i = y * cols + x;
        ground[i] = Math.max(ground[i], ropeAt(line, along) + 2);
      }
  const reach = Math.ceil(WALL_SIDE);
  const high = new Float32Array(cols * rows);
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      let top = 0;
      for (let dy = -reach; dy <= reach; dy++)
        for (let dx = -reach; dx <= reach; dx++) {
          const [nx, ny] = [x + dx, y + dy];
          if (nx >= 0 && ny >= 0 && nx < cols && ny < rows) top = Math.max(top, ground[ny * cols + nx]);
        }
      high[y * cols + x] = top;
    }
  return { high, cols, rows };
}

// Whether the ground comes within CLEARANCE of height h near area point (x, y).
const tooHigh = (high, x, y, h) => {
  if (!high) return false;
  const [tx, ty] = [Math.floor(x) + MARGIN, Math.floor(y) + MARGIN];
  if (tx < 0 || ty < 0 || tx >= high.cols || ty >= high.rows) return false;
  return high.high[ty * high.cols + tx] > h - CLEARANCE;
};

// Each lane's walls: the stretches [from, to] along its travel (p) where a mountain rises too near it.
function wallLanes(sky, high) {
  for (const lane of sky.lanes) {
    lane.walls = [];
    let open = null;
    for (let p = 0; p <= lane.length; p += SAMPLE) {
      const along = lane.dir > 0 ? p : lane.length - p;
      const [x, y] = lane.axis === 'ns' ? [lane.across, along] : [along, lane.across];
      const near = tooHigh(high, x, y, lane.h);
      if (near && open === null) open = p;
      if (!near && open !== null) {
        lane.walls.push([open, p]);
        open = null;
      }
    }
    if (open !== null) lane.walls.push([open, lane.length + 1]);
  }
}
// The start of the next wall ahead of p on a lane, or Infinity.
const nextWall = (lane, p) => lane.walls?.find(([, to]) => to > p)?.[0] ?? Infinity;
// Whether a car at p on lane li can leave before its next wall: none ahead, or a crossing comes first with room
// to stop and turn there.
function canGoOn(sky, li, p) {
  const lane = sky.lanes[li];
  const wall = nextWall(lane, p);
  if (wall === Infinity) return true;
  if (wall <= p) return false;
  return sky.lanes.some(
    (o) =>
      o.axis !== lane.axis &&
      o.tier === lane.tier &&
      travel(lane, o.across) > p &&
      travel(lane, o.across) < wall - LEAVE_GAP,
  );
}

function pickType(roll) {
  let left = roll * TOTAL;
  for (const t of TYPES) {
    left -= SKY_VEHICLES[t].weight;
    if (left < 0) return t;
  }
  return 'skycar';
}

// A car turning over a crossing hovers there while it climbs or drops, turning as it goes, so it takes a zone: a
// square as wide as the car is long round the crossing, from its old height to its new one (plus its own height).
// Cars are longer than the gap between a road's two lanes, so the zone reaches into the neighbouring lane too.
const TALLEST = Math.max(...Object.values(SKY_VEHICLES).map((t) => t.size[1]));
const LANE_HALF = 0.5; // a lane's strip each side of its centre: wider than any vehicle
function hoverZone(x, y, len, from, to, height) {
  const half = len / 2;
  return {
    x0: x - half,
    x1: x + half,
    y0: y - half,
    y1: y + half,
    h0: Math.min(from, to),
    h1: Math.max(from, to) + height,
  };
}
const zonesMeet = (a, b) =>
  a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1 && a.h0 < b.h1 && b.h0 < a.h1;

// The stretch [from, to] of a lane (travel coordinates) that a zone blocks, or null when the lane misses it.
function blockAlong(lane, z) {
  if (lane.h + TALLEST <= z.h0 || z.h1 <= lane.h) return null;
  const [a0, a1, b0, b1] = lane.axis === 'ns' ? [z.x0, z.x1, z.y0, z.y1] : [z.y0, z.y1, z.x0, z.x1];
  if (lane.across + LANE_HALF <= a0 || lane.across - LANE_HALF >= a1) return null;
  const [t0, t1] = [travel(lane, b0), travel(lane, b1)];
  return [Math.min(t0, t1), Math.max(t0, t1)];
}

// Whether [from, to] along lane li is free of every other vehicle in it and of every hover zone over it.
// Who flies on each lane, and who hovers over a crossing: kept up to date as cars turn, come in and leave, so a car
// only looks at its own lane and the hovering cars, not at every flyer over the city.
function index(sky) {
  sky.onLane = sky.lanes.map(() => new Set());
  sky.hovering = new Set();
  for (const v of sky.vehicles) {
    if (v.off || v.free) continue;
    sky.onLane[v.lane].add(v);
    if (v.hold) sky.hovering.add(v);
  }
}
const nearby = (sky, li) => [...sky.onLane[li], ...sky.hovering];
function relane(sky, v, to) {
  sky.onLane[v.lane]?.delete(v);
  if (to !== null) sky.onLane[to].add(v);
}

function laneClear(sky, li, from, to, self) {
  const lane = sky.lanes[li];
  return nearby(sky, li).every((o) => {
    if (o === self || o.off || o.free) return true;
    if (o.lane === li && o.p + o.len / 2 > from && o.p - o.len / 2 < to) return false;
    const b = o.hold && blockAlong(lane, o.hold.zone);
    return !b || b[1] <= from || b[0] >= to;
  });
}
const fits = (sky, li, p, len, self) =>
  laneClear(sky, li, p - len / 2 - SPACING, p + len / 2 + SPACING, self);

// Whether a car may start hovering in zone z: no other hover zone meets it and no lane car is in it or within a gap.
const zoneClear = (sky, z, self) =>
  [
    ...sky.hovering,
    ...sky.lanes.flatMap((lane, li) => (blockAlong(lane, z) ? [...sky.onLane[li]] : [])),
  ].every((o) => {
    if (o === self || o.off || o.free) return true;
    if (o.hold && zonesMeet(o.hold.zone, z)) return false;
    const b = blockAlong(sky.lanes[o.lane], z);
    return !b || o.p + o.len / 2 + GAP <= b[0] || o.p - o.len / 2 - GAP >= b[1];
  });

// A free flyer's next pass: in from a random edge, heading up to FREE_TURN off straight across, until it is off the
// far side. `x0, y0` start just outside the street; `length` is how far it flies.
function launch(sky, v) {
  const r = v.r;
  const [w, rows] = [sky.cols, sky.rows];
  const edge = Math.floor(r() * 4); // 0 west, 1 east, 2 north, 3 south
  const inward = [0, Math.PI, Math.PI / 2, -Math.PI / 2][edge];
  const yaw = inward + (r() * 2 - 1) * FREE_TURN;
  const out = v.len;
  const along = r();
  const [x0, y0] = [
    [-out, along * rows],
    [w + out, along * rows],
    [along * w, -out],
    [along * w, rows + out],
  ][edge];
  const dx = Math.cos(yaw),
    dy = Math.sin(yaw);
  // how far until it leaves the box round the street (slab test)
  const exit = (p, d, lo, hi) => (d > 1e-9 ? (hi - p) / d : d < -1e-9 ? (lo - p) / d : Infinity);
  const length = Math.min(exit(x0, dx, -out, w + out), exit(y0, dy, -out, rows + out));
  v.free = { x0, y0, dx, dy, yaw, length };
  v.s = 0;
  // over a mountain on this line: not this way (the caller tries again later)
  for (let s = 0; s <= length; s += SAMPLE)
    if (tooHigh(sky.high, x0 + dx * s, y0 + dy * s, v.h)) return false;
  return true;
}

// The flying traffic of a street, or of `area` round it (game/traffic.js regionOf: the street and two rings of
// neighbours in the game), so flyers come and go only at its edge, far off in the haze. skySpot gives places on the
// area's map; skyStreetSpot in the current street's tiles.
export function makeSkyTraffic(g, seed, civ, area = null) {
  const sky = { lanes: [], vehicles: [] };
  if (civ === null || civ === undefined || civ < SKY_FROM || isTrail(area?.street ?? g)) return sky;
  sky.cols = area?.cols ?? W;
  sky.rows = (area?.g ?? g).length / sky.cols;
  sky.origin = area?.origin ?? [0, 0];
  const frame = area?.frame ?? streetFrame(seed);
  sky.lanes = buildLanes(sky.rows, frame, TIERS_BY_CIV(civ), sky.cols);
  sky.high = highGround(frame, sky.cols, sky.rows);
  wallLanes(sky, sky.high);
  index(sky);
  const r = rng(hs(seed + ':sky'));
  const density = DENSITY_BY_CIV(civ);
  let freeFlyers = 0;
  sky.lanes.forEach((lane, li) => {
    for (let k = 1; k < lane.length - 1; k++) {
      if (r() >= density) continue;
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
        hold: null, // { zone } while hovering over a crossing to change height
      };
      if (r() < FREE_SHARE && freeFlyers < FREE_MAX) {
        Object.assign(v, { lane: -1, h: FREE_FROM + freeFlyers++ * FREE_STEP, v: v.top });
        if (launch(sky, v))
          v.s = r() * v.free.length; // already on its way
        else v.off = true; // no clear line yet: it comes in later
        sky.vehicles.push(v);
      } else if (canGoOn(sky, li, k) && fits(sky, li, k, v.len, null)) {
        sky.vehicles.push(v);
        sky.onLane[li].add(v);
      }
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
  if (v.free) {
    v.s += v.top * dt;
    if (v.s >= v.free.length) v.off = true;
    return;
  }
  if (v.hold) {
    if (Math.abs(v.h - sky.lanes[v.lane].h) > 1e-9) return; // still climbing or dropping in place
    v.hold = null;
    sky.hovering.delete(v);
  }
  const lane = sky.lanes[v.lane];
  let limit = Infinity;
  for (const o of nearby(sky, v.lane)) {
    if (o === v || o.off || o.free) continue;
    if (o.lane === v.lane && o.p > v.p) limit = Math.min(limit, o.p - v.p - (v.len + o.len) / 2 - SPACING);
    const b = o.hold && blockAlong(lane, o.hold.zone); // a car hovering over a crossing ahead
    if (b && b[0] > v.p) limit = Math.min(limit, b[0] - v.p - v.len / 2 - GAP);
  }
  const wall = nextWall(lane, v.p);
  limit = Math.min(limit, wall - v.p - v.len / 2 - GAP); // never into a mountain
  limit = Math.max(0, limit);
  v.v = Math.min(v.v + ACCEL * dt, v.top, Math.sqrt(2 * BRAKE * limit));
  const moved = Math.min(v.v * dt, limit);
  const mustTurn = wall < Infinity; // a mountain ahead: off at the next crossing that can take it on
  for (const { to, at } of crossingsAhead(sky, lane, v.p, moved)) {
    if (!mustTurn && v.r() >= TURN) continue;
    const target = sky.lanes[to];
    const entry = travel(target, lane.across);
    if (!canGoOn(sky, to, entry)) continue;
    const [x, y] = lane.axis === 'ns' ? [lane.across, target.across] : [target.across, lane.across];
    const zone = hoverZone(x, y, v.len, lane.h, target.h, SKY_VEHICLES[v.type].size[1]);
    if (!zoneClear(sky, zone, v)) {
      if (mustTurn) {
        v.p = at; // wait over the crossing for room to turn
        v.v = 0;
        return;
      }
      continue;
    }
    // stop over the crossing, then climb or drop to the new lane before going on (stepSky moves the height)
    relane(sky, v, to);
    Object.assign(v, { lane: to, p: entry, v: 0, hold: { zone } });
    sky.hovering.add(v);
    return;
  }
  v.p += moved;
  if (v.p - v.len / 2 >= lane.length) {
    v.off = true;
    relane(sky, v, null);
  }
}

function comeBack(sky, v, dt) {
  if (v.r() >= BACK_IN * dt) return;
  if (v.free) {
    if (launch(sky, v)) v.off = false; // its own height, so there is always room, if the line clears the mountains
    return;
  }
  if (!sky.lanes.length) return;
  const li = Math.floor(v.r() * sky.lanes.length);
  const p = -v.len / 2;
  if (!canGoOn(sky, li, 0) || !fits(sky, li, p, v.len + GAP, v)) return;
  Object.assign(v, { lane: li, p, h: sky.lanes[li].h, off: false });
  sky.onLane[li].add(v);
}

export function stepSky(sky, dt) {
  if (!sky.lanes.length) return;
  if (!sky.onLane) index(sky);
  for (let done = 0; done < dt; done += MAX_DT) {
    const s = Math.min(MAX_DT, dt - done);
    for (const v of sky.vehicles) {
      if (v.off) {
        comeBack(sky, v, s);
        continue;
      }
      step(sky, v, s);
      if (v.off || v.free) continue;
      const target = sky.lanes[v.lane].h; // climb or drop to a new lane's height after a turn
      v.h += Math.sign(target - v.h) * Math.min(Math.abs(target - v.h), CLIMB * s);
    }
  }
}

// Where v is: map tiles, height above the ground, heading (map angle).
export function skySpot(sky, v) {
  if (v.free) {
    const { x0, y0, dx, dy, yaw } = v.free;
    return { x: x0 + dx * v.s, y: y0 + dy * v.s, h: v.h, yaw };
  }
  const lane = sky.lanes[v.lane];
  const along = lane.dir > 0 ? v.p : lane.length - v.p;
  const [x, y] = lane.axis === 'ns' ? [lane.across, along] : [along, lane.across];
  const yaw = lane.axis === 'ns' ? (lane.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : lane.dir > 0 ? 0 : Math.PI;
  return { x, y, h: v.h, yaw };
}

export function skyStreetSpot(sky, v) {
  const spot = skySpot(sky, v);
  const [ox, oy] = sky.origin ?? [0, 0];
  return { ...spot, x: spot.x - ox, y: spot.y - oy };
}
