// Flying cars over Type II and higher streets, as the films have them: a Type II sky is nearly empty, a few cars far
// apart (Blade Runner); from Type III a few tidy, layered streams cross it (Star Wars' skylanes, The Fifth Element).
// Over a city they keep to sky lanes above every LANE_EVERY-th road, where no building stands, high over the
// elevated railways and highways: north-south lanes at one height, east-west lanes higher, so crossing traffic
// never meets; Type III and up add a second, higher tier. As on the ground, cars keep right (one lane each way over
// each road) and keep a safe gap. Over a crossing a car may turn into the crossing lane: it climbs or drops to that
// lane's height in place over the crossing, holding up the traffic behind it in both lanes, so it never passes
// through another lane on the way.
// Out of town (countryside, mountains, the sea) there are no lanes: cars fly wherever they are going, in any direction,
// in one smooth curve up to a height over everything that stands there. A lane ends where its city does: there a car
// takes off across country, or one from outside comes in. Each flight is planned whole before it starts and only
// begun when it keeps clear of the ground, the cities and every other flight; until then the car waits at its lane's end.
// They fly off the area's edges and come back in where there is room. Mountains (game/mountains.js): every lane flies
// level; where the ground rises to within CLEARANCE of a lane, that stretch is walled off, and a car with a wall
// anywhere ahead turns off at the next crossing onto a lane that can take it on, so the traffic goes round the
// mountain. Never saved.
// Units: map tiles along, blocks (3 m) above the street's ground for heights.
import {
  hs,
  rng,
  W,
  H,
  NAMES,
  streetFrame,
  cityBase,
  roadAt,
  cityStreetAt,
  roadWidthAt,
  ROAD_EVERY_X,
  ROAD_EVERY_Y,
  MAIN_WIDTH,
} from './world.js';
import { isByCranes, portAt, CRANE } from './ports.js';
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
const ROAMERS_BY_CIV = (civ) => (civ >= 3 ? 0.5 : 0.25); // cars crossing the open country, per cell of it
export const FREE_FROM = 26; // the lowest cruising height: over the tallest buildings (23.25), giant trees and the lanes
const FREE_BAND = 8; // cruising heights reach this much higher
const OVER_CRANES = CRANE.top + 3; // clear of a port's cranes and the houses on them
const SLOPE = 0.6; // blocks up or down a tile, to and from a lane's height
const LEAD = 6; // tiles straight on from a lane's end before a flight bends away, and before it joins a lane
const APART = 3; // tiles kept between two flights, beyond their own lengths…
const OVER = 2; // … unless one is this many blocks higher
const LOOK = 0.2; // seconds between the checks of two flights
const ASK_FROM = 14; // tiles before its lane's end a car asks for its flight: in time to go straight on
const ASK_EVERY = 0.5; // seconds
const TO_TOWN = 0.4; // of the flights go to a lane, when there is one; the others leave the area
const BACK_IN = 0.5;
export const CLEARANCE = 3; // blocks a flying car keeps above the ground; nearer, a mountain walls the lane off
const WALL_SIDE = 2; // tiles either side of a lane (or a free flyer's line) the ground is checked under
const SAMPLE = 0.5; // tiles between the checks along a lane
const LEAVE_GAP = 2; // tiles a car needs between a crossing and a wall to stop there and turn
const MAX_DT = 0.1;

const isTrail = (g) => g.some((cell) => cell.n === NAMES.road && cell.label === 'trail');
// A lane covers [from, from + length] of its road; `p` counts from the end it is entered at.
const travel = (lane, coord) => (lane.dir > 0 ? coord - lane.from : lane.from + lane.length - coord);
const alongOf = (lane, p) => (lane.dir > 0 ? lane.from + p : lane.from + lane.length - p);
const placeOn = (lane, p) =>
  lane.axis === 'ns' ? [lane.across, alongOf(lane, p)] : [alongOf(lane, p), lane.across];
