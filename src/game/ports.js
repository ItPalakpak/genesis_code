// Sea ports: a civilized planet's harbours, on the coast of its cities. A port is laid out once for the whole planet
// (like the airports and highways; 1 tile = 3 m): a straight quay along the edge between a row of coast streets and
// the open sea streets beside them, long enough for three berths (a feeder container ship is about 50 tiles long).
// The land side is the port's yard (cranes, containers, tanks, terminals), the sea side its basin, with open sea
// straight out for four streets so ships can come and go. The layout depends on the planet alone, so every street agrees; a natural planet, or one
// whose seas are lava, acid or ice, has none. Nothing here is saved.
import {
  W,
  H,
  NAMES,
  hs,
  roadStart,
  MAIN_WIDTH,
  planetCityClusters,
  streetFrame,
  rowCount,
  topRow,
  groundTop,
  groundEnd,
  isWindow,
  usePortRoutes,
  withPlainRoads,
} from './world.js';
import { EVERY } from './highways.js';
import { getPlanetSea } from './coastalLine.js';
import { PLANET_SIZES, planetSize } from './planetTypes.js';
import { isOpenSea } from './seas.js';
import { PLANET_W, planetAirports, oneToATile, sliceToStreet } from './airports.js';
import { bestPortRoute, crossesRoute } from './portRoutes.js';
import { stationBoxes, stationCell, stationNear, entranceGap } from './portStations.js';
import { useKeepOut } from './keepOut.js';

// Streets along the quay: a full port's three berths take 4 side by side when it runs east-west (480 m), 6 when it
// runs north-south (468 m); a short port's two berths take 2 (240 m) or 4 (312 m), where no full one fits. Both lie on the
// sea (seas.js). A lake has a small port at most: one ferry berth, 120 or 156 m.
export const QUAY_STREETS = { full: { ew: 4, ns: 6 }, short: { ew: 2, ns: 4 }, lake: { ew: 1, ns: 2 } };
export const SEA_OUT = 4; // streets of open sea straight out from the quay: the basin and the ships' lanes
const NEAR_OUT = 2; // and past each end of the quay, out as far as the ships' turns reach
// Which way the sea lies from the land, as planet-tile steps.
const SEAWARD = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
const COAST_LAND = new Set([NAMES.sand, NAMES.forest, NAMES.hills]);
const HIGHWAY_CLEAR = 8; // tiles from a highway deck, as for airports
const CITY_NEAR = 2; // planet tiles: a port serves a city at most this far away
const mod = (v, n) => ((v % n) + n) % n;
// Whether two rectangles of planet-wide tiles overlap, the globe wrapping east-west.
const overlaps = (a, b) =>
  a.gy < b.gy + b.h &&
  b.gy < a.gy + a.h &&
  (mod(b.gx - a.gx, PLANET_W) < a.w || mod(a.gx - b.gx, PLANET_W) < b.w);

// The port's rectangle (planet-wide street tiles), its quay line and the land and water sides.
function portShape(px, py, facing, streets) {
  const [dx, dy] = SEAWARD[facing];
  const along = dy !== 0 ? 'ew' : 'ns';
  const length = along === 'ew' ? streets * W : streets * H;
  if (along === 'ew') {
    const gx = px * W;
    const quay = dy > 0 ? (py + 1) * H : py * H; // the planet-tile edge between land and sea
    return { along, facing, gx, gy: dy > 0 ? py * H : (py - 1) * H, w: length, h: 2 * H, quay, length };
  }
  const gy = py * H;
  const quay = dx > 0 ? (px + 1) * W : px * W;
  return { along, facing, gx: dx > 0 ? px * W : (px - 1) * W, gy, w: 2 * W, h: length, quay, length };
}

// Whether a port rectangle keeps clear of every highway deck.
function clearOfHighways(p) {
  for (let k = -2; roadStart(k * EVERY.ew, 'y') <= p.gy + p.h + HIGHWAY_CLEAR; k++) {
    const s = roadStart(k * EVERY.ew, 'y');
    if (s + MAIN_WIDTH + HIGHWAY_CLEAR > p.gy && s - HIGHWAY_CLEAR < p.gy + p.h) return false;
  }
  for (let k = -1; roadStart(k * EVERY.ns, 'x') < PLANET_W * 2; k++) {
    const s = roadStart(k * EVERY.ns, 'x');
    for (const shift of [-PLANET_W, 0, PLANET_W])
      if (s + shift + MAIN_WIDTH + HIGHWAY_CLEAR > p.gx && s + shift - HIGHWAY_CLEAR < p.gx + p.w)
        return false;
  }
  return true;
}

