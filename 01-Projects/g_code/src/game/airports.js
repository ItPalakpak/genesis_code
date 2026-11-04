// Airports: real-size airfields on a civilized planet's flat dry land next to its cities. Each one is a fenced
// rectangle in planet-wide street tiles (1 tile = 3 m) round an east-west runway 900 m long, far longer than a
// street (40 × 26 tiles), so it is laid out once for the whole planet, like the highways, and every street shows its
// own slice of it. Sites keep clear of every highway and interchange, of mountains, ice and the cities themselves;
// up to 30% of one may stand on land reclaimed from the sea. The layout depends on the planet alone (its cities as a Type I planet has them, as world.js
// cityStreetAt does), so every street agrees; a natural planet builds none. Nothing here is saved.
import { W, H, NAMES, roadStart, MAIN_WIDTH, planetCityClusters } from './world.js';
import { EVERY } from './highways.js';
import { getPlanetSea } from './coastalLine.js';
import { PLANET_SIZES, planetSize } from './planetTypes.js';

export const PLANET_W = W * W; // street tiles round the planet (it wraps east-west)
export const PLANET_H = H * H; // street tiles from pole to pole
export const RUNWAY = { length: 300, width: 15 }; // 900 m × 45 m: a regional airliner's runway
export const AIRPORT = { w: 360, h: 120 }; // the fence: the runway with its ends, taxiway, apron, terminal
// Tiles kept from a highway's deck: an east-west one (the fence lies between two north-south highways, so the
// crossings with their interchange land, 30 tiles round, are off to its sides) and a north-south one.
const HIGHWAY_CLEAR = { rows: 8, cols: 35 };
const SEA_SHARE = 0.3; // of the planet tiles under the fence, at most this many may be sea (reclaimed land)
const LAND_MARGIN = 13; // half a street round the fence must be flat dry land too (mountain slopes reach 12)
const CITY_NEAR = 3; // planet tiles: an airport serves a city at most this far away
const STEP = { x: 20, y: 13 }; // where sites are tried
const BUILDABLE = new Set([NAMES.sand, NAMES.forest, NAMES.hills]);
const mod = (v, n) => ((v % n) + n) % n;

// Planet-wide rows and columns where the highways run (their first lane), as game/highways.js lays them out.
function highwayLines() {
  const rows = [],
    cols = [];
  for (let k = -2; k * EVERY.ew < 64; k++) {
    const s = roadStart(k * EVERY.ew, 'y');
    if (s > -HIGHWAY_CLEAR.rows && s < PLANET_H + HIGHWAY_CLEAR.rows) rows.push(s);
  }
  for (let k = -1; roadStart(k * EVERY.ns, 'x') < PLANET_W + HIGHWAY_CLEAR.cols; k++)
    cols.push(roadStart(k * EVERY.ns, 'x'));
  return { rows, cols };
}

// Whether a fence with its top-left at (gx, gy) keeps clear of every highway.
function clearOfHighways(gx, gy, lines) {
  const near = (start, from, to, clear) => start + MAIN_WIDTH + clear > from && start - clear < to;
  if (lines.rows.some((s) => near(s, gy, gy + AIRPORT.h, HIGHWAY_CLEAR.rows))) return false;
  for (const s of lines.cols)
    for (const shift of [-PLANET_W, 0, PLANET_W])
      if (near(s + shift, gx, gx + AIRPORT.w, HIGHWAY_CLEAR.cols)) return false;
  return true;
}

// The planet tiles (streets) a rectangle of street tiles touches, the globe wrapping east-west.
function planetTilesUnder(gx, gy, w, h) {
  const tiles = [];
  for (let py = Math.floor(gy / H); py <= Math.floor((gy + h - 1) / H); py++)
    for (let px = Math.floor(gx / W); px <= Math.floor((gx + w - 1) / W); px++)
      tiles.push({ px: mod(px, W), py });
  return tiles;
}

const cache = new Map();
// A planet's airports: [{ id, gx, gy, w, h, runway: { gx, gy, length, width } }] in planet-wide street tiles, nearest
// its cities first. Medium and small planets get one at most, large and giant ones two.
export function planetAirports(base) {
  if (cache.has(base)) return cache.get(base);
  const { planetG } = getPlanetSea(base, PLANET_W);
  const cities = planetCityClusters(planetG, base, 1).flatMap((c) => c.tiles);
  const city = new Set(cities.map((t) => t.y * W + t.x));
  const lines = highwayLines();
  const want = PLANET_SIZES[planetSize(base)].cities >= 5 ? 2 : 1;
  const sites = [];
  for (let gy = 0; gy + AIRPORT.h <= PLANET_H; gy += STEP.y)
    for (let gx = 0; gx < PLANET_W; gx += STEP.x) {
      if (!clearOfHighways(gx, gy, lines)) continue;
      const under = planetTilesUnder(
        gx - LAND_MARGIN,
        gy - LAND_MARGIN,
        AIRPORT.w + 2 * LAND_MARGIN,
        AIRPORT.h + 2 * LAND_MARGIN,
      );
      const kinds = under.map(({ px, py }) => (py < 0 || py >= H ? null : planetG[py * W + px].n));
      const blocked = under.some(({ px, py }, i) => {
        const n = kinds[i];
        return n === null || city.has(py * W + px) || (n !== NAMES.ocean && !BUILDABLE.has(n));
      });
      if (blocked) continue;
      const fence = planetTilesUnder(gx, gy, AIRPORT.w, AIRPORT.h);
      const sea = fence.filter(({ px, py }) => planetG[py * W + px].n === NAMES.ocean).length;
      if (sea > fence.length * SEA_SHARE) continue;
      const mx = (gx + AIRPORT.w / 2) / W,
        my = (gy + AIRPORT.h / 2) / H;
      const away = Math.min(
        ...cities.map((t) =>
          Math.hypot(Math.min(Math.abs(t.x + 0.5 - mx), W - Math.abs(t.x + 0.5 - mx)), t.y + 0.5 - my),
        ),
      );
      if (away <= CITY_NEAR + AIRPORT.w / W / 2) sites.push({ gx, gy, away });
    }
  sites.sort((a, b) => a.away - b.away || a.gy - b.gy || a.gx - b.gx);
  const chosen = [];
  for (const s of sites) {
    if (chosen.length >= want) break;
    const overlaps = chosen.some(
      (o) =>
        Math.abs(o.gy - s.gy) < AIRPORT.h * 2 &&
        Math.min(mod(o.gx - s.gx, PLANET_W), mod(s.gx - o.gx, PLANET_W)) < AIRPORT.w * 1.5,
    );
    if (!overlaps) chosen.push(s);
  }
  const airports = chosen.map(({ gx, gy }, id) => ({
    id,
    gx,
    gy,
    w: AIRPORT.w,
    h: AIRPORT.h,
    runway: {
      gx: gx + (AIRPORT.w - RUNWAY.length) / 2,
      gy: gy + 22,
      length: RUNWAY.length,
      width: RUNWAY.width,
    },
  }));
  cache.set(base, airports);
  return airports;
}

// The airport whose fence holds planet-wide tile (gx, gy), or null.
export function airportAt(base, gx, gy) {
  return (
    planetAirports(base).find((a) => gy >= a.gy && gy < a.gy + a.h && mod(gx - a.gx, PLANET_W) < a.w) ?? null
  );
}
