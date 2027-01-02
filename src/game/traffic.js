// Road traffic on a civilized street, after real roads: vehicles keep to the right-hand lane of each two-lane road,
// keep a safe gap to the one ahead, brake smoothly, stop for red (and for amber when they can), never block a
// junction, turn left or right at junctions (left turns yield to oncoming traffic) and stop for people on the road.
// Nobody drives into a road that is cut off (by water, a mountain, an interchange): they turn left or right at the
// last junction before it (goesOn), so nobody ever makes a U-turn. Each junction runs a fixed signal cycle; its offset comes from the
// junction's planet-wide place, so neighbouring streets agree on every light.
// Units: map tiles (1 tile = 3 m) and seconds. Traffic is animation state: built from the street, never saved.
// Winding roads have lanes of their own that follow the curve (curvedLanes.js): one runs on from the straight lane at a junction, and into the next one.
// A lane's position `p` is the distance travelled along it from the edge it enters at; a vehicle's `p` is its centre.
// Traffic can run over an area wider than one street (regionOf: the street and its 8 neighbours), so vehicles drive
// on into the next street in view; `origin` is where the current street's top-left tile sits in that area, and the
// functions that talk to the rest of the game (handOver, takeFromGround, people, streetSpot) work in street tiles.
import {
  hs,
  rng,
  W,
  H,
  NAMES,
  streetFrame,
  roadAt,
  roadFloor,
  roadPos,
  roadStartAt,
  roadWidthAt,
  cityBase,
  ROAD_EVERY_X,
  ROAD_EVERY_Y,
  MAX_WIDTH,
  SIDE_WIDTH,
  mayBeWide,
} from './world.js';
import { roadKind, junctionOffset, SIGNAL_CYCLE, CORNER_R } from './roads.js';
import { BIG_CROSS, BIG_R, ZEBRA } from './cornerShape.js';
import { CAR_PARK, carParks } from './parking.js';
import {
  curvePoint,
  curvedLanes,
  goingOn,
  isCurved,
  joinLanes,
  nearestOn,
  personOnCurve,
  stationLanes,
} from './curvedLanes.js';
import { DWELL as KERB_DWELL } from './portStations.js';
import { busStopsIn } from './busStops.js';
import { ringAlong, ringPath, ringPose, ringStretch, zoneOf } from './roundabouts.js';

export { junctionOffset };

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
// What each vehicle is made of, as boxes: [forward, up, length, height, width, look] in tiles, `forward` the box
// centre ahead of the vehicle's centre, `up` its bottom above the road. `body` takes the vehicle's own colour.
export const PART_COLOURS = {
  glass: '#2a3644',
  tyre: '#1a1a1c',
  sign: '#ffe08a',
  cargo: '#e8e4dc',
  rider: '#3b4a6b',
};
const tyres = (len, width) => [0, 0, len * 0.8, 0.12, width * 1.04, 'tyre', 'wheels'];
const carParts = (len, width) => [
  tyres(len, width),
  [0, 0.07, len, 0.22, width, 'body', 'car'],
  [-0.1, 0.29, len * 0.55, 0.2, width * 0.92, 'glass', 'cabin'],
];
export const VEHICLE_PARTS = {
  car: carParts(1.5, 0.6),
  taxi: [...carParts(1.5, 0.6), [-0.1, 0.49, 0.25, 0.06, 0.15, 'sign']],
  van: [tyres(1.8, 0.67), [0, 0.07, 1.8, 0.66, 0.67, 'body', 'van'], [0.87, 0.35, 0.08, 0.22, 0.62, 'glass']],
  bus: [tyres(4, 0.83), [0, 0.07, 4, 1, 0.83, 'body', 'bus'], [0, 0.55, 4.02, 0.28, 0.85, 'glass']],
  truck: [
    tyres(3.3, 0.83),
    [1.25, 0.07, 0.8, 0.8, 0.83, 'body', 'cab'],
    [-0.4, 0.15, 2.45, 1.02, 0.83, 'cargo'],
    [1.63, 0.5, 0.06, 0.22, 0.78, 'glass'],
  ],
  motorbike: [
    [0, 0, 0.7, 0.12, 0.08, 'tyre', 'bike'],
    [0, 0.1, 0.6, 0.15, 0.12, 'body'],
    [-0.05, 0.22, 0.2, 0.4, 0.2, 'rider', 'rider'],
  ],
  bicycle: [
    [0, 0, 0.6, 0.2, 0.04, 'tyre', 'bike'],
    [0, 0.12, 0.45, 0.06, 0.05, 'body'],
    [0, 0.18, 0.18, 0.42, 0.18, 'rider', 'rider'],
  ],
};

const TOTAL_WEIGHT = TYPES.reduce((sum, type) => sum + VEHICLES[type].weight, 0);

const ACCEL = 1.5; // tiles/s²
const BRAKE = 3; // comfortable braking, tiles/s²
const GAP = 0.5; // 1.5 m between bumpers when stopped
// Where the front stops before a junction: 1 m short of the zebra crossing (Rex, 2026-12-29), which lies further back where the corners are big.
const stopLine = (j) => (j.before ?? ZEBRA) + 1 / 3;
const SPARE = 1.5; // tiles more than a driver needs past a junction before they set off for it
const DENSITY = 1 / 10; // about one vehicle per 10 lane tiles (30 m): any more and loops of short roads lock up
const DECIDE = 4; // tiles before a junction where a driver picks straight, left or right
const YIELD = 6; // a left turn waits for oncoming traffic closer than this
const ENTER_RATE = 0.5; // chances a second that a vehicle off the street tries to come back in
const MAX_DT = 0.1; // longer frames are run in steps, so nothing jumps through anything

// One signal cycle (seconds): north-south green, amber, all red; then the same for east-west.
export const CYCLE = SIGNAL_CYCLE;
const NO_LIGHTS = { ns: 'green', ew: 'green' };
export function signalAt(offset, t) {
  if (offset === null) return NO_LIGHTS; // a road's bend (roads.js junctionOffset)
  const s = (((t + offset) % CYCLE) + CYCLE) % CYCLE;
  const phase = (from) => (s < from ? 'red' : s < from + 10 ? 'green' : s < from + 13 ? 'amber' : 'red');
  return { ns: phase(0), ew: phase(15) };
}

// People may cross a road at a junction while that road's traffic has red.
export const canWalk = (offset, roadAxis, t) => signalAt(offset, t)[roadAxis] === 'red';

// A lane coordinate (row for 'ns', column for 'ew') ↔ distance travelled along the lane.
const travel = (lane, coord) => (lane.dir > 0 ? coord : lane.length - coord);
const coordOf = travel; // the same mapping both ways

const REACH = (MAX_WIDTH - SIDE_WIDTH) / 2; // tiles a wide road starts before a side street in its place would
// Right-hand traffic: on a north-south road the west half's lanes run south and the east half's north; on an
// east-west road the north half runs west and the south half east. Main roads have two lanes each way.
function buildLanes(g, frame, cols = W) {
  const rows = g.length / cols;
  const city = cityBase(frame); // city roads are wider (world.js roadWidthAt): their outer lanes run only in town
  // (a mountain road, drawn along its own curve over the ground, is no lane of the grid: cars turn round at the mountain's foot)
  const isRoad = (x, y) => g[y * cols + x].n === NAMES.road && !g[y * cols + x].ribbon;
  const lanes = [];
  const add = (axis, tile, dir, length, at, road) => {
    const lane = { axis, tile, dir, road, length, open: [], junctions: [] };
    for (let k = 0; k < length; k++) {
      const coord = dir > 0 ? k : length - 1 - k;
      const [x, y] = at(coord);
      // its own road's tiles only: a city road's outer lane runs on past town over other roads' tiles
      const own =
        !city ||
        roadAt(
          ...(axis === 'ns'
            ? [frame.gx0 + x, ROAD_EVERY_X, frame.gy0 + y]
            : [frame.gy0 + y, ROAD_EVERY_Y, frame.gx0 + x]),
          city,
        );
      lane.open.push(isRoad(x, y) && Boolean(own) && !own.isMedian);
      const across = crossingAt(axis, road, x, y);
      if (across === null) continue;
      const last = lane.junctions.at(-1);
      if (last && last.end === k) {
        last.end = k + 1;
        if (!city) growBox(last.box, axis, x, y);
      } else
        lane.junctions.push({
          start: k,
          end: k + 1,
          offset: junctionOffset(frame.base, ...middleOf(axis, road, across, x, y), city),
          box: city ? wholeBox(axis, road, across) : boxAt(axis, x, y),
        });
    }
    // how far off the box its crossings end, on the way in and out
    const farEnd = (k) => {
      if (k < 0 || k >= length) return ZEBRA;
      const [x, y] = at(dir > 0 ? k : length - 1 - k);
      const { big } = g[y * cols + x];
      return big === undefined ? ZEBRA : BIG_CROSS - big + ZEBRA; // the tile next to the box may lie further in than its count begins
    };
    for (const j of lane.junctions) Object.assign(j, { before: farEnd(j.start - 1), after: farEnd(j.end) });
    lanes.push(lane);
  };
  // Where the arms of a junction differ in width each half of it is as wide as its arm (world.js roadWidthAt), but for drivers it
  // is one box, its widest: the crossing road (its number) at tile (x, y) of a lane of road `own`, or null outside junctions.
  const middles = (axis, index) => [0, 1].map((k) => roadPos(index, axis) + k); // the tiles either side of a road's middle
  const crossingAt = (axis, own, x, y) => {
    const [gx, gy] = [frame.gx0 + x, frame.gy0 + y];
    if (!city) {
      if (roadKind(gx, gy, city)?.dir !== 'junction') return null;
      return axis === 'ns' ? roadAt(gy, ROAD_EVERY_Y).index : roadAt(gx, ROAD_EVERY_X).index;
    }
    const [mine, other, v] =
      axis === 'ns' ? [ROAD_EVERY_X, ROAD_EVERY_Y, gy] : [ROAD_EVERY_Y, ROAD_EVERY_X, gx];
    if (!roadWidthAt(own, mine, v, city)) return null; // a gap in this one
    const found = middles(mine, own)
      .map((u) => roadAt(v, other, u, city))
      .find(Boolean);
    return found ? found.index : null;
  };
  const middleOf = (axis, own, across, x, y) => {
    if (!city) return [frame.gx0 + x, frame.gy0 + y];
    const [i, j] = axis === 'ns' ? [own, across] : [across, own];
    return [roadPos(i, ROAD_EVERY_X), roadPos(j, ROAD_EVERY_Y)];
  };
  const boxes = new Map();
  const wholeBox = (axis, own, across) => {
    const [i, j] = axis === 'ns' ? [own, across] : [across, own];
    const id = i + ',' + j;
    if (!boxes.has(id)) {
      const extent = (index, every, other, crossing, first) => {
        const ends = middles(other, crossing).map((u) => {
          const low = roadStartAt(index, every, u, city) - first;
          return [low, low + roadWidthAt(index, every, u, city)];
        });
        return [Math.min(...ends.map((e) => e[0])), Math.max(...ends.map((e) => e[1]))];
      };
      const [x0, x1] = extent(i, ROAD_EVERY_X, ROAD_EVERY_Y, j, frame.gx0);
      const [y0, y1] = extent(j, ROAD_EVERY_Y, ROAD_EVERY_X, i, frame.gy0);
      boxes.set(id, { x0, x1, y0, y1 });
    }
    return boxes.get(id);
  };
  // A junction's box in map tiles { x0, x1, y0, y1 }: the tiles along the lane, across the whole road it is on.
  const boxAt = (axis, x, y) => {
    if (axis === 'ns') {
      const road = roadAt(frame.gx0 + x, ROAD_EVERY_X, frame.gy0 + y, city);
      const x0 = road.start - frame.gx0;
      return { x0, x1: x0 + road.width, y0: y, y1: y + 1 };
    }
    const road = roadAt(frame.gy0 + y, ROAD_EVERY_Y, frame.gx0 + x, city);
    const y0 = road.start - frame.gy0;
    return { x0: x, x1: x + 1, y0, y1: y0 + road.width };
  };
  const growBox = (box, axis, x, y) => {
    if (axis === 'ns') [box.y0, box.y1] = [Math.min(box.y0, y), Math.max(box.y1, y + 1)];
    else [box.x0, box.x1] = [Math.min(box.x0, x), Math.max(box.x1, x + 1)];
  };
  // the west/north half of a road (its first width / 2 lanes) runs south/west, the other half north/east
  const firstHalf = (road) => road.lane < road.width / 2;
  // a column (row) is a lane where any road runs along it; a city road's outer lanes only in town, so look along it
  const roadAlong = (v, axis, length, first) => {
    if (!city) return roadAt(v, axis);
    const near = roadFloor(v + REACH, axis);
    const isNear = (index) => Math.abs(v - roadPos(index, axis) - 0.5) <= (mayBeWide(city, axis, index) ? REACH + 1 : SIDE_WIDTH); // prettier-ignore
    if (!isNear(near) && !isNear(near - 1)) return null; // no road is ever that wide
    for (let k = 0; k < length; k++) {
      const road = roadAt(v, axis, first + k, city);
      if (road) return road;
    }
    return null;
  };
  for (let x = 0; x < cols; x++) {
    const road = roadAlong(frame.gx0 + x, ROAD_EVERY_X, rows, frame.gy0);
    if (road) add('ns', x, firstHalf(road) ? 1 : -1, rows, (y) => [x, y], road.index);
  }
  for (let y = 0; y < rows; y++) {
    const road = roadAlong(frame.gy0 + y, ROAD_EVERY_Y, cols, frame.gx0);
    if (road) add('ew', y, firstHalf(road) ? -1 : 1, cols, (x) => [x, y], road.index);
  }
  const curved = curvedLanes(frame, cols, rows, (x, y) => g[y * cols + x].winding).concat(
    stationLanes(frame, cols, rows),
  );
  // a roundabout's box (roundabouts.js): its tiles know the ring, its middle planet-wide; drivers go round it
  for (const lane of lanes)
    for (const j of lane.junctions) {
      const [x, y] = [Math.floor((j.box.x0 + j.box.x1) / 2), Math.floor((j.box.y0 + j.box.y1) / 2)];
      const round = x >= 0 && y >= 0 && x < cols && y < rows ? g[y * cols + x].round : null;
      if (round) j.round = { ...round, cx: round.gx - frame.gx0, cy: round.gy - frame.gy0 };
    }
  addBusStopsTo(lanes, frame, cols, rows);
  joinLanes(curved, (x, y, dx, dy) => {
    const [axis, tile, along] = dx ? ['ew', Math.floor(y), x] : ['ns', Math.floor(x), y];
    const lane = lanes.find((l) => l.axis === axis && l.tile === tile && l.dir === dx + dy);
    return lane && { lane, p: Math.round(travel(lane, along)) };
  });
  return lanes.concat(curved);
}

const isTrail = (g) => g.some((cell) => cell.n === NAMES.road && cell.label === 'trail');
const isWaterStreet = (g) => g.filter((cell) => cell.n === NAMES.water).length > g.length * 0.45;

const OFF_MAP = { n: 'void', c: '#000000' }; // where a neighbouring street is missing (past a pole, erased)

// The street and its neighbours as one map for the traffic: { g, cols, frame, origin, street, rings }. `neighbours`
// are [{ dx, dy, view }] (realms.js neighbourStreets) out to `rings` streets each way; a missing one is no road, so
// traffic turns off before it. The game uses two rings, so vehicles only come and go at the outer edge, in the haze.
export function regionOf(view, neighbours, rings = 1) {
  const cols = W * (2 * rings + 1),
    rows = H * (2 * rings + 1);
  const g = new Array(cols * rows).fill(OFF_MAP);
  const place = (dx, dy, street) =>
    street.forEach((cell, i) => {
      const x = (i % W) + (dx + rings) * W,
        y = Math.floor(i / W) + (dy + rings) * H;
      g[y * cols + x] = cell;
    });
  place(0, 0, view.g);
  for (const n of neighbours)
    if (Math.max(Math.abs(n.dx), Math.abs(n.dy)) <= rings) place(n.dx, n.dy, n.view.g);
  const frame = streetFrame(view.seed);
  return {
    g,
    cols,
    frame: { ...frame, gx0: frame.gx0 - rings * W, gy0: frame.gy0 - rings * H },
    origin: [rings * W, rings * H],
    street: view.g,
    rings,
  };
}

// The traffic of a street (or of `area`, a regionOf map round it): its lanes and the vehicles on them. None on
// natural streets (civ null), trails or a street that is mostly water.
export function makeTraffic(g, seed, civ, area = null) {
  const street = area?.street ?? g;
  if (civ === null || civ === undefined || isTrail(street) || isWaterStreet(street))
    return { lanes: [], vehicles: [], origin: [0, 0] };
  const frame = area?.frame ?? streetFrame(seed);
  const lanes = buildLanes(area?.g ?? g, frame, area?.cols ?? W);
  const traffic = {
    lanes,
    map: { g: area?.g ?? g, cols: area?.cols ?? W },
    vehicles: [],
    origin: area?.origin ?? [0, 0],
    gx0: frame.gx0,
    gy0: frame.gy0,
  };
  traffic.rings = area?.rings ?? 0;
  for (const lane of lanes) lane.sameWay = lanes.filter((o) => isSameRoad(o, lane) && o.dir === lane.dir);
  traffic.turns = lanes.map((lane) => turnsFrom(traffic, lane));
  traffic.parks = parksOn(traffic, carParks(area?.g ?? g, area?.cols ?? W, frame));
  const r = rng(hs(seed + ':traffic'));
  lanes.forEach((lane, li) => {
    for (let k = 0; k < lane.length; k++) {
      if (!lane.open[k] || inJunction(lane, k + 0.5) || r() >= DENSITY) continue;
      const vehicle = newVehicle(pickType(r()), r, hs(`${seed}:vehicle:${li}:${k}`));
      if (!goesOn(traffic, li, k + 0.5, vehicle.type)) continue; // a road to nowhere
      vehicle.lane = li;
      vehicle.p = k + 0.5;
      const intoBox = lane.junctions.some(
        (j) =>
          vehicle.p + vehicle.len / 2 > j.start - stopLine(j) &&
          vehicle.p - vehicle.len / 2 < j.end + (j.after ?? ZEBRA),
      );
      if (
        !intoBox &&
        !(isCurved(lane) && Math.min(k, lane.length - k) < CLEAR_OF_END) &&
        fits(traffic, li, vehicle.p, vehicle.len, null) &&
        runAhead(lane, k + 0.5) >= vehicle.len / 2
      )
        traffic.vehicles.push(vehicle);
    }
  });
  startTrips(traffic, r, seed);
  return traffic;
}

const CLEAR_OF_END = 4; // tiles of a curved lane's ends where nobody starts: on the lane before or after someone may stand

// The vehicles that make trips from car park to car park; buses, trucks and bicycles drive through.
const PARKS = new Set(['car', 'taxi', 'van', 'motorbike']);
const PARKED_SHARE = 0.45; // of the bays taken when the traffic starts
const DWELL = [20, 90]; // seconds a car stays parked
const AT_GATE = 0.12; // how close to its gate a car must be to turn in

