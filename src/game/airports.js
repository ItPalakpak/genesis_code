// Airports: real-size airfields on a civilized planet's flat dry land next to its cities. Each one is a fenced
// rectangle in planet-wide street tiles (1 tile = 3 m) round an east-west runway 900 m long, far longer than a
// street (40 × 26 tiles), so it is laid out once for the whole planet, like the highways, and every street shows its
// own slice of it. Sites keep clear of every highway and interchange, of mountains, ice and the cities themselves;
// up to 30% of one may stand on land reclaimed from the sea. Planes land into the wind from the side with room for a
// steep 5° approach (as at London City): at least 120 tiles to the next highway, and a corridor clear of buildings,
// cities and mountains under the glide path. The layout depends on the planet alone (its cities as a Type I planet
// has them, as world.js cityStreetAt does), so every street agrees. Type 0 and Type I planets fly from them; a natural
// planet has none, and from Type II flying cars and spaceports take over (their sky lanes would cross the approach).
// Nothing here is saved.
import {
  W,
  H,
  NAMES,
  P,
  hs,
  roadAt,
  roadFloor,
  roadPos,
  roadStart,
  roadStartAt,
  roadWidthAt,
  MAIN_WIDTH,
  planetCityClusters,
  streetFrame,
  cellRow,
  groundEnd,
  groundTop,
  isWindow,
  mapTileAt,
  plainBase,
  rowCount,
  SIDE_WIDTH,
  withPlainRoads,
} from './world.js';
import { EVERY } from './highways.js';
import { getPlanetSea } from './coastalLine.js';
import { bestPortRoute, crossesRoute } from './portRoutes.js';
import { stationBoxes, stationNear, stationCell, entranceGap } from './portStations.js';
import { PLANET_SIZES, planetSize } from './planetTypes.js';

export const PLANET_W = W * W; // street tiles round the planet (it wraps east-west)
export const RUNWAY = { length: 300, width: 15 }; // 900 m × 45 m: a regional airliner's runway
export const AIRPORT = { w: 360, h: 120 }; // the fence: the runway with its ends, taxiway, apron, terminal
// Tiles kept from a highway's deck: an east-west one (the fence lies between two north-south highways, so the
// crossings with their interchange land, 30 tiles round, are off to its sides) and a north-south one.
const HIGHWAY_CLEAR = { rows: 8, cols: 35 };
const SEA_SHARE = 0.3; // of the planet tiles under the fence, at most this many may be sea (reclaimed land)
const LAND_MARGIN = 13; // half a street round the fence must be flat dry land too (mountain slopes reach 12)
const CITY_NEAR = 3; // planet tiles: an airport serves a city at most this far away
const STEP = { x: 20, y: 13 }; // where sites are tried
// The approach: a 5° glide down to 5 blocks (15 m) over the threshold, which stands 30 tiles in from the fence. Under
// it, a corridor 15 tiles each side of the centre line and 245 tiles out from the threshold keeps no buildings, so
// the glide stays 3 blocks over the tallest (23.25); the next highway is at least 120 tiles past the fence.
export const APPROACH = { glide: (5 * Math.PI) / 180, over: 5, length: 245, half: 15, highway: 120 };
export const hasAirports = (civ) => civ === 0 || civ === 1;
// Planes are seen from 400 tiles out on the approach and climb out at 12° until 400 tiles past the far end.
export const FLIGHT = { visible: 400, climb: (12 * Math.PI) / 180 };
const BUILDABLE = new Set([NAMES.sand, NAMES.forest, NAMES.hills]);
const mod = (v, n) => ((v % n) + n) % n;
const rectOf = ({ gx, gy }) => ({ gx, gy, w: AIRPORT.w, h: AIRPORT.h });

// Planet-wide rows and columns where the highways run (their first lane), as game/highways.js lays them out.
function highwayLines(base) {
  const rows = [],
    cols = [];
  const [top, end] = [groundTop(base), groundEnd(base)];
  for (let k = -2; roadStart(k * EVERY.ew, 'y') < end + HIGHWAY_CLEAR.rows; k++) {
    const s = roadStart(k * EVERY.ew, 'y');
    if (s > top - HIGHWAY_CLEAR.rows) rows.push(s);
  }
  for (let k = -1; roadStart(k * EVERY.ns, 'x') < PLANET_W + HIGHWAY_CLEAR.cols; k++)
    cols.push(roadStart(k * EVERY.ns, 'x'));
  return { rows, cols };
}

