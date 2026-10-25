// 3D layout of a view: where each grid tile sits in the 3D scene and how tall it stands. No DOM, no Three.js.
import { W, H, NAMES, hs, rng, noise, spiralDensity, multiverseSeeds } from './world.js';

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

// Each orbit is tilted by its own angle (incline) around its own line through the sun (node), like real planets,
// so the system isn't a flat plate. Fixed per planet.
const TILT_MIN = 0.1; // radians, about 6°
const TILT_RANGE = 0.4; // up to about 29°
export function orbitTilt(seed, x, y) {
  const r = rng(hs(seed + ':tilt:' + x + ',' + y));
  const incline = (TILT_MIN + r() * TILT_RANGE) * (r() < 0.5 ? -1 : 1);
  return { incline, node: r() * 2 * Math.PI };
}

// Point at `angle` on a circle of radius r round the sun, tipped by `tilt` (Rodrigues' rotation about the node line).
export function orbitPoint(r, angle, tilt) {
  const v = { x: r * Math.cos(angle), y: 0, z: r * Math.sin(angle) };
  const k = { x: Math.cos(tilt.node), z: Math.sin(tilt.node) }; // unit axis in the flat plane
  const c = Math.cos(tilt.incline);
  const s = Math.sin(tilt.incline);
  const along = k.x * v.x + k.z * v.z; // k · v
  // k × v with k = (kx, 0, kz) and v = (vx, 0, vz) is (0, kz·vx − kx·vz, 0)
  const cross = k.z * v.x - k.x * v.z;
  return {
    x: v.x * c + k.x * along * (1 - c),
    y: cross * s,
    z: v.z * c + k.z * along * (1 - c),
  };
}

// Fixed spots far away (between `near` and `far` from the centre): background galaxies, other suns.
// `low`/`high` limit the height of the direction (-1 straight down … 1 straight up); the default is every direction.
export function skyPlaces(seed, count, near, far, low = -1, high = 1) {
  const r = rng(hs(seed + ':sky'));
  return Array.from({ length: count }, () => {
    const z = low + r() * (high - low); // uniform on the sphere (within the band): pick height, then angle
    const a = r() * 2 * Math.PI;
    const ring = Math.sqrt(1 - z * z);
    const d = near + r() * (far - near);
    return { x: ring * Math.cos(a) * d, y: z * d, z: ring * Math.sin(a) * d, roll: r() * 2 * Math.PI };
  });
}