// Every turn a lane offers: [{ j, at, to, entry, turn }] at each of its junctions.
function turnsFrom(traffic, lane) {
  const out = [];
  for (const j of lane.junctions)
    for (const turn of ['left', 'right']) {
      const target = turnTarget(traffic, lane, j, turn);
      if (target) out.push({ j, ...target });
    }
  return out;
}

// Car parks with each gate tied to the lane beside it: [{ bays, gates: [{ x, y, li, p }] }]; gates on no lane go.
function parksOn(traffic, parks) {
  return parks
    .map((park) => {
      const gates = [];
      for (const gate of park.gates) {
        const { x, y } = gate.road;
        // a road east or west of the gate runs north-south, one north or south of it east-west
        const axis = x !== gate.x ? 'ns' : 'ew';
        const across = axis === 'ns' ? x : y,
          along = (axis === 'ns' ? y : x) + 0.5;
        const lane = traffic.lanes.findIndex((l) => l.axis === axis && l.tile === across); // the kerb-side lane
        if (lane < 0) continue;
        gates.push({ x: gate.x, y: gate.y, li: lane, p: travel(traffic.lanes[lane], along) });
      }
      return { ...park, gates };
    })
    .filter((park) => park.gates.length);
}

// Whether there is road all the way along a lane from p to q, and no highway ramp that would take a driver up first.
function isOpenRun(lane, p, q) {
  if (lane.upAt !== undefined && lane.upAt > p && lane.upAt < q) return false;
  for (let tile = Math.max(0, Math.floor(p)); tile <= q; tile++) if (!lane.open[tile]) return false;
  return true;
}

// The first move on the way from lane `from` (at p) to `to` (before p `goal`): { j, turn, to, at, entry } for a turn
// at junction j, 'here' when the goal is straight ahead on this lane, or null when it cannot be reached.
export function route(traffic, from, p, to, goal) {
  const queue = [{ li: from, p, first: null }];
  const seen = new Set();
  while (queue.length) {
    const { li, p: at, first } = queue.shift();
    if (li === to && at <= goal && isOpenRun(traffic.lanes[li], at, goal)) return first ?? 'here';
    const key = li + ':' + Math.round(at);
    if (seen.has(key) || seen.size > 4000) continue;
    seen.add(key);
    for (const t of traffic.turns[li])
      // never a second turn in the box just turned in: that would be a U-turn
      if (t.j.start >= at && isOpenRun(traffic.lanes[li], at, t.at))
        queue.push({ li: t.to, p: t.entry, first: first ?? t });
    const on = goingOn(traffic.lanes[li], at);
    if (on) queue.push({ li: traffic.lanes.indexOf(on.lane), p: on.p, first });
  }
  return null;
}

// A new destination for v: a car park other than `not` that v can reach from lane li at p. Returns { park, gate }.
function pickTrip(traffic, v, li, p, not = null) {
  const choices = traffic.parks.filter((park) => park !== not);
  for (let tries = 0; tries < 4 && choices.length; tries++) {
    const park = choices[Math.floor(v.r() * choices.length)];
    const gate = pickGate(traffic, v, park);
    if (gate && route(traffic, li, p, gate.li, gate.p)) return { park, gate };
  }
  return null;
}

// A gate of `park` on a lane that leads on from there, or null: at any other a car could only turn round.
function pickGate(traffic, v, park) {
  const gates = park.gates.filter((gate) => goesOn(traffic, gate.li, gate.p, v.type));
  return gates[Math.floor(v.r() * gates.length)] ?? null;
}

const bayTaken = (traffic, bay) => traffic.vehicles.some((o) => o.parked?.bay === bay);

// Parks v in a free bay of its destination, or sends it on to another car park when that one is full.
function arrive(traffic, v, t) {
  const park = v.trip.park;
  const bay = park.bays.find((b) => !bayTaken(traffic, b));
  if (!bay) {
    v.trip = pickTrip(traffic, v, v.lane, v.p, park);
    return;
  }
  const [lo, hi] = DWELL;
  Object.assign(v, {
    parked: { bay, park, until: t + lo + v.r() * (hi - lo) },
    trip: null,
    plan: null,
    v: 0,
  });
}

// A parked car whose time is up pulls out at a gate of its car park, with room on the lane, and sets off to the next.
function leave(traffic, v, t) {
  if (v.parked.until === null) v.parked.until = t + DWELL[0] + v.r() * (DWELL[1] - DWELL[0]); // just parked far off
  if (t < v.parked.until) return;
  const { park } = v.parked;
  const gate = pickGate(traffic, v, park);
  if (!gate) {
    v.parked.until = Infinity; // its road is cut off both ways: it stays parked
    return;
  }
  if (!fits(traffic, gate.li, gate.p, v.len + 1, v)) return;
  const trip = pickTrip(traffic, v, gate.li, gate.p, park);
  if (!trip) {
    v.parked.until = t + DWELL[0]; // nowhere to go yet: stay a while longer
    return;
  }
  Object.assign(v, { parked: null, lane: gate.li, p: gate.p, v: 0, plan: null, trip, turned: null });
}

// Fills some bays at the start, and gives the driving cars that park a destination.
function startTrips(traffic, r, seed) {
  if (!traffic.parks.length) return;
  traffic.parks.forEach((park, pi) =>
    park.bays.forEach((bay, bi) => {
      if (r() >= PARKED_SHARE) return;
      const type = pickType(r());
      if (!PARKS.has(type)) return;
      const v = newVehicle(type, r, hs(`${seed}:parked:${pi}:${bi}`));
      v.parked = { bay, park, until: v.r() * DWELL[1] };
      traffic.vehicles.push(v);
    }),
  );
  for (const v of traffic.vehicles)
    if (!v.parked && PARKS.has(v.type)) v.trip = pickTrip(traffic, v, v.lane, v.p);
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
    off: false, // driven off the street; it comes back in at an edge when there is room
    plan: null, // { j, turn, to, at, entry } once the next junction is decided
    trip: null, // { park, gate } where it is driving to, for cars that park
    parked: null, // { bay, park, until } while it stands in a car park
    turned: null, // { lane, entry, dir }: the lane it last turned onto, where, and the way it was heading before
    r: rng(id), // this driver's own choices, so a street's traffic replays the same way
  };
}

// Driving on a lane: not off the map and not parked in a car park.
const onRoad = (o) => !o.off && !o.parked;
// The vehicles that may be on lane li: during a step just those (stepTraffic keeps the lists), else all of them. In a city everyone
// asks at every step, and there are hundreds.
const onLane = (traffic, li) => traffic.byLane?.[li] ?? traffic.vehicles;

const inJunction = (lane, p) => lane.junctions.some((j) => p >= j.start && p < j.end);

// Open road ahead of travel point p before the road ends (water or erased land); Infinity if it runs off the street or on into another lane.
const NOSE = 2.5; // tiles a front may be ahead of a vehicle that is still on this lane
const isOnward = (lane, p, until) => Boolean(lane.on?.some(({ at }) => at > p - NOSE && at <= until));
function runAhead(lane, p) {
  for (let tile = Math.max(0, Math.floor(p) + 1); tile < lane.length; tile++)
    if (!lane.open[tile]) return isOnward(lane, p, tile) ? Infinity : tile - p;
  return Infinity;
}

// Whether a driver at p on lane li can drive on without ever turning round: the road runs on off the map or up a
// highway ramp, or a junction comes before its end where they can go straight on, left or right and the same holds
// there. Worked out once per lane and junction, for bicycles apart (they never go up a ramp).
function goesOn(traffic, li, p, type) {
  const onBike = type === 'bicycle';
  traffic.ways ??= {};
  const dead = (traffic.ways[onBike ? 'bike' : 'motor'] ??= deadJunctions(traffic, onBike));
  return leadsOn(traffic.lanes[li], p, onBike, dead);
}

function leadsOn(lane, p, onBike, dead) {
  const here = lane.junctions.find((j) => p >= j.start && p < j.end);
  const next = here ?? lane.junctions.find((j) => j.start >= p);
  const on = here ? null : goingOn(lane, p);
  if (on && !(next?.start < on.at)) return leadsOn(on.lane, on.p, onBike, dead);
  const stop = lane.upAt; // everyone stops at a ramp's foot, and drives up it
  const atRamp = stop !== undefined && stop >= p && stop < (next?.end ?? lane.length);
  const until = atRamp ? stop : here ? 0 : (next?.start ?? lane.length - 1);
  for (let tile = Math.max(0, Math.floor(p)); tile <= until; tile++) if (!lane.open[tile]) return false;
  return atRamp ? !onBike : !next || !dead.has(next);
}

// The junctions, each as the lane into it has them, from which every way on is cut off sooner or later.
function deadJunctions(traffic, onBike) {
  const dead = new Set();
  const ways = traffic.lanes.flatMap((lane) =>
    lane.junctions.map((j) => ({
      j,
      lane,
      turns: ['left', 'right'].flatMap((turn) => turnsInto(traffic, lane, j, turn, false)),
    })),
  );
  for (let changed = true; changed;) {
    changed = false;
    for (const { j, lane, turns } of ways) {
      if (dead.has(j) || straightOn(lane, j, onBike, dead)) continue;
      if (turns.some((t) => leadsPast(traffic.lanes[t.to], t.entry, onBike, dead))) continue;
      dead.add(j);
      changed = true;
    }
  }
  return dead;
}

// Whether lane goes on past junction j; the same for a lane turned onto at `entry`, past the junction it is in.
function straightOn(lane, j, onBike, dead) {
  if (lane.upAt !== undefined && lane.upAt >= j.start && lane.upAt < j.end) return !onBike;
  if (j.end >= lane.length) return Boolean(lane.open[lane.length - 1]);
  return Boolean(lane.open[j.end]) && leadsOn(lane, j.end, onBike, dead);
}
function leadsPast(lane, entry, onBike, dead) {
  const j = lane.junctions.find((box) => entry >= box.start && entry < box.end);
  return j ? straightOn(lane, j, onBike, dead) : leadsOn(lane, entry, onBike, dead);
}

// Whether v can go straight on over junction j of its lane, and the turn there onto a lane that leads on, or null.
const straightFor = (traffic, v, j) => {
  goesOn(traffic, v.lane, v.p, v.type); // works out `ways`
  const onBike = v.type === 'bicycle';
  return straightOn(traffic.lanes[v.lane], j, onBike, traffic.ways[onBike ? 'bike' : 'motor']);
};
// Whether a highway's ramp comes down into the lane of a turn soon after it: whoever turns there leaves it that lane, or nobody up on
// the ramp finds a gap.
const JOINED_WITHIN = 45; // tiles
const isJoinedSoon = (traffic, { to, entry }) =>
  [...(traffic.joins?.values() ?? [])].some(
    ({ li, p }) => li === to && p > entry && p < entry + JOINED_WITHIN,
  );
function turnFor(traffic, v, j, turn, strict = true, further = 0) {
  goesOn(traffic, v.lane, v.p, v.type); // works out `ways`
  const onBike = v.type === 'bicycle';
  const dead = traffic.ways[onBike ? 'bike' : 'motor'];
  const good = turnsInto(traffic, traffic.lanes[v.lane], j, turn, strict, further).filter((t) =>
    leadsPast(traffic.lanes[t.to], t.entry, onBike, dead),
  );
  return (further ? good[0] : (good.find((t) => !isJoinedSoon(traffic, t)) ?? good[0])) ?? null;
}
// Every lane that such a turn may lead into, the one meant for it first.
function turnsInto(traffic, lane, j, turn, strict, further = 0) {
  const out = [];
  for (let k = further; ; k++) {
    const target = turnTarget(traffic, lane, j, turn, strict, k);
    if (!target) return out;
    out.push(target);
  }
}

// Whether a vehicle of length len fits at p on lane li without touching anyone (except `self`).
const fits = (traffic, li, p, len, self) =>
  traffic.vehicles.every(
    (o) => o === self || !onRoad(o) || o.lane !== li || Math.abs(p - o.p) >= (len + o.len) / 2 + GAP,
  );

// The next junction ahead of `front` that it has not entered yet, and the distance to its start.
function nextJunction(lane, front) {
  const j = lane.junctions.find((j) => j.start >= front);
  return j && !isOnward(lane, front, j.start) ? { j, d: j.start - front } : null;
}

// The lane that crosses junction j of `lane` going the way a left or right turn leaves, and where the turn happens. `further`: that many
// lanes further over than the one meant for it.
function turnTarget(traffic, lane, j, turn, strict = true, further = 0) {
  const rank = turnRank(traffic, lane, j, turn);
  if (strict && rank) return null;
  const right = turn === 'right';
  // Turning right from north-south: southbound goes west, northbound goes east; from east-west: eastbound goes south.
  const dir = lane.axis === 'ns' ? (right ? -lane.dir : lane.dir) : right ? lane.dir : -lane.dir;
  const axis = lane.axis === 'ns' ? 'ew' : 'ns';
  const isWay = (other) => {
    if (other.axis !== axis || other.dir !== dir) return false;
    const at = travel(lane, other.tile + 0.5);
    if (at < j.start || at >= j.end) return false;
    const entry = travel(other, lane.tile + 0.5);
    const oj = other.junctions.find((box) => entry >= box.start && entry < box.end);
    const past = oj ? oj.end : Math.floor(entry) + 1;
    if (other.upAt !== undefined && other.upAt >= entry && (!oj || other.upAt < oj.end)) return true; // up the ramp
    return past >= other.length ? Boolean(other.open[other.length - 1]) : Boolean(other.open[past]);
  };
  // right from kerb lane into kerb lane, left from the middle into the middle; those beside them, where they have to turn too, into
  // the lanes beside those, so nobody's way crosses another's
  const ways = traffic.lanes.filter(isWay).sort((a, b) => a.tile - b.tile);
  if (!ways.length) return null;
  if (isKerbLow(ways[0]) !== right) ways.reverse();
  if (further && rank + further >= ways.length) return null;
  const over = Math.min(rank + further, ways.length - 1);
  const target = ways[over];
  const to = traffic.lanes.indexOf(target);
  const at = travel(lane, target.tile + 0.5),
    entry = travel(target, lane.tile + 0.5);
  const bend = j.offset === null && { radius: bendRadius(traffic, target, j, lane) };
  return {
    turn,
    to,
    at,
    entry,
    over,
    ...shapeOf(traffic, lane, j, target, { turn, at, entry, over }),
    ...bend,
  };
}
// The kerb's radius at the block corner a driver on `lane` has on their right at junction j (corners.js).
function kerbOnRight(traffic, lane, j) {
  if (!traffic.map) return CORNER_R;
  const { g, cols } = traffic.map;
  const [fx, fy] = headingOf(lane);
  const [rx, ry] = [-fy, fx];
  // the corner's tile: just short of the box, just right of the road's last lane in it
  let edge = lane.tile;
  for (const l of traffic.lanes)
    if (isSameRoad(l, lane) && l.dir === lane.dir && l.open[j.start] && (l.tile - edge) * (rx + ry) > 0)
      edge = l.tile;
  const along = Math.floor(coordOf(lane, j.start - 0.5));
  const [x, y] = lane.axis === 'ns' ? [edge + rx, along] : [along, edge + ry];
  const corner = x >= 0 && y >= 0 && x < cols ? g[y * cols + x]?.corner : null;
  return corner?.isMiddle ? corner.r : CORNER_R;
}
// The turn's own shape: `kerb` the radius of the kerb it goes round (to the right), `sweep` that of the vehicle's way: to the left as wide as
// the junction gives room for without crossing the other lanes' stop line. Lanes that turn side by side turn round one middle, each
// `over` a lane further out, so two vehicles turning together never cut into each other's way.
function shapeOf(traffic, lane, j, target, { turn, at, entry, over = 0 }) {
  const kerb = kerbOnRight(traffic, lane, j);
  if (turn === 'right') return { kerb, ...(kerb > CORNER_R && { sweep: kerb + 0.5 + over }) };
  const box = target.junctions.find((o) => entry >= o.start && entry < o.end);
  if (!box) return { kerb };
  return { kerb, sweep: Math.min(at - j.start, box.end - entry) + (j.before > ZEBRA ? 1.5 : 1) };
}

function innerOf(traffic, box) {
  if (!traffic.map) return CORNER_R;
  const { g, cols } = traffic.map;
  for (let y = box.y0; y < box.y1; y++)
    for (let x = box.x0; x < box.x1; x++) {
      const r = x >= 0 && y >= 0 && x < cols ? g[y * cols + x]?.bendR : undefined;
      if (r) return r;
    }
  return CORNER_R;
}
// Where a road only turns, every lane keeps its place round one middle, that of the inner kerb's curve: 12 m where the land had
// the room, which the bend's tiles know (corners.js `bendR`), else roads.js CORNER_R.
const bendRadius = (traffic, target, { box }, lane) => {
  const [low, high] = lane.axis === 'ns' ? [box.x0, box.x1] : [box.y0, box.y1];
  return innerOf(traffic, box) + (target.dir > 0 ? high - lane.tile - 0.5 : lane.tile + 0.5 - low);
};

// On a road with more than one lane each way, right turns are made from the kerb lane and left turns from the lane next to the
// middle, so a turning vehicle never cuts across the lane beside it. How many lanes that go the same way into junction j lie
// between `lane` and that one (0: it is that one).
function turnRank(traffic, lane, j, turn) {
  const before = Math.max(0, j.start - 1); // a wide road has lanes that end further on or back
  const isOnThatSide = (o) =>
    (turn === 'right') === isKerbLow(lane) ? o.tile < lane.tile : o.tile > lane.tile;
  return traffic.lanes.filter(
    (o) => isSameRoad(o, lane) && o.dir === lane.dir && o.open[before] && isOnThatSide(o),
  ).length;
}
const isKerbLow = (lane) => (lane.axis === 'ns') === lane.dir > 0; // southbound and westbound keep to the low tiles' side

// Nor is someone standing to turn right, into another lane than `to`.
const turnsAside = (o, to) => o.plan?.turn === 'right' && to !== null && o.plan.to !== to;

// Whether o stands at its line to let someone turn (lettingIn).
function isLettingBy(traffic, o) {
  const next = nextJunction(traffic.lanes[o.lane], o.p + o.len / 2);
  return Boolean(next) && !o.plan?.go && Boolean(traffic.letIn?.get(o.lane)?.has(next.j.start));
}

// Whether o has a light ahead that isn't green.
function atRed(traffic, o) {
  const lane = traffic.lanes[o.lane];
  const next = nextJunction(lane, o.p + o.len / 2);
  return Boolean(next) && signalAt(next.j.offset, traffic.t ?? 0)[lane.axis] !== 'green';
}