// Whether a fence with its top-left at (gx, gy) keeps clear of every highway: null if not, else how many tiles lie
// between it and the nearest north-south highway to the west and to the east.
function clearOfHighways(gx, gy, lines) {
  const near = (start, from, to, clear) => start + MAIN_WIDTH + clear > from && start - clear < to;
  if (lines.rows.some((s) => near(s, gy, gy + AIRPORT.h, HIGHWAY_CLEAR.rows))) return null;
  let west = Infinity,
    east = Infinity;
  for (const s of lines.cols)
    for (const shift of [-PLANET_W, 0, PLANET_W]) {
      const start = s + shift;
      if (near(start, gx, gx + AIRPORT.w, HIGHWAY_CLEAR.cols)) return null;
      if (start + MAIN_WIDTH <= gx) west = Math.min(west, gx - start - MAIN_WIDTH);
      if (start >= gx + AIRPORT.w) east = Math.min(east, start - gx - AIRPORT.w);
    }
  return { west, east };
}

// The approach corridor (planet-wide tiles; gx0 may lie west of 0 or past PLANET_W) for a fence at (gx, gy) whose
// planes land heading `dir` (+1 east: they come in from the west).
function approachOf(gx, gy, dir) {
  const centre = gy + (LAYOUT.runway.v[0] + LAYOUT.runway.v[1]) / 2;
  const threshold = gx + (dir > 0 ? LAYOUT.runway.u[0] : LAYOUT.runway.u[1]);
  const [x0, x1] =
    dir > 0 ? [threshold - APPROACH.length, gx] : [gx + AIRPORT.w, threshold + APPROACH.length];
  return {
    gx0: x0,
    gx1: x1,
    gy0: centre - APPROACH.half,
    gy1: centre + APPROACH.half,
    dir,
    threshold,
    centre,
  };
}

// The land cells a rectangle of street tiles touches (by their place on the planet's map), the globe wrapping east-west.
function planetTilesUnder(base, gx, gy, w, h) {
  const tiles = [];
  for (let py = cellRow(base, gy); py <= cellRow(base, gy + h - 1); py++)
    for (let px = Math.floor(gx / W); px <= Math.floor((gx + w - 1) / W); px++)
      tiles.push({ px: mod(px, W), py });
  return tiles;
}

// The road into an airport, its port highway (portRoutes.js): of the north-south roads meeting the car park's south side, the one
// nearest its middle that can run straight on over buildable land to the next east-west highway's road, all its width inside the car
// park's. { index, gx, width } where it passes the fence, `row`, the first row of the next junction south of the fence, and the
// `route`. Null when none can: no airport stands there.
function entranceOf(gx, gy, base, planetG) {
  if (!isWindow(base)) return plainEntranceOf(gx, gy, base, planetG);
  const west = gx + LAYOUT.parking.u[0],
    east = gx + LAYOUT.parking.u[1],
    south = gy + AIRPORT.h;
  let k = roadFloor(south, 'y');
  while (roadStart(k, 'y') < south) k++;
  const row = roadStart(k, 'y');
  const route = bestPortRoute(base, {
    axis: 'x',
    lo: west,
    hi: east,
    middle: (west + east) / 2,
    edge: south,
    way: 1,
  });
  if (!route) return null;
  const middle = roadPos(route.index, 'x') + SIDE_WIDTH / 2;
  // the index the street tiles see: columns round the planet run 0 … PLANET_W − 1
  const index = roadAt(mod(roadPos(route.index, 'x'), PLANET_W), 'x').index;
  return { index, gx: mod(middle - route.width / 2, PLANET_W), width: route.width, row, route };
}

// On a small planet of the old kind, the road into an airport: of the north-south roads meeting the car park's south side, the one nearest its middle
// (a block is 64 tiles at most, so the car park always has one) with buildable land all the way. It comes up from the
// next east-west road south of the fence: { index, gx, width } where it passes the fence, and `row`, the first row
// of that junction. Null when sea or mountains lie south of every such road: no airport can stand there.
function plainEntranceOf(gx, gy, base, planetG) {
  const west = gx + LAYOUT.parking.u[0],
    east = gx + LAYOUT.parking.u[1],
    south = gy + AIRPORT.h;
  const middle = (west + east) / 2;
  let k = roadFloor(south, 'y');
  while (roadStart(k, 'y') < south) k++;
  const row = roadStart(k, 'y');
  let best = null;
  for (let k = roadFloor(west, 'x'); roadPos(k, 'x') < east; k++) {
    const start = roadStartAt(k, 'x', south - 1, base),
      width = roadWidthAt(k, 'x', south - 1, base);
    if (!width || start < west || start + width > east) continue; // a gap, or not all of it
    const land = planetTilesUnder(base, start, south, width, row - south + 1).every(
      ({ px, py }) => py < rowCount(base) && BUILDABLE.has(planetG[py * W + px].n),
    );
    if (!land) continue;
    const off = Math.abs(start + width / 2 - middle);
    if (!best || off < best.off) best = { off, start, width };
  }
  if (!best) return null;
  // the index the street tiles see: columns round the planet run 0 … PLANET_W − 1
  const column = mod(best.start, PLANET_W);
  return { index: roadAt(column, 'x', south - 1, base).index, gx: column, width: best.width, row };
}