const cache = new Map();
// A planet's ports: [{ id, gx, gy, w, h, along, facing, quay, length, size }] in planet-wide street tiles; size
// 'full' (three berths), 'short' (two) or 'lake' (one, on a lake). `quay` is the
// planet-wide row (along 'ew') or column ('ns') of the quay edge; the sea lies toward `facing`. Medium and small
// planets get one at most, large and giant ones two.
export function planetPorts(base) {
  if (cache.has(base)) return cache.get(base);
  const ports = withPlainRoads(() => planPorts(base));
  cache.set(base, ports);
  return ports;
}
function planPorts(base) {
  const { planetG } = getPlanetSea(base, PLANET_W);
  const at = (px, py) => (py < 0 || py >= rowCount(base) ? null : planetG[py * W + mod(px, W)]);
  const isLand = (px, py) => COAST_LAND.has(at(px, py)?.n);
  const isWater = (px, py) => at(px, py)?.n === NAMES.ocean && !at(px, py).liquid;
  // an old small planet has too little water to tell a sea from a lake
  const isSea = (px, py) => !isWindow(base) || isOpenSea(base, py * W + mod(px, W));
  const cities = planetCityClusters(planetG, base, 1).flatMap((c) => c.tiles);
  const nearCity = (px, py) =>
    cities.some(
      (t) => Math.min(mod(t.x - px, W), mod(px - t.x, W)) <= CITY_NEAR && Math.abs(t.y - py) <= CITY_NEAR,
    );
  const airports = planetAirports(base);
  const sites = [];
  for (const size of isWindow(base) ? ['full', 'short', 'lake'] : ['full', 'short'])
    for (let py = 1; py < rowCount(base) - 1; py++)
      for (let px = 0; px < W; px++)
        for (const facing of Object.keys(SEAWARD)) {
          const [dx, dy] = SEAWARD[facing];
          const along = dy !== 0 ? 'ew' : 'ns';
          const streets = QUAY_STREETS[size][along];
          const [sx, sy] = along === 'ew' ? [1, 0] : [0, 1]; // step along the quay
          let ok = true,
            city = 0;
          for (let i = 0; i < streets && ok; i++) {
            const lx = px + sx * i,
              ly = py + sy * i;
            // land on the quay, open water two streets out for the ships' way in: the sea, or a lake for a lake's port
            ok = isLand(lx, ly) && isWater(lx + dx, ly + dy) && isWater(lx + 2 * dx, ly + 2 * dy);
            ok &&= isSea(lx + dx, ly + dy) === (size !== 'lake');
            if (nearCity(lx, ly)) city++;
          }
          // the port's waters (game/shipTraffic.js lanes and turns) are open sea, a street past each end too
          for (let i = -1; i <= streets && ok; i++) {
            const out = i < 0 || i === streets ? NEAR_OUT : SEA_OUT; // past the ends only where ships turn
            for (let k = 1; k <= out && ok; k++) ok = isWater(px + sx * i + dx * k, py + sy * i + dy * k);
          }
          if (!ok || !city) continue;
          const shape = portShape(px, py + topRow(base), facing, streets);
          if (shape.gy < groundTop(base) || shape.gy + shape.h > groundEnd(base) || !clearOfHighways(shape))
            continue;
          if (airports.some((a) => overlaps(a, shape))) continue;
          sites.push({ ...shape, size, city });
        }
  // full ports first, then the ones beside the most city streets
  const rank = (q) => Object.keys(QUAY_STREETS).indexOf(q.size);
  sites.sort((a, b) => rank(a) - rank(b) || b.city - a.city || a.gy - b.gy || a.gx - b.gx);
  const want = PLANET_SIZES[planetSize(base)].cities >= 5 ? 2 : 1;
  const chosen = [];
  const isServed = oneToATile(base, 'port');
  for (const s of sites) {
    if (!isWindow(base) && chosen.length >= want) break;
    const apart = chosen.every(
      (o) =>
        !overlaps(o, s) &&
        (Math.abs(o.gy - s.gy) > H * 4 ||
          Math.min(mod(o.gx - s.gx, PLANET_W), mod(s.gx - o.gx, PLANET_W)) > W * 6),
    );
    if (!apart || (isWindow(base) && isServed(s.gx + s.w / 2, s.gy + s.h / 2))) continue;
    if (!isWindow(base)) {
      chosen.push(s);
      continue;
    }
    // real land: a port stands only where its port highway can reach it, over nobody else's ground
    const others = [...airports, ...chosen];
    const isOther = (gx, gy) => others.some((o) => overlaps(o, { gx, gy, w: 1, h: 1 }));
    const route = routeOut(base, s, isOther);
    if (route && !airports.some((a) => crossesRoute(a.route, s))) chosen.push({ ...s, route });
  }
  return chosen.map(({ along, facing, gx, gy, w, h, quay, length, size, route }, id) => {
    const port = { id, along, facing, gx, gy, w, h, quay, length, size };
    if (route) port.route = { ...route, kind: 'port', id };
    return port;
  });
}

