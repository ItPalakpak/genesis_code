// Subways under civilized streets. Lines run under roads picked from the planet-wide road grid (every second
// north-south road, every third east-west one, one past the highways'), so a line carries on from one street into the next. North-south
// lines run one level down, east-west lines a level below them, so they cross without meeting.
// A station is a 36 m box under its road with a platform each side; it reaches the street through stairs and glass
// skylights on the open ground (park or coast) beside the road. Trains keep a timetable from planet-wide places:
// every street works out the same trains, so one leaving a street's edge is the one arriving at the next.
// Units: map tiles (1 tile = 3 m) along the street, blocks (3 m) up from the street's ground (0 = bottom of the
// ground columns, so the subway is below everything else). Nothing here is saved.
import {
  hs,
  W,
  NAMES,
  streetFrame,
  roadLane,
  ROAD_EVERY_X,
  ROAD_EVERY_Y,
  MAIN_WIDTH,
  roadIndexOf,
  roadWidth,
} from './world.js';

export const TUNNEL = { interior: 1.4, slab: 0.1 }; // 4.2 m high inside, 30 cm floor and roof
export const FLOORS = { ns: -1.6, ew: -3.3 }; // where each kind of line's floor slab starts
export const STATION = { half: 6, platform: 1, platformUp: 0.35 }; // 36 m long, 3 m platforms, 1 m above the track
export const TRAIN = { cars: 4, carLen: 2.9, gap: 0.1, height: 1.05, width: 0.8 };
export const TRAIN_LEN = TRAIN.cars * TRAIN.carLen + (TRAIN.cars - 1) * TRAIN.gap;
export const LINE_COLOURS = ['#d23a2a', '#2e6fb5', '#2f8a4c', '#e8b030', '#7a4a9a', '#d9822b', '#4aa3a2'];
const OPEN_GROUND = new Set([NAMES.grass, NAMES.sand]); // where a hole down to a station can be dug
const SKYLIGHTS = 2; // per platform side, after the stairs

// Stations every 24 tiles down a north-south line and every 30 across an east-west one, always in the middle of a
// block (centre ≡ 1 within the road stretch), so their openings never land on a road.
const SPACING = { ns: 24, ew: 30 };
const STATION_AT = { ns: 9, ew: 11 };

// Timetable: run between stations with a smooth start and stop, then wait at the platform.
export const RUN = 7; // seconds from one station to the next
export const DWELL = 5; // seconds at each station
const PERIOD = RUN + DWELL;

const isTrail = (g) => g.some((cell) => cell.n === NAMES.road && cell.label === 'trail');
const isWaterStreet = (g) => g.filter((cell) => cell.n === NAMES.water).length > g.length * 0.45;
const mod = (v, n) => ((v % n) + n) % n;

// The roads elevated lines take (game/elevated.js explains the choice); kept here so the subway can avoid them.
export const ELEVATED_EVERY = 16;
export const ELEVATED_AT = { ns: 8, ew: 4 };

// Whether the road starting at planet-wide column/row `start` carries a subway line (never an elevated line's road,
// game/elevated.js ELEVATED_AT).
const hasLine = (axis, start) => {
  const index = roadIndexOf(start, axis === 'ns' ? ROAD_EVERY_X : ROAD_EVERY_Y);
  if (mod(index, ELEVATED_EVERY) === ELEVATED_AT[axis]) return false;
  return axis === 'ns' ? mod(index, 2) === 0 : mod(index, 3) === 1;
};

import { stationCentres, trackAt, trackPose, planLineSpan, streetSea } from './coastalLine.js';
export { stationCentres, trackAt };