// In a window (world.js) every street of the planet decides for itself, so the streets round it agree: about 1 in 3 may have
// an airport (or a port), the best site in it. Returns whether a site at (gx, gy) is in a street that has none to come.
const SERVED = 3;
export function oneToATile(base, what) {
  const done = new Set();
  return (gx, gy) => {
    const { x, y } = mapTileAt(base, gx, gy);
    const id = `${plainBase(base)}:${what}:${x},${y}`;
    if (hs(id) % SERVED || done.has(id)) return true;
    done.add(id);
    return false;
  };
}

const cache = new Map();
// A planet's airports: [{ id, gx, gy, w, h, approach, runway: { gx, gy, length, width } }] in planet-wide street
// tiles, nearest its cities first; `approach.dir` is the way planes land and take off (+1 east, -1 west). Medium and small planets get one at most, large and giant ones two.
export function planetAirports(base) {
  if (cache.has(base)) return cache.get(base);
  const airports = withPlainRoads(() => planAirports(base));
  cache.set(base, airports);
  return airports;
}
function planAirports(base) {
  const { planetG } = getPlanetSea(base, PLANET_W);
  const cities = planetCityClusters(planetG, base, 1).flatMap((c) => c.tiles);
  const city = new Set(cities.map((t) => t.y * W + t.x));
  const lines = highwayLines(base);
  const rows = rowCount(base);
  const top = groundTop(base);
  const want = PLANET_SIZES[planetSize(base)].cities >= 5 ? 2 : 1;
  const sites = [];
  for (let gy = top; gy + AIRPORT.h <= groundEnd(base); gy += STEP.y)
    for (let gx = 0; gx < PLANET_W; gx += STEP.x) {
      const clear = clearOfHighways(gx, gy, lines);
      if (!clear) continue;
      const under = planetTilesUnder(
        base,
        gx - LAND_MARGIN,
        gy - LAND_MARGIN,
        AIRPORT.w + 2 * LAND_MARGIN,
        AIRPORT.h + 2 * LAND_MARGIN,
      );
      const kinds = under.map(({ px, py }) => (py < 0 || py >= rows ? null : planetG[py * W + px].n));
      const blocked = under.some(({ px, py }, i) => {
        const n = kinds[i];
        return n === null || city.has(py * W + px) || (n !== NAMES.ocean && !BUILDABLE.has(n));
      });
      if (blocked) continue;
      const fence = planetTilesUnder(base, gx, gy, AIRPORT.w, AIRPORT.h);
      const sea = fence.filter(({ px, py }) => planetG[py * W + px].n === NAMES.ocean).length;
      if (sea > fence.length * SEA_SHARE) continue;
      const mx = (gx + AIRPORT.w / 2) / W,
        my = (gy - top + AIRPORT.h / 2) / H;
      const away = Math.min(
        ...cities.map((t) =>
          Math.hypot(Math.min(Math.abs(t.x + 0.5 - mx), W - Math.abs(t.x + 0.5 - mx)), t.y + 0.5 - my),
        ),
      );
      if (away > CITY_NEAR + AIRPORT.w / W / 2) continue;
      // land from the side with room for the approach, under a corridor clear of cities and mountains
      const dirs = [1, -1].filter((d) => (d > 0 ? clear.west : clear.east) >= APPROACH.highway);
      const dir = dirs.find((d) => {
        const c = approachOf(gx, gy, d);
        return planetTilesUnder(base, c.gx0, c.gy0, c.gx1 - c.gx0, c.gy1 - c.gy0).every(
          ({ px, py }) =>
            py >= 0 && py < rows && !city.has(py * W + px) && planetG[py * W + px].n !== NAMES.mtn,
        );
      });
      // planes fly low for 400 tiles beyond either runway end: no mountain rises there
      const reach = FLIGHT.visible;
      const lowFlight = planetTilesUnder(base, gx - reach, gy, AIRPORT.w + 2 * reach, AIRPORT.h);
      if (lowFlight.some(({ px, py }) => py < 0 || py >= rows || planetG[py * W + px].n === NAMES.mtn))
        continue;
      const entrance = dir && entranceOf(gx, gy, base, planetG);
      if (entrance) sites.push({ gx, gy, away, dir, entrance });
    }
  sites.sort((a, b) => a.away - b.away || a.gy - b.gy || a.gx - b.gx);
  const chosen = [];
  const isServed = oneToATile(base, 'airport');
  for (const s of sites) {
    if (isWindow(base) ? isServed(s.gx + AIRPORT.w / 2, s.gy + AIRPORT.h / 2) : chosen.length >= want)
      continue;
    const overlaps = chosen.some(
      (o) =>
        Math.abs(o.gy - s.gy) < AIRPORT.h * 2 &&
        Math.min(mod(o.gx - s.gx, PLANET_W), mod(s.gx - o.gx, PLANET_W)) < AIRPORT.w * 1.5,
    );
    const isCrossed = (o) =>
      crossesRoute(o.entrance.route, rectOf(s)) || crossesRoute(s.entrance.route, rectOf(o));
    if (!overlaps && !chosen.some(isCrossed)) chosen.push(s);
  }
  return chosen.map(({ gx, gy, dir, entrance }, id) => ({
    id,
    gx,
    gy,
    w: AIRPORT.w,
    h: AIRPORT.h,
    approach: approachOf(gx, gy, dir),
    entrance,
    runway: {
      gx: gx + (AIRPORT.w - RUNWAY.length) / 2,
      gy: gy + 22,
      length: RUNWAY.length,
      width: RUNWAY.width,
    },
    route: entrance.route && { ...entrance.route, kind: 'airport', id },
  }));
}