const headingOf = ({ axis, dir }) => (axis === 'ns' ? (dir * Math.PI) / 2 : dir > 0 ? 0 : Math.PI);
const isOver = (lane, coord) => coord > lane.from && coord < lane.from + lane.length; // whether it runs over a crossing road

// Whether road `index` is there all the way along a stretch: where it has a gap, buildings stand under the lane.
const runsThrough = (index, axis, first, length, base) => {
  for (let u = 0; u < length; u += 4) if (!roadWidthAt(index, axis, first + u, base)) return false;
  return true;
};

// `isTown(x, y)`: whether a point of the area is in a city; lanes cover only the stretches that are.
function buildLanes(rows, frame, tiers, cols, isTown) {
  const lanes = [];
  const city = cityBase(frame);
  const add = (axis, middle, tier, index) => {
    const total = axis === 'ns' ? rows : cols;
    const [every, start] = axis === 'ns' ? [ROAD_EVERY_X, frame.gy0] : [ROAD_EVERY_Y, frame.gx0];
    const inTown = (k) => (axis === 'ns' ? isTown(middle, k + 0.5) : isTown(k + 0.5, middle));
    for (let from = 0; from < total; from++) {
      if (!inTown(from)) continue;
      let to = from + 1;
      while (to < total && inTown(to)) to++;
      const isWhole = runsThrough(index, every, start + from, to - from, city);
      for (const dir of isWhole ? [1, -1] : []) {
        const [first, last] = dir > 0 ? [from === 0, to === total] : [to === total, from === 0];
        lanes.push({
          axis,
          dir,
          // keeping right: west of the middle going south, south of it going east
          across: middle + (axis === 'ns' ? -dir : dir) * 0.5,
          from,
          length: to - from,
          tier,
          h: SKY_LEVEL[axis] + tier * TIER_STEP,
          fromEdge: first, // it comes in over the area's edge, or starts where the city does
          toEdge: last,
        });
      }
      from = to;
    }
  };
  for (let tier = 0; tier < tiers; tier++)
    for (const [axis, size, start, every] of [
      ['ns', cols, frame.gx0, ROAD_EVERY_X],
      ['ew', rows, frame.gy0, ROAD_EVERY_Y],
    ])
      for (let c = 1 - MAIN_WIDTH; c < size; c++) {
        const road = roadAt(start + c, every);
        if (road?.lane === 0 && road.index % LANE_EVERY === 0)
          add(axis, c + road.width / 2, tier, road.index);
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
      const [x, y] = placeOn(lane, p);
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
      isOver(o, lane.across) &&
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
  flights(sky).every((o) => !flightMeets(o, z)) &&
  [
    ...sky.hovering,
    ...sky.lanes.flatMap((lane, li) => (blockAlong(lane, z) ? [...sky.onLane[li]] : [])),
  ].every((o) => {
    if (o === self || o.off || o.free) return true;
    if (o.hold && zonesMeet(o.hold.zone, z)) return false;
    const b = blockAlong(sky.lanes[o.lane], z);
    return !b || o.p + o.len / 2 + GAP <= b[0] || o.p - o.len / 2 - GAP >= b[1];
  });

const flights = (sky) => sky.vehicles.filter((v) => v.free && !v.off);
// Where flyer v is after flying s tiles: { x, y, h, yaw }. Its way is kept as a point a tile.
function onFlight({ way, length }, s) {
  const at = (u) => {
    const i = Math.min(Math.max(Math.floor(u), 0), way.length - 2);
    const k = Math.min(1, Math.max(0, (u - i) / (i === way.length - 2 ? length - i : 1)));
    return way[i].map((c, n) => c + (way[i + 1][n] - c) * k);
  };
  const [x, y, h] = at(s);
  const [back, front] = [at(Math.max(0, s - 1)), at(Math.min(length, s + 1))];
  return { x, y, h, yaw: Math.atan2(front[1] - back[1], front[0] - back[0]) };
}
// How far along it v will be in t seconds, speeding up as it does.
function flown(v, t) {
  const pull = Math.max(0, v.top - v.v) / ACCEL;
  const s = v.s + (t < pull ? v.v * t + (ACCEL * t * t) / 2 : v.top * t - ((v.top - v.v) * pull) / 2);
  return Math.min(s, v.free.length);
}
// Whether flyer v passes through a hover zone before a car there has changed height.
const HOVER = 1.5; // seconds
function flightMeets(v, z) {
  for (let t = 0; t <= HOVER; t += LOOK) {
    const { x, y, h } = onFlight(v.free, flown(v, t));
    if (
      x > z.x0 - v.len &&
      x < z.x1 + v.len &&
      y > z.y0 - v.len &&
      y < z.y1 + v.len &&
      h < z.h1 + 1 &&
      h > z.h0 - 1
    )
      return true;
  }
  return false;
}

// The way of a flight from `a` to `b` ({ x, y, yaw, h, straight }: the tiles straight on there), cruising at `cruise`: a
// smooth curve, climbing once past the first straight and down again before the last.
function planWay(a, b, cruise) {
  const ahead = (e, s) => [e.x + Math.cos(e.yaw) * s, e.y + Math.sin(e.yaw) * s];
  const [p, q] = [ahead(a, a.straight), ahead(b, -b.straight)];
  const pull = Math.hypot(q[0] - p[0], q[1] - p[1]) / 3;
  const [c, d] = [ahead(a, a.straight + pull), ahead(b, -b.straight - pull)];
  const fine = [[a.x, a.y]];
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    const w = [(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t * t, t ** 3];
    fine.push([0, 1].map((n) => w[0] * p[n] + w[1] * c[n] + w[2] * d[n] + w[3] * q[n]));
  }
  fine.push([b.x, b.y]);
  const lens = fine.slice(1).map((f, i) => Math.hypot(f[0] - fine[i][0], f[1] - fine[i][1]));
  const length = lens.reduce((sum, l) => sum + l, 0);
  const heightAt = (s) =>
    Math.min(
      cruise,
      a.h + SLOPE * Math.max(0, s - a.straight),
      b.h + SLOPE * Math.max(0, length - b.straight - s),
    );
  const way = [];
  let i = 0,
    done = 0;
  for (let s = 0; s < length; s++) {
    while (i < lens.length - 1 && s > done + lens[i]) done += lens[i++];
    const k = lens[i] ? (s - done) / lens[i] : 0;
    way.push([0, 1].map((n) => fine[i][n] + (fine[i + 1][n] - fine[i][n]) * k).concat(heightAt(s)));
  }
  way.push([b.x, b.y, heightAt(length)]);
  return { way, length };
}

// Whether a flight keeps off the ground, the cities and the lots between where it starts and ends straight.
function isOpenWay(sky, { way }, first, last) {
  return way.every(([x, y, h], s) => {
    if (tooHigh(sky.high, x, y, h)) return false;
    if (h < OVER_CRANES && sky.isByCranes(x, y)) return false;
    if (s < first || s > way.length - 1 - last) return true;
    if (sky.isTown(x, y)) return false;
    return h >= FREE_FROM || sky.g[Math.floor(y) * sky.cols + Math.floor(x)]?.n !== NAMES.bld;
  });
}
// Whether v, flying as planned from now on, keeps clear of every other flight.
function isClearFlight(sky, v) {
  const others = flights(sky).filter((o) => o !== v);
  if (!others.length) return true;
  const time = (v.free.length - v.s) / v.top + 3;
  for (let t = 0; t <= time; t += LOOK) {
    const s = flown(v, t);
    if (s >= v.free.length && v.free.to === null) return true; // gone over the edge
    const me = onFlight(v.free, s);
    for (const o of others) {
      const os = flown(o, t);
      if (os >= o.free.length && o.free.to === null) continue;
      const it = onFlight(o.free, os);
      if (Math.abs(it.h - me.h) < OVER && Math.hypot(it.x - me.x, it.y - me.y) < (v.len + o.len) / 2 + APART)
        return false;
    }
  }
  return true;
}

// Sends v off on a flight, from `start` (as in planWay) or, without one, from the area's edge; false when the way it
// thought of is not clear: ask again later.
function launch(sky, v, start = null) {
  const r = v.r;
  const cruise = FREE_FROM + r() * FREE_BAND;
  const edgePoint = () => {
    const side = Math.floor(r() * 4); // west, east, north, south
    const [x, y] = [r() * sky.cols, r() * sky.rows];
    return [[-v.len, y], [sky.cols + v.len, y], [x, -v.len], [x, sky.rows + v.len]][side]; // prettier-ignore
  };
  const towns = sky.lanes.flatMap((lane, li) =>
    !lane.fromEdge && canGoOn(sky, li, 0) && !flights(sky).some((o) => o.free.to === li) ? [li] : [],
  );
  const to = towns.length && r() < TO_TOWN ? towns[Math.floor(r() * towns.length)] : null;
  const from = start ?? { h: cruise, straight: 0 };
  if (!start) [from.x, from.y] = edgePoint();
  let end = { h: cruise, straight: 0 };
  if (to === null) [end.x, end.y] = edgePoint();
  else {
    const lane = sky.lanes[to];
    const [x, y] = placeOn(lane, 0);
    end = { x, y, h: lane.h, yaw: headingOf(lane), straight: LEAD };
  }
  const direct = Math.atan2(end.y - from.y, end.x - from.x);
  from.yaw ??= direct;
  end.yaw ??= direct;
  if (Math.hypot(end.x - from.x, end.y - from.y) < 2 * LEAD + 20) return false; // too near for a flight
  const before = { free: v.free, s: v.s };
  Object.assign(v, { free: { ...planWay(from, end, cruise), to }, s: 0 });
  if (isOpenWay(sky, v.free, start ? start.straight : 0, to === null ? 0 : 2) && isClearFlight(sky, v))
    return true;
  Object.assign(v, before);
  return false;
}
// A car near the end of its lane, where the city ends, asks for its flight on from there.
function takeOff(sky, v, dt) {
  const lane = sky.lanes[v.lane];
  v.asks = (v.asks ?? 0) - dt;
  if (v.asks > 0) return false;
  v.asks = ASK_EVERY;
  const left = lane.length - v.p;
  if (!laneClear(sky, v.lane, v.p - v.len / 2, lane.length + v.len, v)) return false; // someone ahead of it still
  const [x, y] = placeOn(lane, v.p);
  if (!launch(sky, v, { x, y, h: lane.h, yaw: headingOf(lane), straight: left + LEAD * (0.5 + v.r() * 2) }))
    return false;
  relane(sky, v, null);
  v.lane = -1;
  return true;
}
// A flyer over the start of the lane it was going to: into it, as soon as there is room.
function touchIn(sky, v) {
  const { to } = v.free;
  if (!laneClear(sky, to, -v.len, v.len / 2 + GAP, v)) {
    v.v = 0; // hovers there until then
    return;
  }
  Object.assign(v, { free: null, lane: to, p: 0, h: sky.lanes[to].h });
  sky.onLane[to].add(v);
}

function makeCar(r, name) {
  const type = pickType(r());
  const { size, speed, colours } = SKY_VEHICLES[type];
  const id = hs(name);
  return {
    id,
    type,
    colour: colours[Math.floor(r() * colours.length)],
    len: size[0],
    top: speed * (0.85 + r() * 0.15),
    lane: -1,
    p: 0,
    v: speed * 0.8,
    h: 0,
    off: false,
    r: rng(id),
    free: null, // { way, length, to } while on a flight, `s` tiles along it, to lane `to` or off the area (null)
    s: 0,
    hold: null, // { zone } while hovering over a crossing to change height
  };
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
  sky.g = area?.g ?? g;
  const at = (x, y) => [frame.base, frame.gx0 + x, frame.gy0 + y];
  // the cells of a city, but for its port, whose cranes stand as high as the lanes; off a planet's map (no `wrap`) all is town
  sky.isTown = (x, y) => !frame.wrap || (cityStreetAt(...at(x, y), civ) && !portAt(...at(x, y)));
  sky.isByCranes = (x, y) => !!frame.wrap && isByCranes(...at(x, y));
  sky.lanes = buildLanes(sky.rows, frame, TIERS_BY_CIV(civ), sky.cols, sky.isTown);
  sky.entries = sky.lanes.flatMap((lane, li) => (lane.fromEdge ? [li] : [])); // lanes from over the edge
  sky.high = highGround(frame, sky.cols, sky.rows);
  wallLanes(sky, sky.high);
  index(sky);
  const r = rng(hs(seed + ':sky'));
  const density = DENSITY_BY_CIV(civ);
  sky.lanes.forEach((lane, li) => {
    for (let k = 1; k < lane.length - 1; k++) {
      if (r() >= density) continue;
      const v = { ...makeCar(r, `${seed}:sky:${li}:${k}`), lane: li, p: k, h: lane.h };
      if (!canGoOn(sky, li, k) || !fits(sky, li, k, v.len, null)) continue;
      sky.vehicles.push(v);
      sky.onLane[li].add(v);
    }
  });
  for (let y = H / 2; y < sky.rows; y += H)
    for (let x = W / 2; x < sky.cols; x += W) {
      if (sky.isTown(x, y) || r() >= ROAMERS_BY_CIV(civ)) continue;
      const v = { ...makeCar(r, `${seed}:sky:open:${x},${y}`), roams: true, off: true };
      v.v = v.top;
      sky.vehicles.push(v);
      if (!launch(sky, v)) continue; // no clear way yet: it comes in later
      v.s = r() * v.free.length; // already on its way
      v.off = false;
      v.off = !isClearFlight(sky, v);
    }
  return sky;
}

// The crossing lanes (same tier, other axis) that v's lane passes between p and p + moved: [{ at, to }].
function crossingsAhead(sky, lane, p, moved) {
  const out = [];
  sky.lanes.forEach((other, to) => {
    if (other.axis === lane.axis || other.tier !== lane.tier || !isOver(other, lane.across)) return;
    const at = travel(lane, other.across);
    if (at > p && at <= p + moved) out.push({ at, to });
  });
  return out.sort((a, b) => a.at - b.at);
}

function step(sky, v, dt) {
  if (v.free) {
    v.v = Math.min(v.top, v.v + ACCEL * dt);
    v.s = Math.min(v.free.length, v.s + v.v * dt);
    if (v.s < v.free.length) return;
    if (v.free.to === null) v.off = true;
    else touchIn(sky, v);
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
  if (!lane.toEdge) {
    if (wall === Infinity && lane.length - v.p < ASK_FROM && takeOff(sky, v, dt)) return;
    limit = Math.min(limit, lane.length - v.p); // waits at the city's edge
  }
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
  if (lane.toEdge && v.p - v.len / 2 >= lane.length) {
    v.off = true;
    relane(sky, v, null);
  }
}

function comeBack(sky, v, dt) {
  if (v.r() >= BACK_IN * dt) return;
  v.v = v.top;
  if (v.roams || !sky.entries.length) {
    v.off = !launch(sky, v);
    return;
  }
  const li = sky.entries[Math.floor(v.r() * sky.entries.length)];
  const p = -v.len / 2;
  if (!canGoOn(sky, li, 0) || !fits(sky, li, p, v.len + GAP, v)) return;
  Object.assign(v, { lane: li, p, h: sky.lanes[li].h, off: false, free: null });
  sky.onLane[li].add(v);
}

export function stepSky(sky, dt) {
  if (!sky.vehicles.length) return;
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
  if (v.free) return onFlight(v.free, v.s);
  const lane = sky.lanes[v.lane];
  const [x, y] = placeOn(lane, v.p);
  return { x, y, h: v.h, yaw: headingOf(lane) };
}

export function skyStreetSpot(sky, v) {
  const spot = skySpot(sky, v);
  const [ox, oy] = sky.origin ?? [0, 0];
  return { ...spot, x: spot.x - ox, y: spot.y - oy };
}