// A port's port highway (portRoutes.js): straight inland from its yard's back, as near its middle as there is a road that can,
// else along the coast from one of its ends; null if neither can reach a highway.
function routeOut(base, p, isOther) {
  const ew = p.along === 'ew';
  const toLand = ew ? (p.facing === 'S' ? -1 : 1) : p.facing === 'E' ? -1 : 1;
  const back = ew ? (toLand < 0 ? p.gy : p.gy + p.h) : toLand < 0 ? p.gx : p.gx + p.w;
  const [lo, hi] = ew ? [p.gx, p.gx + p.w] : [p.gy, p.gy + p.h];
  const inland = { axis: ew ? 'x' : 'y', lo, hi, middle: (lo + hi) / 2, edge: back, way: toLand, isOther };
  const found = bestPortRoute(base, inland);
  if (found) return found;
  // the yard's band, between its back and the quay
  const [y0, y1] = [Math.min(back, p.quay), Math.max(back, p.quay)];
  for (const way of [1, -1]) {
    const end = way > 0 ? hi : lo;
    const along = { axis: ew ? 'y' : 'x', lo: y0, hi: y1, middle: (y0 + y1) / 2, edge: end, way, isOther };
    const route = bestPortRoute(base, along);
    if (route) return route;
  }
  return null;
}
// What world.js widens: every port highway of a window, the airports' and the ports'.
usePortRoutes((base) =>
  [...planetAirports(base), ...planetPorts(base)].map((site) => site.route).filter(Boolean),
);

// No stadium, arena, race track or roadside stop (venues.js, roadside.js) on an airport's or port's ground, its approach or its road.
const RECT_MARGIN = 4;
useKeepOut((base, rect) => {
  const wide = { gx: rect.gx - RECT_MARGIN, gy: rect.gy - RECT_MARGIN, w: rect.w + 2 * RECT_MARGIN, h: rect.h + 2 * RECT_MARGIN }; // prettier-ignore
  const airports = planetAirports(base);
  const ports = planetPorts(base);
  return (
    airports.some(
      (a) =>
        overlaps(a, wide) ||
        crossesRoute(a.route, wide) ||
        overlaps({ gx: a.approach.gx0, gy: a.approach.gy0, w: a.approach.gx1 - a.approach.gx0, h: a.approach.gy1 - a.approach.gy0 }, wide), // prettier-ignore
    ) || ports.some((q) => overlaps(q, wide) || crossesRoute(q.route, wide))
  );
});

// The port whose rectangle holds planet-wide tile (gx, gy), or null.
export function portAt(base, gx, gy) {
  return (
    planetPorts(base).find((p) => gy >= p.gy && gy < p.gy + p.h && mod(gx - p.gx, PLANET_W) < p.w) ?? null
  );
}

