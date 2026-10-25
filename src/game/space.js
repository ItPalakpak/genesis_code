// 3D layout of a view: where each grid tile sits in the 3D scene and how tall it stands. No DOM, no Three.js.
import { W, H, NAMES, GALAXY_ROW, hs, rng, noise, spiralDensity, multiverseSeeds } from './world.js';

// Street column heights in blocks. Ground is 2 high so canals (1) sit visibly lower.
const GROUND = 2;
const CANAL = 1;
const FLOORS_MIN = 3;
const FLOORS_RANGE = 6; // buildings get 3–8 floors on top of the ground

// Grid tile (x, y) → centre of that tile on the 3D floor. The map is centred on the origin, y on the grid is z in 3D.
export const tileToWorld = (x, y) => ({ x: x - W / 2 + 0.5, z: y - H / 2 + 0.5 });

// Height in blocks of the Street tile `cell` at (x, y). The seed keeps a building's height the same on every visit.
export function streetHeight(cell, x, y, seed) {
  if (cell.n === NAMES.water) return CANAL;
  if (cell.n === NAMES.bld) return GROUND + FLOORS_MIN + (hs(seed + ':floors:' + x + ',' + y) % FLOORS_RANGE);
  return GROUND;
}

// One column per tile: grid position, block count and the tile's colour.
function columns(g, height) {
  const cols = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const cell = g[y * W + x];
      cols.push({ x, y, h: height(cell, x, y), c: cell.c, n: cell.n });
    }
  return cols;
}

export const streetColumns = (g, seed) => columns(g, (cell, x, y) => streetHeight(cell, x, y, seed));

// Planet as a globe: the 40×26 map wraps around a sphere, x = longitude, y = latitude (row 0 = north pole).
// The radius makes one row of latitude about one block tall.
export const GLOBE_R = H / Math.PI;
export const GLOBE_LAYER = 0.35; // thickness of one block layer on the globe
const PLANET_HEIGHTS = {
  [NAMES.ocean]: 1,
  [NAMES.sand]: 2,
  [NAMES.forest]: 3,
  [NAMES.hills]: 4,
  [NAMES.mtn]: 6,
  [NAMES.ice]: 3,
};

// Block layers of a Planet tile: oceans lowest, mountains highest. Unknown kinds (player-added) sit at coast level.
export const planetHeight = (cell) => PLANET_HEIGHTS[cell.n] ?? 2;
export const planetColumns = (g) => columns(g, planetHeight);

// Longitude and latitude (radians) of a tile's centre.
export const globeAngles = (x, y) => ({
  lon: ((x + 0.5) / W) * 2 * Math.PI,
  lat: (0.5 - (y + 0.5) / H) * Math.PI,
});

// Unit vector from the globe's centre through a tile; "up" for anything standing on that tile.
export function globeUp(x, y) {
  const { lon, lat } = globeAngles(x, y);
  return { x: Math.cos(lat) * Math.cos(lon), y: Math.sin(lat), z: -Math.cos(lat) * Math.sin(lon) };
}

// Distance from the globe's centre to the top of a tile's column.
export const globeSurface = (cell) => GLOBE_R + planetHeight(cell) * GLOBE_LAYER;

// Star System and Galaxy are flat discs. The 2D map squashes them to fit 26 rows; in 3D they are round again,
// one unit per column. `row` is how many units one map row covers.
export const SYSTEM_ROW = 1 / 0.7; // gen() measures orbits with y scaled by 0.7
export { GALAXY_ROW } from './world.js';

// Tile (x, y) → point on the disc, with the centre tile at the origin.
export const discPos = (x, y, row) => ({ x: x - W / 2, z: (y - H / 2) * row });

// Disc point → nearest tile, or null outside the map. Inverse of discPos.
export function discTile(px, pz, row) {
  const x = Math.round(px + W / 2) + 0; // + 0 turns Math.round's -0 into 0
  const y = Math.round(pz / row + H / 2) + 0;
  return x >= 0 && x < W && y >= 0 && y < H ? { x, y } : null;
}

// Where a planet on tile (x, y) orbits: distance from the sun and starting angle.
export function orbitOf(x, y) {
  const p = discPos(x, y, SYSTEM_ROW);
  return { r: Math.hypot(p.x, p.z), angle: Math.atan2(p.z, p.x) };
}

// Angular speed of an orbit (radians per second): outer planets are slower, like Kepler's third law.
export const orbitSpeed = (r) => 0.6 / Math.pow(Math.max(r, 1), 1.5);

// Background stars for the 3D Galaxy, spread by the same spiral as the map (rejection sampling).
// y is height above the disc: thin in the arms, thick in the core. heat runs 1 (core) → 0 (rim), for colour.
const DENSITY_MAX = 1.5; // spiralDensity never goes above this
export function galaxyStars(seed, count) {
  const r = rng(hs(seed + ':galaxy'));
  const half = { x: W / 2, z: (H / 2) * GALAXY_ROW };
  const stars = [];
  while (stars.length < count) {
    const x = (r() * 2 - 1) * half.x;
    const z = (r() * 2 - 1) * half.z;
    if (r() * DENSITY_MAX > spiralDensity(x, z)) continue;
    const dist = Math.hypot(x, z);
    const thickness = 0.35 + 2.4 * Math.exp(-dist / 3);
    stars.push({ x, y: (r() + r() + r() - 1.5) * thickness, z, heat: Math.exp(-dist / 8) });
  }
  return stars;
}

// Universe: the cosmic web floats at different heights, so it reads as 3D. Rows are one unit, like columns.
export const UNIVERSE_ROW = 1;
const WEB_DEPTH = 6; // heights run from -3 to +3

export const universeDepth = (seed, x, y) => (noise(seed + ':depth', x, y, 7) - 0.5) * WEB_DEPTH;

// Pairs of touching filament tiles (sideways, down and both diagonals), each pair once: the strands of the web.
export function filamentLinks(g) {
  const isFil = (x, y) => x >= 0 && x < W && y < H && g[y * W + x].n === NAMES.fil;
  const links = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!isFil(x, y)) continue;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 1],
        [0, 1],
        [1, 1],
      ])
        if (isFil(x + dx, y + dy))
          links.push([
            { x, y },
            { x: x + dx, y: y + dy },
          ]);
    }
  return links;
}

// Multiverse: one bubble universe per Voronoi seed of the map. gen() measures rows as 1.2 units.
export const MULTIVERSE_ROW = 1.2;
const BUBBLE_MIN = 1.5;
const BUBBLE_SHARE = 0.45; // of the distance to the nearest other bubble, so neighbours never touch

export function bubbles(seed) {
  const centres = multiverseSeeds(seed).map((p) => ({
    x: p.x - W / 2,
    z: (p.y - H / 2) * MULTIVERSE_ROW,
    hue: p.hue,
  }));
  return centres.map((c) => {
    const nearest = Math.min(...centres.filter((o) => o !== c).map((o) => Math.hypot(o.x - c.x, o.z - c.z)));
    return { ...c, r: Math.max(BUBBLE_MIN, nearest * BUBBLE_SHARE) };
  });
}
