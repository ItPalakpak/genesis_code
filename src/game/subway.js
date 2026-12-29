// Subways under civilized streets. Lines run under roads picked from the planet-wide road grid (every second
// north-south road, every third east-west one, one past the highways'), so a line carries on from one street into the next. North-south
// lines run one level down, east-west lines a level below them, so they cross without meeting.
// A station is a 36 m box under its road with a platform each side. Like a real cut-and-cover station, a street
// entrance on the open ground (park or coast) beside the road leads down 30° stairs to a ticket hall just under the
// street, and stairs beside an escalator carry on down to the platform; glass skylights light the platforms. Trains keep a timetable from planet-wide places:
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
  roadWidthAt,
  cityBase,
  plainBase,
} from './world.js';

export const TUNNEL = { interior: 1.4, slab: 0.1 }; // 4.2 m high inside, 30 cm floor and roof
export const FLOORS = { ns: -1.6, ew: -3.3 }; // where each kind of line's floor slab starts
export const STATION = { half: 6, platform: 1, platformUp: 0.35 }; // 36 m long, 3 m platforms, 1 m above the track
export const TRAIN = { cars: 4, carLen: 2.9, gap: 0.1, height: 1.05, width: 0.8 };
export const TRAIN_LEN = TRAIN.cars * TRAIN.carLen + (TRAIN.cars - 1) * TRAIN.gap;
export const LINE_COLOURS = ['#d23a2a', '#2e6fb5', '#2f8a4c', '#e8b030', '#7a4a9a', '#d9822b', '#4aa3a2'];
const OPEN_GROUND = new Set([NAMES.grass, NAMES.sand]); // where a hole down to a station can be dug
const SKYLIGHTS = 2; // per platform side

// Stairs and escalators slope at 30°, as in real stations. A street entrance takes ENTRANCE_LEN tiles of open ground
// beside a platform, as near the station's end as it fits; the ticket hall under it and the road runs HALL_LEN tiles
// from the entrance's start, and the lower flight starts where the entrance ends and must land on the platform.
// `t` counts tiles from the station's middle, negative toward the end the entrance is nearer.
export const STAIR_ANGLE = 30;
const SLOPE = Math.tan((STAIR_ANGLE * Math.PI) / 180);
export const HALL = { floor: 0.1, height: 1.3, slab: 0.1 }; // 3.9 m high, its floor on the bottom of the ground
const STAIR_ROOM = 2; // blocks: no way down under a highway ramp that hangs lower than this
const ENTRANCE_LEN = 4; // opened tiles: a 1.9-block drop at 30° runs 3.3
const HALL_LEN = 6; // the hall reaches 2 tiles past the entrance, over the top of the lower flight
const LANDING = 0.3; // flat at the top of the street stairs
const RISE = 0.1; // a 30 cm step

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
import { hasAirports } from './airports.js';
import { hasPorts } from './ports.js';
export { stationCentres, trackAt };

// The two flights of a station entrance, each { t0, y0, t1, y1 }: from the street (at `ground`) down to the ticket
// hall, then from the hall down to the platform of a line whose floor is at `floor`. Both slope at STAIR_ANGLE.
// `from` is where the entrance starts (t).
export function entranceFlights(floor, ground, from = -STATION.half) {
  const platform = floor + TUNNEL.slab + STATION.platformUp;
  const top = from + LANDING,
    end = from + ENTRANCE_LEN;
  return [
    { t0: top, y0: ground, t1: top + (ground - HALL.floor) / SLOPE, y1: HALL.floor },
    { t0: end, y0: HALL.floor, t1: end + (HALL.floor - platform) / SLOPE, y1: platform },
  ];
}

// Tile k of a station with middle `centre` that covers [t, t + 1) toward an end in direction `dir` (+1: the end
// before the middle, so the stairs go down toward +along; -1: the end after it).
const tileAt = (centre, dir, t) => (dir > 0 ? centre + t : centre - t - 1);