// A galaxy in 3D: a round disc of spiral arms (the map's own spiral) whose edge fades out, warped like a brim
// (one side bends up, the other down), a round bulge in the middle, and a sparse halo with globular clusters.
export const GALAXY_RADIUS = 21; // a little past the map's sides, so the round edge shows
const EDGE_FADE = 0.7; // arms start fading at 70% of the radius
const WARP = 2.6; // how far the rim bends up or down
const DENSITY_MAX = 1.5; // spiralDensity never goes above this
const smoothstep = (a, b, t) => {
  const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const bell = (r) => r() + r() + r() - 1.5; // roughly normal, between -1.5 and 1.5

// Which way this galaxy's rim tips: fixed per galaxy.
const warpNode = (seed) => (hs(seed + ':warp') / 4294967296) * 2 * Math.PI;

// Height of the warped disc at (x, z): flat in the middle, bending up on one side and down on the other.
export function galaxyWarp(seed, x, z) {
  const k = Math.hypot(x, z) / GALAXY_RADIUS;
  return WARP * k * k * Math.sin(Math.atan2(z, x) - warpNode(seed));
}

// Disc and bulge stars (rejection sampling inside the round edge). heat runs 1 (core) → 0 (rim), for colour.
export function galaxyStars(seed, count) {
  const r = rng(hs(seed + ':galaxy'));
  const stars = [];
  while (stars.length < count) {
    const dist = GALAXY_RADIUS * Math.sqrt(r()); // even over the area of the circle
    const angle = r() * 2 * Math.PI;
    const x = dist * Math.cos(angle);
    const z = dist * Math.sin(angle);
    const fade = 1 - smoothstep(EDGE_FADE * GALAXY_RADIUS, GALAXY_RADIUS, dist);
    if (r() * DENSITY_MAX > spiralDensity(x, z) * fade) continue;
    const bulge = Math.exp(-dist / 3); // the middle is a ball, not a plate
    const thickness = 0.3 + 2.8 * bulge;
    stars.push({ x, y: galaxyWarp(seed, x, z) + bell(r) * thickness, z, heat: Math.exp(-dist / 8) });
  }
  return stars;
}

// The halo: old stars scattered in a ball round the galaxy, a third of them packed into globular clusters.
const HALO_RADIUS = 26;
const CLUSTERS = 12;
export function galaxyHalo(seed, count) {
  const r = rng(hs(seed + ':halo'));
  const inBall = (radius) => {
    for (;;) {
      const p = { x: r() * 2 - 1, y: r() * 2 - 1, z: r() * 2 - 1 };
      if (p.x * p.x + p.y * p.y + p.z * p.z <= 1)
        return { x: p.x * radius, y: p.y * radius, z: p.z * radius };
    }
  };
  const centres = Array.from({ length: CLUSTERS }, () => inBall(HALO_RADIUS * 0.8));
  return Array.from({ length: count }, (_, i) => {
    if (i % 3) return inBall(HALO_RADIUS);
    const c = centres[i % CLUSTERS];
    const d = inBall(0.6);
    return { x: c.x + d.x, y: c.y + d.y, z: c.z + d.z };
  });
}

// Universe: the cosmic web floats at different heights, so it reads as 3D. Rows are one unit, like columns.
export const UNIVERSE_ROW = 1;
const WEB_DEPTH = 10; // heights run from -5 to +5: a web with real depth, not a sheet

export const universeDepth = (seed, x, y) => (noise(seed + ':depth', x, y, 7) - 0.5) * WEB_DEPTH;

// Every universe has its own shape: the flat map is bent onto it. u runs -1…1 across the map's columns, v -1…1 down
// its rows, d is the tile's depth (universeDepth). Each shape keeps neighbouring tiles close and stays within ~30 units.
const SHAPES = {
  // A lumpy blob: the map squeezed into a round patch, its rim pushed out in lobes, its middle swelling up and down.
  amoeba(u, v, d, ph) {
    const x = u * Math.sqrt(1 - (v * v) / 2); // square → disc without folding corners
    const z = v * Math.sqrt(1 - (u * u) / 2);
    const th = Math.atan2(z, x);
    const r = Math.hypot(x, z);
    const lobes = 1 + 0.28 * Math.sin(3 * th + ph) + 0.14 * Math.sin(5 * th + 2 * ph);
    const R = 19 * r * lobes;
    return {
      x: R * Math.cos(th),
      y: d * (1.2 - r * 0.5) + 5 * Math.sin(2 * th + ph) * r,
      z: R * Math.sin(th),
    };
  },
  // A long ribbon that twists about one and a half turns along its length and bends into a gentle arc.
  strip(u, v, d, ph) {
    const twist = u * Math.PI * 1.5 + ph;
    const across = v * 5;
    const bend = u * 0.9;
    const along = 24;
    return {
      x: Math.sin(bend) * along,
      y: across * Math.sin(twist) + d * 0.6 * Math.cos(twist),
      z: along * (1 - Math.cos(bend)) - 8 + across * Math.cos(twist) - d * 0.6 * Math.sin(twist),
    };
  },
  // A box-like slab rippled in every direction.
  warpedBox(u, v, d, ph) {
    return {
      x: u * 19 + 3 * Math.sin(v * 2.4 + ph),
      y: d + 5 * Math.sin(u * 2.6 + ph) * Math.cos(v * 2.1),
      z: v * 14 + 3 * Math.sin(u * 2.2 - ph),
    };
  },
  // A ring: the map's columns wrap round the hole, its rows round the tube.
  ring(u, v, d, ph) {
    const around = u * Math.PI + ph;
    const tube = v * Math.PI;
    const R = 15;
    const r = 5 + d * 0.25;
    return {
      x: (R + r * Math.cos(tube)) * Math.cos(around),
      y: r * Math.sin(tube),
      z: (R + r * Math.cos(tube)) * Math.sin(around),
    };
  },
  // A saddle: rising along one side, dipping along the other.
  saddle(u, v, d, ph) {
    const x = u * 19;
    const z = v * 14;
    const c = Math.cos(ph);
    const s = Math.sin(ph);
    const a = x * c - z * s; // the saddle's axes turned by ph
    const b = x * s + z * c;
    return { x, y: d * 0.8 + 0.035 * (a * a - b * b), z };
  },
};
export const UNIVERSE_SHAPES = Object.keys(SHAPES);

// Which shape a universe has, and the turn (phase) that makes two universes of one shape still look different.
export function universeShape(seed) {
  const h = hs(seed + ':shape');
  return { name: UNIVERSE_SHAPES[h % UNIVERSE_SHAPES.length], phase: ((h >>> 8) % 628) / 100 };
}

// A point on the universe's shape: u, v in -1…1 (map position), d its depth.
export function universePoint(seed, u, v, d) {
  const { name, phase } = universeShape(seed);
  return SHAPES[name](u, v, d, phase);
}

// The centre of a tile, on the universe's shape.
export const universeAt = (seed, x, y) =>
  universePoint(seed, ((x + 0.5) / W) * 2 - 1, ((y + 0.5) / H) * 2 - 1, universeDepth(seed, x, y));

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
const BUBBLE_LIFT = 8; // bubbles float up to 4 above or below the middle
const BUBBLE_SHARE = 0.45; // of the distance to the nearest other bubble, so neighbours never touch

export function bubbles(seed) {
  const centres = multiverseSeeds(seed).map((p) => ({
    x: p.x - W / 2,
    z: (p.y - H / 2) * MULTIVERSE_ROW,
    hue: p.hue,
  }));
  const lift = rng(hs(seed + ':lift'));
  return centres.map((c) => {
    const nearest = Math.min(...centres.filter((o) => o !== c).map((o) => Math.hypot(o.x - c.x, o.z - c.z)));
    // Heights spread the bubbles through space instead of laying them on one plane.
    return { ...c, y: (lift() - 0.5) * BUBBLE_LIFT, r: Math.max(BUBBLE_MIN, nearest * BUBBLE_SHARE) };
  });
}

// The `count` closest pairs of bubbles, nearest first: where folds and wormholes join universes.
export function bubblePairs(list, count) {
  const pairs = [];
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++)
      pairs.push({
        i,
        j,
        d: Math.hypot(list[i].x - list[j].x, list[i].y - list[j].y, list[i].z - list[j].z),
      });
  return pairs.sort((a, b) => a.d - b.d).slice(0, count);
}

// Filament tiles where three or more strands meet: the bright knots of the cosmic web.
export function webNodes(g) {
  const isFil = (x, y) => x >= 0 && x < W && y >= 0 && y < H && g[y * W + x].n === NAMES.fil;
  const nodes = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!isFil(x, y)) continue;
      let around = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && isFil(x + dx, y + dy)) around++;
      if (around >= 3) nodes.push({ x, y });
    }
  return nodes;
}

// Fixed spots for decorations: spread evenly over a ring (inner…outer from the centre) and up to height/2 above or
// below it. k (0…1) and roll (an angle) give each spot its own size and turn.
export function scatter(seed, count, { inner = 0, outer, height = 0 }) {
  const r = rng(hs(seed + ':scatter'));
  return Array.from({ length: count }, () => {
    const dist = Math.sqrt(inner * inner + r() * (outer * outer - inner * inner)); // even over the ring's area
    const a = r() * 2 * Math.PI;
    return {
      x: dist * Math.cos(a),
      y: (r() - 0.5) * height,
      z: dist * Math.sin(a),
      k: r(),
      roll: r() * 2 * Math.PI,
    };
  });
}