// Stairs then skylights on open ground beside the platforms, in the middle five tiles of the station.
function openingsFor(g, rows, axis, road, width, centre) {
  const openings = [];
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= rows ? null : g[y * W + x]);
  for (const side of [road - 1, road + width]) {
    let count = 0;
    for (let k = centre - 2; k <= centre + 2 && count <= SKYLIGHTS; k++) {
      const [x, y] = axis === 'ns' ? [side, k] : [k, side];
      if (!OPEN_GROUND.has(at(x, y)?.n)) continue;
      openings.push({ x, y, kind: count === 0 ? 'stairs' : 'skylight', side: side < road ? -1 : 1 });
      count++;
    }
  }
  return openings;
}

// A street's subway: its lines (with stations and openings) and the set of tiles opened down to a station.
export function streetSubway(g, seed, civ) {
  const none = { lines: [], openings: new Set() };
  if (civ === null || civ === undefined || isTrail(g) || isWaterStreet(g)) return none;
  const rows = g.length / W;
  const frame = streetFrame(seed);
  const sea = streetSea(g, frame);
  const lines = [];
  const add = (axis, road, first, across, length) => {
    const start = across + road;
    const index = roadIndexOf(start, axis === 'ns' ? ROAD_EVERY_X : ROAD_EVERY_Y);
    const width = roadWidth(index);
    // Like the elevated lines: only under the dry stretch of the road, ending at terminals inland of the coast.
    // Crossing lines run at other depths, so a station may sit over or under one (crossesPerp never objects).
    const span = planLineSpan({
      g,
      rows,
      frame,
      axis,
      road,
      start,
      width,
      index,
      first,
      length,
      ...sea,
      spacing: SPACING[axis],
      stationAt: STATION_AT[axis],
      half: STATION.half,
      crossesPerp: () => false,
    });
    if (!span) return;
    const stations = span.stations.map((s) => ({
      ...s,
      openings: openingsFor(g, rows, axis, road, width, s.centre),
    }));
    lines.push({
      axis,
      road,
      width, // the road's lanes: the box runs under all of them
      first, // planet-wide along-coordinate of the street's edge (row 0 or column 0)
      length,
      floor: FLOORS[axis],
      colour: LINE_COLOURS[hs(`${frame.base}:line:${axis}:${index}`) % LINE_COLOURS.length],
      name: `${axis === 'ns' ? 'North–South' : 'East–West'} Line ${mod(index, 100)}`,
      phase: hs(`${frame.base}:timetable:${axis}:${index}`) % PERIOD,
      spacing: SPACING[axis], // timetable: stations this far apart, the first at `stationAt`
      stationAt: STATION_AT[axis],
      trainLen: TRAIN_LEN,
      stationHalf: STATION.half,
      startK: span.fromK, // the tunnel runs from startK to endK along the street
      endK: span.toK,
      terminatesStart: span.terminatesStart,
      terminatesEnd: span.terminatesEnd,
      isShuttle: span.isShuttle,
      planetStations: span.planetStations,
      startCrossover: span.startCrossover,
      endCrossover: span.endCrossover,
      stations,
    });
  };
  for (let c = 1 - MAIN_WIDTH; c < W; c++)
    if (roadLane(frame.gx0 + c, ROAD_EVERY_X) === 0 && hasLine('ns', frame.gx0 + c))
      add('ns', c, frame.gy0, frame.gx0, rows);
  for (let r = 1 - MAIN_WIDTH; r < rows; r++)
    if (roadLane(frame.gy0 + r, ROAD_EVERY_Y) === 0 && hasLine('ew', frame.gy0 + r))
      add('ew', r, frame.gx0, frame.gy0, W);
  // An east-west station's shaft passes the north-south level on its way down: never through a north-south box.
  const nsBoxes = lines.filter((l) => l.axis === 'ns');
  for (const line of lines)
    if (line.axis === 'ew')
      for (const s of line.stations)
        s.openings = s.openings.filter((o) => !nsBoxes.some((ns) => inSection(ns, o.y, o.x)));
  const openings = new Set();
  for (const line of lines)
    for (const s of line.stations) for (const o of s.openings) openings.add(o.y * W + o.x);
  return { lines, openings };
}