// Every civilized planet with a port uses it, from Type 0 up (ships still carry the freight).
export const hasPorts = (civ) => civ !== null && civ !== undefined;
// How deep the yard and the basin are: one street (26 tiles from a quay that runs east-west, 40 north-south).
export const portDepth = (p) => (p.along === 'ew' ? H : W);

// A point of a port in its own frame: `a` along the quay from its west or north end, `d` out from the quay
// (negative on land, positive over the basin). Continuous planet-wide coordinates both ways.
export function toPort(p, gx, gy) {
  const x = p.gx + mod(gx - p.gx + PLANET_W / 2, PLANET_W) - PLANET_W / 2; // gx unwrapped near the port
  if (p.along === 'ew') return { a: x - p.gx, d: p.facing === 'S' ? gy - p.quay : p.quay - gy };
  return { a: gy - p.gy, d: p.facing === 'E' ? x - p.quay : p.quay - x };
}
export function fromPort(p, a, d) {
  if (p.along === 'ew') return { gx: p.gx + a, gy: p.facing === 'S' ? p.quay + d : p.quay - d };
  return { gx: p.facing === 'E' ? p.quay + d : p.quay - d, gy: p.gy + a };
}

// The port's plan along its quay (tiles from the start) and out from it: three berths, each with its own yard
// behind the 12-tile quay apron: containers with their cranes, a tank farm for the tanker, a ferry and cruise
// terminal. A rock breakwater closes each end of the basin.
// Each berth lists the three vessels it takes in turn (game/berths.js), all short enough for it. A short port has a
// cargo berth with two cranes for barges and small ferries, and a ferry berth by its terminal; no tank farm. A lake's port
// is a small ferry's berth and terminal alone.
export function portLayout(p) {
  const L = p.length;
  const common = { apron: 12, breakwater: 2, breakwaterLength: 20 }; // breakwaters 2 tiles thick, 60 m out
  // cranes stand round the middle of their berth, each over a hold or bay it can reach (game/portWork.js)
  const cranesAt = ([a0, a1], offsets) => offsets.map((o) => (a0 + a1) / 2 + o);
  if (p.size === 'lake')
    return {
      ...common,
      berths: [{ kind: 'ferry', a: [4, L - 4], visitors: ['lakeferry', 'lakeferry', 'lakeferry'] }],
      cranes: [],
      yard: { container: null, tanks: null, terminal: [0, L] },
    };
  if (p.size === 'short') {
    const cargo = [5, L / 2 - 1];
    return {
      ...common,
      berths: [
        // 5 tiles in from each end, so a turning hull's corner keeps off the breakwater tips
        { kind: 'cargo', a: cargo, visitors: ['barge', 'ferry', 'barge'] },
        { kind: 'ferry', a: [L / 2 + 1, L - 5], visitors: ['ferry', 'ferry', 'barge'] },
      ],
      cranes: cranesAt(cargo, [-6, 6]),
      yard: { container: [0, L / 2], tanks: null, terminal: [L / 2, L] },
    };
  }
  return {
    ...common,
    berths: [
      { kind: 'container', a: [4, 54], visitors: ['container', 'container', 'barge'] },
      { kind: 'tanker', a: [57, 101], visitors: ['tanker', 'tankbarge', 'tanker'] },
      { kind: 'cruise', a: [104, L - 4], visitors: ['cruise', 'ferry', 'ferry'] },
    ],
    cranes: cranesAt([4, 54], [-7.2, 0, 7.2]),
    yard: { container: [0, 55], tanks: [55, 104], terminal: [104, L] },
  };
}

// Where the port's working gear stands (drawn here, moved by game/portWork.js). A crane's boom, its underside and top,
// in blocks up; the loading arms on the tanker berth, at the middle of the ship, and the height they turn at; the gangway from the
// ferry terminal, and the height people walk along it; the warehouse, from end to end.
export const CRANE = { boom: 13, top: 13.9 };
export const ARM_Y = 3.4;
export const GANGWAY_Y = 2.8;
export function armsAt(p) {
  const berth = portLayout(p).berths.find((b) => b.kind === 'tanker');
  return berth ? [-1.7, 0, 1.7].map((o) => (berth.a[0] + berth.a[1]) / 2 + o) : [];
}
export const gangwayAt = (p) => portLayout(p).yard.terminal[0] + 20.7;
export const warehouse = (p) => [7, portLayout(p).yard.container[1] - 7]; // only where there is a container yard

