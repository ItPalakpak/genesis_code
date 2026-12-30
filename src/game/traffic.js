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
} from './curvedLanes.js';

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
  const isRoad = (x, y) => g[y * cols + x].n === NAMES.road;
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
  const curved = curvedLanes(frame, cols, rows, (x, y) => g[y * cols + x].winding);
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
  traffic.fromPort = portGates(lanes, area?.g ?? g, area?.cols ?? W);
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

// Port highways (portRoutes.js) end at a port's or an airport's gate (`cell.gate`): each lane that runs into it ends there as at a
// ramp's foot (upAt), and whoever gets there drives into the port and leaves the street (standAtEnd); vehicles come out of the port
// on the lanes that start there (comeBack). Returns where those start: [{ li, p }].
function portGates(lanes, g, cols) {
  const out = [];
  lanes.forEach((lane, li) => {
    if (lane.axis !== 'ns' && lane.axis !== 'ew') return;
    const cellAt = (k) => {
      const coord = lane.dir > 0 ? k : lane.length - 1 - k;
      return lane.axis === 'ns' ? g[coord * cols + lane.tile] : g[lane.tile * cols + coord];
    };
    for (let k = 0; k + 1 < lane.length; k++) {
      if (lane.open[k] && !lane.open[k + 1] && cellAt(k + 1)?.gate && lane.upAt === undefined)
        Object.assign(lane, { upAt: k + 0.5, intoPort: true });
      if (!lane.open[k] && lane.open[k + 1] && cellAt(k)?.gate) out.push({ li, p: k + 1 });
    }
  });
  return out;
}
const FROM_PORT = 0.3; // of the vehicles that come back onto a street with a port's gate, those that come out of the port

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
  const target = ways[Math.min(rank + further, ways.length - 1)];
  const to = traffic.lanes.indexOf(target);
  const at = travel(lane, target.tile + 0.5),
    entry = travel(target, lane.tile + 0.5);
  const bend = j.offset === null && { radius: bendRadius(traffic, target, j, lane) };
  return { turn, to, at, entry, ...shapeOf(traffic, lane, j, target, { turn, at, entry }), ...bend };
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
// the junction gives room for without crossing the other lanes' stop line.
function shapeOf(traffic, lane, j, target, { turn, at, entry }) {
  const kerb = kerbOnRight(traffic, lane, j);
  if (turn === 'right') return { kerb, ...(kerb > CORNER_R && { sweep: kerb + 0.5 }) };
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
  return (
    Boolean(next) && o.plan?.turn === 'straight' && Boolean(traffic.letIn?.get(o.lane)?.has(next.j.start))
  );
}

// Whether o has a light ahead that isn't green.
function atRed(traffic, o) {
  const lane = traffic.lanes[o.lane];
  const next = nextJunction(lane, o.p + o.len / 2);
  return Boolean(next) && signalAt(next.j.offset, traffic.t ?? 0)[lane.axis] !== 'green';
}

// A left turn crosses every oncoming lane of the road (two on a main road), so it waits for traffic on any of them.
const NEXT_LANES = 3; // tiles over that YIELD is meant for
function oncomingNear(traffic, lane, at, yieldTo = YIELD, to = null) {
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
        (o.plan?.turn === 'left' || turnsAside(o, to) || atRed(traffic, o) || isLettingBy(traffic, o)),
    )
    .map(({ o }) => o);
  return coming.some(({ o, d }) => d < yieldOn(o) && !waits.some((w) => w.lane === o.lane && w.p >= o.p));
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
const NEAR_BOX = 3; // tiles from a junction box within which a vehicle counts as near it
const SWEEP = 0.2; // seconds of travel each body is stretched ahead by, so two vehicles never meet within one step
function nearBoxes(traffic) {
  const out = (traffic.extras ?? []).map((e) => ({ o: e.o, x: e.x, y: e.y, hx: e.hx, hy: e.hy }));
  for (const o of traffic.vehicles) {
    if (!onRoad(o)) continue;
    const lane = traffic.lanes[o.lane];
    if (isCurved(lane)) continue; // no junction or ramp is near one
    const s = vehicleSpot(traffic, o);
    const byBox = lane.junctions.some((j) => o.p > j.start - NEAR_BOX && o.p < j.end + NEAR_BOX);
    const byRamp = (traffic.extras ?? []).some((e) => Math.abs(e.x - s.x) < 6 && Math.abs(e.y - s.y) < 6);
    if (!byBox && !byRamp) continue;
    const [len, , width] = VEHICLES[o.type].size;
    const reach = o.v * SWEEP;
    const [dx, dy] = s.dir;
    const [hx, hy] = dx !== 0 ? [(len + reach) / 2, width / 2] : [width / 2, (len + reach) / 2];
    out.push({ o, x: s.x + (dx * reach) / 2, y: s.y + (dy * reach) / 2, hx, hy });
  }
  return out;
}

