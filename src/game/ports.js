// Sea ports: a civilized planet's harbours, on the coast of its cities. A port is laid out once for the whole planet
// (like the airports and highways; 1 tile = 3 m): a straight quay along the edge between a row of coast streets and
// the open sea streets beside them, long enough for real ships (a container ship is about 70 tiles long). The land
// side is the port's yard (cranes, containers, tanks, terminals), the sea side its basin, with open sea beyond for
// ships to come and go. The layout depends on the planet alone, so every street agrees; a natural planet, or one
// whose seas are lava, acid or ice, has none. Nothing here is saved.
import { W, H, NAMES, roadStart, MAIN_WIDTH, planetCityClusters } from './world.js';
import { EVERY } from './highways.js';
import { getPlanetSea } from './coastalLine.js';
import { PLANET_SIZES, planetSize } from './planetTypes.js';
import { PLANET_W, PLANET_H, planetAirports } from './airports.js';

// Streets along the quay: 3 side by side when it runs east-west (360 m), 4 when it runs north-south (312 m).
export const QUAY_STREETS = { ew: 3, ns: 4 };
// Which way the sea lies from the land, as planet-tile steps.
const SEAWARD = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
const COAST_LAND = new Set([NAMES.sand, NAMES.forest, NAMES.hills]);
const HIGHWAY_CLEAR = 8; // tiles from a highway deck, as for airports
const CITY_NEAR = 1; // planet tiles: a port is in a city or right beside one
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
  for (let k = -2; k * EVERY.ew < 64; k++) {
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
// A planet's ports: [{ id, gx, gy, w, h, along, facing, quay, length }] in planet-wide street tiles. `quay` is the
// planet-wide row (along 'ew') or column ('ns') of the quay edge; the sea lies toward `facing`. Medium and small
// planets get one at most, large and giant ones two.
export function planetPorts(base) {
  if (cache.has(base)) return cache.get(base);
  const { planetG } = getPlanetSea(base, PLANET_W);
  const at = (px, py) => (py < 0 || py >= H ? null : planetG[py * W + mod(px, W)]);
  const isLand = (px, py) => COAST_LAND.has(at(px, py)?.n);
  const isWater = (px, py) => at(px, py)?.n === NAMES.ocean && !at(px, py).liquid;
  const cities = planetCityClusters(planetG, base, 1).flatMap((c) => c.tiles);
  const nearCity = (px, py) =>
    cities.some(
      (t) => Math.min(mod(t.x - px, W), mod(px - t.x, W)) <= CITY_NEAR && Math.abs(t.y - py) <= CITY_NEAR,
    );
  const airports = planetAirports(base);
  const sites = [];
  for (let py = 1; py < H - 1; py++)
    for (let px = 0; px < W; px++)
      for (const facing of Object.keys(SEAWARD)) {
        const [dx, dy] = SEAWARD[facing];
        const along = dy !== 0 ? 'ew' : 'ns';
        const streets = QUAY_STREETS[along];
        const [sx, sy] = along === 'ew' ? [1, 0] : [0, 1]; // step along the quay
        let ok = true,
          city = 0;
        for (let i = 0; i < streets && ok; i++) {
          const lx = px + sx * i,
            ly = py + sy * i;
          // land on the quay, open sea two streets out for the ships' way in
          ok = isLand(lx, ly) && isWater(lx + dx, ly + dy) && isWater(lx + 2 * dx, ly + 2 * dy);
          if (nearCity(lx, ly)) city++;
        }
        if (!ok || !city) continue;
        const shape = portShape(px, py, facing, streets);
        if (shape.gy < 0 || shape.gy + shape.h > PLANET_H || !clearOfHighways(shape)) continue;
        if (airports.some((a) => overlaps(a, shape))) continue;
        sites.push({ ...shape, city });
      }
  sites.sort((a, b) => b.city - a.city || a.gy - b.gy || a.gx - b.gx);
  const want = PLANET_SIZES[planetSize(base)].cities >= 5 ? 2 : 1;
  const chosen = [];
  for (const s of sites) {
    if (chosen.length >= want) break;
    const apart = chosen.every(
      (o) =>
        Math.abs(o.gy - s.gy) > H * 4 ||
        Math.min(mod(o.gx - s.gx, PLANET_W), mod(s.gx - o.gx, PLANET_W)) > W * 6,
    );
    if (apart) chosen.push(s);
  }
  const ports = chosen.map(({ along, facing, gx, gy, w, h, quay, length }, id) => {
    return { id, along, facing, gx, gy, w, h, quay, length };
  });
  cache.set(base, ports);
  return ports;
}

// The port whose rectangle holds planet-wide tile (gx, gy), or null.
export function portAt(base, gx, gy) {
  return (
    planetPorts(base).find((p) => gy >= p.gy && gy < p.gy + p.h && mod(gx - p.gx, PLANET_W) < p.w) ?? null
  );
}