// A left turn crosses every oncoming lane of the road (two on a main road), so it waits for traffic on any of them.
const NEXT_LANES = 3; // tiles over that YIELD is meant for
function oncomingNear(traffic, lane, at, yieldTo = YIELD, to = null, within = Infinity) {
  const near = (other) => isSameRoad(other, lane) && other.dir === -lane.dir;
  // the further over their lane is, the longer it takes to get past it
  const yieldOn = (o) => yieldTo + Math.max(0, Math.abs(traffic.lanes[o.lane].tile - lane.tile) - NEXT_LANES);
  const coming = traffic.lanes
    .flatMap((other, li) =>
      near(other) ? onLane(traffic, li).filter((o) => o.lane === li && onRoad(o)) : [],
    )
    .map((o) => ({ o, d: travel(traffic.lanes[o.lane], coordOf(lane, at)) - o.p }))
    .filter(({ o, d }) => d > -(1 + o.len / 2));
  // someone standing to turn left themself is no danger, nor is anyone behind them: they can't get past
  // …and nobody comes from behind a red light: whoever stands in the box clears it then
  const waits = coming
    .filter(
      ({ o }) =>
        o.v < STOPPED &&
        (o.plan?.turn === 'left' ||
          turnsAside(o, to) ||
          atRed(traffic, o) ||
          isLettingBy(traffic, o) ||
          o.stopsFor || // (nor anyone held up by someone across their way: a booked way keeps them there once v goes)
          o.waitsFor),
    )
    .map(({ o }) => o);
  // (past YIELD, only one who gets there `within` seconds at the speed they drive now: someone creeping along in a queue far off does
  // not hold a turner at the line for good; whoever does come on stops short of the way it then books, as it checks then: bookBox)
  const isOn = (o, d) => d < YIELD || d - o.len / 2 < o.v * within + 1;
  return coming.some(
    ({ o, d }) => d < yieldOn(o) && isOn(o, d) && !waits.some((w) => w.lane === o.lane && w.p >= o.p),
  );
}

// Whether o, standing at the point of its planned turn, leaves v no place to land on the lane v means to turn onto.
function standsInWay(traffic, v, o) {
  const body = (u, li, p) => {
    const lane = traffic.lanes[li];
    const [len, , width] = VEHICLES[u.type].size;
    const [along, across] = [coordOf(lane, p), lane.tile + 0.5];
    return lane.axis === 'ns' ? [across, along, width / 2, len / 2] : [along, across, len / 2, width / 2];
  };
  const [ox, oy, ohx, ohy] = body(o, o.lane, o.plan.at);
  for (let p = v.plan.entry; p <= v.plan.entry + landReach(v); p += LAND_STEP) {
    const [x, y, hx, hy] = body(v, v.plan.to, p);
    if (Math.abs(x - ox) >= hx + ohx + CLEARANCE || Math.abs(y - oy) >= hy + ohy + CLEARANCE) return false;
  }
  return true;
}

// Whether someone coming the other way is in junction j's box to turn left, as v means to: two long left-turners face
// to face each stand where the other must go, for good. Of two about to drive in, the one with the lower id does.
function facingLeft(traffic, v, j) {
  if (v.plan?.turn !== 'left') return false;
  const lane = traffic.lanes[v.lane];
  return traffic.vehicles.some((o) => {
    if (!onRoad(o) || o.plan?.turn !== 'left') return false;
    const other = traffic.lanes[o.lane];
    if (!isSameRoad(other, lane) || other.dir === lane.dir) return false;
    if (!standsInWay(traffic, v, o) || !standsInWay(traffic, o, v)) return false;
    if (inBox(traffic, o, j.box)) return true;
    const d = o.plan.j.start - (o.p + o.len / 2);
    return (
      o.id < v.id && o.v > STOPPED && d >= 0 && d < DECIDE && travel(lane, coordOf(other, o.plan.at)) < j.end
    );
  });
}

// Whether someone from the lane beside v's is ahead of it in turning onto the lane of a ramp whose foot is in the
// junction's box. Nobody lands past the foot, so of two side by side neither would find room: they go one at a time.
function rampTurnTaken(traffic, v) {
  if (!v.plan || v.plan.turn === 'straight') return false;
  const { upAt } = traffic.lanes[v.plan.to];
  if (upAt === undefined || !inJunction(traffic.lanes[v.plan.to], upAt)) return false;
  const lane = traffic.lanes[v.lane];
  return traffic.vehicles.some((o) => {
    if (o === v || !onRoad(o) || o.lane === v.lane || o.plan?.to !== v.plan.to) return false;
    const other = traffic.lanes[o.lane];
    if (other.axis !== lane.axis || other.dir !== lane.dir) return false;
    const d = o.plan.j.start - (o.p + o.len / 2);
    return d < 0 || (o.id < v.id && o.v > STOPPED && d < DECIDE);
  });
}
const isSameRoad = (a, b) => a.axis === b.axis && a.road === b.road;

// Half the size, east-west and north-south, of what a vehicle heading `dir` covers.
const halfSizes = ([dx, dy], len, width) => [
  (Math.abs(dx) * len + Math.abs(dy) * width) / 2,
  (Math.abs(dy) * len + Math.abs(dx) * width) / 2,
];

// Whether o's body covers any of junction box `box` (map tiles).
function inBox(traffic, o, box) {
  const s = vehicleSpot(traffic, o);
  const [len, , width] = VEHICLES[o.type].size;
  const [hx, hy] = halfSizes(s.dir, len, width);
  return s.x + hx > box.x0 && s.x - hx < box.x1 && s.y + hy > box.y0 && s.y - hy < box.y1;
}

// Vehicles on or near a junction box, with their bodies (map tiles) swept a little ahead: drivers there look out for
// anyone across their path, not just the vehicle ahead on their own lane (set each step by stepTraffic).
const NEAR_BOX = 3; // tiles from a junction box within which a vehicle counts as near it (coming up to it: NEAR_LINE more)
const NEAR_LINE = 3;
const SWEEP = 0.2; // seconds of travel each body is stretched ahead by, so two vehicles never meet within one step
function nearBoxes(traffic) {
  const out = (traffic.extras ?? []).map((e) => ({
    o: e.o,
    x: e.x,
    y: e.y,
    hx: e.hx,
    hy: e.hy,
    body: { x: e.x, y: e.y, yaw: 0, hl: e.hx, hw: e.hy },
    isRamp: true,
  }));
  for (const o of traffic.vehicles) {
    if (!onRoad(o)) continue;
    const lane = traffic.lanes[o.lane];
    if (isCurved(lane)) continue; // no junction or ramp is near one
    const s = vehicleSpot(traffic, o);
    // coming up to a box: from as far back as it needs to stop in comfort, so it sees anyone's turn in time
    const before = Math.max(NEAR_BOX + NEAR_LINE, (o.v * o.v) / (2 * BRAKE) + o.len / 2 + 2);
    const byBox = lane.junctions.some((j) => o.p > j.start - before && o.p < j.end + NEAR_BOX);
    const byRamp = (traffic.extras ?? []).some((e) => Math.abs(e.x - s.x) < 6 && Math.abs(e.y - s.y) < 6);
    if (!byBox && !byRamp) continue;
    const [len, , width] = VEHICLES[o.type].size;
    const reach = o.v * SWEEP;
    // round a turn a vehicle is where it is drawn, on its curve: that is where the others must keep clear of
    const { x, y, yaw } = isOnTurn(traffic, o)
      ? curveSpot(traffic, o)
      : { ...s, yaw: Math.atan2(s.dir[1], s.dir[0]) };
    const [c, n] = [Math.cos(yaw), Math.sin(yaw)];
    const [hx, hy] = [
      (Math.abs(c) * (len + reach) + Math.abs(n) * width) / 2,
      (Math.abs(n) * (len + reach) + Math.abs(c) * width) / 2,
    ];
    // (its body stretched ahead by where it gets to in a moment, too: both may move before either sees the other has)
    const body = {
      x: x + (c * reach) / 2,
      y: y + (n * reach) / 2,
      yaw,
      hl: (len + reach) / 2,
      hw: width / 2,
    };
    out.push({ o, x: body.x, y: body.y, hx, hy, body });
    if (o.booked)
      out.push(...claimOf(traffic, o)); // its way through the box it has booked
    // a bus or a truck waiting at the line to turn swings its tail out over the lane beside it: those coming up that lane keep out of
    // its way still to come, or they would stand beside it at the line, and it could never go round
    else if (isWaitingLong(traffic, o)) out.push(...claimOf(traffic, o).map((b) => ({ ...b, beside: true })));
  }
  return out;
}
// The rest of the way through a junction that a driver has booked (bookBox): those coming along the lanes it crosses, who have not, stop
// short of it (clearAhead), so nobody is ever left standing in the middle of a junction with someone in their way.
// Whether v comes up the lane beside o's, the same way, still behind o's front: it keeps out of o's way still to come (nearBoxes).
function isComingUpBeside(traffic, v, o) {
  const [a, b] = [traffic.lanes[v.lane], traffic.lanes[o.lane]];
  if (v.booked || a.axis !== b.axis || a.dir !== b.dir || isCurved(a)) return false;
  return v.p + v.len / 2 < o.p + o.len / 2;
}
const LONG_HELD = 50; // steps a bus or a truck waits at the line to turn before those beside it keep out of its way
function isWaitingLong(traffic, o) {
  const { plan } = o;
  if (!isLong(o) || !plan || plan.turn === 'straight' || plan.go || o.v >= STOPPED || plan.j.offset === null)
    return false;
  if (!((plan.held ?? 0) > LONG_HELD)) return false; // (only once it has waited a while: most times those beside it go first)
  const next = nextJunction(traffic.lanes[o.lane], o.p + o.len / 2);
  return Boolean(next && next.j === plan.j && next.d <= stopLine(plan.j) + 0.5);
}
function claimOf(traffic, o) {
  return wayOf(traffic, o).map((body) => {
    const [c, n] = [Math.abs(Math.cos(body.yaw)), Math.abs(Math.sin(body.yaw))];
    const [hx, hy] = [c * body.hl + n * body.hw + CLAIM_MARGIN, n * body.hl + c * body.hw + CLAIM_MARGIN];
    return { o, x: body.x, y: body.y, hx, hy, claim: true, body };
  });
}
const CLAIM_MARGIN = 0.15; // tiles round it, more than its driver keeps (pathClear): who stops short of it never stands in its way

// Whether o is on the curve of a turn: steering into it, or not yet out of it.
function isOnTurn(traffic, o) {
  // (round a bend, where the road only turns, everyone keeps their place on it as before: lanes side by side, one middle)
  if (o.plan?.begun && o.plan.turn !== 'straight') return o.plan.radius === undefined;
  const { turned } = o;
  if (turned?.lane !== o.lane || turned.radius !== undefined) return false;
  return (
    o.p - turned.entry - (turned.lag ?? 0) < (turned.radius ?? turnRadius(o, turned) + axlesOf(o, turned))
  );
}
// Whether two bodies { x, y, yaw, hl, hw } come closer than `margin`: the separating axes of two rectangles.
function bodiesMeet(a, b, margin = 0) {
  if (Math.abs(a.x - b.x) > 6 || Math.abs(a.y - b.y) > 6) return false;
  for (const t of [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2]) {
    const [c, n] = [Math.cos(t), Math.sin(t)];
    const half = (o) => Math.abs(o.hl * Math.cos(o.yaw - t)) + Math.abs(o.hw * Math.sin(o.yaw - t));
    if (Math.abs((b.x - a.x) * c + (b.y - a.y) * n) >= half(a) + half(b) + margin) return false;
  }
  return true;
}

// How far v may drive before its front meets the body of someone across its path near a junction (Infinity if
// nobody). Bodies v already touches don't count, so two vehicles that touch can always drive apart.
function clearAhead(traffic, v) {
  v.stopsFor = null;
  if (!traffic.near || !(traffic.nearAt ?? gridOf(traffic.near)).owners.has(v)) return Infinity;
  const s = vehicleSpot(traffic, v);
  const near = nearby(traffic, s.x, s.y, LOOK_AHEAD);
  const [len, , width] = VEHICLES[v.type].size;
  const [dx, dy] = s.dir;
  const me = { x: s.x, y: s.y, yaw: Math.atan2(dy, dx), hl: len / 2, hw: width / 2 };
  let best = Infinity;
  for (const b of near) {
    if (b.o === v || (b.o.lane === v.lane && !isOnTurn(traffic, b.o))) continue;
    if (b.o.lane === v.lane && b.o.p < v.p) continue; // behind it on its lane, if just round a turn: it keeps clear of v
    // nor does anyone keep clear of the way of one who turns onto their own lane, behind them or after them: they go on as on any lane
    if (b.claim && (b.o.plan?.to === v.lane || b.o.lane === v.lane)) continue;
    if (b.beside && !isComingUpBeside(traffic, v, b.o)) continue;
    // nor the way still to come of one who waits for v to get out of it: v drives on out of it
    // (only on its way out of that box: one still coming up to it would drive on into the turner's way)
    if (b.claim && b.o.waitsFor === v && b.o.booked && !isBeforeBox(traffic, v, b.o.booked.j.box)) continue;
    // b's extent along v's heading and across it, from v's centre
    const [a0, a1] =
      dx !== 0
        ? [(b.x - s.x) * dx - b.hx, (b.x - s.x) * dx + b.hx]
        : [(b.y - s.y) * dy - b.hy, (b.y - s.y) * dy + b.hy];
    const [c0, c1] = dx !== 0 ? [b.y - b.hy - s.y, b.y + b.hy - s.y] : [b.x - b.hx - s.x, b.x + b.hx - s.x];
    // beside or behind v: nothing of it reaches past v's front, so v only drives away from it
    if (c1 <= -width / 2 || c0 >= width / 2 || a1 <= len / 2) continue;
    // already touching: let them part (a body turned on its curve covers less than the square round it, so only if they really touch);
    // but nobody drives on into someone's booked way, which is still to come
    if (a0 < len / 2 && (b.claim ? v.booked || a0 + a1 <= 0 : bodiesMeet(me, b.body))) continue;
    // someone's way through the box still to come: kept clear by everyone who has not booked a way through it themself
    if (b.claim && v.booked) continue;
    const gap = Math.max(0, a0 - len / 2 - CLEARANCE);
    if (gap < best) v.stopsFor = b.o;
    best = Math.min(best, gap);
  }
  return best;
}
const CLEARANCE = 0.1; // tiles kept between a front and a body across its path
// The bodies near the boxes (nearBoxes) by the squares of the map they reach into, so each driver only looks at those around it.
const CELL = 4; // tiles
function gridOf(near) {
  const cells = new Map();
  const owners = new Set();
  for (const b of near) {
    owners.add(b.o);
    for (let cx = Math.floor((b.x - b.hx) / CELL); cx <= Math.floor((b.x + b.hx) / CELL); cx++)
      for (let cy = Math.floor((b.y - b.hy) / CELL); cy <= Math.floor((b.y + b.hy) / CELL); cy++) {
        const key = cx * 4096 + cy;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(b);
      }
  }
  return { cells, owners };
}
// The bodies near the boxes that reach within `r` of (x, y), each once.
function nearby(traffic, x, y, r) {
  const grid = traffic.nearAt ?? gridOf(traffic.near ?? []);
  const out = new Set();
  for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++)
    for (let cy = Math.floor((y - r) / CELL); cy <= Math.floor((y + r) / CELL); cy++)
      for (const b of grid.cells.get(cx * 4096 + cy) ?? []) out.add(b);
  return [...out];
}
const LOOK_AHEAD = 12; // tiles: further off than this a body across v's path does not slow it yet

// Where on lane li a turn starting at p puts v, or null if there is no room: a gap to anyone ahead and to anyone
// driving up behind, but a vehicle stopped behind (queued at the junction's stop line) only needs v's body clear of
// it, so v lands a little further on. Otherwise the queued driver waits for v, standing in its lane, and v for it.
function landing(traffic, v, li, p) {
  let at = p;
  for (const o of onLane(traffic, li))
    if (o !== v && onRoad(o) && o.lane === li && o.p < at && o.v < STOPPED)
      at = Math.max(at, o.p + (v.len + o.len) / 2 + 2 * CLEARANCE);
  return at - p <= landReach(v) && landingGap(traffic, v, li, at) ? at : null;
}
const landingGap = (traffic, v, li, at, spare = 0.5) =>
  onLane(traffic, li).every((o) => {
    if (o === v || !onRoad(o) || o.lane !== li) return true;
    const need = (v.len + o.len) / 2 + GAP;
    if (o.p >= at) return o.p - at >= need + spare - 1e-6;
    return o.v < STOPPED || at - o.p >= need + 0.5;
  });
const STOPPED = 0.3; // tiles/s below which a vehicle counts as standing
const LAND_REACH = 1; // how much further on than its turn point a turning vehicle may land (long ones: half their length)
const landReach = (v) => Math.max(LAND_REACH, v.len / 2);

// Where v's whole body fits on lane li for a turn starting at p, or null. Two vehicles side by side turning into the
// same lane each cover the other's turn point: the one in front lands a little further on, clear of the other,
// or both would wait for good. Nobody lands past a ramp's foot: the ramp only takes vehicles up from there.
function turnSpot(traffic, v, { to: li, entry, go }, onward) {
  const { upAt } = traffic.lanes[li];
  const foot = upAt >= entry ? upAt : Infinity;
  const p = Math.min(entry + onward, foot);
  // on its way round it lands just where it has got to, its body on its curve kept clear of everyone (pathClear)
  if (go) return landingGap(traffic, v, li, p, 0) ? p : null;
  const from = landing(traffic, v, li, p);
  if (from === null) return null;
  const last = Math.min(p + landReach(v), foot);
  for (let at = from; at <= last; at += LAND_STEP)
    if (landingGap(traffic, v, li, at) && bodyClear(traffic, v, li, at)) return at;
  return null;
}
const LAND_STEP = 0.25;

// Whether v would touch anyone (on any lane) standing at p on lane li: a turn lands the whole body across the
// junction at once, over the other lanes of the road it leaves.
function bodyClear(traffic, v, li, p) {
  const lane = traffic.lanes[li];
  const along = coordOf(lane, p),
    across = lane.tile + 0.5;
  const [len, , width] = VEHICLES[v.type].size;
  const [x, y, hx, hy] =
    lane.axis === 'ns' ? [across, along, width / 2, len / 2] : [along, across, len / 2, width / 2];
  const clearOfRamps = (traffic.extras ?? []).every(
    (e) =>
      e.o === v ||
      e.o === v.from ||
      Math.abs(e.x - x) >= hx + e.hx + CLEARANCE ||
      Math.abs(e.y - y) >= hy + e.hy + CLEARANCE,
  );
  return (
    clearOfRamps &&
    traffic.vehicles.every((o) => {
      if (o === v || !onRoad(o)) return true;
      const s = vehicleSpot(traffic, o);
      if (Math.abs(s.x - x) > 4 || Math.abs(s.y - y) > 4) return true;
      // o's body stretched ahead by where it gets to in a moment: it may drive on before it sees v landed
      const [olen, , owidth] = VEHICLES[o.type].size;
      const reach = o.v * SWEEP;
      const [ox, oy] = [s.x + (s.dir[0] * reach) / 2, s.y + (s.dir[1] * reach) / 2];
      const [ohx, ohy] = halfSizes(s.dir, olen + reach, owidth);
      return Math.abs(ox - x) >= hx + ohx + CLEARANCE || Math.abs(oy - y) >= hy + ohy + CLEARANCE;
    })
  );
}