// How far v may drive before its front meets the body of someone across its path near a junction (Infinity if
// nobody). Bodies v already touches don't count, so two vehicles that touch can always drive apart.
function clearAhead(traffic, v) {
  const near = traffic.near;
  if (!near || !near.some((b) => b.o === v)) return Infinity;
  const s = vehicleSpot(traffic, v);
  const [len, , width] = VEHICLES[v.type].size;
  const [dx, dy] = s.dir;
  let best = Infinity;
  for (const b of near) {
    if (b.o === v || b.o.lane === v.lane) continue;
    // b's extent along v's heading and across it, from v's centre
    const [a0, a1] =
      dx !== 0
        ? [(b.x - s.x) * dx - b.hx, (b.x - s.x) * dx + b.hx]
        : [(b.y - s.y) * dy - b.hy, (b.y - s.y) * dy + b.hy];
    const [c0, c1] = dx !== 0 ? [b.y - b.hy - s.y, b.y + b.hy - s.y] : [b.x - b.hx - s.x, b.x + b.hx - s.x];
    if (c1 <= -width / 2 || c0 >= width / 2 || a1 <= -len / 2) continue; // beside or behind v
    if (a0 < len / 2) continue; // already touching: let them part
    best = Math.min(best, a0 - len / 2 - CLEARANCE);
  }
  return best;
}
const CLEARANCE = 0.1; // tiles kept between a front and a body across its path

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
const landingGap = (traffic, v, li, at) =>
  onLane(traffic, li).every((o) => {
    if (o === v || !onRoad(o) || o.lane !== li) return true;
    const need = (v.len + o.len) / 2 + GAP;
    if (o.p >= at) return o.p - at >= need + 0.5;
    return o.v < STOPPED || at - o.p >= need + 0.5;
  });
const STOPPED = 0.3; // tiles/s below which a vehicle counts as standing
const LAND_REACH = 1; // how much further on than its turn point a turning vehicle may land (long ones: half their length)
const landReach = (v) => Math.max(LAND_REACH, v.len / 2);