// Whether planet-wide place (gx, gy) is under the reach of a port's cranes: nobody flies there below their tops.
export function isByCranes(base, gx, gy) {
  return planetPorts(base).some((p) => {
    const { a, d } = toPort(p, gx, gy);
    const { cranes } = portLayout(p);
    return cranes.length > 0 && a > cranes[0] - 6 && a < cranes.at(-1) + 6 && d > -17 && d < 18;
  });
}

// The port's waters in its own frame, where ships come, turn and go: straight out from the quay SEA_OUT depths
// (d1), and a street past each end of it (a0, a1) out to NEAR_OUT depths (near), where the turns reach. Kept open:
// no islets, rowboats or floating cities there.
export function portWaters(p) {
  const pad = p.along === 'ew' ? W : H;
  return { a0: -pad, a1: p.length + pad, d1: SEA_OUT * portDepth(p), near: NEAR_OUT * portDepth(p) };
}
export function inWaters(p, a, d) {
  const w = portWaters(p);
  if (d <= 0 || d >= w.d1) return false;
  return d < w.near ? a >= w.a0 && a < w.a1 : a >= 0 && a < p.length;
}

// What covers tile (a, d) of a port (d < 0 on land): 'quay', 'container yard', 'tank farm', 'ferry terminal',
// 'breakwater' or 'harbour' (the basin's water).
export function portPart(p, a, d) {
  const plan = portLayout(p);
  if (d >= 0) {
    const end = a < plan.breakwater || a >= p.length - plan.breakwater;
    return end && d < plan.breakwaterLength ? 'breakwater' : 'harbour';
  }
  if (d >= -plan.apron) return 'quay';
  if (plan.yard.container && a < plan.yard.container[1]) return 'container yard';
  if (plan.yard.tanks && a < plan.yard.tanks[1]) return 'tank farm';
  return 'ferry terminal';
}

const LAND_CELLS = {
  quay: { tex: 'stone', c: '#b4b0a6' },
  'container yard': { tex: NAMES.road, c: '#5a5a60' },
  'tank farm': { tex: 'stone', c: '#a8a49a' },
  'ferry terminal': { tex: 'stone', c: '#bcb8ae' },
};

// A street's ground with its slice of any port laid over it: the yard's paving on land (park tiles drawn as
// paving, where nothing grows, as at airports) and open water in the basin, whatever the coast was before.
export function portLand(g, seed, civ, look) {
  if (!hasPorts(civ)) return g;
  const frame = streetFrame(seed);
  if (!frame.wrap) return g;
  const rows = g.length / W;
  const centre = (gx, gy) => (q) => {
    const { a, d } = toPort(q, gx, gy);
    return inWaters(q, a, d) || portAt(frame.base, gx, gy) === q;
  };
  const near = planetPorts(frame.base).filter(
    (q) =>
      centre(frame.gx0 + W / 2, frame.gy0 + rows / 2)(q) ||
      [0, W - 1].some((x) => [0, rows - 1].some((y) => centre(frame.gx0 + x + 0.5, frame.gy0 + y + 0.5)(q))),
  );
  // the stations at the ports' gates (portStations.js), where their port highways end
  const stations = planetPorts(frame.base)
    .map((q) => q.route)
    .filter((r) => stationNear(r, frame.gx0, frame.gy0, W, rows));
  if (!near.length && !stations.length) return g;
  return g.map((cell, i) => {
    const gx = frame.gx0 + (i % W),
      gy = frame.gy0 + Math.floor(i / W);
    for (const route of stations) {
      const station = stationCell(route, mod(gx, PLANET_W), gy);
      if (station) return station;
    }
    const p = near.find((q) => gy >= q.gy && gy < q.gy + q.h && mod(gx - q.gx, PLANET_W) < q.w);
    if (!p) {
      // open water out in the port's waters: no islet, pier or rowboat in the ships' way
      const q = near.find((r) => {
        const { a, d } = toPort(r, gx + 0.5, gy + 0.5);
        return inWaters(r, a, d);
      });
      return q ? { n: NAMES.water, c: look.water, label: 'harbour', port: 'waters', private: true } : cell;
    }
    const { a, d } = toPort(p, gx + 0.5, gy + 0.5);
    const part = portPart(p, Math.floor(a), Math.floor(d));
    // nobody swims in the shipping lanes; only the ferry terminal is open to the public
    if (part === 'harbour')
      return { n: NAMES.water, c: look.water, label: 'harbour', port: part, private: true };
    if (part === 'breakwater')
      return {
        n: NAMES.grass,
        tex: NAMES.mtn,
        c: look.rock,
        label: part,
        port: part,
        private: true,
        noPlant: true,
        noTree: true,
        noFeature: true,
      };
    return {
      n: NAMES.grass,
      ...LAND_CELLS[part],
      label: part,
      port: part,
      private: part !== 'ferry terminal',
      noPlant: true,
      noTree: true,
      noFeature: true,
    };
  });
}