// Someone driving along the crossing road (or just turned onto it) still in junction j's box: lights change while
// vehicles are in the box and left turns wait inside it, so a driver only goes in once the crossing traffic has left.
// Whether o has not yet come to box: its front is short of where its own lane meets the box (on a wide road the box reaches past
// some lanes' lines, and one waiting there crosses nobody).
function isBeforeBox(traffic, o, box) {
  const lane = traffic.lanes[o.lane];
  if (isCurved(lane)) return false;
  const next = nextJunction(lane, o.p + o.len / 2);
  return Boolean(next && isSameBox(next.j.box, box) && next.d > 0);
}
const crossingInBox = (traffic, v, j) =>
  traffic.vehicles.some(
    (o) =>
      o !== v &&
      onRoad(o) &&
      traffic.lanes[o.lane].axis !== traffic.lanes[v.lane].axis &&
      inBox(traffic, o, j.box) &&
      !isBeforeBox(traffic, o, j.box),
  ) ||
  (traffic.extras ?? []).some(
    (e) =>
      e.o !== v &&
      e.o !== v.from &&
      e.axis !== traffic.lanes[v.lane].axis &&
      e.x + e.hx > j.box.x0 &&
      e.x - e.hx < j.box.x1 &&
      e.y + e.hy > j.box.y0 &&
      e.y - e.hy < j.box.y1,
  );

// People standing or walking on the road: [{ x, y }] in tile units (centres at .5). Someone level with the front
// counts as straight ahead; someone further back stands beside the vehicle and waits for it to go, so it drives on.
function personAhead(lane, front, people) {
  if (isCurved(lane)) return personOnCurve(lane, front, people, LOOK_OUT);
  let best = Infinity;
  for (const { x, y } of people) {
    const across = lane.axis === 'ns' ? x : y,
      along = lane.axis === 'ns' ? y : x;
    if (Math.floor(across) !== lane.tile) continue;
    const d = travel(lane, along) - 0.5 - front; // to the near edge of the person's tile
    if (d > -0.5 - BESIDE) best = Math.min(best, Math.max(0, d));
  }
  return best;
}

const LOOK_OUT = 6; // tiles a driver on a curve looks ahead for people
const BESIDE = 0.2; // tiles behind the front from which a person is beside the vehicle, not ahead of it

// Whether v would be left standing in the junction box round `p` on lane li, for want of room past it. Someone still
// creeping there counts from where they could stop: a slow queue would fill the box as well.
function exitFull(traffic, v, li, p, spare = 0) {
  const box = traffic.lanes[li].junctions.find((j) => p >= j.start && p < j.end);
  const needed = (box?.end ?? p) + (box?.after ?? ZEBRA) + v.len + GAP + spare; // off the crossing on the far side too
  const isInWay = (o, at) => at - o.len / 2 + (o.v * o.v) / (2 * BRAKE) < needed;
  return (
    onLane(traffic, li).some(
      (o) => o !== v && onRoad(o) && o.lane === li && o.p > (li === v.lane ? v.p : p) && isInWay(o, o.p),
    ) || onNext(traffic, li, p).some(({ o, at }) => o !== v && isInWay(o, at))
  );
}
// Those on the lane that lane li goes on into past p (curvedLanes.js), `at` as if it were all one lane.
function onNext(traffic, li, p) {
  const on = goingOn(traffic.lanes[li], p);
  if (!on) return [];
  const next = traffic.lanes.indexOf(on.lane);
  return onLane(traffic, next)
    .filter((o) => onRoad(o) && o.lane === next && o.p >= on.p) // it may be the same straight road, further back
    .map((o) => ({ o, at: on.at + o.p - on.p }));
}

// Where drivers on a busy road stop at a junction to let someone in from the side: lane → the starts of those junctions. A queue on
// that road can be back every time the side road gets its green, so whoever waits there for LET_IN_AFTER would wait for good.
const LET_IN_AFTER = (1.5 * CYCLE) / MAX_DT; // steps its way has been full
const LEFT_AFTER = 5 / MAX_DT; // steps at a green light
const isSameBox = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
function lettingIn(traffic) {
  const lanes = new Map();
  // whoever has waited longest first: of two facing each other only one can be let through
  const turning = traffic.vehicles.filter((v) => onRoad(v) && v.plan && v.plan.turn !== 'straight');
  for (const v of turning.sort((a, b) => (b.plan.waited ?? 0) - (a.plan.waited ?? 0))) {
    if (v.plan.waited > LEFT_AFTER && v.plan.turn === 'left') {
      // nor could it go if they stopped; once they have stopped for it they stay stopped until it is round, while its exit clears
      // (else each one turning off into the lane it waits for would fill it again, and it would never go)
      if (!v.plan.letting && exitFull(traffic, v, v.plan.to, v.plan.entry, SPARE)) continue;
      v.plan.letting = true;
      // a long vehicle has waited at the line to turn left: those coming the other way stop at theirs until it is round
      // one side at a time: with both sides stopped for the other nobody would go
      if (lanes.get(v.lane)?.has(v.plan.j.start)) continue;
      const lane = traffic.lanes[v.lane];
      for (const [li, other] of traffic.lanes.entries()) {
        if (!isSameRoad(other, lane) || other.dir === lane.dir) continue;
        const box = other.junctions.find((o) => isSameBox(o.box, v.plan.j.box));
        if (!box) continue;
        if (!lanes.has(li)) lanes.set(li, new Set());
        lanes.get(li).add(box.start);
      }
      continue;
    }
    if (!(v.blocked > LET_IN_AFTER)) continue;
    const { j, to, entry } = v.plan;
    if (j.start - v.p - v.len / 2 > stopLine(j) + 0.5) continue; // not at the front
    const box = traffic.lanes[to].junctions.find((o) => entry >= o.start && entry < o.end);
    if (!box) continue;
    if (!lanes.has(to)) lanes.set(to, new Set());
    lanes.get(to).add(box.start);
  }
  return lanes;
}

const PAST_IT = 0.5; // tiles before the junction
// Whether someone ahead of v on its lane stands, or hardly moves, before they are out of junction j: v would have to stop behind them, on the
// crossing. Nobody walks across at a bend.
const HARDLY = 1; // tiles a second
const isQueued = (traffic, v, j) =>
  j.offset !== null &&
  onLane(traffic, v.lane).some(
    (o) => o !== v && onRoad(o) && o.lane === v.lane && o.p > v.p && o.p - o.len / 2 < j.end && o.v < HARDLY,
  );

// How far vehicle v's centre may move before it must have stopped: traffic ahead, red lights, people, road's end.
function room(traffic, v, t, people) {
  const { plan } = v;
  if (plan && plan.turn !== 'straight' && !plan.go && plan.at >= v.p && plan.j.offset !== null) {
    // already in the box with a turn it has not booked (it came down a ramp there): it books it, or waits where it is
    // (after a moment it goes anyway, minding only the bodies round it (pathClear): standing in the box it is in everyone's way)
    if (v.p + v.len / 2 > plan.j.start && v.booked?.j !== plan.j) {
      plan.held = (plan.held ?? 0) + 1;
      // (after a while it goes anyway, past those who only stand there; never into a way another has booked)
      if (
        !bookBox(traffic, v, plan.j, people) &&
        (plan.held < IN_BOX_WAIT || meetsBooked(traffic, v, plan.j))
      )
        return 0;
      v.booked ??= { j: plan.j, in: true };
      plan.go = true;
    }
  }
  if (isCommitted(v)) return roomRound(traffic, v, people);
  const lane = traffic.lanes[v.lane];
  const front = v.p + v.len / 2;
  let limit = runAhead(lane, front) - 0.05;
  if (lane.upAt !== undefined && v.p <= lane.upAt + 0.01) limit = lane.upAt - v.p; // up the ramp from its foot
  if (v.plan && v.plan.turn !== 'straight' && v.plan.at > v.p) {
    limit = Math.max(limit, v.plan.at - v.p + 0.02);
  }
  for (const o of onLane(traffic, v.lane)) {
    if (o === v || !onRoad(o) || o.lane !== v.lane || o.p <= v.p) continue;
    const gap = o.p - v.p - (v.len + o.len) / 2 - GAP;
    limit = Math.min(limit, gap);
  }
  // changing lane, it is still partly in the lane it leaves: it keeps behind those there, and they behind it
  if (v.aside)
    for (const o of onLane(traffic, v.leaves))
      if (o !== v && onRoad(o) && o.lane === v.leaves && o.p > v.p)
        limit = Math.min(limit, o.p - v.p - (v.len + o.len) / 2 - GAP);
  for (const o of traffic.leaving ?? [])
    if (o !== v && onRoad(o) && o.leaves === v.lane && o.p > v.p)
      limit = Math.min(limit, o.p - v.p - (v.len + o.len) / 2 - GAP);
  for (const { o, at } of onNext(traffic, v.lane, v.p))
    if (at > v.p) limit = Math.min(limit, at - v.p - (v.len + o.len) / 2 - GAP);
  // not yet out of a turn it has made, it looks along its curve, where it is drawn, not along the lane
  // (and one over the line on its way to a turn looks round the curve still to come: a long vehicle's tail swings out there)
  const isGoing = v.plan?.go && v.plan.turn !== 'straight' && v.plan.at >= v.p;
  const across =
    (v.turned?.lane === v.lane && isOnTurn(traffic, v)) || isGoing
      ? Math.min(pathClear(traffic, v), isGoing ? clearAhead(traffic, v) : Infinity)
      : clearAhead(traffic, v);
  limit = Math.min(limit, personAhead(lane, front, people) - GAP, across);
  if (lane.upAt !== undefined && v.p <= lane.upAt + 0.01) limit = Math.min(limit, lane.upAt - v.p); // the ramp takes it on
  if (v.trip && v.trip.gate.li === v.lane && v.trip.gate.p >= v.p - AT_GATE)
    limit = Math.min(limit, Math.max(0, v.trip.gate.p - v.p)); // pull up at the car park's gate
  if (
    v.plan &&
    v.plan.mustTurn &&
    v.plan.turn !== 'straight' &&
    v.plan.at >= v.p &&
    v.plan.at - v.p <= 2.5 &&
    landing(traffic, v, v.plan.to, v.plan.entry) === null
  ) {
    limit = Math.min(limit, Math.max(0, v.plan.at - v.p));
  }
  // someone waits to come in off a ramp (highwayTraffic.js letDown): whoever can still stop short of it does
  const toHold = (traffic.holds?.get(v.lane) ?? -Infinity) - front;
  if (toHold > -GAP / 2 && toHold >= (v.v * v.v) / (2 * BRAKE) - 2 * v.v * MAX_DT)
    limit = Math.min(limit, Math.max(0, toHold));
  const next = nextJunction(lane, front);
  if (next) {
    const { j, d } = next;
    const light = signalAt(j.offset, t)[lane.axis];
    const canStop = d - stopLine(j) >= (v.v * v.v) / (2 * BRAKE);
    const turning = v.plan?.j === j && v.plan.turn !== 'straight';
    // Past the line already: on over the crossing where they can, also just after the light has changed (the other road's is still
    // red). To set off from the line they need room to spare, or it could be gone by the time they are on the crossing.
    const isPast = d < stopLine(j) - 0.15;
    // (in the box already, it drives on out of it: those crossing keep clear of its body, and it of theirs: clearAhead)
    const isInBox = d <= 0;
    const spare = isPast ? 0 : SPARE;
    const justRed = isPast && signalAt(j.offset, t - 1)[lane.axis] !== 'red';
    // Don't block the box: whichever way v goes, it needs room past the junction for the whole vehicle. Nobody crosses at a
    // bend: there the queue stands right round it.
    const boxBlocked =
      j.offset !== null &&
      (turning
        ? exitFull(traffic, v, v.plan.to, v.plan.entry, spare)
        : exitFull(traffic, v, v.lane, (j.start + j.end) / 2, spare));
    if (boxBlocked) v.blocked = (v.blocked ?? 0) + 1;
    if (boxBlocked && turning && !v.plan.go && v.blocked % LOOK_AGAIN === 0) nextLane(traffic, v, j);
    // one who has waited at the line all the green to turn left goes as it turns amber, when those coming the other way stop
    const isSneaking = turning && v.plan.turn === 'left' && v.plan.waited > 0 && d - stopLine(j) < 0.5;
    const isStopped =
      (light === 'red' && !justRed) ||
      (light === 'amber' && canStop && !isSneaking) ||
      boxBlocked ||
      (!isInBox && crossingInBox(traffic, v, j)) ||
      facingLeft(traffic, v, j) ||
      rampTurnTaken(traffic, v) ||
      (!isPast && isQueued(traffic, v, j)) ||
      // (those turning off too: one turning right into the lane the left turner waits for would fill it for good)
      (!v.plan?.go && traffic.letIn?.get(v.lane)?.has(j.start));
    // Every driver books their way through a junction before they go over its line (bookBox), straight on or round a turn, left or right,
    // and goes only if they can drive all of it in one go: nobody stops in the middle of a junction to see whether they can go, nor
    // swings over sideways once they can, nor stands in the way of someone else's. To the left they would wait for ever on a busy road,
    // so after a while they are let through (lettingIn). Once over the line the turn is theirs (`go`).
    const isNearLine = d - stopLine(j) <= (v.v * v.v) / (2 * BRAKE) + 2;
    let isHeldBack = false;
    if (j.offset !== null && isNearLine) {
      const isFree = !isStopped && (isPast || limit > d - stopLine(j));
      if (!isFree && v.booked?.j === j && !isPast) v.booked = null; // stopped at its line after all: the way is anyone's again
      if (isFree && v.booked?.j !== j) bookBox(traffic, v, j, people);
      isHeldBack = !isStopped && v.booked?.j !== j;
    }
    if (isHeldBack && turning && d < stopLine(j) + 0.5) {
      v.plan.held = (v.plan.held ?? 0) + 1;
      if (light === 'green') v.plan.waited = (v.plan.waited ?? 0) + 1;
    }
    if (isStopped || isHeldBack)
      // held up past the line: at a big junction there is room for a car between the crossing and the junction
      limit = Math.min(limit, isPast && j.before > ZEBRA ? d - PAST_IT : d - stopLine(j));
  }
  return Math.max(0, limit);
}
// Whether v is on its way round a turn it set off on: from there it goes by its curve, not by the lane it leaves.
const IN_BOX_WAIT = 10; // steps
const isCommitted = (v) =>
  Boolean(v.plan?.go && v.plan.begun && v.plan.turn !== 'straight' && v.plan.at >= v.p);
function roomRound(traffic, v, people) {
  let limit = Math.min(roundTheTurn(traffic, v, people), pathClear(traffic, v));
  // (anyone ahead on the lane it leaves only up to where it turns off it: from there its curve keeps it clear of them, pathClear)
  const toAt = v.plan.at - v.p;
  for (const o of onLane(traffic, v.lane))
    if (o !== v && onRoad(o) && o.lane === v.lane && o.p > v.p) {
      const gap = o.p - v.p - (v.len + o.len) / 2 - GAP;
      limit = Math.min(
        limit,
        gap >= toAt ? Infinity : Math.max(gap, Math.min(toAt, o.p - v.p - (v.len + o.len) / 2)),
      );
    }
  return Math.max(0, limit);
}
// How far v may go on round its curve before its body would meet anyone else's (Infinity if nobody). Bodies it already touches
// don't count, so two that touch can always drive apart.
const PATH_STEP = 0.2;
function pathClear(traffic, v) {
  v.waitsFor = null;
  if (!traffic.near?.length) return Infinity;
  const ahead = Math.min(LOOK_ROUND + 1, (v.v * v.v) / (2 * BRAKE) + 1.5);
  const pose = (s) =>
    (v.plan?.begun || v.plan?.go) && v.plan.to !== undefined && v.plan.turn !== 'straight'
      ? turnPose(traffic, v, v.p + s - v.plan.at)
      : curveSpot(traffic, { ...v, p: v.p + s, v: 1 });
  const at = (s) => ({ ...pose(s), hl: v.len / 2, hw: VEHICLES[v.type].size[2] / 2 });
  const now = at(0);
  const near = nearby(traffic, now.x, now.y, ahead + v.len).filter(
    (b) => b.o !== v && b.o !== v.from && !b.claim,
  );
  if (!near.length) return Infinity;
  // (anyone beside or behind it too: a long vehicle's tail swings out round a turn; but not one behind it still coming down a ramp,
  // who keeps behind it and cannot back off)
  const isBehind = (b) => (b.body.x - now.x) * Math.cos(now.yaw) + (b.body.y - now.y) * Math.sin(now.yaw) < 0;
  const others = near.filter((b) => !(b.isRamp && isBehind(b)) && !bodiesMeet(now, b.body));
  if (!others.length) return Infinity;
  for (let s = PATH_STEP; s <= ahead + 1e-6; s += PATH_STEP) {
    const then = at(s);
    for (const b of others)
      // (past one who cannot back off out of its way it squeezes by, as long as they do not touch)
      if (bodiesMeet(then, b.body, b.o.stuckBack ? 0 : CLEARANCE / 2)) {
        v.waitsFor = b.o;
        return s - PATH_STEP;
      }
  }
  return Infinity;
}

// How far v may go on round the turn it has begun: as far as the one who turned before it, on round the same way into the same lane,
// leaves room, and short of anyone who has stepped onto its way. It waits on its curve, facing the way it goes.
const LOOK_ROUND = 3; // tiles of its way a turning driver looks along for people
function roundTheTurn(traffic, v, people) {
  const { plan } = v;
  let limit = Infinity;
  const toAt = plan.at - v.p;
  if (toAt > (plan.radius ?? turnRadius(v, plan) + axlesOf(v, plan)) + 1) return limit;
  limit = toAt + LOOK_ROUND + 2; // it lands at the point where the lanes cross; the lane it lands on has its own rules from there
  for (const o of onLane(traffic, plan.to))
    if (o !== v && onRoad(o) && o.lane === plan.to && o.p >= plan.entry && o.p - plan.entry < 8)
      limit = Math.min(limit, toAt + (o.p - plan.entry) - (v.len + o.len) / 2 - GAP);
  if (plan.begun && people.length) {
    const ahead = Math.min(LOOK_ROUND, (v.v * v.v) / (2 * BRAKE) + 1);
    // (not anyone it already stands over: they walk off from under it, as it drives off from them)
    const here = turnPose(traffic, v, v.p - plan.at);
    const others = people.filter((p) => !someoneAt(traffic, here, v, [p]));
    for (let s = LAND_STEP; s <= ahead; s += LAND_STEP)
      if (someoneAt(traffic, turnPose(traffic, v, v.p + s - plan.at), v, others)) {
        limit = Math.min(limit, s - LAND_STEP);
        break;
      }
  }
  return limit;
}