const stationAt = (line, along) => line.stations.find((s) => Math.abs(along - s.centre) < STATION.half);
// The across-tiles a line's box takes at `along`: its two lanes, plus a platform each side at a station.
const sectionAt = (line, along) =>
  stationAt(line, along) ? [line.road - 1, line.road + line.width + 1] : [line.road, line.road + line.width];
// Whether tile (along, across) of a line's own axes lies inside its tunnel or station box.
export function inSection(line, along, across) {
  if (along + 1 <= line.startK || along >= line.endK) return false;
  const [from, to] = sectionAt(line, along + 0.5);
  return across >= from && across < to;
}

// What the subway looks like, as boxes { x, y, z, w, h, d, kind, c, tile? } like roads.js: centre x/z in map-grid
// units, but y is the bottom in blocks from the bottom of the ground (the subway is under the street, y < 0 down
// there; `ground` is the street's ground level for stairs, skylights and signs). `tile` marks what clicks pick.
export const SUBWAY_COLOURS = {
  concrete: '#8d8b86',
  roof: '#8d8b86', // the roof slab: the underground view lifts it off to show the trains
  platform: '#b9b6ad',
  edge: '#e8b030',
  rail: '#7d838c',
  sleeper: '#5a4632',
  light: '#fff3c4',
  stairs: '#9a978f',
  metal: '#3a3f48',
  glass: '#9ad0e6',
  buffer: '#d23a2a',
};
const GAUGE = 0.48; // 1.435 m between the rails
const STEPS = 12;
const RAIL_H = 0.3; // 90 cm railing round a stairwell

export function subwayBoxes(subway, ground) {
  const boxes = [];
  for (const line of subway.lines) {
    const ns = line.axis === 'ns';
    // along/across → map x/z, so each piece is written once for both kinds of line
    const put = (along, across, y, alongLen, h, acrossLen, kind, extra = {}) =>
      boxes.push({
        x: ns ? across : along,
        z: ns ? along : across,
        y,
        w: ns ? acrossLen : alongLen,
        h,
        d: ns ? alongLen : acrossLen,
        kind,
        c: SUBWAY_COLOURS[kind] ?? line.colour,
        ...extra,
      });
    const floorTop = line.floor + TUNNEL.slab;
    const roofAt = floorTop + TUNNEL.interior;
    const opened = (along, across) => subway.openings.has(ns ? along * W + across : across * W + along);
    for (let k = Math.max(0, Math.floor(line.startK)); k < Math.min(line.length, Math.ceil(line.endK)); k++) {
      const mid = k + 0.5;
      const station = stationAt(line, mid);
      const [from, to] = sectionAt(line, mid);
      put(mid, (from + to) / 2, line.floor, 1, TUNNEL.slab, to - from, 'concrete'); // floor
      for (let a = from; a < to; a++) if (!opened(k, a)) put(mid, a + 0.5, roofAt, 1, TUNNEL.slab, 1, 'roof');
      put(mid, from + 0.05, floorTop, 1, TUNNEL.interior, 0.1, 'concrete'); // side walls
      put(mid, to - 0.05, floorTop, 1, TUNNEL.interior, 0.1, 'concrete');
      for (const dir of [1, -1]) {
        const track = trackAt(line, dir);
        put(mid, track - GAUGE / 2, floorTop, 1, 0.04, 0.04, 'rail');
        put(mid, track + GAUGE / 2, floorTop, 1, 0.04, 0.04, 'rail');
        put(mid, track, floorTop, 0.12, 0.02, 0.7, 'sleeper');
      }
      for (const along of crossoverPoints(line, k)) {
        const across = trackPose(line, along.dir, along.at).across; // the switch from one track to the other
        put(along.at, across - GAUGE / 2, floorTop, CROSSOVER_STEP, 0.04, 0.04, 'rail');
        put(along.at, across + GAUGE / 2, floorTop, CROSSOVER_STEP, 0.04, 0.04, 'rail');
      }
      if (!station) continue;
      put(mid, line.road + line.width / 2, roofAt - 0.03, 0.6, 0.03, 0.15, 'light');
      for (const [a, edge] of [
        [line.road - 1, line.road - 0.06],
        [line.road + line.width, line.road + line.width + 0.06],
      ]) {
        put(mid, a + 0.5, floorTop, 1, STATION.platformUp, 1, 'platform');
        put(mid, edge, floorTop + STATION.platformUp, 1, 0.01, 0.12, 'edge');
        // the platform's ends, where the box narrows back to the tunnel
        if (!stationAt(line, mid - 1)) put(k + 0.05, a + 0.5, floorTop, 0.1, TUNNEL.interior, 1, 'concrete');
        if (!stationAt(line, mid + 1)) put(k + 0.95, a + 0.5, floorTop, 0.1, TUNNEL.interior, 1, 'concrete');
      }
    }
    for (const s of line.stations)
      for (const o of s.openings) addOpening(put, line, o, floorTop, roofAt, ground);
    // A terminal's end: the tunnel closed by a wall, with buffer stops on both tracks.
    for (const [ends, at, inward] of [
      [line.terminatesStart, line.startK, 1],
      [line.terminatesEnd, line.endK, -1],
    ]) {
      if (!ends || at <= 0 || at >= line.length) continue;
      const [from, to] = sectionAt(line, at + inward * 0.5);
      put(
        at + inward * 0.05,
        (from + to) / 2,
        line.floor,
        0.1,
        TUNNEL.slab * 2 + TUNNEL.interior,
        to - from,
        'concrete',
      );
      for (const dir of [1, -1])
        put(at + inward * 0.3, trackAt(line, dir), floorTop, 0.2, 0.3, GAUGE + 0.1, 'buffer');
    }
  }
  return boxes;
}