// The colour of a port's yard at planet-wide tile (gx, gy), or null (also over its basin): for the far land.
export function portColourAt(base, gx, gy) {
  const p = portAt(base, gx, gy);
  if (!p) return null;
  const { a, d } = toPort(p, gx, gy);
  return LAND_CELLS[portPart(p, Math.floor(a), Math.floor(d))]?.c ?? null;
}

// Whether the land cell at column px, planet-wide row py lies in a port's waters (its sea is open water, never a floating or
// underwater city).
export function isPortBasin(base, px, py) {
  return planetPorts(base).some((p) => {
    const { a, d } = toPort(p, px * W + W / 2, py * H + H / 2);
    return inWaters(p, a, d);
  });
}

const COLOURS = {
  crane: '#d23a2a',
  craneWhite: '#f2f2ee',
  tank: '#eceae4',
  pipe: '#8e959c',
  shed: '#9aa3ab',
  roof: '#7d868f',
  glass: '#7fb8d8',
  bollard: '#2a2d33',
  fender: '#16181c',
  post: '#6a7078',
  lighthouse: '#f4f1e8',
  band: '#c0392b',
};
const CONTAINERS = ['#c0392b', '#2e6fb5', '#2f8a4c', '#e8b030', '#7a4a9a', '#d9822b', '#8a8a90', '#1a2a4a'];