function decide(traffic, v, people = []) {
  const was = v.plan;
  settle(traffic, v, people);
  // a new mind before the line: the way it booked is not the one it means to take any more
  // (also a first mind made up after it booked going straight on)
  const isThere = v.booked && (v.booked.j === was?.j || v.booked.j === v.plan?.j);
  if (v.plan !== was && isThere && !v.booked.in && !v.plan?.go) v.booked = null;
}
function settle(traffic, v, people) {
  const lane = traffic.lanes[v.lane];
  const next = nextJunction(lane, v.p + v.len / 2);
  if (!next || next.d > DECIDE) return;
  // a turn not yet taken stays the plan, however close the next junction is: a long vehicle's nose is in it before it turns
  if (v.plan && v.plan.turn !== 'straight' && v.plan.j !== next.j && v.plan.at >= v.p) return;
  if (v.plan?.j !== next.j) {
    makePlan(traffic, v, next);
    if (next.d < stopLine(next.j) && next.j.offset !== null) mayTurnNow(traffic, v, people);
    return;
  }
  if (v.plan.go) return; // set off on its turn: nobody changes their mind in the middle of a junction
  // the road ends past this junction and the turn stays shut: after a while the other way instead, from the line
  if (v.plan.mustTurn && v.plan.held >= MUST_WAIT) {
    const other = turnFor(traffic, v, next.j, v.plan.turn === 'left' ? 'right' : 'left', false);
    v.plan.held = 0;
    if (other && other.at >= v.p) v.plan = { j: next.j, mustTurn: true, wait: 0, ...other };
    return;
  }
  if (v.blocked > DETOUR_STEPS) detour(traffic, v, next.j);
  // no chance to turn left through a whole green light and more: on the way everyone else goes
  if (v.plan.waited > TOO_LONG && !v.plan.mustTurn && straightFor(traffic, v, next.j))
    v.plan = { j: next.j, turn: 'straight' };
}
// Already over the line when it makes up its mind (it came onto the road there): a turn only if it can drive it now, all of it, else
// straight on where it can.
function mayTurnNow(traffic, v, people) {
  const { plan } = v;
  if (!plan || plan.turn === 'straight') return;
  if (bookBox(traffic, v, plan.j, people)) plan.go = true;
  else if (!plan.mustTurn && straightFor(traffic, v, plan.j)) v.plan = { j: plan.j, turn: 'straight' };
}
function makePlan(traffic, v, next) {
  const lane = traffic.lanes[v.lane];
  v.blocked = 0; // steps the way past this junction has been full (see detour)
  const continues = straightFor(traffic, v, next.j);
  if (v.trip) {
    const hop = route(traffic, v.lane, v.p, v.trip.gate.li, v.trip.gate.p);
    if (hop && hop !== 'here' && hop.j === next.j) {
      v.plan = {
        j: next.j,
        mustTurn: !continues,
        wait: 0,
        turn: hop.turn,
        to: hop.to,
        at: hop.at,
        entry: hop.entry,
        radius: hop.radius,
        kerb: hop.kerb,
        sweep: hop.sweep,
        over: hop.over,
      };
      return;
    }
    if (hop === 'here' && !continues) return; // its car park comes first; it decides here if that is full
    if (hop && continues) {
      v.plan = { j: next.j, turn: 'straight' }; // its way goes on past this junction
      return;
    }
    v.trip = null; // lost: from here it drives about like through traffic
  }
  const roll = v.r();
  if (!continues) {
    // in the middle of many lanes everyone goes to the side that is nearer
    const [byKerb, byMiddle] = ['right', 'left'].map((turn) => turnRank(traffic, lane, next.j, turn));
    const isRight = byKerb && byMiddle && byKerb !== byMiddle ? byKerb < byMiddle : roll < 0.55;
    const first = isRight ? 'right' : 'left';
    const second = first === 'right' ? 'left' : 'right';
    const target =
      turnFor(traffic, v, next.j, first) ||
      turnFor(traffic, v, next.j, second) ||
      turnFor(traffic, v, next.j, first, false) ||
      turnFor(traffic, v, next.j, second, false);
    v.plan = target ? { j: next.j, mustTurn: true, wait: 0, ...target } : { j: next.j, turn: 'straight' };
    return;
  }
  // where a turn leads straight up a highway ramp (its foot in this box), half the drivers take it
  const upTurn =
    v.type !== 'bicycle' &&
    ['right', 'left']
      .map((t) => turnFor(traffic, v, next.j, t))
      .find(
        (t) =>
          t &&
          traffic.lanes[t.to].upAt !== undefined &&
          inJunction(traffic.lanes[t.to], traffic.lanes[t.to].upAt),
      );
  if (upTurn && roll < UP_SHARE) {
    v.plan = { j: next.j, ...upTurn };
    return;
  }
  const turn = roll < 0.6 ? 'straight' : roll < 0.8 ? 'right' : 'left';
  const target = turn === 'straight' ? null : turnFor(traffic, v, next.j, turn);
  v.plan = target ? { j: next.j, ...target } : { j: next.j, turn: 'straight' };
}
const UP_SHARE = 0.5;
const MUST_WAIT = 60; // steps
const DETOUR_STEPS = CYCLE / MAX_DT; // a whole signal cycle
const TOO_LONG = 15 / MAX_DT; // steps at a green light

// The way v means to go at junction j has been full for a whole signal cycle: straight on or off another way there, where there
// is room, so a long queue spreads over the streets round it, and no ring of streets stays full with everyone waiting to turn into the
// next. A driver with a trip finds the way again from there (route).
function detour(traffic, v, j) {
  const { turn: wanted, mustTurn } = v.plan;
  if (
    wanted !== 'straight' &&
    !mustTurn &&
    straightFor(traffic, v, j) &&
    !exitFull(traffic, v, v.lane, (j.start + j.end) / 2)
  ) {
    v.plan = { j, turn: 'straight' };
    v.blocked = 0; // a whole cycle more before it changes its mind again
    return;
  }
  // where the road ends, from any lane: who is by the kerb may have no other way
  const target = ['right', 'left']
    .map((turn) => turnFor(traffic, v, j, turn, !mustTurn))
    .find((t) => t && !exitFull(traffic, v, t.to, t.entry));
  if (target) Object.assign(v, { plan: { ...v.plan, wait: 0, ...target }, blocked: 0 });
}

// The lane v means to turn into is full: into the one beside it, if that has room.
const LOOK_AGAIN = 20; // steps
function nextLane(traffic, v, j) {
  const { turn } = v.plan;
  for (let further = 1; ; further++) {
    const target = turnFor(traffic, v, j, turn, false, further);
    if (!target) return;
    if (target.to === v.plan.to || exitFull(traffic, v, target.to, target.entry, SPARE)) continue;
    v.plan = { ...v.plan, ...target };
    return;
  }
}

// Moves v by `moved` along its lane, taking its planned turn if it passes the turn point and the turn is safe.
// A vehicle that has driven right off the street is taken off it.
// Turning drivers cross the road they turn into, and its crossing just past the junction: they wait for anyone on it.
// A turn puts the vehicle onto the new lane centred on the junction, so its tail lands behind that point too.
const ABOUT_TO = 1.2; // tiles from a lane's middle: also those out on the road who are about to step into it
function isOnRoad({ map }, x, y) {
  const cell = map?.g[Math.floor(y) * map.cols + Math.floor(x)];
  // people wait on the island, and walk past a car park as on any pavement
  if (!cell?.corner) return cell?.n === NAMES.road && !cell.isMedian && cell.label !== CAR_PARK;
  // on a wide corner's tile: past its kerb. The corner counts in its own street's tiles, so go by where in the tile it is
  const { corner: c } = cell;
  const [w, h] = [W, H];
  const [u, v] = [(c.x - (((x % w) + w) % w)) * c.dx, (c.y - (((y % h) + h) % h)) * c.dy];
  return Math.hypot(c.r - u, c.r - v) > c.r && u < c.r && v < c.r;
}
function peopleAlong(traffic, lane, from, to, people, aboutTo = ABOUT_TO) {
  return people.some(({ x, y }) => {
    const across = lane.axis === 'ns' ? x : y,
      along = lane.axis === 'ns' ? y : x;
    const isInLane = Math.floor(across) === lane.tile;
    if (!isInLane && (Math.abs(across - lane.tile - 0.5) > aboutTo || !isOnRoad(traffic, x, y))) return false;
    const p = travel(lane, along);
    return p >= from - 0.5 && p <= to + 0.5;
  });
}
const CROSSING_REACH = 3;

// Whether someone is on the bit of road inside the round kerb (roads.js CORNER_R) v turns right round.
const FEET = 0.07; // half a person
function someoneOffKerb(traffic, v, people) {
  const [from, to] = [traffic.lanes[v.lane], traffic.lanes[v.plan.to]].map(headingOf);
  const { x, y } = laneSpot(traffic.lanes[v.lane], v.plan.at);
  const kerb = v.plan.kerb ?? CORNER_R;
  const [cx, cy] = [0, 1].map((k) => [x, y][k] + (kerb + 0.5) * (to[k] - from[k])); // the middle of the kerb's curve
  return people.some((p) => {
    const a = (p.x - cx) * from[0] + (p.y - cy) * from[1],
      b = (cx - p.x) * to[0] + (cy - p.y) * to[1];
    return a > 0 && a < kerb && b > 0 && b < kerb && Math.hypot(a, b) > kerb - FEET;
  });
}

// Whether someone stands where v would be once it steers into its turn: held up until late, it comes over sideways onto the curve.
function someoneOnCurve(traffic, v, people) {
  const { x, y, yaw } = curveSpot(traffic, { ...v, plan: { ...v.plan, begun: true } });
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  const [len, , width] = VEHICLES[v.type].size;
  return people.some((p) => {
    const [dx, dy] = [p.x - x, p.y - y];
    return Math.abs(dx * cos + dy * sin) < len / 2 + FEET && Math.abs(dy * cos - dx * sin) < width / 2 + FEET;
  });
}

// Where v would land if it took its planned turn now, `onward` tiles past the turn point, or null while it can't:
// no room there, someone coming the other way, or people crossing.
// `yieldTo`: how near someone coming the other way may be.
const SWEEP_YIELD = 11; // for a long vehicle still at the line
const isSweeping = (v) => isLong(v) && Boolean(v.plan?.sweep);
function turnNow(traffic, v, people, onward = 0, yieldTo = YIELD, within = Infinity) {
  const { plan } = v;
  if (
    plan.turn === 'left' &&
    yieldTo > -Infinity &&
    oncomingNear(traffic, traffic.lanes[v.lane], plan.at, yieldTo, plan.to, within)
  )
    return null;
  const to = traffic.lanes[plan.to];
  const box = to.junctions.find((o) => plan.entry >= o.start && plan.entry < o.end);
  const reach = Math.max(CROSSING_REACH, box ? box.end - plan.entry + (box.after ?? ZEBRA) + 0.4 : 0);
  // on its way round already, it minds those on its curve (roundTheTurn) and then those ahead on its lane (room): it does not wait for
  // anyone beside where it lands, who may themselves be waiting for it to go
  if (!plan.go && peopleAlong(traffic, to, plan.entry - v.len, plan.entry + reach, people, ABOUT_TO))
    return null;
  return turnSpot(traffic, v, plan, onward);
}

// Whether v, at the line, can drive its whole turn now: room to land, nobody coming the other way who would be there before it is
// round (the further it has to go to where the lanes cross, the further off they must be), and nobody on its way round.
const LINE_YIELD = 2; // tiles more an oncoming vehicle must be off for each tile the turner still has to go
function turnClear(traffic, v, people) {
  const { plan } = v;
  const yieldTo = Math.max(
    isSweeping(v) ? SWEEP_YIELD : YIELD,
    YIELD + LINE_YIELD * Math.max(0, plan.at - v.p),
  );
  // the time it takes to get round from the line, setting off from standing
  const within = Math.sqrt((2 * (Math.max(0, plan.at - v.p) + v.len)) / ACCEL) + 1;
  if (turnNow(traffic, v, people, 0, yieldTo, within) === null) return false;
  if (!people.length) return true;
  return !wayOf(traffic, v).some((at) => someoneAt(traffic, at, v, people));
}

// v books its way through junction j, if it is free: nobody else's booked way there meets it, nor anyone standing (a long vehicle's turn
// sweeps over the next road's line), and round a turn it can drive all of it now (turnClear). Ways that meet are never booked at once,
// so whoever has booked can always drive theirs.
function bookBox(traffic, v, j, people) {
  const turning = v.plan?.j === j && v.plan.turn !== 'straight';
  if (turning && !turnClear(traffic, v, people)) return false;
  const mine = wayOf(traffic, v);
  const [x, y] = [mine[0].x, mine[0].y];
  // nor across the foot of a ramp where someone low on it is about to come down (they come down there whatever they find)
  for (const e of traffic.extras ?? []) {
    if (e.o === v.from || Math.abs(e.x - x) > 12 || Math.abs(e.y - y) > 12) continue;
    const body = { x: e.x, y: e.y, yaw: 0, hl: e.hx, hw: e.hy };
    // (one coming down behind it, close by already, it drives away from)
    const now = mine[0];
    const isBehind = (e.x - now.x) * Math.cos(now.yaw) + (e.y - now.y) * Math.sin(now.yaw) < 0;
    if (isBehind && bodiesMeet(now, body, CLEARANCE)) continue;
    if (mine.some((a) => bodiesMeet(a, body, CLEARANCE))) return false;
  }
  for (const o of traffic.vehicles) {
    if (o === v || o === v.from || !onRoad(o)) continue;
    const s = vehicleSpot(traffic, o);
    if (Math.abs(s.x - x) > 12 || Math.abs(s.y - y) > 12) continue;
    if (o.lane === v.lane && !isOnTurn(traffic, o)) continue; // on its own lane it follows (room)
    const isBooked = o.booked && isSameBox(o.booked.j.box, j.box);
    // one driving up keeps clear of v's way once v has booked it (clearAhead), if it can still stop short of it
    if (!isBooked && o.v >= STOPPED) {
      if (mine.some((a) => stoppingWay(traffic, o).some((b) => bodiesMeet(a, b, CLEARANCE)))) return false;
      continue;
    }
    // (a bus or a truck sweeps over the line of the road it turns into: one standing there backs off out of its way, backsOff)
    // (not one beside it, on a lane the same way as its own: the long vehicle's tail swings out over that lane, and would hit it)
    const isAcross = traffic.lanes[o.lane].axis !== traffic.lanes[v.lane].axis;
    if (
      !isBooked &&
      isLong(v) &&
      turning &&
      isAcross &&
      o.lane !== v.plan.to &&
      isBehindLine(traffic, o) &&
      canBack(traffic, o)
    )
      continue;
    const theirs = isBooked ? wayOf(traffic, o) : [bodyNow(traffic, o)];
    if (mine.some((a) => theirs.some((b) => bodiesMeet(a, b, CLEARANCE)))) return false;
  }
  v.booked = { j, in: false };
  return true;
}
// Whether v's way through box j meets the way anyone else has booked through it.
function meetsBooked(traffic, v, j) {
  const mine = wayOf(traffic, v);
  return traffic.vehicles.some(
    (o) =>
      o !== v &&
      onRoad(o) &&
      o.booked &&
      isSameBox(o.booked.j.box, j.box) &&
      o.stopsFor !== v && // (one that already stands waiting for v to go does not count: v goes)
      o.waitsFor !== v &&
      mine.some((a) => wayOf(traffic, o).some((b) => bodiesMeet(a, b, CLEARANCE))),
  );
}
// Whether v, standing where it is, would be in the way that anyone else has booked through a box.
function inBookedWay(traffic, v) {
  const me = bodyNow(traffic, v);
  return traffic.vehicles.some(
    (o) =>
      o !== v &&
      o !== v.from &&
      o.booked &&
      onRoad(o) &&
      wayOf(traffic, o).some((b) => bodiesMeet(me, b, CLEARANCE)),
  );
}
// Where o's body goes before it can stop, braking now, on its lane or round its curve (none on a curved lane: it keeps to its own way there).
function stoppingWay(traffic, o) {
  const lane = traffic.lanes[o.lane];
  if (isCurved(lane)) return [];
  const [len, , width] = VEHICLES[o.type].size;
  const out = [];
  const stop = (o.v * o.v) / (2 * BRAKE) + CLEARANCE;
  // (round a turn, along its curve)
  const isRound = isOnTurn(traffic, o) || o.plan?.begun;
  const yaw = Math.atan2(headingOf(lane)[1], headingOf(lane)[0]);
  for (let d = 0; d <= stop + 1e-6; d += WAY_STEP) {
    const at = isRound ? curveSpot(traffic, { ...o, p: o.p + d, v: 1 }) : { ...laneSpot(lane, o.p + d), yaw };
    out.push({ x: at.x, y: at.y, yaw: at.yaw, hl: len / 2, hw: width / 2 });
  }
  return out;
}
// Whether o has room to back off a little along its lane: nobody close behind it there, nor coming down a ramp behind it.
const BACK_ROOM = 1; // tiles
function canBack(traffic, o) {
  const lane = traffic.lanes[o.lane];
  if (isCurved(lane) || o.p - o.len / 2 - BACK_ROOM < 0) return false;
  const isFree = onLane(traffic, o.lane).every(
    (q) =>
      q === o ||
      !onRoad(q) ||
      q.lane !== o.lane ||
      q.p >= o.p ||
      o.p - q.p >= (o.len + q.len) / 2 + BACK_ROOM,
  );
  const rear = laneSpot(lane, o.p - o.len / 2 - BACK_ROOM / 2);
  const isRampFree = (traffic.extras ?? []).every(
    (e) => Math.abs(e.x - rear.x) >= e.hx + BACK_ROOM / 2 || Math.abs(e.y - rear.y) >= e.hy + BACK_ROOM / 2,
  );
  return isFree && isRampFree;
}
// Whether o stands at the line of the next junction on its lane, not in it.
function isBehindLine(traffic, o) {
  const lane = traffic.lanes[o.lane];
  if (isCurved(lane)) return false;
  const next = nextJunction(lane, o.p + o.len / 2);
  return Boolean(
    next && next.j.offset !== null && next.d >= stopLine(next.j) - 0.2 && next.d < stopLine(next.j) + 4,
  );
}
// o's body where it is now: { x, y, yaw, hl, hw }.
function bodyNow(traffic, o) {
  const [len, , width] = VEHICLES[o.type].size;
  return { ...curveSpot(traffic, o), hl: len / 2, hw: width / 2 };
}
// The way o still has to go through the junction it has booked, or is coming to: its body every WAY_STEP of it, round its turn, or straight
// on until its tail is out of the box (cached for the step).
const WAY_STEP = 0.5;
const TURN_STEP = 0.25; // tiles an end of the vehicle moves at most between two steps of its way round a turn
function wayOf(traffic, o) {
  // (kept for the step while it stays where it was and means to go the same way)
  const known = traffic.rounds?.get(o);
  if (known && known.lane === o.lane && known.p === o.p && known.plan === o.plan && known.turned === o.turned)
    return known.out;
  const [len, , width] = VEHICLES[o.type].size;
  const lane = traffic.lanes[o.lane];
  const body = (spot) => ({ x: spot.x, y: spot.y, yaw: spot.yaw, hl: len / 2, hw: width / 2 });
  const out = [];
  const { plan, turned } = o;
  if (plan && plan.turn !== 'straight' && plan.at >= o.p) {
    const reach = plan.j.round
      ? zoneOf(plan.j.round) + 1
      : (plan.radius ?? turnRadius(o, plan) + axlesOf(o, plan));
    // a long vehicle round a tight corner swings its ends far for each step of its way
    const step = Math.min(WAY_STEP, (TURN_STEP * reach) / len);
    for (let d = Math.max(-reach, o.p - plan.at); d <= reach + len / 2; d += step)
      out.push(body(turnPose(traffic, o, d)));
  } else if (turned?.lane === o.lane && isOnTurn(traffic, o)) {
    const reach = turned.radius ?? turnRadius(o, turned) + axlesOf(o, turned);
    const step = Math.min(WAY_STEP, (TURN_STEP * reach) / len);
    for (let s = 0; s <= reach - (o.p - turned.entry) + len / 2; s += step)
      out.push(body(curveSpot(traffic, { ...o, p: o.p + s, v: 1 })));
  } else if (!isCurved(lane)) {
    const j = o.booked?.j ?? nextJunction(lane, o.p + len / 2)?.j ?? lane.junctions.find((b) => o.p < b.end);
    const yaw = Math.atan2(headingOf(lane)[1], headingOf(lane)[0]);
    // (round a roundabout, along the ring)
    const until = j?.round ? Math.max(j.end, travel(lane, (lane.axis === 'ns' ? j.round.cy : j.round.cx)) + zoneOf(j.round)) : j?.end; // prettier-ignore
    if (j)
      for (let p = o.p; p <= until + len / 2; p += WAY_STEP)
        out.push(body(j.round ? curveSpot(traffic, { ...o, p, v: 1 }) : { ...laneSpot(lane, p), yaw }));
  }
  if (!out.length) out.push(bodyNow(traffic, o));
  traffic.rounds?.set(o, { lane: o.lane, p: o.p, plan: o.plan, turned: o.turned, out });
  return out;
}
const BOOK_IDLE = 20; // steps
// Each step: a booking ends once the vehicle is out of the box, and anyone found in a box without one (they came onto the road there)
// has one, so the others keep clear of them.
function keepBookings(traffic) {
  for (const o of traffic.vehicles) {
    if (!onRoad(o)) {
      o.booked = null;
      continue;
    }
    if (o.booked) {
      const isIn = touchesBox(traffic, o, o.booked.j.box);
      if (isIn) o.booked.in = true;
      else if (o.booked.in) o.booked = null;
      // one who booked but stands short of the box, held up by something else, gives the way up for now and books it again later
      else if (o.v < STOPPED && (o.booked.idle = (o.booked.idle ?? 0) + 1) > BOOK_IDLE) o.booked = null;
      continue;
    }
    const lane = traffic.lanes[o.lane];
    if (isCurved(lane)) continue;
    if (o.plan && o.plan.turn !== 'straight' && !o.plan.go && o.plan.at >= o.p) continue; // it books its turn itself (room)
    const j = lane.junctions.find(
      (b) => b.offset !== null && o.p + o.len / 2 > b.start && o.p - o.len / 2 < b.end,
    );
    if (j && touchesBox(traffic, o, j.box)) o.booked = { j, in: true };
  }
}
// Whether o's body, where it is drawn, covers any of box (map tiles).
function touchesBox(traffic, o, box) {
  const { x, y, yaw } = curveSpot(traffic, o);
  const [len, , width] = VEHICLES[o.type].size;
  const [c, n] = [Math.abs(Math.cos(yaw)), Math.abs(Math.sin(yaw))];
  const [hx, hy] = [(c * len + n * width) / 2, (n * len + c * width) / 2];
  return x + hx > box.x0 && x - hx < box.x1 && y + hy > box.y0 && y - hy < box.y1;
}
// Where v is drawn at `d` tiles past the point where the lanes of its planned turn cross (curveSpot).
function turnPose(traffic, v, d) {
  const { plan } = v;
  if (d < 0)
    return curveSpot(traffic, { ...v, p: plan.at + d, v: 1, plan: { ...plan, begun: true }, turned: null });
  const turned = { ...plan, lane: plan.to, lag: 0, dir: headingOf(traffic.lanes[v.lane]) };
  const rounding = plan.j.round ? roundingFrom(plan, traffic.lanes[v.lane]) : v.rounding;
  return curveSpot(traffic, { ...v, lane: plan.to, p: plan.entry + d, v: 1, plan: null, turned, rounding });
}
// Whether anyone stands within v's body drawn at `pose`.
function someoneAt(traffic, { x, y, yaw }, v, people) {
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  const [len, , width] = VEHICLES[v.type].size;
  return people.some((p) => {
    const [dx, dy] = [p.x - x, p.y - y];
    return Math.abs(dx * cos + dy * sin) < len / 2 + FEET && Math.abs(dy * cos - dx * sin) < width / 2 + FEET;
  });
}