// Along-positions (with the track direction that uses them) where a crossover's rails cross tile k.
const CROSSOVER_STEP = 0.25;
function crossoverPoints(line, k) {
  const points = [];
  for (const [range, dir] of [
    [line.startCrossover, 1],
    [line.endCrossover, -1],
  ]) {
    if (!range) continue;
    for (let at = range[0] + CROSSOVER_STEP / 2; at < range[1]; at += CROSSOVER_STEP)
      if (at >= k && at < k + 1) points.push({ at, dir });
  }
  return points;
}

// Stairs down to the platform with a railing and a sign in the line's colour, or a walk-on glass skylight.
function addOpening(put, line, o, floorTop, roofAt, ground) {
  const ns = line.axis === 'ns';
  const along = ns ? o.y : o.x,
    across = ns ? o.x : o.y;
  const tile = { tile: { x: o.x, y: o.y } };
  const platform = floorTop + STATION.platformUp;
  const roofTop = roofAt + TUNNEL.slab;
  if (roofTop < -1e-9) {
    // a deeper line: the shaft is lined from the bottom of the ground down to the station's roof
    put(along + 0.5, across + 0.05, roofTop, 1, -roofTop, 0.1, 'concrete');
    put(along + 0.5, across + 0.95, roofTop, 1, -roofTop, 0.1, 'concrete');
    put(along + 0.05, across + 0.5, roofTop, 0.1, -roofTop, 1, 'concrete');
    put(along + 0.95, across + 0.5, roofTop, 0.1, -roofTop, 1, 'concrete');
  }
  if (o.kind === 'skylight') {
    put(along + 0.5, across + 0.5, ground - 0.04, 1, 0.04, 1, 'glass', tile);
    put(along + 0.5, across + 0.02, ground, 1, 0.03, 0.04, 'metal');
    put(along + 0.5, across + 0.98, ground, 1, 0.03, 0.04, 'metal');
    return;
  }
  const drop = ground - platform;
  for (let i = 0; i < STEPS; i++) {
    const top = ground - ((i + 0.5) * drop) / STEPS; // half a step below the street, half a step above the platform
    put(
      along + (i + 0.5) / STEPS,
      across + 0.5,
      platform,
      1 / STEPS,
      top - platform,
      0.8,
      'stairs',
      i ? {} : tile,
    );
  }
  put(along + 0.5, across + 0.08, ground, 1, RAIL_H, 0.04, 'metal'); // railings on both long sides
  put(along + 0.5, across + 0.92, ground, 1, RAIL_H, 0.04, 'metal');
  put(along + 0.98, across + 0.5, ground, 0.04, RAIL_H, 0.84, 'metal'); // and across the deep end
  put(along + 0.04, across + 0.08, ground, 0.04, 0.9, 0.04, 'metal'); // sign post
  put(along + 0.04, across + 0.08, ground + 0.9, 0.2, 0.2, 0.06, 'sign');
}