// Whether planet-wide tile (gx, gy) lies under an airport's approach corridor, outside its fence.
export function inApproach(base, gx, gy) {
  return planetAirports(base).some(({ approach: c }) => {
    if (gy < c.gy0 || gy >= c.gy1) return false;
    return mod(gx - c.gx0, PLANET_W) < c.gx1 - c.gx0;
  });
}

// The airport whose fence holds planet-wide tile (gx, gy), or null.
export function airportAt(base, gx, gy) {
  return (
    planetAirports(base).find((a) => gy >= a.gy && gy < a.gy + a.h && mod(gx - a.gx, PLANET_W) < a.w) ?? null
  );
}

// Whether planet-wide tile (gx, gy) is on airport `a`'s entrance road: south of the car park, from there down to the
// junction beyond the fence.
function onEntranceRoad(a, base, gx, gy) {
  const { index, row } = a.entrance;
  if (gy < a.gy + LAYOUT.parking.v[1] || gy >= row) return false;
  return roadAt(mod(gx, PLANET_W), 'x', gy, base)?.index === index;
}

// The airport's plan, in tiles from its fence's north-west corner (u east, v south): runway, its grass strip,
// a parallel taxiway with four links, the apron by the terminal (stands for six airliners), remote stands to the
// west, a cargo and hangar apron to the east, then the buildings and the car park on the landside edge.
export const LAYOUT = {
  runway: { u: [30, 330], v: [22, 37] },
  taxiway: { u: [30, 330], v: [55, 63] },
  links: [30, 120, 230, 322].map((u) => ({ u: [u, u + 8], v: [37, 55] })),
  apron: { u: [90, 280], v: [63, 95] },
  remote: { u: [30, 90], v: [63, 88] },
  cargo: { u: [280, 330], v: [63, 92] },
  terminal: { u: [110, 250], v: [95, 108] },
  tower: { u: [262, 270], v: [97, 105] },
  hangars: { u: [285, 325], v: [92, 108] },
  fuel: { u: [40, 75], v: [92, 110] },
  parking: { u: [100, 260], v: [108, 118] },
};
const inside = (r, u, v) => u >= r.u[0] && u < r.u[1] && v >= r.v[0] && v < r.v[1];

// What covers tile (u, v) of an airport: 'runway', 'taxiway', 'apron' (stands, remote, cargo), a building's
// footprint ('terminal', 'tower', 'hangar', 'fuel'), 'parking' or plain 'airfield' grass.
export function airportPart(u, v) {
  if (inside(LAYOUT.runway, u, v)) return 'runway';
  if (inside(LAYOUT.taxiway, u, v) || LAYOUT.links.some((r) => inside(r, u, v))) return 'taxiway';
  if (inside(LAYOUT.apron, u, v) || inside(LAYOUT.remote, u, v) || inside(LAYOUT.cargo, u, v)) return 'apron';
  if (inside(LAYOUT.terminal, u, v)) return 'terminal';
  if (inside(LAYOUT.tower, u, v)) return 'tower';
  if (inside(LAYOUT.hangars, u, v)) return 'hangar';
  if (inside(LAYOUT.fuel, u, v)) return 'fuel';
  if (inside(LAYOUT.parking, u, v)) return 'parking';
  return 'airfield';
}