function advance(traffic, v, moved, people = []) {
  const lane = traffic.lanes[v.lane];
  const plan = v.plan;
  if (plan && plan.turn !== 'straight') {
    const toTurn = plan.at - v.p;
    // over the line the turn is the driver's: it was clear when they set off (room), and they drive it through
    // (one who only came onto the road past the line, as off a ramp, was checked when it made up its mind: decide, rampPlan)
    if (!plan.go && v.booked?.j === plan.j && v.p + v.len / 2 > plan.j.start - stopLine(plan.j) + 0.15)
      plan.go = true;
    // steers into it (curveSpot) while it can turn; held up, it waits straight in its lane
    // (nor does it cut a corner where someone stands off the kerb: it turns sharp then, out in the road)
    const isNear = toTurn >= 0 && toTurn <= (plan.radius ?? turnRadius(v, plan) + axlesOf(v, plan));
    // round a bend there is no other way: it follows the road also when held up; nor once it has set off on its turn: it stays on its
    // curve whatever comes, and waits there if it must (roundTheTurn)
    plan.begun =
      isNear &&
      (plan.radius !== undefined ||
        plan.go ||
        (plan.begun && isSweeping(v)) || // once on its curve a long vehicle stays there
        (!(plan.turn === 'right' && someoneOffKerb(traffic, v, people)) &&
          (plan.begun || !someoneOnCurve(traffic, v, people)) &&
          turnNow(traffic, v, people) !== null));
    // (one standing right at its turn point, as off a ramp, turns only once it may drive on: room)
    if (toTurn >= 0 && toTurn <= moved + 1e-6 && (plan.go || moved > 1e-9)) {
      // half-way round it is past anyone coming the other way: they wait for it (clearAhead)
      const p = turnNow(traffic, v, people, Math.max(0, moved - toTurn), plan.go ? -Infinity : YIELD);
      if (p !== null) {
        const { to, entry, radius, kerb, sweep, over } = plan;
        // the rules land it further on than it has driven: it is drawn that far behind (`lag`), on the curve, and makes it up (easeDrawn)
        const lag = Math.max(0, p - entry - (moved - toTurn));
        const turned = plan.begun
          ? { lane: to, entry, radius, kerb, sweep, over, lag, turn: plan.turn, dir: headingOf(lane) }
          : null;
        if (plan.j.round) v.rounding = roundingFrom(plan, lane);
        Object.assign(v, { lane: plan.to, p, plan: null, turned });
        return;
      }
      if (plan.go || (plan.begun && isSweeping(v) && !plan.mustTurn)) {
        v.p = plan.at;
        v.v = 0;
        return;
      }
      if (plan.mustTurn) {
        // the road ends past this junction: wait, and after a while try turning the other way instead (never on
        // into the dead end, where the vehicle would stand in the junction box and hold up the crossing road)
        v.p = plan.at;
        v.v = 0;
        plan.wait = (plan.wait ?? 0) + 1;
        const other =
          !(plan.begun && isSweeping(v)) &&
          plan.wait >= 60 &&
          turnFor(traffic, v, plan.j, plan.turn === 'left' ? 'right' : 'left', false);
        if (other && other.at >= v.p) v.plan = { j: plan.j, mustTurn: true, wait: 0, ...other };
        else if (plan.wait >= 60) plan.wait = 0;
        return;
      }
      if (exitFull(traffic, v, v.lane, plan.at)) {
        // no room to go straight on instead: wait here for the turn, not in the way of the crossing road further on
        v.p = plan.at;
        v.v = 0;
        return;
      }
      v.plan = { j: plan.j, turn: 'straight' };
    }
  }
  const on = goingOn(lane, v.p);
  v.p += moved;
  if (on && v.p >= on.at)
    Object.assign(v, {
      lane: traffic.lanes.indexOf(on.lane),
      p: on.p + v.p - on.at,
      plan: null,
      turned: null,
    });
  else if (v.p - v.len / 2 >= lane.length) goOff(traffic, v);
}

// A vehicle that has driven off the map: one that parks takes a free bay in the outermost ring of streets (far off,
// in the haze) and later pulls out from there; anything else waits off the map and drives back in at its edge.
function goOff(traffic, v) {
  const ring = (bay) =>
    Math.max(
      Math.abs(Math.floor(bay.x / W) - traffic.rings),
      Math.abs(Math.floor(bay.y / H) - traffic.rings),
    );
  if (PARKS.has(v.type))
    for (const park of traffic.parks ?? []) {
      const bay = park.bays.find((b) => ring(b) === traffic.rings && !bayTaken(traffic, b));
      if (bay) {
        Object.assign(v, { off: false, parked: { bay, park, until: null }, trip: null, plan: null, v: 0 });
        return;
      }
    }
  v.off = true;
}

// At the end of a road that goes nowhere (only someone already on it when it was cut off gets here): nobody turns
// round; they stand there a while and leave the street.
function standAtEnd(traffic, v) {
  if (v.plan && v.plan.turn !== 'straight' && v.plan.at >= v.p - 0.05) return;
  const lane = traffic.lanes[v.lane];
  // at a ramp's foot everyone but a bicycle waits to go up it (no bicycles on highways)
  const atFoot = lane.upAt !== undefined && Math.abs(v.p - lane.upAt) < 0.5;
  if (atFoot && v.type !== 'bicycle') return;
  if (!atFoot && runAhead(lane, v.p + v.len / 2) > 0.1) return;
  v.stuck = (v.stuck ?? 0) + 1;
  if (v.stuck <= STUCK_STEPS) return;
  v.stuck = 0;
  goOff(traffic, v);
}
const STUCK_STEPS = 300; // steps (30 s) a vehicle stands at a road's end
const EDGE_ROOM = 3; // tiles a vehicle coming in needs before a junction's line to stop for it

// A vehicle off the street now and then drives in again at the start of a lane that has room for it.
function comeBack(traffic, v, step) {
  if (v.r() >= ENTER_RATE * step) return;
  const li = Math.floor(v.r() * traffic.lanes.length);
  const p = -v.len / 2; // just outside the edge, driving in
  if (traffic.lanes[li].isFed || !goesOn(traffic, li, 0, v.type) || !fits(traffic, li, p, v.len + GAP, v))
    return;
  // nor where a junction starts right at the edge: it would come in past its line, into the box, unseen by whoever is on their way
  // round a turn there
  const j = traffic.lanes[li].junctions[0];
  if (j && j.offset !== null && j.start - stopLine(j) < v.len + EDGE_ROOM) return;
  Object.assign(v, { lane: li, p, v: v.top / 2, off: false, plan: null, turned: null });
  v.trip = PARKS.has(v.type) ? pickTrip(traffic, v, li, p) : null;
}

// A place given in street tiles ({ axis, across, along }) in the traffic's own map (see `origin`).
function shifted(traffic, link) {
  const [ox, oy] = traffic.origin ?? [0, 0];
  const [a, b] = link.axis === 'ns' ? [ox, oy] : [oy, ox];
  return { ...link, across: link.across + a, along: link.along + b };
}

// Where a highway ramp meets the roads (game/highwayTraffic.js), in this traffic's map: the ground lane its foot
// stands on ({ axis, dir, across, along } in street tiles), the place on that lane, and the junction box it is in.
// null when the foot is off this map.
export function rampFoot(traffic, link) {
  if (!traffic?.lanes?.length || !link) return null;
  const { axis, dir, across, along } = shifted(traffic, link);
  const li = traffic.lanes.findIndex(
    (l) => l.axis === axis && l.dir === dir && l.tile === Math.floor(across),
  );
  if (li < 0) return null;
  const lane = traffic.lanes[li];
  const p = travel(lane, along);
  if (p < 0 || p >= lane.length) return null;
  return { li, p, j: lane.junctions.find((b) => p >= b.start && p < b.end) ?? null };
}

// The ground under the low end of a ramp is the ramp: no ground vehicle drives there. For a ramp coming down onto
// lane li at p, the lane's tiles back along it for `under` tiles are closed (those in a junction box stay open); for
// one going up from it, the foot stops everyone on the lane until the ramp takes them (upAt), so nobody drives on
// under it. Vehicles standing there go off.
export function closeUnderRamp(traffic, foot, under, up) {
  const lane = traffic.lanes[foot.li];
  if (up) lane.upAt = foot.p;
  traffic.ways = null; // the lanes that lead on change
  const [from, to] = up ? [foot.p, foot.p + under] : [foot.p - under, foot.p];
  if (!up)
    for (let k = Math.max(0, Math.floor(from)); k < Math.min(lane.length, Math.ceil(to)); k++)
      if (!inJunction(lane, k + 0.5) && k + 0.5 < foot.p) lane.open[k] = false;
  for (const v of traffic.vehicles)
    if (
      onRoad(v) &&
      v.lane === foot.li &&
      v.p > from - v.len / 2 &&
      v.p < to + v.len / 2 &&
      !(up && v.p <= foot.p)
    )
      goOff(traffic, v);
}

// Whether a vehicle of `type` coming down a ramp into the junction box at its foot may drive in now: green for its
// road, nobody from the crossing road in the box, and room to land on the lane at the foot.
// `from` is the vehicle on the ramp (its own body among traffic.extras doesn't count).
export function mayJoin(traffic, foot, type, from = null) {
  const lane = traffic.lanes[foot.li];
  if (foot.j && signalAt(foot.j.offset, traffic.t ?? 0)[lane.axis] !== 'green') return false;
  const ghost = { type, lane: foot.li, p: foot.p, len: VEHICLES[type].size[0], v: 0, from };
  if (foot.j && crossingInBox(traffic, ghost, foot.j)) return false;
  return roomAhead(traffic, foot.li, foot.p, ghost.len) && bodyClear(traffic, ghost, foot.li, foot.p);
}

// Whether vehicles coming down a ramp have somewhere to drive to from its foot (goesOn).
export function footLeadsOn(traffic, foot, type) {
  const lane = traffic.lanes[foot.li];
  if (!foot.j) return goesOn(traffic, foot.li, foot.p, type);
  const ghost = { type, lane: foot.li, p: foot.p };
  if (!lane.open[Math.floor(foot.p)]) return false;
  return (
    straightFor(traffic, ghost, foot.j) ||
    ['left', 'right'].some((turn) => (turnFor(traffic, ghost, foot.j, turn, false)?.at ?? -1) >= foot.p)
  );
}

// Room for a vehicle of length len to stand at p on lane li: a gap to anyone ahead (those behind keep their own gap).
const roomAhead = (traffic, li, p, len) =>
  traffic.vehicles.every((o) => !onRoad(o) || o.lane !== li || o.p < p || o.p - p >= (len + o.len) / 2 + GAP);

// Whether a vehicle of length len can come alongside lane li at p: nobody there, and nobody coming up behind who
// would reach it within a second.
export function laneGap(traffic, li, p, len) {
  (traffic.joins ??= new Map()).set(li + ':' + p, { li, p }); // where ramps come down (isJoinedSoon)
  return isGap(traffic, li, p, len);
}
function isGap(traffic, li, p, len) {
  return traffic.vehicles.every((o) => {
    if (!onRoad(o) || o.lane !== li) return true;
    const need = (len + o.len) / 2 + GAP;
    return o.p >= p ? o.p - p >= need : p - o.p >= need + o.v;
  });
}

// A vehicle coming down a ramp joins the street's traffic at the foot, on the ground lane, and goes on from the
// junction box there as a driver on that lane would: straight on where the road goes on, or turning left or right
// (always turning where it doesn't). It takes the place of a vehicle of the same type waiting off the street, so the
// views' vehicle counts stay as they were. Returns the vehicle on the road, or null when there is no room yet (wait).
export function landFromRamp(traffic, foot, type, speed = 0, from = null) {
  const ghost = { type, lane: foot.li, p: foot.p, len: VEHICLES[type].size[0], v: 0, from };
  // one already let into the junction box stands where it lands: nobody it could newly touch there
  const standsThere = Boolean(foot.j && from?.joining);
  if (!roomAhead(traffic, foot.li, foot.p, ghost.len)) return null;
  if (!standsThere && !bodyClear(traffic, ghost, foot.li, foot.p)) return null;
  // nor in the way someone has booked through the box, round their turn or straight on
  // (one let in too: someone may have booked their way across the foot before it came down this low)
  if (foot.j && inBookedWay(traffic, ghost)) return null;
  let v =
    traffic.vehicles.find((o) => o.off && o.type === type) ??
    traffic.vehicles.find((o) => o.off && o.type !== 'bicycle');
  if (!v) {
    v = newVehicle(type, Math.random, hs(`ramp:${traffic.vehicles.length}:${foot.li}:${foot.p}`));
    traffic.vehicles.push(v);
  }
  if (v.type !== type) {
    // a stand-in of another type becomes the vehicle that came down: its type, size and speed
    const { size, speed: top } = VEHICLES[type];
    Object.assign(v, { type, len: size[0], top: top * (0.85 + v.r() * 0.15) });
  }
  if (from?.colour) v.colour = from.colour;
  Object.assign(v, {
    lane: foot.li,
    p: foot.p,
    v: Math.min(speed, v.top),
    off: false,
    plan: null,
    trip: null,
    turned: null,
    aside: 0,
    booked: null,
  });
  if (foot.j) {
    v.plan = rampPlan(traffic, v, foot.j);
    mayTurnNow(traffic, v, traffic.people ?? []);
  }
  v.drawn = curveSpot(traffic, { ...v, plan: null }); // where it came down: it steers into its turn from there
  return v;
}