// Distance a train has come since t = 0: one station gap per period, waiting first, then a smooth run.
function travelled(every, t) {
  const cycles = Math.floor(t / PERIOD);
  const u = t - cycles * PERIOD;
  const run = u < DWELL ? 0 : (1 - Math.cos((Math.PI * (u - DWELL)) / RUN)) / 2;
  return (cycles + run) * every;
}

// Closed out-and-back shuttle timetable for coastal-bounded elevated lines: trains run from terminal to terminal,
// dwell inside the coastal terminal station, and reverse direction back inland without ever passing the bumper stops.
function shuttleTrainsAt(line, t) {
  const S = line.planetStations;
  const lo = line.first - line.trainLen,
    hi = line.first + line.length + line.trainLen;
  const time = t + line.phase;
  const totalCycles = Math.floor(time / PERIOD);
  const u = time - totalCycles * PERIOD;
  const moving = u >= DWELL;
  const frac = !moving ? 0 : (1 - Math.cos((Math.PI * (u - DWELL)) / RUN)) / 2;

  if (S.length === 1) {
    const g = S[0];
    if (g < lo || g > hi) return [];
    const dir = mod(totalCycles, 2) === 0 ? 1 : -1;
    return [{ dir, centre: g - line.first, moving: false, planet: g }];
  }

  const m = S.length - 1;
  const loopLegs = 2 * m;
  const out = [];
  for (let j = 0; j < m; j++) {
    const leg = mod(totalCycles + j * 2, loopLegs);
    let dir, fromG, toG;
    if (leg < m) {
      dir = 1;
      fromG = S[leg];
      toG = S[leg + 1];
    } else {
      dir = -1;
      const idx = loopLegs - leg;
      fromG = S[idx];
      toG = S[idx - 1];
    }
    const g = fromG + (toG - fromG) * frac;
    if (g >= lo && g <= hi) {
      out.push({ dir, centre: g - line.first, moving, planet: g });
    }
  }
  out.sort((a, b) => a.centre - b.centre);
  return out;
}

// The trains on a line at time t that reach into the street: [{ dir, centre, moving }], `centre` a local
// along-coordinate. One train every second station on each track; the two tracks are a station apart.
// Any line with `spacing`, `stationAt`, `trainLen`, `phase`, `first` and `length` runs this way (subway, elevated).
export function trainsAt(line, t) {
  if (line.isShuttle && line.planetStations?.length) return shuttleTrainsAt(line, t);
  const every = line.spacing;
  const time = t + line.phase;
  const gone = travelled(every, time);
  const moving = time - Math.floor(time / PERIOD) * PERIOD >= DWELL;
  const out = [];
  for (const dir of [1, -1]) {
    const start = line.stationAt + (dir > 0 ? 0 : every); // where train 0 of this track began
    const head = start + dir * gone;
    const lo = line.first - line.trainLen,
      hi = line.first + line.length + line.trainLen;
    for (let k = Math.ceil((lo - head) / (2 * every)); head + k * 2 * every <= hi; k++) {
      const g = head + k * 2 * every;
      out.push({ dir, centre: g - line.first, moving, planet: g });
    }
  }
  return out;
}

// Seconds of the timetable, for tests and the views.
export const SUBWAY_PERIOD = PERIOD;