// Where the public may go: into the terminal and the car park. Everything else inside the fence is airside.
const PUBLIC_PARTS = new Set(['terminal', 'parking']);

// How each part's tiles look: park tiles (so the road, traffic and crowd systems leave them alone, as they do the
// stairs up a mountain) where nothing grows, drawn with `tex` instead of grass where they are paved.
const PART_CELLS = {
  runway: { tex: NAMES.road, c: '#3c3d42', label: 'runway' },
  taxiway: { tex: NAMES.road, c: '#4b4b52', label: 'taxiway' },
  apron: { tex: 'stone', c: '#b2afa6', label: 'apron' },
  terminal: { tex: 'stone', c: '#9c968a', label: 'airport terminal' },
  tower: { tex: 'stone', c: '#9c968a', label: 'control tower' },
  hangar: { tex: 'stone', c: '#9c968a', label: 'hangar' },
  fuel: { tex: 'stone', c: '#9c968a', label: 'fuel farm' },
  parking: { tex: NAMES.road, c: '#4a4a52', label: 'airport car park', endsRoad: true }, // roads.js trimRoadStubs
  airfield: { c: '#6f9a4c', label: 'airfield' },
};

// A street's ground with its slice of any airport laid over it: everything inside a fence (lots, roads, parks,
// fields) gives way to the airfield. Roads cut at the fence are trimmed back to their junctions later
// (roads.js trimRoadStubs). `civ` null (a natural planet): no airports.
export function airportLand(g, seed, civ) {
  if (!hasAirports(civ)) return g;
  const frame = streetFrame(seed);
  if (!frame.wrap) return g;
  const rows = g.length / W;
  const touches = (gx0, gx1, gy0, gy1) =>
    frame.gy0 < gy1 &&
    frame.gy0 + rows > gy0 &&
    (mod(frame.gx0 - gx0, PLANET_W) < gx1 - gx0 || mod(gx0 - frame.gx0, PLANET_W) < W);
  const near = planetAirports(frame.base).filter(
    (a) =>
      touches(a.gx, a.gx + a.w, a.gy, a.route ? a.gy + a.h : Math.max(a.gy + a.h, a.entrance.row)) ||
      touches(a.approach.gx0, a.approach.gx1, a.approach.gy0, a.approach.gy1),
  );
  // the stations at the fences (portStations.js), where the port highways end: people walk from there to the terminal
  const stations = planetAirports(frame.base)
    .map((a) => a.route)
    .filter((r) => stationNear(r, frame.gx0, frame.gy0, W, rows));
  if (!near.length && !stations.length) return g;
  return g.map((cell, i) => {
    const gx = frame.gx0 + (i % W),
      gy = frame.gy0 + Math.floor(i / W);
    for (const route of stations) {
      const station = stationCell(route, mod(gx, PLANET_W), gy);
      if (station) return station;
    }
    // on a small planet of the old kind, the way in stays road, public, through the fence and on to its junction, whatever was
    // dressed over it (a shore's water here is crossed on piers, roads.js); on real land a station takes its place
    const entry = near.find((q) => !q.route && onEntranceRoad(q, frame.base, gx, gy));
    if (entry)
      return cell.n === NAMES.road && gy >= entry.gy + entry.h
        ? cell
        : { n: NAMES.road, c: P.road[hs(`${plainBase(frame.base)}p${gx}_${gy}`) % P.road.length] };
    const a = near.find((q) => gy >= q.gy && gy < q.gy + q.h && mod(gx - q.gx, PLANET_W) < q.w);
    if (!a) {
      // under the approach no building stands: its lot is open grass, nothing tall grows there
      if (cell.n !== NAMES.bld || !inApproach(frame.base, gx, gy)) return cell;
      return { n: NAMES.grass, c: PART_CELLS.airfield.c, label: 'approach zone', noTree: true };
    }
    // from the station's gate in the fence up to the car park, a paved way for those on foot
    const part = onEntranceRoad(a, frame.base, gx, gy)
      ? 'parking'
      : airportPart(mod(gx - a.gx, PLANET_W), gy - a.gy);
    return {
      n: NAMES.grass,
      ...PART_CELLS[part],
      airport: part,
      private: !PUBLIC_PARTS.has(part), // airside: authorized personnel only (game/obstacles.js)
      noPlant: true,
      noTree: true,
      noFeature: true,
    };
  });
}