function rampPlan(traffic, v, j) {
  const continues = straightFor(traffic, v, j);
  const turnsOff = (strict) =>
    ['right', 'left']
      .map((turn) => turnFor(traffic, v, j, turn, strict))
      .filter((target) => target && target.at >= v.p);
  // from the lane on that side if there is a turn from it: ramps come down side by side, and a driver cutting across
  // the next one's foot would wait for the vehicle there, and that one for them
  let turns = turnsOff(true);
  if (!turns.length && !continues) turns = turnsOff(false);
  if (continues && (!turns.length || v.r() < 0.5)) return { j, turn: 'straight' };
  if (!turns.length) return { j, turn: 'straight' }; // nowhere to turn
  return { j, mustTurn: !continues, wait: 0, ...turns[Math.floor(v.r() * turns.length)] };
}

// A vehicle coming to the foot of an ascending ramp (lane.upAt) drives up it: it leaves the street's traffic, and the
// highway puts the same vehicle on the ramp, where it is, still moving. Returns { type, colour, v, behind } (tiles
// short of the foot) or null when nobody is there.
const TAKE_UP_FROM = 1.2; // tiles before the foot: a driver braking for it there still goes at about 30 km/h
export function takeFromGround(traffic, link) {
  const v = nextUp(traffic, link);
  if (!v) return null;
  const behind = Math.max(0, rampFoot(traffic, link).p - v.p);
  v.off = true;
  return { type: v.type, colour: v.colour, v: v.v, behind };
}
// The vehicle at the foot of an ascending ramp that is next to go up it, or null.
export function nextUp(traffic, link) {
  const foot = rampFoot(traffic, link);
  if (!foot) return null;
  if (link.isAside) (traffic.asides ??= new Map()).set(foot.li + ':' + foot.p, foot); // for those a lane further in (changeLane)
  const v = traffic.vehicles.find(
    (o) =>
      onRoad(o) &&
      o.lane === foot.li &&
      o.p <= foot.p + 0.15 &&
      foot.p - o.p <= TAKE_UP_FROM &&
      o.type !== 'bicycle' &&
      (!link.isAside || turnsUp(o, foot)),
  );
  return v ?? null;
}

// Whether v takes the ramp that leaves its lane at `foot` while the road runs on beside it (`isAside`): some do, never one whose
// car park is on that road. Each driver makes up their mind once, coming to it; where the ramp is full they drive on.
const ASIDE_SHARE = 0.5;
function turnsUp(v, foot) {
  const at = foot.li + ':' + foot.p;
  if (v.ramp?.at !== at) {
    v.ramp = { at, isTaken: v.trip?.gate.li !== foot.li && v.r() < ASIDE_SHARE };
  }
  return v.ramp.isTaken;
}

// Where three lanes or more go the same way drivers change lane between junctions: to the one beside the kerb for a ramp they mean to
// take, now and then for no reason one can see, so that all lanes are used. Only with a clear gap in both lanes, as for that while
// they are in both. The rules move them at once; `aside` is how far off they are still drawn, to their right, and `leaves` the lane they are
// still partly in.
const CHANGES = 0.04; // chances a second
const FOR_RAMP = [6, 34]; // tiles before a ramp
const CLEAR_OF_BOX = 6; // tiles from a junction
const DRIFT = 0.7; // tiles a second across
function changeLane(traffic, v, step) {
  if (v.plan || v.aside || v.turned?.lag || v.v < 1.5) return;
  const lane = traffic.lanes[v.lane];
  if (lane.sameWay.length < 3) return;
  const foot = rampFor(traffic, v, lane);
  if (!foot && v.r() >= CHANGES * step) return;
  const tile = Math.floor(v.p);
  const [from, to] = [v.p - v.len / 2 - CLEAR_OF_BOX / 2, v.p + v.len / 2 + CLEAR_OF_BOX];
  if (lane.junctions.some((j) => j.start < to && j.end > from)) return;
  const same = lane.sameWay.filter((o) => o.open[tile]);
  if (same.length < 3) return;
  const by = foot ? traffic.lanes[foot.li].tile - lane.tile : v.r() < 0.5 ? 1 : -1;
  const next = same.find((o) => o.tile === lane.tile + by);
  if (!next || next.upAt !== undefined || lane.upAt !== undefined) return;
  const li = traffic.lanes.indexOf(next);
  for (let k = Math.floor(from); k <= to; k++) if (k >= 0 && k < next.length && !next.open[k]) return;
  if (!goesOn(traffic, li, v.p, v.type)) return;
  const others = { ...traffic, byLane: null, vehicles: traffic.vehicles.filter((o) => o !== v) };
  if (!isGap(others, li, v.p, v.len + GAP) || !isGap(others, v.lane, v.p, v.len + GAP)) return;
  // nor with someone slower ahead that it would come up to before it is out of their lane
  const isSoonAt = (o) => o.p > v.p && o.p - v.p - (v.len + o.len) / 2 - GAP < (v.v - o.v) / DRIFT;
  if (onLane(traffic, v.lane).some((o) => o !== v && onRoad(o) && o.lane === v.lane && isSoonAt(o))) return;
  const [dx, dy] = headingOf(lane);
  v.leaves = v.lane;
  v.lane = li;
  v.aside = -by * (lane.axis === 'ns' ? -dy : dx);
  v.trip = v.trip && PARKS.has(v.type) ? v.trip : null;
}
// The ramp up beside the road that v means to take from the lane beside its own, if it comes soon.
function rampFor(traffic, v, lane) {
  for (const foot of traffic.asides?.values() ?? []) {
    const kerb = traffic.lanes[foot.li];
    if (!isSameRoad(kerb, lane) || kerb.dir !== lane.dir || Math.abs(kerb.tile - lane.tile) !== 1) continue;
    const far = foot.p - v.p;
    if (far > FOR_RAMP[0] && far < FOR_RAMP[1] && v.type !== 'bicycle' && turnsUp(v, foot)) return foot;
  }
  return null;
}

// How fast v may go for the turn it is coming to or driving round, slowing down for it in time: no faster than its passengers would like
// (a long vehicle gentler than a car), and no faster than it can swing its nose round, so it always faces the way it goes and never
// slides sideways round a corner.
const SIDEWAYS = 0.9; // tiles/s² (2.7 m/s²), a bus or a truck…
const CAR_SIDEWAYS = 2.4; // …and anything smaller (7.2 m/s², a brisk turn)
const ON_ARC = Math.PI / 4; // a turn's quarter circle is that share of the way the rules count for it (onCurve)
const SWING = 0.8; // of the fastest it may turn its nose (TURN_RATE), with room to spare
function turnSpeed(v, traffic = null) {
  const round = traffic ? ringSpeed(traffic, v) : Infinity;
  if (round < Infinity) return round;
  const { plan, turned } = v;
  const long = isLong(v);
  const speed = (way) => {
    const r = way.radius ?? turnRadius(v, way);
    const comfort = Math.sqrt((long ? SIDEWAYS : CAR_SIDEWAYS) * r) / ON_ARC;
    const swing = (SWING * (long ? LONG_TURN_RATE : TURN_RATE) * r) / ON_ARC;
    return Math.max(long ? 1.2 : 1.5, Math.min(comfort, swing));
  };
  if (turned?.lane === v.lane) {
    const reach = (turned.radius ?? turnRadius(v, turned) + axlesOf(v, turned)) + (turned.lag ?? 0);
    if (v.p - turned.entry < reach) return speed(turned);
  }
  if (!plan || plan.turn === 'straight' || plan.at < v.p) return Infinity;
  const before = Math.max(0, plan.at - v.p - (plan.radius ?? turnRadius(v, plan) + axlesOf(v, plan)));
  return Math.sqrt(speed(plan) ** 2 + BRAKE * before);
}

// Runs the traffic from time t for dt seconds. `people` are characters on the map ({ x, y } tile centres).
export function stepTraffic(traffic, t, dt, streetPeople = []) {
  const [ox, oy] = traffic.origin ?? [0, 0];
  const people = streetPeople.map(({ x, y }) => ({ x: x + ox, y: y + oy }));
  traffic.people = streetPeople; // for drivers on the ramps (highwayTraffic.js)
  for (let done = 0; done < dt; done += MAX_DT) {
    const step = Math.min(MAX_DT, dt - done);
    traffic.t = t + done;
    traffic.near = nearBoxes(traffic);
    traffic.nearAt = gridOf(traffic.near);
    traffic.waitedOn = waitedOnBy(traffic);
    traffic.rounds = new Map(); // wayOf
    keepBookings(traffic);
    traffic.byLane = traffic.lanes.map(() => []);
    for (const v of traffic.vehicles) if (onRoad(v)) traffic.byLane[v.lane].push(v);
    traffic.letIn = lettingIn(traffic);
    traffic.leaving = traffic.vehicles.filter((v) => v.aside);
    for (const v of traffic.vehicles) {
      const was = onRoad(v) ? v.lane : null;
      stepVehicle(traffic, v, t + done, step, people);
      const now = onRoad(v) ? v.lane : null;
      if (now === was) continue;
      if (was !== null) traffic.byLane[was].splice(traffic.byLane[was].indexOf(v), 1);
      if (now !== null) traffic.byLane[now].push(v);
    }
    traffic.byLane = null; // whatever comes between steps does not keep it up
    traffic.rounds = null;
  }
}
// The bus stops on the kerb lanes of the main roads (busStops.js): `lane.busStops` [{ at (where a bus's nose stops, along the lane),
// stop }], nearest first along the way it runs.
function addBusStopsTo(lanes, frame, cols, rows) {
  if (!frame.wrap) return;
  for (const stop of busStopsIn(frame.base, frame.gx0, frame.gy0, cols, rows)) {
    const [axis, tile, start] =
      stop.axis === ROAD_EVERY_X
        ? ['ns', stop.kerb - frame.gx0, frame.gy0]
        : ['ew', stop.kerb - frame.gy0, frame.gx0];
    const lane = lanes.find((l) => l.axis === axis && l.tile === tile && l.dir === stop.dir);
    if (!lane) continue;
    const at = travel(lane, stop.head - start) - BAY_NOSE;
    const k = Math.floor(at);
    if (k < 0 || k >= lane.length || !lane.open[k]) continue;
    (lane.busStops ??= []).push({ at, stop });
  }
  for (const lane of lanes) lane.busStops?.sort((a, b) => a.at - b.at);
}
const BAY_NOSE = 0.3; // tiles a bus's nose stands back from its bay's front
const BUS_DWELL = { stop: [6, 14], station: [12, 26] }; // seconds a bus stands at a stop while people get off and on

// A bus stands at each stop on its lane while people get off and on (`v.atStop` { stop, since, until } meanwhile, for busLife.js).
// How far it may go on before the next.
function atBusStop(traffic, v, t) {
  if (v.type !== 'bus') return Infinity;
  const lane = traffic.lanes[v.lane];
  if (!lane?.busStops) return Infinity;
  const front = v.p + v.len / 2;
  if (v.bus?.lane !== v.lane)
    v.bus = { lane: v.lane, done: lane.busStops.filter(({ at }) => at < front - 0.5).length };
  const next = lane.busStops[v.bus.done];
  if (!next) return Infinity;
  if (next.at - front > 0.05) return next.at - front;
  if (!v.atStop) {
    const [lo, hi] = BUS_DWELL[next.stop.kind];
    v.atStop = { stop: next.stop, since: t, until: t + lo + v.r() * (hi - lo) };
  }
  if (t < v.atStop.until) return 0;
  v.atStop = null;
  v.bus.done++;
  return atBusStop(traffic, v, t);
}

// A station's lanes (portStations.js) have stops at its kerbs: a vehicle stands at each for a few seconds, dropping people off on the
// way in and picking others up on the way out. How far it may go on before the next.
function atKerb(traffic, v, t) {
  const lane = traffic.lanes[v.lane];
  if (!lane.stops) return Infinity;
  // coming onto the lane, or starting on it: the stops already behind it are done
  if (v.kerb?.lane !== lane.id)
    v.kerb = { lane: lane.id, done: lane.stops.filter((at) => at < v.p - 0.5).length, until: null };
  const kerb = v.kerb;
  const at = lane.stops[kerb.done];
  if (at === undefined) return Infinity;
  if (at - v.p > 0.05) return at - v.p;
  kerb.until ??= t + KERB_DWELL[0] + v.r() * (KERB_DWELL[1] - KERB_DWELL[0]);
  if (t < kerb.until) return 0;
  Object.assign(kerb, { done: kerb.done + 1, until: null });
  return atKerb(traffic, v, t);
}
function stepVehicle(traffic, v, t, step, people) {
  if (v.off) {
    v.aside = 0; // it comes back in a lane of its own
    return comeBack(traffic, v, step);
  }
  if (v.parked) return leave(traffic, v, t);
  decide(traffic, v, people);
  if (v.aside) v.aside = Math.sign(v.aside) * Math.max(0, Math.abs(v.aside) - DRIFT * step);
  else changeLane(traffic, v, step);
  const limit = Math.min(room(traffic, v, t, people), atKerb(traffic, v, t), atBusStop(traffic, v, t));
  if (backsOff(traffic, v, step, limit)) return;
  v.v = Math.min(v.v + ACCEL * step, v.top, turnSpeed(v, traffic), Math.sqrt(2 * BRAKE * limit));
  advance(traffic, v, Math.min(v.v * step, limit), people);
  if (v.off) return;
  if (v.trip && v.lane === v.trip.gate.li && Math.abs(v.p - v.trip.gate.p) <= AT_GATE) arrive(traffic, v, t);
  else standAtEnd(traffic, v);
}

// Someone who came along after a driver had set off on a turn, and stopped right in its way: the turner waits for them, and they for
// the turner, for good. After a moment they back off along their lane, slowly, as far as the one behind them lets them, until the turn
// is free again.
const BACK_AFTER = 5; // steps
const FREE_AHEAD = 0.3; // tiles of room ahead in which one standing in a booked way drives on out of it rather than back
const isWaitingTurner = (traffic, o) =>
  o.v < STOPPED && onRoad(o) && (isCommitted(o) || isOnTurn(traffic, o));
// who each turner standing on its curve waits for (pathClear), as the step begins
function waitedOnBy(traffic) {
  const out = new Map();
  for (const o of traffic.vehicles) if (o.waitsFor && isWaitingTurner(traffic, o)) out.set(o.waitsFor, o);
  return out;
}
const BACK_SPEED = 0.5; // tiles a second
const YIELD_FOR = 60; // steps at most that one who backed off waits for the turner to get round
function backsOff(traffic, v, step, limit = 0) {
  const lane = traffic.lanes[v.lane];
  const waits = (o) => o?.waitsFor === v && isWaitingTurner(traffic, o);
  // once it has begun to back off it goes on until the turner can go round, and only then drives on again
  if (v.yields && !waits(v.yields)) {
    // the turner drives on round: v stays where it backed off to until it is out of the way, or it would drive back into it
    const turner = v.yields;
    const isRound = onRoad(turner) && (isCommitted(turner) || isOnTurn(traffic, turner));
    if (isRound && v.yieldsFor > 0) {
      v.yieldsFor--;
      v.v = 0;
      return true;
    }
    v.yields = null;
  }
  if (v.v >= STOPPED || isCurved(lane) || isCommitted(v)) {
    v.backing = 0;
    v.stuckBack = false;
    return false;
  }
  const waitedOn = traffic.waitedOn?.get(v);
  const turner = v.yields ?? (waits(v.stopsFor) ? v.stopsFor : waits(waitedOn) ? waitedOn : undefined);
  // …and so does whoever stands right behind one who backs off, to make room for them
  const ahead = onLane(traffic, v.lane).find(
    (o) =>
      o !== v &&
      onRoad(o) &&
      o.lane === v.lane &&
      o.p > v.p &&
      o.p - v.p < (v.len + o.len) / 2 + GAP + BACK_ROOM &&
      o.backing > BACK_AFTER &&
      o.stuckBack,
  );
  // …and whoever stands in the way still to come of a long vehicle's turn (it sweeps over the line of the road it turns into)
  const [len, , width] = VEHICLES[v.type].size;
  const body = (p) => ({ ...curveSpot(traffic, { ...v, p }), hl: len / 2, hw: width / 2 });
  const now = body(v.p);
  const around = nearby(traffic, now.x, now.y, v.len + 1);
  const inWay =
    !v.booked &&
    around.some(
      (b) => b.claim && b.o.lane !== v.lane && b.o.plan?.to !== v.lane && bodiesMeet(now, b.body, CLEARANCE),
    );
  // (standing in someone's way still to come with room ahead, it drives on out of it instead)
  const isStuck = limit < FREE_AHEAD;
  const isStandOff =
    v.v < STOPPED && !isCurved(lane) && !isCommitted(v) && Boolean(turner || ((ahead || inWay) && isStuck));
  v.backing = isStandOff ? (v.backing ?? 0) + 1 : 0;
  v.stuckBack = false;
  if (v.backing <= BACK_AFTER) return false;
  if (turner) [v.yields, v.yieldsFor] = [turner, YIELD_FOR];
  v.v = 0;
  const back = v.p - BACK_SPEED * step;
  const isFree = onLane(traffic, v.lane).every(
    (o) =>
      o === v || !onRoad(o) || o.lane !== v.lane || o.p >= v.p || back - o.p >= (v.len + o.len) / 2 + GAP / 2,
  );
  // nor into anyone behind it, on its lane or on their way round a turn onto it
  const then = body(back);
  // (one it touches already, as the turner it makes room for, it can only get further from; nobody else it comes close to)
  const isClear = around.every(
    (b) => b.claim || b.o === v || bodiesMeet(now, b.body) || !bodiesMeet(then, b.body, CLEARANCE),
  );
  if (isFree && isClear && back - v.len / 2 >= 0) v.p = back;
  else v.stuckBack = true;
  return true;
}

// Where vehicle v is on the traffic's own map: its centre in tile units and the way it faces ([dx, dy], one of the
// four axes). Vehicles driving in or out may stand partly past the map's edge; check `v.off` before drawing.
// streetSpot gives the same in the current street's tiles (negative or past its size in a neighbour).
export function vehicleSpot(traffic, v) {
  if (v.parked) {
    const { cx, cy, dir } = v.parked.bay;
    return { x: cx, y: cy, dir };
  }
  return laneSpot(traffic.lanes[v.lane], v.p);
}

function laneSpot(lane, p) {
  if (isCurved(lane)) return curvePoint(lane, p);
  const along = coordOf(lane, p),
    across = lane.tile + 0.5;
  const [x, y] = lane.axis === 'ns' ? [across, along] : [along, across];
  return { x, y, dir: headingOf(lane) };
}

const headingOf = (lane) => (lane.axis === 'ns' ? [0, lane.dir] : [lane.dir, 0]);

// Roundabouts (roundabouts.js): the rules move a vehicle along its lanes as at any crossing, with the lights, but from zoneOf before the
// middle to as far past it, it is drawn round the ring: keeping the island on its left, in through its lane's side of the arm and
// out along the lane it turns into. How far right of the roundabout's middle the line of `lane` runs, going its way.
const offsetOf = (lane, { cx, cy }) =>
  lane.axis === 'ns' ? (lane.tile + 0.5 - cx) * -lane.dir : (lane.tile + 0.5 - cy) * lane.dir;