// A station's entrances (one per platform side at most, wherever there is open ground or a building) and the skylights over the
// platforms' middle tiles that the entrance's stairs leave free. Openings list every opened tile: the entrance's
// stairwell tiles ('stairs', as many as it takes) and 'skylight' tiles.
function openingsFor(g, rows, axis, road, width, centre, floor) {
  const at = (along, across) => {
    const [x, y] = axis === 'ns' ? [across, along] : [along, across];
    const cell = x < 0 || y < 0 || x >= W || y >= rows ? null : g[y * W + x];
    return cell?.headroom < STAIR_ROOM || cell?.corner ? null : cell; // nor in a street corner's curve
  };
  const run = entranceFlights(floor, 2, 0)[1].t1 - ENTRANCE_LEN; // the lower flight's length
  const length = axis === 'ns' ? rows : W; // tiles along the line on this street
  const entrances = [];
  const openings = [];
  const flat = (k, across) => (axis === 'ns' ? { x: across, y: k } : { x: k, y: across });
  for (const [across, side] of [
    [road - 1, -1],
    [road + width, 1],
  ]) {
    // from the station's end inward, either end, until the lower flight would run off the platform
    // Open ground first (a stairwell open to the sky); else a run of open ground and buildings, where the stairs
    // start indoors or pass under the building (`indoor` per tile), as many real entrances do.
    const tries = [];
    for (const mixed of [false, true])
      for (let from = -STATION.half; from + ENTRANCE_LEN + run <= STATION.half; from++)
        for (const dir of side < 0 ? [1, -1] : [-1, 1]) tries.push({ from, dir, mixed });
    for (const { from, dir, mixed } of tries) {
      const tiles = [];
      for (let t = from; t < from + ENTRANCE_LEN; t++) tiles.push(tileAt(centre, dir, t));
      const kinds = tiles.map((k) => at(k, across)?.n);
      const fits = (n) => OPEN_GROUND.has(n) || (mixed && n === NAMES.bld);
      if (!kinds.every(fits)) continue;
      // the hall and the lower flight stay on this street, where its station box is drawn
      const reach = Math.max(HALL_LEN, ENTRANCE_LEN + Math.ceil(run));
      const inMap = (t) => tileAt(centre, dir, t) >= 0 && tileAt(centre, dir, t) < length;
      if (![from, from + reach - 1].every(inMap)) continue;
      const below = [];
      for (let t = from + ENTRANCE_LEN; t < from + ENTRANCE_LEN + run; t++)
        below.push(tileAt(centre, dir, t));
      const indoor = kinds.map((n) => n === NAMES.bld);
      entrances.push({ side, dir, from, across, centre, tiles, below, indoor });
      tiles.forEach((k, i) => {
        if (!indoor[i]) openings.push({ ...flat(k, across), kind: 'stairs', side });
      });
      break;
    }
    const busy = new Set(entrances.filter((e) => e.side === side).flatMap((e) => [...e.tiles, ...e.below]));
    let count = 0;
    for (let k = centre - 2; k <= centre + 2 && count < SKYLIGHTS; k++) {
      if (busy.has(k) || !OPEN_GROUND.has(at(k, across)?.n)) continue;
      openings.push({ ...flat(k, across), kind: 'skylight', side });
      count++;
    }
  }
  return { entrances, openings };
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
      airports: hasAirports(civ), // lines end at an airport's fence
      ports: hasPorts(civ), // and at a port's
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
    // where the road is wider than plain its stations are too: the platforms reach the pavements, or nobody could get down to them
    const widthAt = (k) =>
      roadWidthAt(index, axis === 'ns' ? ROAD_EVERY_X : ROAD_EVERY_Y, first + Math.floor(k), cityBase(frame));
    const stations = span.stations.map((s) => {
      const out = Math.max(0, widthAt(s.centre) - width) / 2;
      return {
        ...s,
        out,
        ...openingsFor(g, rows, axis, road - out, width + 2 * out, s.centre, FLOORS[axis]),
      };
    });
    lines.push({
      axis,
      road,
      width, // the road's lanes: the box runs under all of them
      first, // planet-wide along-coordinate of the street's edge (row 0 or column 0)
      length,
      floor: FLOORS[axis],
      colour: LINE_COLOURS[hs(`${plainBase(frame.base)}:line:${axis}:${index}`) % LINE_COLOURS.length],
      name: `${axis === 'ns' ? 'North–South' : 'East–West'} Line ${mod(index, 100)}`,
      phase: hs(`${plainBase(frame.base)}:timetable:${axis}:${index}`) % PERIOD,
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
  // An east-west station's shafts pass the north-south level on their way down: never through a north-south box.
  // Its ticket halls sit at the same level as north-south ones, so they keep apart too.
  const nsBoxes = lines.filter((l) => l.axis === 'ns');
  const nsHalls = new Set(nsBoxes.flatMap((l) => l.stations.flatMap((s) => hallTiles(l, s))));
  const underNs = (x, y) => nsBoxes.some((ns) => inSection(ns, y, x));
  for (const line of lines)
    for (const s of line.stations) {
      const isDeep = line.axis === 'ew';
      const clashes = (e) => {
        const tiles = hallTiles(line, { entrances: [e] });
        return (
          !isUnderRoad(g, tiles) ||
          (isDeep && (e.below.some((k) => underNs(k, e.across)) || tiles.some((key) => nsHalls.has(key))))
        );
      };
      const dropped = new Set(s.entrances.filter(clashes).map((e) => e.side));
      s.entrances = s.entrances.filter((e) => !dropped.has(e.side));
      s.openings = s.openings.filter(
        (o) => !(o.kind === 'stairs' && dropped.has(o.side)) && !(isDeep && underNs(o.x, o.y)),
      );
    }
  const openings = new Set();
  for (const line of lines)
    for (const s of line.stations) for (const o of s.openings) openings.add(o.y * W + o.x);
  return { lines, openings };
}

// Whether a ticket hall ('x,y' tiles) lies beside a road that is there: where the road has a gap nobody would come by, and in a pond,
// whose bed is lower than the street, the hall would stick out.
function isUnderRoad(g, tiles) {
  const cells = tiles.flatMap((key) => {
    const [x, y] = key.split(',').map(Number);
    return x >= 0 && x < W && y >= 0 && g[y * W + x] ? [g[y * W + x]] : [];
  });
  return cells.some((c) => c.n === NAMES.road) && cells.every((c) => c.n !== NAMES.water);
}
const stationAt = (line, along) => line.stations.find((s) => Math.abs(along - s.centre) < STATION.half);
// The map tiles ('x,y') a station's ticket halls take: the entrance's row and the road beside it, HALL tiles long.
function hallTiles(line, s) {
  const keys = [];
  for (const e of s.entrances) {
    const [from, to] = e.side < 0 ? [e.across, line.road + line.width] : [line.road, e.across + 1];
    for (let t = e.from; t < e.from + HALL_LEN; t++)
      for (let a = from; a < to; a++) {
        const k = tileAt(e.centre, e.dir, t);
        keys.push(line.axis === 'ns' ? `${a},${k}` : `${k},${a}`);
      }
  }
  return keys;
}
// The across-tiles a line's box takes at `along`: its two lanes, plus a platform each side at a station (`out`: tiles wider still).
function sectionAt(line, along) {
  const s = stationAt(line, along);
  const more = s ? 1 + (s.out ?? 0) : 0;
  return [line.road - more, line.road + line.width + more];
}
// Whether tile (along, across) of a line's own axes lies inside its tunnel or station box.
export function inSection(line, along, across) {
  if (along + 1 <= line.startK || along >= line.endK) return false;
  const [from, to] = sectionAt(line, along + 0.5);
  return across >= from && across < to;
}

// The tiles (indices) with a station's platforms, stairs or ticket halls under them, or a tunnel: nothing may be dug
// deep there (foundations.js). As a map: true where stairs come right up to the street, else false.
export function dugTiles(subway, rows) {
  const tiles = new Map();
  for (const line of subway.lines) {
    for (const s of line.stations)
      for (const key of hallTiles(line, s)) {
        const [x, y] = key.split(',').map(Number);
        tiles.set(y * W + x, false);
      }
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < W; x++)
        if (line.axis === 'ns' ? inSection(line, y, x) : inSection(line, x, y)) tiles.set(y * W + x, false);
    for (const s of line.stations)
      for (const { across, tiles: stairs } of s.entrances)
        for (const along of stairs)
          tiles.set(line.axis === 'ns' ? along * W + across : across * W + along, true);
  }
  return tiles;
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
  hall: '#c9c4b8', // ticket hall floor
  tiles: '#e4e0d6', // tiled walls in the hall and on the platforms
  escalator: '#2a2d33',
  rubber: '#16181c', // handrails
  machine: '#3a3f48',
  board: '#f4f1e8', // the white of a station-name sign
  bench: '#7a5a3a',
};
const GAUGE = 0.48; // 1.435 m between the rails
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
    const platformTop = floorTop + STATION.platformUp;
    // the roof stays on except under a skylight and over the lower flights of stairs
    const cut = new Set();
    for (const s of line.stations) {
      for (const o of s.openings) if (o.kind === 'skylight') cut.add(ns ? `${o.y},${o.x}` : `${o.x},${o.y}`);
      for (const e of s.entrances) for (const k of e.below) cut.add(`${k},${e.across}`);
    }
    const busy = (k, a) => cut.has(`${k},${a}`); // a platform tile under stairs or a skylight shaft
    for (let k = Math.max(0, Math.floor(line.startK)); k < Math.min(line.length, Math.ceil(line.endK)); k++) {
      const mid = k + 0.5;
      const station = stationAt(line, mid);
      const [from, to] = sectionAt(line, mid);
      put(mid, (from + to) / 2, line.floor, 1, TUNNEL.slab, to - from, 'concrete'); // floor
      for (let a = from; a < to; a++) if (!busy(k, a)) put(mid, a + 0.5, roofAt, 1, TUNNEL.slab, 1, 'roof');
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
      if (k % 2 === 0) put(mid, line.road + line.width / 2, floorTop, 0.1, TUNNEL.interior, 0.1, 'tiles'); // pillar
      for (const [a, edge, wall] of [
        [from, line.road - 0.06, from + 0.11],
        [to - 1, line.road + line.width + 0.06, to - 0.11],
      ]) {
        const wide = 1 + (station.out ?? 0);
        const across = a === from ? from + wide / 2 : to - wide / 2;
        put(mid, across, floorTop, 1, STATION.platformUp, wide, 'platform');
        put(mid, edge, floorTop + STATION.platformUp, 1, 0.01, 0.12, 'edge');
        dressPlatform(put, k, a, wall, platformTop, roofAt, busy(k, a), k - Math.round(station.centre));
        // the platform's ends, where the box narrows back to the tunnel
        if (!stationAt(line, mid - 1))
          put(k + 0.05, across, floorTop, 0.1, TUNNEL.interior, wide, 'concrete');
        if (!stationAt(line, mid + 1))
          put(k + 0.95, across, floorTop, 0.1, TUNNEL.interior, wide, 'concrete');
      }
    }
    for (const s of line.stations) {
      for (const o of s.openings) if (o.kind === 'skylight') addSkylight(put, line, o, roofAt, ground);
      for (const e of s.entrances) addEntrance(put, boxes, line, e, roofAt, ground);
    }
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

// A platform tile's fittings: tiled wall with a band in the line's colour, a light over it, a station-name sign every
// 4 tiles and a bench every 3 (not where stairs come down). `wall` is the across-middle of the wall's tiled face.
function dressPlatform(put, k, a, wall, platformTop, roofAt, underStairs, fromMiddle) {
  const mid = k + 0.5;
  put(mid, wall, platformTop, 1, roofAt - platformTop, 0.02, 'tiles');
  put(mid, wall, platformTop + 0.55, 1, 0.1, 0.03, 'band');
  put(mid, a + 0.5, roofAt - 0.03, 0.8, 0.03, 0.12, 'light');
  if (fromMiddle % 4 === 0) {
    put(mid, wall, platformTop + 0.75, 0.6, 0.16, 0.04, 'board');
    put(mid, wall, platformTop + 0.79, 0.12, 0.08, 0.05, 'sign');
  }
  if (!underStairs && Math.abs(fromMiddle % 3) === 1) {
    const seat = a + 0.5 + (wall - (a + 0.5)) * 0.55; // against the wall
    put(mid, seat, platformTop + 0.13, 0.5, 0.04, 0.15, 'bench');
    put(mid, seat, platformTop, 0.06, 0.13, 0.12, 'metal');
  }
}

// A walk-on glass skylight over a platform, its shaft lined down to the station's roof on a deeper line.
function addSkylight(put, line, o, roofAt, ground) {
  const ns = line.axis === 'ns';
  const along = ns ? o.y : o.x,
    across = ns ? o.x : o.y;
  const roofTop = roofAt + TUNNEL.slab;
  if (roofTop < -1e-9) {
    put(along + 0.5, across + 0.05, roofTop, 1, -roofTop, 0.1, 'concrete');
    put(along + 0.5, across + 0.95, roofTop, 1, -roofTop, 0.1, 'concrete');
    put(along + 0.05, across + 0.5, roofTop, 0.1, -roofTop, 1, 'concrete');
    put(along + 0.95, across + 0.5, roofTop, 0.1, -roofTop, 1, 'concrete');
  }
  const tile = { tile: { x: o.x, y: o.y } };
  put(along + 0.5, across + 0.5, ground - 0.04, 1, 0.04, 1, 'glass', tile);
  put(along + 0.5, across + 0.02, ground, 1, 0.03, 0.04, 'metal');
  put(along + 0.5, across + 0.98, ground, 1, 0.03, 0.04, 'metal');
}

// A station entrance (see openingsFor): on the street a stairwell with low walls, a glass canopy and a sign post in
// the line's colour; 30° stairs down to the ticket hall (fare gates, ticket machines, lights) under the street and
// the road; then stairs beside an up escalator, also at 30°, down to the platform.
function addEntrance(put, boxes, line, e, roofAt, ground) {
  const ns = line.axis === 'ns';
  const { dir, across: a, centre } = e;
  const at = (t) => centre + dir * t; // along-position of local t
  const span = (t0, t1) => [(at(t0) + at(t1)) / 2, Math.abs(t1 - t0)]; // middle and length of [t0, t1]
  const box = (t0, t1, across, y, h, acrossLen, kind, extra) => {
    const [mid, len] = span(t0, t1);
    put(mid, across, y, len, h, acrossLen, kind, extra);
  };
  // a slim box sloping down along the stairs from (t0, y0) to (t1, y1), centred at `across`
  const slope = (t0, y0, t1, y1, across, h, acrossLen, kind) => {
    const [mid, len] = span(t0, t1);
    boxes.push({
      x: ns ? across : mid,
      z: ns ? mid : across,
      y: (y0 + y1) / 2 - h / 2,
      w: Math.hypot(len, y0 - y1),
      h,
      d: acrossLen,
      kind,
      c: SUBWAY_COLOURS[kind] ?? line.colour,
      yaw: ns ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : dir > 0 ? 0 : Math.PI,
      pitch: -Math.atan2(y0 - y1, len),
    });
  };
  // steps from (t0, y0) down to (t1, y1), each a solid block down to `base`, `width` wide at `across`
  const steps = (t0, y0, t1, y1, across, width, base, extra = {}) => {
    const n = Math.max(1, Math.round((y0 - y1) / RISE));
    for (let i = 0; i < n; i++) {
      const top = y0 - ((i + 0.5) * (y0 - y1)) / n; // half a step under the top, half above the bottom
      const from = t0 + (i * (t1 - t0)) / n,
        to = t0 + ((i + 1) * (t1 - t0)) / n;
      box(from, to, across, base, top - base, width, 'stairs', i ? {} : extra);
    }
  };
  const [upper, lower] = entranceFlights(line.floor, ground, e.from);
  const well = { from: e.from, to: e.from + ENTRANCE_LEN }; // the opened stairwell tiles (t)
  const hallEnd = e.from + HALL_LEN;
  const mid = a + 0.5;
  const outer = e.side < 0 ? a + 0.05 : a + 0.95; // the stairwell's side away from the road
  const inner = e.side < 0 ? a + 0.95 : a + 0.05;
  const far = e.side < 0 ? line.road + line.width - 0.05 : line.road + 0.05; // the hall's wall across the road
  const hallMid = (inner + far) / 2,
    hallWide = Math.abs(far - inner);
  const ceiling = HALL.floor + HALL.height;
  const first = e.tiles[0];
  const tile = { tile: ns ? { x: a, y: first } : { x: first, y: a } };

  // On the street: the top landing, low walls round the open part of the stairwell, and a canopy with a lit sign
  // post over its top; an entrance that starts inside a building gets a sign and a small canopy on its front instead.
  const open = (i) => !e.indoor?.[i]; // tile i of the entrance (from its street end) is open to the sky
  box(well.from, upper.t0, mid, ground - 0.3, 0.3, 1, 'stairs', tile);
  for (let i = 0; i < ENTRANCE_LEN; i++) {
    if (!open(i)) continue;
    const t = well.from + i;
    box(t, t + 1, outer, ground, RAIL_H, 0.08, 'concrete');
    box(t, t + 1, inner, ground, RAIL_H, 0.08, 'concrete');
    if (i === ENTRANCE_LEN - 1) box(t + 0.96, t + 1, mid, ground, RAIL_H, 1, 'concrete');
  }
  if (open(0)) {
    const roofed = open(1) ? 2 : 1;
    for (const t of [well.from + 0.05, well.from + roofed - 0.05])
      for (const side of [outer, inner]) box(t - 0.03, t + 0.03, side, ground, 0.95, 0.05, 'metal');
    box(well.from, well.from + roofed, mid, ground + 0.95, 0.04, 1.04, 'glass');
    box(well.from + 0.1, well.from + 0.2, outer, ground, 1.2, 0.08, 'metal'); // sign post
    box(well.from + 0.05, well.from + 0.25, outer, ground + 1.0, 0.25, 0.2, 'sign');
    box(well.from + 0.07, well.from + 0.23, outer, ground + 1.25, 0.04, 0.16, 'light');
  } else {
    const front = inner + (e.side < 0 ? 0.08 : -0.08); // just out from the building's road-side wall
    box(well.from + 0.15, well.from + 0.85, front, ground + 0.7, 0.25, 0.06, 'sign');
    box(
      well.from + 0.2,
      well.from + 0.8,
      front + (e.side < 0 ? 0.04 : -0.04),
      ground + 0.8,
      0.05,
      0.02,
      'light',
    );
    box(well.from, well.from + 1, front + (e.side < 0 ? 0.12 : -0.12), ground + 1.0, 0.04, 0.3, 'glass');
  }

  // The street stairs, the stairwell's walls down to the hall, and handrails.
  steps(upper.t0, upper.y0, upper.t1, upper.y1, mid, 0.8, HALL.floor);
  box(well.from, well.to, outer, HALL.floor, ground - HALL.floor, 0.08, 'tiles');
  box(well.from, well.to, inner, ceiling, ground - ceiling, 0.08, 'tiles');
  box(well.from, well.from + 0.05, mid, HALL.floor, ground - HALL.floor, 1, 'tiles');
  for (const side of [mid - 0.36, mid + 0.36])
    slope(upper.t0, upper.y0 + 0.3, upper.t1, upper.y1 + 0.3, side, 0.03, 0.03, 'metal');

  // The ticket hall: from the station's end to its middle, under the entrance's row and the road beside it.
  box(well.from, well.to, mid, 0, HALL.floor, 1, 'hall');
  box(well.from, hallEnd, hallMid, 0, HALL.floor, hallWide, 'hall');
  box(well.from, hallEnd, far, HALL.floor, HALL.height, 0.08, 'tiles');
  box(well.from, hallEnd, far, HALL.floor + 0.5, 0.1, 0.1, 'band');
  box(well.from, well.from + 0.05, hallMid, HALL.floor, HALL.height, hallWide, 'tiles');
  box(hallEnd - 0.05, hallEnd, hallMid, HALL.floor, HALL.height, hallWide, 'tiles');
  box(well.to, hallEnd, outer, HALL.floor, HALL.height, 0.08, 'tiles');
  box(well.from, hallEnd, hallMid, ceiling, HALL.slab, hallWide, 'roof');
  box(well.to, hallEnd, mid, ceiling, HALL.slab, 1, 'roof');
  for (let t = well.from + 1; t < hallEnd; t += 2)
    box(t - 0.3, t + 0.3, hallMid, ceiling - 0.03, 0.03, hallWide * 0.4, 'light');
  const toWall = e.side < 0 ? -1 : 1; // from the far wall back into the hall
  for (const t of [well.from + 1.4, well.from + 2.2]) {
    box(t - 0.15, t + 0.15, far - toWall * 0.12, HALL.floor, 0.55, 0.14, 'machine');
    box(t - 0.1, t + 0.1, far - toWall * 0.2, HALL.floor + 0.35, 0.12, 0.02, 'light');
  }
  // fare gates across the landing between the flights
  for (const off of [-0.4, -0.13, 0.13, 0.4])
    box(well.to - 0.3, well.to - 0.12, mid + off, HALL.floor, 0.33, 0.06, 'metal');

  // Down to the platform: stairs on the wall side, an up escalator beside them.
  const stairsAt = (outer + mid) / 2,
    liftAt = (inner + mid) / 2;
  steps(lower.t0, lower.y0, lower.t1, lower.y1, stairsAt, 0.4, lower.y1);
  for (const side of [stairsAt - 0.2, stairsAt + 0.2])
    slope(lower.t0, lower.y0 + 0.3, lower.t1, lower.y1 + 0.3, side, 0.03, 0.03, 'metal');
  slope(lower.t0, lower.y0 - 0.06, lower.t1, lower.y1 - 0.06, liftAt, 0.12, 0.3, 'escalator');
  for (const side of [liftAt - 0.18, liftAt + 0.18]) {
    slope(lower.t0, lower.y0 + 0.12, lower.t1, lower.y1 + 0.12, side, 0.24, 0.02, 'glass');
    slope(lower.t0, lower.y0 + 0.26, lower.t1, lower.y1 + 0.26, side, 0.04, 0.05, 'rubber');
  }
  box(lower.t0 - 0.3, lower.t0, liftAt, HALL.floor - 0.02, 0.03, 0.34, 'metal'); // comb plates
  box(lower.t1, lower.t1 + 0.3, liftAt, lower.y1 - 0.02, 0.03, 0.34, 'metal');
  // the shaft from the hall's floor down to a deeper station's roof, lined in concrete
  const roofTop = roofAt + TUNNEL.slab;
  if (roofTop < -1e-9) {
    const end = Math.ceil(lower.t1);
    box(well.to, end, outer, roofTop, -roofTop, 0.08, 'concrete');
    box(well.to, end, inner, roofTop, -roofTop, 0.08, 'concrete');
    box(end - 0.05, end, mid, roofTop, -roofTop, 1, 'concrete');
  }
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