// The colour of the airport ground at planet-wide tile (gx, gy), or null outside every fence: what the far land
// (game/farLand.js) paints there.
export function airportColourAt(base, gx, gy) {
  const a = airportAt(base, gx, gy);
  return a ? PART_CELLS[airportPart(mod(gx - a.gx, PLANET_W), gy - a.gy)].c : null;
}

// Gates at the terminal: stand middles (u) along its airside face, one airliner each.
export const GATES = [124, 146, 168, 190, 212, 234];
const WHITE = '#f2f2ee',
  YELLOW = '#e8c040';
const COLOURS = {
  glass: '#7fb8d8',
  roof: '#8c939b',
  wall: '#d9d6cf',
  bridge: '#b9bec4',
  hangar: '#a9b2ba',
  door: '#7d868f',
  tank: '#eceae4',
  tower: '#cfccc4',
  cab: '#5fa0c8',
  sock: '#ff7a1a',
  post: '#6a7078',
  fence: '#8e959c',
};

// Everything that stands on an airport, as boxes { x, y, z, w, h, d, mat, c } in its own tiles (x = u, z = v; y up
// from the ground, in blocks): runway and taxiway paint, lights, the terminal with its jet bridges, the control
// tower, hangars, fuel tanks, a windsock and the fence. Cached per airport; every street takes its own slice.
const fittingsCache = new Map();
export function airportFittings(a, base) {
  const key = `${base}#${a.id}`;
  if (fittingsCache.has(key)) return fittingsCache.get(key);
  const out = [];
  const box = (u0, u1, v0, v1, y, h, mat, c) =>
    out.push({ x: (u0 + u1) / 2, z: (v0 + v1) / 2, w: u1 - u0, d: v1 - v0, y, h, mat, c });
  const paint = (u0, u1, v0, v1, c) => box(u0, u1, v0, v1, 0, 0.015, 'plain', c);
  const lamp = (u, v, c) => box(u - 0.15, u + 0.15, v - 0.15, v + 0.15, 0, 0.12, 'glow', c);
  const span = (p, q) => [Math.min(p, q), Math.max(p, q)];
  const R = LAYOUT.runway,
    T = LAYOUT.taxiway;
  const mid = (R.v[0] + R.v[1]) / 2;
  // runway: edge lines, centre-line dashes (30 m on, 20 m off), threshold bars, aiming points, touchdown zones
  paint(R.u[0], R.u[1], R.v[0] + 0.3, R.v[0] + 0.6, WHITE);
  paint(R.u[0], R.u[1], R.v[1] - 0.6, R.v[1] - 0.3, WHITE);
  for (let u = R.u[0] + 22; u + 10 <= R.u[1] - 22; u += 17) paint(u, u + 10, mid - 0.15, mid + 0.15, WHITE);
  for (const [end, dir] of [
    [R.u[0], 1],
    [R.u[1], -1],
  ]) {
    const at = (d) => end + dir * d;
    for (let i = 0; i < 8; i++) {
      const v = R.v[0] + 1.5 + i * 1.6 + (i >= 4 ? 1.2 : 0);
      paint(...span(at(2), at(12)), v, v + 0.6, WHITE); // piano keys
    }
    for (const side of [-1, 1]) {
      paint(...span(at(100), at(115)), mid + side * 3.5 - 0.65, mid + side * 3.5 + 0.65, WHITE);
      for (const d of [50, 67])
        paint(...span(at(d), at(d + 7)), mid + side * 3 - 0.3, mid + side * 3 + 0.3, WHITE);
    }
    // threshold lights in green across the end, approach light bars out on the grass before it
    for (let v = R.v[0] + 0.5; v < R.v[1]; v += 1.5) lamp(end - dir * 0.3, v, '#3fe07a');
    for (let d = 4; d <= 28; d += 4) {
      const u = end - dir * d;
      box(u - 0.1, u + 0.1, mid - 0.1, mid + 0.1, 0, 0.6, 'metal', COLOURS.post);
      box(u - 0.15, u + 0.15, mid - 2, mid + 2, 0.6, 0.12, 'glow', '#fff2c0');
    }
  }
  // runway edge lights every 60 m, taxiway centre line and blue edge lights
  for (let u = R.u[0]; u <= R.u[1]; u += 20)
    for (const v of [R.v[0] - 0.4, R.v[1] + 0.4]) lamp(u, v, '#fff8e0');
  paint(T.u[0], T.u[1], (T.v[0] + T.v[1]) / 2 - 0.08, (T.v[0] + T.v[1]) / 2 + 0.08, YELLOW);
  for (const l of LAYOUT.links) {
    const lu = (l.u[0] + l.u[1]) / 2;
    paint(lu - 0.08, lu + 0.08, l.v[0], l.v[1], YELLOW);
    paint(l.u[0] + 0.5, l.u[1] - 0.5, l.v[0] + 2, l.v[0] + 2.3, YELLOW); // holding point before the runway
    for (let v = l.v[0]; v <= l.v[1]; v += 6)
      for (const u of [l.u[0] - 0.3, l.u[1] + 0.3]) lamp(u, v, '#3f7fff');
  }
  for (let u = T.u[0]; u <= T.u[1]; u += 15)
    for (const v of [T.v[0] - 0.3, T.v[1] + 0.3]) lamp(u, v, '#3f7fff');
  // stands: a yellow lead-in line from the taxiway to each gate, a stop bar
  const A = LAYOUT.apron;
  for (const u of GATES) {
    paint(u - 0.08, u + 0.08, A.v[0], A.v[1] - 4, YELLOW);
    paint(u - 1.5, u + 1.5, A.v[1] - 4.2, A.v[1] - 4, YELLOW);
  }
  // the terminal: a glass hall under a metal roof, a taller middle, jet bridges out to the stands
  const B = LAYOUT.terminal;
  box(B.u[0], B.u[1], B.v[0], B.v[1], 0, 4, 'glass', COLOURS.glass);
  box(B.u[0] - 0.5, B.u[1] + 0.5, B.v[0] - 0.5, B.v[1] + 0.5, 4, 0.3, 'metal', COLOURS.roof);
  box(160, 200, B.v[0] + 2, B.v[1] - 2, 4.3, 2.2, 'glass', COLOURS.glass);
  box(159.5, 200.5, B.v[0] + 1.5, B.v[1] - 1.5, 6.5, 0.3, 'metal', COLOURS.roof);
  box(B.u[0], B.u[1], B.v[1] - 0.2, B.v[1], 0, 4, 'plaster', COLOURS.wall); // the landside wall
  for (const u of GATES) {
    box(u + 3, u + 4.2, B.v[0] - 8, B.v[0], 0.9, 0.9, 'metal', COLOURS.bridge); // the jet bridge
    box(u + 3.1, u + 4.1, B.v[0] - 7.5, B.v[0] - 6.5, 0, 0.9, 'metal', COLOURS.post); // its wheeled leg
  }
  // control tower: shaft, glass cab, roof and mast
  const tw = LAYOUT.tower;
  const tu = (tw.u[0] + tw.u[1]) / 2,
    tv = (tw.v[0] + tw.v[1]) / 2;
  box(tu - 1.5, tu + 1.5, tv - 1.5, tv + 1.5, 0, 11, 'stone', COLOURS.tower);
  box(tu - 2.6, tu + 2.6, tv - 2.6, tv + 2.6, 11, 1.4, 'glass', COLOURS.cab);
  box(tu - 2.8, tu + 2.8, tv - 2.8, tv + 2.8, 12.4, 0.25, 'metal', COLOURS.roof);
  box(tu - 0.1, tu + 0.1, tv - 0.1, tv + 0.1, 12.65, 1.5, 'metal', COLOURS.post);
  // hangars with their doors to the apron, fuel tanks behind a low bund, a windsock by the runway
  const HG = LAYOUT.hangars;
  for (const [u0, u1] of [
    [HG.u[0], HG.u[0] + 19],
    [HG.u[0] + 21, HG.u[1]],
  ]) {
    box(u0, u1, HG.v[0], HG.v[1], 0, 6, 'metal', COLOURS.hangar);
    box(u0 + 1, u1 - 1, HG.v[0] - 0.02, HG.v[0] + 0.05, 0, 5, 'metal', COLOURS.door);
  }
  const F = LAYOUT.fuel;
  for (let i = 0; i < 4; i++) {
    const u = F.u[0] + 5 + (i % 2) * 14,
      v = F.v[0] + 5 + Math.floor(i / 2) * 9;
    box(u - 3, u + 3, v - 3, v + 3, 0, 4, 'plaster', COLOURS.tank);
  }
  box(F.u[0], F.u[1], F.v[0], F.v[0] + 0.3, 0, 0.4, 'stone', '#9c968a');
  box(F.u[0], F.u[1], F.v[1] - 0.3, F.v[1], 0, 0.4, 'stone', '#9c968a');
  box(R.u[0] + 40, R.u[0] + 40.15, R.v[1] + 6, R.v[1] + 6.15, 0, 2, 'metal', COLOURS.post);
  box(R.u[0] + 40.15, R.u[0] + 41.5, R.v[1] + 5.9, R.v[1] + 6.25, 1.6, 0.35, 'plain', COLOURS.sock);
  // car park bays in two rows, none in the mouth of the entrance road
  const CP = LAYOUT.parking;
  // the way in: the station's whole width where a port highway comes in (open, under its arch), else the entrance road's
  const gap = a.route ? entranceGap(a.route) : { lo: a.entrance.gx, hi: a.entrance.gx + a.entrance.width };
  const gate0 = mod(gap.lo - a.gx, PLANET_W),
    gate1 = gate0 + (gap.hi - gap.lo);
  for (let u = CP.u[0] + 1; u < CP.u[1]; u += 1) {
    paint(u, u + 0.06, CP.v[0] + 1, CP.v[0] + 3, WHITE);
    if (u < gate0 - 1 || u > gate1 + 1) paint(u, u + 0.06, CP.v[1] - 3, CP.v[1] - 1, WHITE);
  }
  // the perimeter fence: posts every 5 tiles, two rails between
  const fence = (u0, u1, v0, v1) => {
    box(u0, u1, v0, v1, 0.75, 0.03, 'metal', COLOURS.fence);
    box(u0, u1, v0, v1, 0.4, 0.03, 'metal', COLOURS.fence);
  };
  fence(0, a.w, 0.1, 0.2);
  fence(0, gate0, a.h - 0.2, a.h - 0.1); // the south side is open where the entrance road comes in
  fence(gate1, a.w, a.h - 0.2, a.h - 0.1);
  fence(0.1, 0.2, 0, a.h);
  fence(a.w - 0.2, a.w - 0.1, 0, a.h);
  const post = (u, v) => box(u - 0.05, u + 0.05, v - 0.05, v + 0.05, 0, 0.8, 'metal', COLOURS.post);
  for (let u = 0.15; u < a.w; u += 5)
    for (const v of [0.15, a.h - 0.15]) if (v < a.h / 2 || u < gate0 || u > gate1) post(u, v);
  if (!a.route)
    for (const u of [gate0 - 0.15, gate1 + 0.15])
      box(u - 0.12, u + 0.12, a.h - 0.27, a.h - 0.03, 0, 1.2, 'metal', COLOURS.post); // gate posts
  for (let v = 0.15; v < a.h; v += 5) for (const u of [0.15, a.w - 0.15]) post(u, v);
  fittingsCache.set(key, out);
  return out;
}