// Everything standing in a port, as boxes in its own frame: { a, d, la, ld, y, h, mat, c } (middle a, d; la along
// the quay, ld out from it; y up from the ground, in blocks). Cached per port.
const fittingsCache = new Map();
export function portFittings(p, base) {
  const key = `${base}#port${p.id}`;
  if (fittingsCache.has(key)) return fittingsCache.get(key);
  const plan = portLayout(p);
  const D = portDepth(p);
  const out = [];
  const box = (a0, a1, d0, d1, y, h, mat, c) =>
    out.push({ a: (a0 + a1) / 2, d: (d0 + d1) / 2, la: a1 - a0, ld: d1 - d0, y, h, mat, c });
  const pick = (salt, list) => list[hs(key + salt) % list.length];
  // quay edge: fenders on its face, bollards every 6 tiles
  box(0, p.length, -0.05, 0.12, -0.6, 0.6, 'plain', COLOURS.fender);
  for (let a = 3; a < p.length - 2; a += 6)
    box(a - 0.15, a + 0.15, -0.6, -0.3, 0, 0.25, 'metal', COLOURS.bollard);
  // ship-to-shore cranes over the container berth: four legs on the rails carry two cross beams, and the boom hangs
  // under those, out over the water; the trolley and its load (portWork.js) run below it, between the legs
  for (const a of plan.cranes) {
    for (const d of [-2, -11]) {
      for (const side of [-3, 3])
        box(a + side - 0.3, a + side + 0.3, d - 0.3, d + 0.3, 0, CRANE.top, 'metal', COLOURS.crane);
      box(a - 3.3, a + 3.3, d - 0.35, d + 0.35, CRANE.top, 1, 'metal', COLOURS.crane);
    }
    for (const side of [-3, 3])
      box(a + side - 0.25, a + side + 0.25, -10.7, -2.3, 9.5, 0.7, 'metal', COLOURS.crane); // braces between the legs
    box(a - 0.8, a + 0.8, -15, 16, CRANE.boom, CRANE.top - CRANE.boom, 'metal', COLOURS.craneWhite); // boom and back-reach
    box(a - 1.6, a + 1.6, -15, -11.6, CRANE.top, 1.4, 'metal', COLOURS.crane); // machinery house
  }
  if (plan.yard.container) {
    for (const d of [-2, -11])
      box(0, plan.yard.container[1], d - 0.05, d + 0.05, 0, 0.03, 'metal', COLOURS.pipe);
    // container stacks: 20-foot boxes (2 tiles by 0.8), one to four high, in rows behind the cranes, with a lane for the
    // trucks past each end (portWork.js) and the warehouse behind
    const yardEnd = plan.yard.container[1];
    const rows = Math.min(7, Math.floor((D - 6.5 - 14) / 0.95 + 0.15));
    for (let a = 4; a + 2 <= yardEnd - 4; a += 2.3)
      for (let row = 0; row < rows; row++) {
        const d = -14 - row * 0.95;
        const tiers = 1 + (hs(`${key}:stack${a.toFixed(1)},${row}`) % 4);
        for (let t = 0; t < tiers; t++)
          box(
            a,
            a + 2,
            d - 0.8,
            d,
            t * 0.87,
            0.85,
            'metal',
            pick(`:c${a.toFixed(1)},${row},${t}`, CONTAINERS),
          );
      }
    const [w0, w1] = warehouse(p);
    box(w0, w1, -D + 1, -D + 6, 0, 4, 'metal', COLOURS.shed); // the warehouse at the back
    box(w0 - 0.4, w1 + 0.4, -D + 0.6, -D + 6.4, 4, 0.3, 'metal', COLOURS.roof);
    for (const end of [w0, w1])
      box(end - 0.05, end + 0.05, -D + 2.2, -D + 4.8, 0, 2, 'metal', COLOURS.bollard); // its doors
  }
  // tank farm: four tanks in a bund, a pipe rack to the tanker's berth with its loading arms
  if (plan.yard.tanks) {
    const [t0, t1] = plan.yard.tanks;
    const back = -12 - Math.min(14, D - 14);
    for (let i = 0; i < 4; i++) {
      const a = t0 + 6 + i * ((t1 - t0 - 12) / 3);
      box(a - 4, a + 4, back - 4, back + 4, 0, 5, 'plaster', COLOURS.tank);
    }
    box(t0 + 1, t1 - 1, back - 5, back - 4.7, 0, 0.5, 'stone', '#9c968a');
    box(t0 + 2, t1 - 2, -8.5, -7.5, 1, 0.3, 'metal', COLOURS.pipe);
    for (const a of armsAt(p)) box(a - 0.2, a + 0.2, -1.5, -0.8, 0, ARM_Y, 'metal', COLOURS.pipe);
  }
  // ferry and cruise terminal: glass hall, roof, a raised gangway out to the quay
  const [c0, c1] = plan.yard.terminal;
  box(c0 + 4, c1 - 6, -20, -13, 0, 4, 'glass', COLOURS.glass);
  box(c0 + 3.5, c1 - 5.5, -20.5, -12.5, 4, 0.3, 'metal', COLOURS.roof);
  box(gangwayAt(p) - 0.7, gangwayAt(p) + 0.7, -13, -1, 2, GANGWAY_Y - 2, 'metal', COLOURS.shed);
  // a lighthouse on one breakwater's tip, a green light on the other's
  const tip = plan.breakwaterLength - 1;
  const lightA = p.length - 1;
  box(lightA - 0.6, lightA + 0.6, tip - 0.6, tip + 0.6, 0, 6, 'plaster', COLOURS.lighthouse);
  box(lightA - 0.62, lightA + 0.62, tip - 0.62, tip + 0.62, 3, 0.8, 'plaster', COLOURS.band);
  box(lightA - 0.4, lightA + 0.4, tip - 0.4, tip + 0.4, 6, 0.6, 'glow', '#fff2c0');
  box(0.7, 1.3, tip - 0.3, tip + 0.3, 0, 2, 'metal', COLOURS.post);
  box(0.6, 1.4, tip - 0.4, tip + 0.4, 2, 0.4, 'glow', '#3fe07a');
  // dock workers on the quay at each berth and in the container yard: the only people allowed on the docks
  const worker = (a, d) => {
    box(a - 0.07, a + 0.07, d - 0.11, d + 0.11, 0, 0.3, 'plain', '#2a3040'); // legs
    box(a - 0.09, a + 0.09, d - 0.14, d + 0.14, 0.3, 0.22, 'plain', '#ff8a1a'); // hi-vis vest
    box(a - 0.07, a + 0.07, d - 0.07, d + 0.07, 0.52, 0.06, 'plain', '#e8c8a8'); // face
    box(a - 0.08, a + 0.08, d - 0.08, d + 0.08, 0.58, 0.05, 'plain', '#f4f1e8'); // helmet
  };
  for (const b of plan.berths)
    for (const a of [b.a[0] + 4, (b.a[0] + b.a[1]) / 2, b.a[1] - 4]) worker(a, -1.4);
  if (plan.yard.container) for (const a of [6, 20, 34]) worker(a, -13);
  // the fence along the landward edge, open where the port highway's station meets it (portStations.js entranceGap)
  const gap = gapAlong(p);
  const runs = gap ? [[0, gap.lo], [gap.hi, p.length]] : [[0, p.length]]; // prettier-ignore
  for (const [r0, r1] of runs) {
    if (r1 - r0 < 0.2) continue;
    for (const y of [0.4, 0.75]) box(r0, r1, -D + 0.1, -D + 0.2, y, 0.03, 'metal', COLOURS.post);
    for (let a = r0 + 0.15; a < r1; a += 5)
      box(a - 0.05, a + 0.05, -D + 0.1, -D + 0.2, 0, 0.8, 'metal', COLOURS.post);
  }
  fittingsCache.set(key, out);
  return out;
}