// Where v's whole body fits on lane li for a turn starting at p, or null. Two vehicles side by side turning into the
// same lane each cover the other's turn point: the one in front lands a little further on, clear of the other,
// or both would wait for good. Nobody lands past a ramp's foot: the ramp only takes vehicles up from there.
function turnSpot(traffic, v, { to: li, entry }, onward) {
  const { upAt } = traffic.lanes[li];
  const foot = upAt >= entry ? upAt : Infinity;
  const p = Math.min(entry + onward, foot);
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
const crossingInBox = (traffic, v, j) =>
  traffic.vehicles.some(
    (o) =>
      o !== v &&
      onRoad(o) &&
      traffic.lanes[o.lane].axis !== traffic.lanes[v.lane].axis &&
      inBox(traffic, o, j.box),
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
      if (exitFull(traffic, v, v.plan.to, v.plan.entry, SPARE)) continue; // nor could it go if they stopped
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
  limit = Math.min(limit, personAhead(lane, front, people) - GAP, clearAhead(traffic, v));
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
    const spare = isPast ? 0 : SPARE;
    // A long vehicle sets off only when it can drive its whole turn, left or right: held up half-way it would have to swing round on the
    // spot. To the left it would wait for ever on a busy road, so after a while it is let through (lettingIn).
    const isHeldBack =
      turning && !isPast && isSweeping(v) && turnNow(traffic, v, people, 0, SWEEP_YIELD) === null;
    if (isHeldBack && light === 'green' && d < stopLine(j) + 0.5) v.plan.waited = (v.plan.waited ?? 0) + 1;
    const justRed = isPast && signalAt(j.offset, t - 1)[lane.axis] !== 'red';
    // Don't block the box: whichever way v goes, it needs room past the junction for the whole vehicle. Nobody crosses at a
    // bend: there the queue stands right round it.
    const boxBlocked =
      j.offset !== null &&
      (turning
        ? exitFull(traffic, v, v.plan.to, v.plan.entry, spare)
        : exitFull(traffic, v, v.lane, (j.start + j.end) / 2, spare));
    if (boxBlocked) v.blocked = (v.blocked ?? 0) + 1;
    if (boxBlocked && turning && !v.plan.begun && v.blocked % LOOK_AGAIN === 0) nextLane(traffic, v, j);
    if (
      (light === 'red' && !justRed) ||
      (light === 'amber' && canStop) ||
      boxBlocked ||
      crossingInBox(traffic, v, j) ||
      facingLeft(traffic, v, j) ||
      rampTurnTaken(traffic, v) ||
      isHeldBack ||
      (!isPast && isQueued(traffic, v, j)) ||
      (!turning && traffic.letIn?.get(v.lane)?.has(j.start))
    )
      // held up past the line: at a big junction there is room for a car between the crossing and the junction
      limit = Math.min(limit, isPast && j.before > ZEBRA ? d - PAST_IT : d - stopLine(j));
  }
  return Math.max(0, limit);
}