// Boxes in a street's own tiles cut at its edges, so the street and its drawn neighbours together show each
// building whole, with none drawn twice (airports here, ports in game/ports.js).
export function sliceToStreet(boxes, rows = H) {
  const out = [];
  for (const b of boxes) {
    const x0 = Math.max(0, b.x - b.w / 2),
      x1 = Math.min(W, b.x + b.w / 2),
      z0 = Math.max(0, b.z - b.d / 2),
      z1 = Math.min(rows, b.z + b.d / 2);
    if (x1 - x0 < 1e-6 || z1 - z0 < 1e-6) continue;
    out.push({ ...b, x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 });
  }
  return out;
}

// A street's slice of the airports round it: their boxes (airportFittings) moved into the street's own tiles and
// cut at its edges. Same box format as roads.js (x, z from the street's top-left; y above its ground).
export function airportBoxes(seed, civ, rows = H) {
  if (!hasAirports(civ)) return [];
  const frame = streetFrame(seed);
  if (!frame.wrap) return [];
  const boxes = [];
  for (const a of planetAirports(frame.base)) {
    if (stationNear(a.route, frame.gx0, frame.gy0, W, rows))
      for (const b of stationBoxes(a.route))
        boxes.push({
          ...b,
          x: mod(b.x - frame.gx0 + PLANET_W / 2, PLANET_W) - PLANET_W / 2,
          z: b.z - frame.gy0,
        });
    const ox = mod(a.gx - frame.gx0 + PLANET_W / 2, PLANET_W) - PLANET_W / 2, // the fence's corner, street tiles
      oz = a.gy - frame.gy0;
    if (ox > W || ox + a.w < 0 || oz > rows || oz + a.h < 0) continue;
    for (const b of airportFittings(a, frame.base)) boxes.push({ ...b, x: ox + b.x, z: oz + b.z });
  }
  return sliceToStreet(boxes, rows);
}