// Where along a port's front (its `a`) the fence is open for the station of its port highway: { lo, hi }, or null where the
// highway leaves from one of its ends (no fence there).
function gapAlong(p) {
  const { route } = p;
  if (!route || route.axis !== (p.along === 'ew' ? 'x' : 'y')) return null;
  const { lo, hi } = entranceGap(route);
  const a0 = p.along === 'ew' ? mod(lo - p.gx, PLANET_W) : lo - p.gy;
  return { lo: Math.max(0, a0), hi: Math.min(p.length, a0 + (hi - lo)) };
}

// A street's slice of the ports round it, cut at its edges, in the roads.js box format.
// A station's boxes (portStations.js) in a street's own tiles, or none where it doesn't reach the street.
export function stationBoxesIn(route, frame, rows) {
  if (!stationNear(route, frame.gx0, frame.gy0, W, rows)) return [];
  return stationBoxes(route).map((b) => ({
    ...b,
    x: mod(b.x - frame.gx0 + PLANET_W / 2, PLANET_W) - PLANET_W / 2,
    z: b.z - frame.gy0,
  }));
}
export function portBoxes(seed, civ, rows = H) {
  if (!hasPorts(civ)) return [];
  const frame = streetFrame(seed);
  if (!frame.wrap) return [];
  const boxes = [];
  for (const p of planetPorts(frame.base)) {
    boxes.push(...stationBoxesIn(p.route, frame, rows));
    const ox = mod(p.gx - frame.gx0 + PLANET_W / 2, PLANET_W) - PLANET_W / 2,
      oz = p.gy - frame.gy0;
    if (ox > W || ox + p.w < 0 || oz > rows || oz + p.h < 0) continue;
    for (const b of portFittings(p, frame.base)) {
      const { gx, gy } = fromPort(p, b.a, b.d);
      const ew = p.along === 'ew';
      boxes.push({
        x: ox + (gx - p.gx), // street tiles east of the street's corner (fromPort's gx is unwrapped)
        z: gy - frame.gy0,
        w: ew ? b.la : b.ld,
        d: ew ? b.ld : b.la,
        y: b.y,
        h: b.h,
        mat: b.mat,
        c: b.c,
      });
    }
  }
  return sliceToStreet(boxes, rows);
}