function decide(traffic, v) {
  const lane = traffic.lanes[v.lane];
  const next = nextJunction(lane, v.p + v.len / 2);
  if (!next || next.d > DECIDE) return;
  if (v.plan?.j === next.j) {
    if (v.blocked > DETOUR_STEPS) detour(traffic, v, next.j);
    // no chance to turn left through a whole green light and more: on the way everyone else goes
    if (v.plan.waited > TOO_LONG && !v.plan.mustTurn && straightFor(traffic, v, next.j))
      v.plan = { j: next.j, turn: 'straight' };
    return;
  }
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
    return;
  }
  // where the road ends, from any lane: who is by the kerb may have no other way
  const target = ['right', 'left']
    .map((turn) => turnFor(traffic, v, j, turn, !mustTurn))
    .find((t) => t && !exitFull(traffic, v, t.to, t.entry));
  if (target) v.plan = { ...v.plan, wait: 0, ...target };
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
function peopleAlong(traffic, lane, from, to, people) {
  return people.some(({ x, y }) => {
    const across = lane.axis === 'ns' ? x : y,
      along = lane.axis === 'ns' ? y : x;
    const isInLane = Math.floor(across) === lane.tile;
    if (!isInLane && (Math.abs(across - lane.tile - 0.5) > ABOUT_TO || !isOnRoad(traffic, x, y)))
      return false;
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
function turnNow(traffic, v, people, onward = 0, yieldTo = YIELD) {
  const { plan } = v;
  if (plan.turn === 'left' && oncomingNear(traffic, traffic.lanes[v.lane], plan.at, yieldTo, plan.to))
    return null;
  const to = traffic.lanes[plan.to];
  const box = to.junctions.find((o) => plan.entry >= o.start && plan.entry < o.end);
  const reach = Math.max(CROSSING_REACH, box ? box.end - plan.entry + (box.after ?? ZEBRA) + 0.4 : 0);
  if (peopleAlong(traffic, to, plan.entry - v.len, plan.entry + reach, people)) return null;
  return turnSpot(traffic, v, plan, onward);
}

function advance(traffic, v, moved, people = []) {
  const lane = traffic.lanes[v.lane];
  const plan = v.plan;
  if (plan && plan.turn !== 'straight') {
    const toTurn = plan.at - v.p;
    // steers into it (curveSpot) while it can turn; held up, it waits straight in its lane
    // (nor does it cut a corner where someone stands off the kerb: it turns sharp then, out in the road)
    const isNear = toTurn >= 0 && toTurn <= (plan.radius ?? turnRadius(v, plan) + axlesOf(v, plan));
    // round a bend there is no other way: it follows the road also when held up
    plan.begun =
      isNear &&
      (plan.radius !== undefined ||
        (plan.begun && isSweeping(v)) || // once on its curve a long vehicle stays there
        (!(plan.turn === 'right' && someoneOffKerb(traffic, v, people)) &&
          (plan.begun || !someoneOnCurve(traffic, v, people)) &&
          turnNow(traffic, v, people) !== null));
    if (toTurn >= 0 && toTurn <= moved + 1e-6) {
      const p = turnNow(traffic, v, people, Math.max(0, moved - toTurn));
      if (p !== null) {
        const { to, entry, radius, kerb, sweep } = plan;
        // the rules land it further on than it has driven: it is drawn that far behind (`lag`), on the curve, and makes it up (easeDrawn)
        const lag = Math.max(0, p - entry - (moved - toTurn));
        const turned = plan.begun
          ? { lane: to, entry, radius, kerb, sweep, lag, turn: plan.turn, dir: headingOf(lane) }
          : null;
        Object.assign(v, { lane: plan.to, p, plan: null, turned });
        return;
      }
      if (plan.begun && isSweeping(v) && !plan.mustTurn) {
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
  if (atFoot && v.type !== 'bicycle') {
    if (lane.intoPort) goOff(traffic, v); // into the port or the airport
    return;
  }
  if (!atFoot && runAhead(lane, v.p + v.len / 2) > 0.1) return;
  v.stuck = (v.stuck ?? 0) + 1;
  if (v.stuck <= STUCK_STEPS) return;
  v.stuck = 0;
  goOff(traffic, v);
}
const STUCK_STEPS = 300; // steps (30 s) a vehicle stands at a road's end

// A vehicle off the street now and then drives in again at the start of a lane that has room for it.
function comeBack(traffic, v, step) {
  if (v.r() >= ENTER_RATE * step) return;
  if (traffic.fromPort?.length && v.type !== 'bicycle' && v.r() < FROM_PORT) {
    const gate = traffic.fromPort[Math.floor(v.r() * traffic.fromPort.length)];
    const p = gate.p + v.len / 2; // out of the gate, driving inland
    if (!goesOn(traffic, gate.li, p, v.type) || !fits(traffic, gate.li, p, v.len + GAP, v)) return;
    Object.assign(v, { lane: gate.li, p, v: 0, off: false, plan: null, turned: null });
    v.trip = PARKS.has(v.type) ? pickTrip(traffic, v, gate.li, p) : null;
    return;
  }
  const li = Math.floor(v.r() * traffic.lanes.length);
  const p = -v.len / 2; // just outside the edge, driving in
  if (traffic.lanes[li].isFed || !goesOn(traffic, li, 0, v.type) || !fits(traffic, li, p, v.len + GAP, v))
    return;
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
  });
  if (foot.j) v.plan = rampPlan(traffic, v, foot.j);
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

// How fast v may go for the turn it is coming to or driving round: a long vehicle no faster than its passengers would like, slowing down for it
// in time.
const SIDEWAYS = 0.9; // tiles/s² (2.7 m/s²)
function turnSpeed(v) {
  if (!isLong(v)) return Infinity;
  const { plan, turned } = v;
  const speed = (way) => Math.max(1.2, Math.sqrt(SIDEWAYS * way.sweep));
  if (turned?.sweep && turned.lane === v.lane && v.p - turned.entry < turned.sweep + (turned.lag ?? 0))
    return speed(turned);
  if (!plan?.sweep || plan.at < v.p) return Infinity;
  const before = Math.max(0, plan.at - v.p - plan.sweep);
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
  }
}
function stepVehicle(traffic, v, t, step, people) {
  if (v.off) {
    v.aside = 0; // it comes back in a lane of its own
    return comeBack(traffic, v, step);
  }
  if (v.parked) return leave(traffic, v, t);
  decide(traffic, v);
  if (v.aside) v.aside = Math.sign(v.aside) * Math.max(0, Math.abs(v.aside) - DRIFT * step);
  else changeLane(traffic, v, step);
  const limit = room(traffic, v, t, people);
  v.v = Math.min(v.v + ACCEL * step, v.top, turnSpeed(v), Math.sqrt(2 * BRAKE * limit));
  advance(traffic, v, Math.min(v.v * step, limit), people);
  if (v.off) return;
  if (v.trip && v.lane === v.trip.gate.li && Math.abs(v.p - v.trip.gate.p) <= AT_GATE) arrive(traffic, v, t);
  else standAtEnd(traffic, v);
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

// Where v is drawn: the same place, but round a turn on a curve, { x, y, yaw } on the traffic's own map. The rules move
// it along its lane to the point where the two lanes cross and on from there along the other; the curve starts TURN_R
// before that point and ends as far past it, so a right turn keeps half a lane from the round kerb (roads.js CORNER_R).
// Buses and trucks, whose nose swings out over the next lane, drive further in, turn sharper and cut in closer. Standing, everyone
// is where the rules have them, clear of the others.
const TURN_R = CORNER_R + 0.5;
const LONG = { len: 2.5, turn: 0.8, cut: 0.2 };
const isLong = (v) => v.len > LONG.len;
const turnRadius = (v, way) => way?.sweep ?? (isLong(v) ? LONG.turn : TURN_R);
// A long vehicle keeps both axles on the curve (each this share of its length from its middle), or its nose would swing over the far kerb. Turning
// right they lie closer to its middle: its side cuts in over the near kerb the further apart they are.
const AXLE = { left: 0.36, right: 0.18 };
const axlesOf = (v, way) =>
  isLong(v) && way?.sweep && !(way.turn === 'right' && way.kerb < BIG_R) ? v.len * (AXLE[way.turn] ?? 0) : 0;
export function curveSpot(traffic, v) {
  const isBehind = v.turned?.lane === v.lane && v.turned.lag > 0;
  if (isBehind) v = { ...v, p: v.p - v.turned.lag };
  const { x, y, dir } = vehicleSpot(traffic, v);
  const { plan, turned, aside = 0 } = v;
  // changing lane: still partly in the one it leaves, its nose turned a little toward the other
  const nose = aside && v.v > STOPPED ? -Math.sign(aside) * Math.atan2(DRIFT, v.v) : 0;
  const straight = { x: x - dir[1] * aside, y: y + dir[0] * aside, yaw: Math.atan2(dir[1], dir[0]) + nose };
  const isTurned = turned?.lane === v.lane;
  const bend = isTurned && turned.radius > v.p - turned.entry ? turned.radius : plan?.radius;
  // a long vehicle stays on its curve when it has to stop on it: it would swing round on the spot otherwise
  const isOnSweep = isLong(v) && (plan?.begun ? plan.sweep : isTurned && turned.sweep);
  if (v.parked || (v.v < STOPPED && !bend && !isOnSweep)) return straight; // round a bend it stands where the road is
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
  const inward = cut * Math.sin(2 * a);
  const [on, over] = [radius * (Math.sin(a) - 1) - inward, radius * (1 - Math.cos(a)) + inward];
  return {
    x: corner[0] + from[0] * on + to[0] * over,
    y: corner[1] + from[1] * on + to[1] * over,
    yaw: Math.atan2(from[1] * Math.cos(a) + to[1] * Math.sin(a), from[0] * Math.cos(a) + to[0] * Math.sin(a)),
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
      return isNear ? around(box, drawn, len, width) : box;
    });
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