// What a driver who turned at a roundabout keeps of the way in, to be drawn round the ring on the way out.
const roundingFrom = (plan, lane) => ({ j: plan.j, lane: plan.to, from: headingOf(lane), inOff: offsetOf(lane, plan.j.round) }); // prettier-ignore
// Where v is on the ring of a roundabout it is going round: { round, path, d } (d: how far along `path`), or null.
function onRing(traffic, v) {
  const lane = traffic.lanes[v.lane];
  if (!lane?.junctions?.some((j) => j.round) || isCurved(lane)) return null;
  const along = coordOf(lane, v.p);
  for (const j of lane.junctions) {
    const { round } = j;
    if (!round) continue;
    const past = (along - (lane.axis === 'ns' ? round.cy : round.cx)) * lane.dir;
    const zone = zoneOf(round);
    if (Math.abs(past) >= zone) continue;
    const heading = headingOf(lane);
    const own = offsetOf(lane, round);
    let way = { from: heading, inOff: own, to: heading, outOff: own }; // straight over
    const { plan, rounding } = v;
    if (plan?.j === j && plan.turn !== 'straight' && plan.at >= v.p) {
      const to = traffic.lanes[plan.to];
      way = { from: heading, inOff: own, to: headingOf(to), outOff: offsetOf(to, round) };
    } else if (rounding?.j === j && rounding.lane === v.lane) way = { ...rounding, to: heading, outOff: own };
    const long = isLong(v);
    const id = `${round.cx},${round.cy}:${way.from}:${way.to}:${way.inOff}:${way.outOff}:${long}`;
    traffic.ringPaths ??= new Map();
    if (!traffic.ringPaths.has(id))
      traffic.ringPaths.set(id, ringPath(round.cx, round.cy, round, way.from, way.to, way.inOff, way.outOff, long)); // prettier-ignore
    const path = traffic.ringPaths.get(id);
    return { round, path, past, d: ringAlong(path, past) };
  }
  return null;
}
function ringSpot(traffic, v) {
  const ring = onRing(traffic, v);
  if (!ring) return null;
  const { path, d } = ring;
  if (!isLong(v)) return ringPose(path, d);
  // a bus or a truck keeps both axles on the ring, its middle on its way round (it would cut over the island's kerb else)
  const axle = v.len * AXLE.left;
  const [front, rear, mid] = [ringPose(path, d + axle), ringPose(path, d - axle), ringPose(path, d)];
  return { x: mid.x, y: mid.y, yaw: Math.atan2(front.y - rear.y, front.x - rear.x) };
}
// How fast v may go by the ring it is on or coming to: round it at ROUND_SPEED, however far the rules count for the way round.
const ROUND_SPEED = { car: 2.6, long: 1.8 }; // tiles a second, about 28 and 19 km/h
function ringSpeed(traffic, v) {
  const ring = onRing(traffic, v);
  const lane = traffic.lanes[v.lane];
  const top = isLong(v) ? ROUND_SPEED.long : ROUND_SPEED.car;
  if (ring)
    return ring.past > ring.path.onAt && ring.past < ring.path.offAt ? top / ringStretch(ring.path) : top;
  // slowing down for one ahead
  const j = lane?.junctions && !isCurved(lane) && lane.junctions.find((b) => b.round && b.end > v.p);
  if (!j) return Infinity;
  const before = travel(lane, lane.axis === 'ns' ? j.round.cy : j.round.cx) - zoneOf(j.round) - v.p;
  return before < 0 ? Infinity : Math.sqrt(top ** 2 + BRAKE * before);
}

// Where v is drawn: the same place, but round a turn on a curve, { x, y, yaw } on the traffic's own map. The rules move
// it along its lane to the point where the two lanes cross and on from there along the other; the curve starts TURN_R
// before that point and ends as far past it, so a right turn keeps half a lane from the round kerb (roads.js CORNER_R).
// Buses and trucks, whose nose swings out over the next lane, drive further in, turn sharper and cut in closer. Standing, everyone
// is where the rules have them, clear of the others.
const TURN_R = CORNER_R + 0.5;
const LONG = { len: 2.5, turn: 0.8, cut: 0.2 };
const isLong = (v) => v.len > LONG.len;
const turnRadius = (v, way) => way?.sweep ?? (isLong(v) ? LONG.turn : TURN_R) + (way?.over ?? 0);
// A long vehicle keeps both axles on the curve (each this share of its length from its middle), or its nose would swing over the far kerb. Turning
// right they lie closer to its middle: its side cuts in over the near kerb the further apart they are.
const AXLE = { left: 0.36, right: 0.18 };
const axlesOf = (v, way) =>
  isLong(v) && way?.sweep && !(way.turn === 'right' && way.kerb < BIG_R) ? v.len * (AXLE[way.turn] ?? 0) : 0;
export function curveSpot(traffic, v) {
  const isBehind = v.turned?.lane === v.lane && v.turned.lag > 0;
  if (isBehind) v = { ...v, p: v.p - v.turned.lag };
  const round = !v.parked && ringSpot(traffic, v);
  if (round) return round;
  const { x, y, dir } = vehicleSpot(traffic, v);
  const { plan, turned, aside = 0 } = v;
  // changing lane: still partly in the one it leaves, its nose turned a little toward the other
  const nose = aside && v.v > STOPPED ? -Math.sign(aside) * Math.atan2(DRIFT, v.v) : 0;
  const straight = { x: x - dir[1] * aside, y: y + dir[0] * aside, yaw: Math.atan2(dir[1], dir[0]) + nose };
  const isTurned = turned?.lane === v.lane;
  const bend = isTurned && turned.radius > v.p - turned.entry ? turned.radius : plan?.radius;
  // whoever has to stop on a turn stays on its curve, facing the way it goes: it would slide over sideways otherwise
  if (v.parked) return straight;
  const isAfter = isTurned && v.p - turned.entry < turnRadius(v, turned) + axlesOf(v, turned);
  const way = isAfter ? turned : plan;
  const radius = bend ?? turnRadius(v, way);
  const axles = bend ? 0 : axlesOf(v, way);
  const past = isTurned ? v.p - turned.entry : Infinity;
  const reach = radius + axles;
  const [from, to, d] =
    past > -reach && past < reach
      ? [turned.dir, dir, past]
      : plan?.begun && plan.at >= v.p && plan.at - v.p < reach
        ? [dir, headingOf(traffic.lanes[plan.to]), v.p - plan.at]
        : [];
  if (!from) return straight;
  const corner = [x - dir[0] * d, y - dir[1] * d];
  const cut = isLong(v) && !bend && !way?.sweep ? LONG.cut : 0;
  const at = (far) => onCurve(corner, from, to, radius, cut, far);
  if (!axles) return at(d);
  const [front, rear] = [at(d + axles), at(d - axles)];
  return {
    x: (front.x + rear.x) / 2,
    y: (front.y + rear.y) / 2,
    yaw: Math.atan2(front.y - rear.y, front.x - rear.x),
  };
}

// The point `d` tiles past the middle of a turn from heading `from` to `to` at `corner`, where the two lanes cross: on a quarter circle,
// drawn in by up to `cut` half-way, and straight on in either lane past its ends.
function onCurve(corner, from, to, radius, cut, d) {
  if (Math.abs(d) >= radius) {
    const way = d < 0 ? from : to;
    return { x: corner[0] + way[0] * d, y: corner[1] + way[1] * d, yaw: Math.atan2(way[1], way[0]) };
  }
  const a = ((d + radius) / (2 * radius)) * (Math.PI / 2);
  // (drawn in smoothly: no kink where the curve meets either lane, so the vehicle never crabs over sideways there)
  const inward = cut * Math.sin(2 * a) ** 2;
  const [on, over] = [radius * (Math.sin(a) - 1) - inward, radius * (1 - Math.cos(a)) + inward];
  // facing the way the curve goes, drawn-in part and all
  const bend = 4 * cut * Math.sin(2 * a) * Math.cos(2 * a);
  const [dOn, dOver] = [radius * Math.cos(a) - bend, radius * Math.sin(a) + bend];
  return {
    x: corner[0] + from[0] * on + to[0] * over,
    y: corner[1] + from[1] * on + to[1] * over,
    yaw: Math.atan2(from[1] * dOn + to[1] * dOver, from[0] * dOn + to[0] * dOver),
  };
}

// Moves every vehicle's drawn place (`v.drawn` { x, y, yaw }) on to its curveSpot over dt seconds. Where the rules jump
// (a turn lands a long vehicle a little further on, a driver goes straight on after all) it catches up smoothly.
const CATCH_UP = 2.5; // tiles a second faster than it drives
const MAKE_UP = 1.5; // tiles a second faster along a curve (turned.lag)
const TURN_RATE = 5; // radians a second…
const LONG_TURN_RATE = 2.2; // …and a bus or a truck, which comes round no faster than it could drive
const JUMP = 4; // tiles: further than this it came from somewhere else
export function easeDrawn(traffic, dt) {
  for (const v of traffic.vehicles) {
    if (v.off || v.parked) {
      v.drawn = null; // it comes back, or out at a gate, right where it is
      continue;
    }
    if (v.turned?.lag > 0) v.turned.lag = Math.max(0, v.turned.lag - MAKE_UP * dt);
    const to = curveSpot(traffic, v);
    const [dx, dy] = v.drawn ? [to.x - v.drawn.x, to.y - v.drawn.y] : [Infinity, 0];
    const gap = Math.hypot(dx, dy);
    if (gap > JUMP) {
      v.drawn = to;
      continue;
    }
    const k = gap > 0 ? Math.min(1, ((v.v + CATCH_UP) * dt) / gap) : 1;
    const turn = Math.atan2(Math.sin(to.yaw - v.drawn.yaw), Math.cos(to.yaw - v.drawn.yaw));
    const yaw =
      v.drawn.yaw +
      Math.sign(turn) * Math.min(Math.abs(turn), (v.len > LONG.len ? LONG_TURN_RATE : TURN_RATE) * dt);
    v.drawn = { x: v.drawn.x + dx * k, y: v.drawn.y + dy * k, yaw };
  }
}

// Where v is drawn now, in the current street's tiles.
export function drawnSpot(traffic, v) {
  const spot = v.drawn ?? curveSpot(traffic, v);
  const [ox, oy] = traffic.origin ?? [0, 0];
  return { ...spot, x: spot.x - ox, y: spot.y - oy };
}

export function streetSpot(traffic, v) {
  const spot = vehicleSpot(traffic, v);
  const [ox, oy] = traffic.origin ?? [0, 0];
  return { ...spot, x: spot.x - ox, y: spot.y - oy };
}

// After walking into a neighbouring street: the vehicles of `from` (the old area's traffic) that are inside `to`
// (the new one's) carry on in it from the same place and speed, and the new traffic's own vehicles in the shared
// part are dropped, so the cars in view stay the same. Both are regionOf traffics on one planet (`wrap` columns).
export function carryOver(from, to, wrap = W * W) {
  if (!from.lanes.length || !to.lanes.length) return to;
  // from's map → to's map, the short way round the globe
  const shiftX = ((((from.gx0 - to.gx0 + wrap / 2) % wrap) + wrap) % wrap) - wrap / 2;
  const shiftY = from.gy0 - to.gy0;
  const size = (t, axis) => Math.max(0, ...t.lanes.filter((l) => l.axis === axis).map((l) => l.length));
  // the part both maps cover, in to's tiles
  const x0 = Math.max(0, shiftX),
    x1 = Math.min(size(to, 'ew'), shiftX + size(from, 'ew')),
    y0 = Math.max(0, shiftY),
    y1 = Math.min(size(to, 'ns'), shiftY + size(from, 'ns'));
  const shared = ({ x, y }) => x >= x0 && x < x1 && y >= y0 && y < y1;
  const result = { ...to, vehicles: to.vehicles.filter((v) => v.off || !shared(vehicleSpot(to, v))) };
  for (const v of from.vehicles) {
    if (v.off) continue;
    const s = vehicleSpot(from, v);
    const at = { x: s.x + shiftX, y: s.y + shiftY };
    if (!shared(at)) continue;
    // its destination, in the new traffic's car parks (the park with a gate on the same tile), if it is there
    const parkAt = (x, y) =>
      to.parks?.find((park) => park.gates.some((g) => g.x === x + shiftX && g.y === y + shiftY));
    const tripTo = (trip) => {
      const park = trip && parkAt(trip.gate.x, trip.gate.y);
      const gate = park?.gates.find((g) => g.x === trip.gate.x + shiftX && g.y === trip.gate.y + shiftY);
      return gate ? { park, gate } : null;
    };
    if (v.parked) {
      const { bay } = v.parked;
      const park = to.parks?.find((pk) =>
        pk.bays.some((b) => b.x === bay.x + shiftX && b.y === bay.y + shiftY),
      );
      const same = park?.bays.find((b) => b.x === bay.x + shiftX && b.y === bay.y + shiftY);
      if (same) result.vehicles.push({ ...v, parked: { ...v.parked, bay: same, park } });
      continue;
    }
    const lane = from.lanes[v.lane];
    if (isCurved(lane)) {
      const li = to.lanes.findIndex((l) => l.id === lane.id && nearestOn(l, at.x, at.y).off < 1);
      const p = li >= 0 && nearestOn(to.lanes[li], at.x, at.y).p;
      if (li >= 0 && fits(result, li, p, v.len, null))
        result.vehicles.push({ ...v, lane: li, p, plan: null, turned: null, trip: tripTo(v.trip) });
      continue;
    }
    const [across, along] = lane.axis === 'ns' ? [at.x, at.y] : [at.y, at.x];
    const laneAt = (tile) =>
      to.lanes.findIndex((l) => l.axis === lane.axis && l.dir === lane.dir && l.tile === tile);
    const li = laneAt(Math.floor(across));
    if (li < 0) continue;
    const leaves = v.aside ? laneAt(Math.floor(across) + from.lanes[v.leaves].tile - lane.tile) : null;
    const p = travel(to.lanes[li], along);
    if (fits(result, li, p, v.len, null))
      result.vehicles.push({ ...v, lane: li, leaves, p, plan: null, turned: null, trip: tripTo(v.trip) });
  }
  return result;
}

// What every vehicle (parked ones too) covers, in street tiles: [{ x, y, hx, hy }] centre and half sizes. A moving
// vehicle's box reaches on ahead of it by what it needs to stop, so nobody steps out in front of it.
export function vehicleBoxes(traffic) {
  return traffic.vehicles
    .filter((v) => !v.off)
    .map((v) => {
      const s = streetSpot(traffic, v);
      const [len, , width] = VEHICLES[v.type].size;
      const ahead = v.parked ? 0 : (v.v * v.v) / (2 * BRAKE) + v.v * MAX_DT * 2;
      const [dx, dy] = s.dir;
      const [hx, hy] = halfSizes(s.dir, len + ahead, width);
      const box = { x: s.x + (dx * ahead) / 2, y: s.y + (dy * ahead) / 2, hx, hy };
      const drawn = drawnSpot(traffic, v);
      const isNear = Math.hypot(drawn.x - s.x, drawn.y - s.y) < JUMP; // else nobody draws it now (easeDrawn)
      // round a turn it is on its curve, not in its lane, standing as well as driving: it covers that, stretched the way it faces
      if (!v.parked && (v.plan?.begun || isOnTurn(traffic, v))) {
        const c = curveSpot(traffic, v);
        const [ox, oy] = traffic.origin ?? [0, 0];
        const [cos, sin] = [Math.cos(c.yaw), Math.sin(c.yaw)];
        const body = { x: c.x - ox + (cos * ahead) / 2, y: c.y - oy + (sin * ahead) / 2, yaw: c.yaw };
        return isNear
          ? both(body, len + ahead, drawn, len, width)
          : both(body, len + ahead, body, len + ahead, width);
      }
      return isNear ? around(box, drawn, len, width) : box;
    });
}

// A box round two bodies { x, y, yaw } of the same width, `parts` the two themselves (see around).
function both(a, aLen, b, bLen, width) {
  const ends = [
    [a, aLen],
    [b, bLen],
  ].map(([o, len]) => {
    const [cos, sin] = [Math.abs(Math.cos(o.yaw)), Math.abs(Math.sin(o.yaw))];
    return [o, len, (cos * len + sin * width) / 2, (sin * len + cos * width) / 2];
  });
  const x0 = Math.min(...ends.map(([o, , hx]) => o.x - hx));
  const x1 = Math.max(...ends.map(([o, , hx]) => o.x + hx));
  const y0 = Math.min(...ends.map(([o, , , hy]) => o.y - hy));
  const y1 = Math.max(...ends.map(([o, , , hy]) => o.y + hy));
  const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const parts = ends.map(([o, len]) => ({
    dx: o.x - mx,
    dy: o.y - my,
    hl: len / 2,
    hw: width / 2,
    cos: Math.cos(o.yaw),
    sin: Math.sin(o.yaw),
  }));
  return { x: mx, y: my, hx: (x1 - x0) / 2, hy: (y1 - y0) / 2, parts };
}
// `box` made to cover the place a turning vehicle is drawn at too, when that is elsewhere (curveSpot). `parts`: the two themselves, turned
// as they are, from the middle of it: half-way round a bend a bus takes far less room than the square round it.
function around(box, { x, y, yaw }, len, width) {
  const [cos, sin] = [Math.abs(Math.cos(yaw)), Math.abs(Math.sin(yaw))];
  const [hx, hy] = [(cos * len + sin * width) / 2, (sin * len + cos * width) / 2];
  const [x0, x1] = [Math.min(box.x - box.hx, x - hx), Math.max(box.x + box.hx, x + hx)];
  const [y0, y1] = [Math.min(box.y - box.hy, y - hy), Math.max(box.y + box.hy, y + hy)];
  const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const parts = [
    { dx: box.x - mx, dy: box.y - my, hl: box.hx, hw: box.hy, cos: 1, sin: 0 },
    { dx: x - mx, dy: y - my, hl: len / 2, hw: width / 2, cos: Math.cos(yaw), sin: Math.sin(yaw) },
  ];
  return { x: mx, y: my, hx: (x1 - x0) / 2, hy: (y1 - y0) / 2, parts };
}

// The current street's tiles that vehicles (parked ones too) and `walkers` ([{ x, y }] street tiles, e.g. the crowd)
// stand on, as tile indexes: characters do not step onto them (state.js tileTaken).
export function busyTiles(traffic, walkers = [], rows = H) {
  const busy = new Set();
  const add = (x, y) => {
    if (x >= 0 && y >= 0 && x < W && y < rows) busy.add(y * W + x);
  };
  for (const b of vehicleBoxes(traffic))
    for (let y = Math.floor(b.y - b.hy); y <= Math.floor(b.y + b.hy - 1e-6); y++)
      for (let x = Math.floor(b.x - b.hx); x <= Math.floor(b.x + b.hx - 1e-6); x++) add(x, y);
  for (const w of walkers) add(Math.floor(w.x), Math.floor(w.y));
  return busy;
}
