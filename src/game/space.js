// 3D layout of a view: where each grid tile sits in the 3D scene and how tall it stands. No DOM, no Three.js.
import {
  W,
  H,
  NAMES,
  P,
  hs,
  rng,
  noise,
  spiralDensity,
  multiverseSeeds,
  plainBase,
  landCell,
  landName,
} from './world.js';
import { shade } from './pixelPatterns.js';

// Street column heights in blocks. Ground is 2 high so canals (1) sit visibly lower.
export const GROUND = 2;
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

// One column per tile: grid position, block count, the tile's colour and kind (a frozen sea is drawn as ice).
function columns(g, height) {
  const cols = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const cell = g[y * W + x];
      const n = cell.liquid === 'ice' ? NAMES.ice : cell.n;
      cols.push({ x, y, h: height(cell, x, y), c: cell.c, n, tex: cell.tex ?? n }); // tex: a paved airfield's look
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

// Block layers of a Planet tile: oceans lowest, mountains highest (each its own height, from withPeaks). Unknown
// kinds (player-added) sit at coast level.
export const planetHeight = (cell) =>
  cell.n === NAMES.mtn && cell.h ? cell.h : (PLANET_HEIGHTS[cell.n] ?? 2);

// Mountain heights: a lone mountain tile is a low ridge (6 layers); deep inside a range, with mountains all round,
// peaks rise to 13. A little seeded wobble keeps a range from looking like a stepped pyramid.
export const PEAK_MIN = PLANET_HEIGHTS[NAMES.mtn];
export const PEAK_MAX = 13;
const PEAK_WOBBLE = 3; // 0–2 layers more
const landNumber = (seed, i) => {
  const { col, row } = landCell(seed, i);
  return row * W + col; // on a map of one cell to a tile, its own number
};
export function withPeaks(g, seed) {
  const rows = g.length / W;
  const isMtn = (x, y) => y >= 0 && y < rows && g[y * W + ((x + W) % W)].n === NAMES.mtn;
  return g.map((cell, i) => {
    if (cell.n !== NAMES.mtn) return cell;
    const x = i % W,
      y = Math.floor(i / W);
    let near = 0, // mountain tiles among the 8 round it
      far = 0; // …and among the 16 in the ring past them
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        if ((!dx && !dy) || !isMtn(x + dx, y + dy)) continue;
        if (Math.max(Math.abs(dx), Math.abs(dy)) === 1) near++;
        else far++;
      }
    const rise =
      Math.round(near * 0.45 + far * 0.12) +
      (hs(`${plainBase(seed)}:peak${landNumber(seed, i)}`) % PEAK_WOBBLE);
    return { ...cell, h: Math.min(PEAK_MAX, PEAK_MIN + rise) };
  });
}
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

// The bodies the 3D views scatter through space, so the views and search (searchParts.js) agree on how many there are.
export const systemBodies = (seed) => ({
  dead: 1 + (hs(seed + ':dead') % 3),
  comets: 1 + (hs(seed + ':comets') % 2),
  ring: hs(seed + ':ring') % 2 === 0, // an outer rock ring
});
export const GALAXY_BODIES = { pulsars: 6, hyper: 4, giants: 5, holes: 2, clouds: 6, clusters: 6 };
export const UNIVERSE_BODIES = { quasars: 3, holes: 2, clouds: 4 };
export const MULTIVERSE_POCKETS = 6;
// Which bubbles are joined: folds between the closest pairs with a real gap between them, then wormholes.
const MIN_SPAN = 6; // closer pairs nearly touch: a fold or wormhole there would hide inside the bubbles
export function bubbleLinks(list) {
  const pairs = bubblePairs(list, 40)
    .filter((p) => p.d > MIN_SPAN)
    .slice(0, 9);
  return { folds: pairs.slice(0, 5), wormholes: pairs.slice(5) };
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

// --- Landscapes: plants, terrain round a street, trees, snow and clouds on planets ------------------------

// Every street sits in a biome, fixed per street: it decides its trees and the land round the city.
// The first four are the plain picks (streetBiome); the rest come from the planet and the tile (streetLook.js).
export const BIOMES = {
  temperate: {
    trees: ['oak', 'pine', 'cherry', 'birch', 'maple', 'willow'],
    small: ['bush', 'flowers', 'tulips', 'daisies', 'lavender', 'sunflowers', 'tallgrass', 'fern'],
    ground: NAMES.grass,
    sky: 0x9fc6e8,
  },
  desert: {
    trees: ['cactus', 'cactus', 'palm', 'acacia', 'baobab'],
    small: ['bush', 'tallgrass', 'flowers'],
    ground: NAMES.sand,
    sky: 0xf0d9a8,
  },
  snowy: {
    trees: ['snowpine', 'snowpine', 'birch'],
    small: ['bush', 'tallgrass'],
    ground: NAMES.ice,
    sky: 0xcfdbe6,
  },
  tropical: {
    trees: ['palm', 'jungle', 'bamboo', 'baobab'],
    small: ['bush', 'fern', 'flowers', 'tallgrass'],
    ground: NAMES.forest,
    sky: 0x8fd3e8,
  },
  alpine: {
    trees: ['pine', 'snowpine', 'birch', 'cypress'],
    small: ['bush', 'daisies', 'fern', 'tallgrass', 'lavender'],
    ground: NAMES.hills,
    sky: 0xb8d0e8,
  },
  beach: {
    trees: ['palm', 'palm', 'jungle'],
    small: ['bush', 'tallgrass', 'flowers', 'daisies'],
    ground: NAMES.sand,
    sky: 0x8fd3e8,
  },
  volcanic: { trees: ['deadtree'], small: [], ground: NAMES.mtn, sky: 0x7a3a2e },
  toxic: { trees: ['jungle', 'mushroom'], small: ['fern', 'bush'], ground: NAMES.forest, sky: 0xb8c860 },
  crystal: {
    trees: ['cherry', 'crystal'],
    small: ['flowers', 'lavender', 'tulips'],
    ground: NAMES.forest,
    sky: 0xc8a8f0,
  },
};
export const streetBiome = (seed) => Object.keys(BIOMES)[hs(seed + ':biome') % 4];

// Park colours by biome: snow on snowy streets, sand in the desert, a deeper green in the tropics.
const PARKS = {
  temperate: P.grass,
  desert: ['#d9c27a', '#cfb56c'],
  snowy: P.ice,
  tropical: ['#3f9a3c', '#48a644'],
  alpine: ['#6f8a4a', '#7a9552'],
  beach: ['#5aa64a', '#62b052'],
  volcanic: ['#4a3a30', '#54423a'],
  toxic: ['#7a3f8a', '#874a96'],
  crystal: ['#3fb8a8', '#48c4b4'],
};

// Everything a street's look needs, for a biome with its usual colours. streetLook() starts from this and swaps in
// the planet's colours; a street with no planet to ask (a test, a bare mk view) gets this for its plain biome.
export function biomeLook(biome) {
  const b = BIOMES[biome];
  return {
    biome,
    trees: b.trees,
    small: b.small,
    flowers: biome !== 'volcanic',
    ground: b.ground,
    groundColour: LAND_COLOURS[b.ground],
    rock: biome === 'desert' ? DESERT_ROCK : P.mtn[0],
    peak: biome === 'desert' || biome === 'volcanic' ? NAMES.mtn : NAMES.ice,
    peakColour: P.ice[0],
    lakes: biome !== 'desert' && biome !== 'volcanic',
    water: P.water[0],
    sand: P.sand[0],
    park: PARKS[biome],
    sky: b.sky,
    sea: false,
    shore: null,
  };
}
export const plainLook = (seed) => biomeLook(streetBiome(seed));

// A street map with its park tiles recoloured from `palette`; the tiles keep their kind ('park').
export function tintParks(g, palette) {
  return g.map((cell) =>
    cell.n === NAMES.grass
      ? { ...cell, c: palette[Math.max(0, P.grass.indexOf(cell.c)) % palette.length] }
      : cell,
  );
}

// Plants on a street's park tiles: about a third get a tree of the biome's kinds, some a small plant (bushes,
// flowers, grasses, ferns; reeds by the water). Trees come in sizes: most ordinary, some big (2–4 times) where their
// canopy has open park all round it, and now and then a giant as tall as a tower (giantSize) on a wide-open park,
// never over a road, a building or water. Plants that fill their tile at people's height: on a tile beside a road
// they would grow over the sidewalk, so there they give way to flowers. Crop fields (game/fields.js) grow none.
// Each plant: { x, y, kind }, plus `size` (a big tree's multiple) or `giant`, and `foot` (how many tiles round
// its own its trunk covers) when the trunk is wider than its tile.
const LOW_AND_WIDE = new Set(['bush', 'cactus']);
const FILLS_TILE = new Set(['cactus', 'baobab']);
// Small enough to step through or over: they never block a path.
export const WALK_THROUGH = new Set([
  'flowers',
  'tulips',
  'daisies',
  'lavender',
  'sunflowers',
  'tallgrass',
  'fern',
  'reeds',
]);
export const GIANT_CUBE = 0.5; // a giant tree's cubes, in tiles: small enough to keep a tree's detail at tower height
const BIG_SHARE = 0.12; // of trees with room round them, grown 2–4 times the usual size
// How a park tile's roll is read (trees below 0.35, small plants below 0.5): a wood is mostly trees, a lawn mostly open.
const PARK_ROLL = {
  grove: (roll) => roll * 0.4,
  lawn: (roll) => (roll < 0.1 ? roll * 3.5 : roll < 0.2 ? 0.35 + (roll - 0.1) * 1.5 : 1),
};
const WIDE = new Set(['palm', 'acacia']); // reach two cubes out from the trunk, the rest one
export function streetPlants(g, seed, look = plainLook(seed)) {
  const r = rng(hs(landName(seed) + ':plants'));
  const plants = [];
  const rows = g.length / W;
  const at = (x, y) => (x >= 0 && x < W && y >= 0 && y < rows ? g[y * W + x] : null);
  const beside = (x, y, n) =>
    [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ].some(([dx, dy]) => at(x + dx, y + dy)?.n === n);
  // whether a tree on (x, y) has a building behind it, straight or slantwise, and a road or a building before it
  const isSqueezed = (x, y) =>
    [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ].some(([dx, dy]) => {
      const before = at(x + dx, y + dy)?.n;
      if (before === NAMES.bld) return at(x - dx, y - dy)?.n === NAMES.bld;
      return (
        before === NAMES.road && [-1, 0, 1].some((k) => at(x - dx + k * dy, y - dy + k * dx)?.n === NAMES.bld)
      );
    });
  const open = (cell) =>
    cell?.n === NAMES.grass && !cell.noPlant && !cell.noTree && !cell.crop && cell.headroom === undefined;
  // every tile within `reach` of (x, y) is open park, so a canopy that wide hangs over park only
  const roomFor = (x, y, reach) => {
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++)
        if (Math.hypot(dx, dy) <= reach + 0.5 && !open(at(x + dx, y + dy))) return false;
    return true;
  };
  const taken = new Set();
  const trees = look.trees || [];
  const small = look.small || (look.flowers ? ['bush', 'flowers'] : []);
  const soft = small.filter((k) => WALK_THROUGH.has(k));

  // giants first: they need the most room, and nothing else grows round their trunks
  const giantKinds = trees.filter((k) => GIANT_FORMS[k]);
  const giants = [];
  const want = giantKinds.length && r() < 0.45 ? (r() < 0.7 ? 1 : 2) : 0;
  for (let tries = 0; tries < 80 && giants.length < want; tries++) {
    const x = Math.floor(r() * W),
      y = Math.floor(r() * rows);
    const kind = giantKinds[Math.floor(r() * giantKinds.length)];
    const { reach, foot } = giantSize(kind, `${seed}:${x},${y}`);
    if (giants.some((o) => Math.hypot(o.x - x, o.y - y) < o.reach + reach)) continue;
    if (!roomFor(x, y, reach)) continue;
    giants.push({ x, y, reach });
    plants.push({ x, y, kind, giant: true, foot });
    for (let dy = -foot; dy <= foot; dy++)
      for (let dx = -foot; dx <= foot; dx++) taken.add((y + dy) * W + x + dx);
  }

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const cell = g[y * W + x];
      if (cell.n !== NAMES.grass || cell.noPlant || cell.crop || taken.has(y * W + x)) continue;
      let roll = r();
      const pick = r();
      let kind = null;
      let size = 1;
      // in a town park (urbanParks.js): a small wood is thick with trees, a lawn has a few, a bed is all flowers
      if (cell.park) roll = PARK_ROLL[cell.park]?.(roll) ?? roll;
      if (cell.park === 'bed') {
        const flowers = soft.filter((k) => k !== 'reeds' && k !== 'tallgrass' && k !== 'fern');
        kind = (flowers.length ? flowers : soft)[Math.floor(pick * (flowers.length || soft.length))] ?? null;
      } else if (cell.noTree) {
        // Under spirals and ramps: keep clear of trees and high bushes so they never phase through the roadway
        if (roll < 0.35 && soft.length) kind = soft[Math.floor(pick * soft.length)];
      } else if (roll < 0.35) {
        if (trees.length) kind = trees[Math.floor(pick * trees.length)];
        if (kind && r() < BIG_SHARE) {
          const grown = 2 + r() * 2;
          const scale = plantLook(kind, `${seed}:${x},${y}`).scale * grown;
          const half = ((WIDE.has(kind) ? 2.5 : 1.5) * scale) / 3; // canopy half-width in tiles
          if (roomFor(x, y, Math.ceil(half - 0.5))) size = grown;
        }
      } else if (roll < 0.5 && small.length) {
        kind = small[Math.floor(pick * small.length)];
        if (kind !== 'bush' && beside(x, y, NAMES.water) && hs(`${landName(seed)}:reed${x},${y}`) % 2)
          kind = 'reeds';
      }
      if (kind && LOW_AND_WIDE.has(kind) && beside(x, y, NAMES.road)) kind = soft[0] ?? null;
      if (kind && !small.includes(kind) && isSqueezed(x, y)) [kind, size] = [soft[0] ?? null, 1];
      if (
        FILLS_TILE.has(kind) &&
        [-1, 0, 1].some((d) => at(x + d, y)?.n === NAMES.bld || beside(x + d, y, NAMES.bld))
      )
        kind = soft[0] ?? null; // no crown to draw in from a wall
      if (!kind) continue;
      const plant = { x, y, kind };
      if (size > 1) {
        plant.size = size;
        // a trunk wider than its tile covers the tiles round it too
        if ((plantLook(kind, `${seed}:${x},${y}`).scale * size) / 3 > 1) plant.foot = 1;
      }
      plants.push(plant);
    }
  // nothing grows inside a wide trunk
  const trunks = new Set();
  for (const p of plants)
    for (let dy = -(p.foot ?? 0); dy <= (p.foot ?? 0); dy++)
      for (let dx = -(p.foot ?? 0); dx <= (p.foot ?? 0); dx++)
        if (dx || dy) trunks.add((p.y + dy) * W + p.x + dx);
  return plants.filter((p) => !trunks.has(p.y * W + p.x));
}

// How one plant looks: its size (trees 0.6–1.6 times the usual, bushes a little less), the shade of its leaves (a
// few steps lighter or darker, and now and then an oak, maple, birch or bush turned autumn orange, gold or red),
// its blossom's pink, its bark (white on a birch, red on a sequoia), a mushroom's cap and a flower's petals. Picked
// from the plant's own seed, so a tree looks the same every visit. Colours come from short lists, so a street's
// plants stay a few dozen kinds of block.
const LEAF = {
  oak: '#3f8a3c',
  pine: '#2d5a3c',
  snowpine: '#2d5a3c',
  palm: '#4f9a3c',
  jungle: '#2f7a34',
  bush: '#4a8f3a',
  cherry: '#3f8a3c',
  cactus: '#3f8a3c',
  flowers: '#3f8a3c',
  birch: '#6fa83c',
  maple: '#4f8a34',
  willow: '#6a9a3c',
  cypress: '#2a5232',
  acacia: '#7a9a3c',
  baobab: '#5a8a3c',
  sequoia: '#2f5a30',
  bamboo: '#7aa83a',
  mushroom: '#3f8a3c',
  crystal: '#7fd8f0',
  deadtree: '#5a4a3a',
  tallgrass: '#7a9a48',
  fern: '#3f7a34',
  reeds: '#7a8a42',
};
const AUTUMN = ['#c0782e', '#d4a33a', '#a8452c'];
const TURNS = { oak: 12, bush: 12, maple: 70, birch: 25 }; // % of each kind showing autumn colours
const BLOSSOM = ['#e8a0c0', '#f4c2d6', '#d77fa8', '#f7f3e8'];
const BARKS = ['#6b4a2b', '#5a3d24', '#7a5a38'];
const BARK_OF = { birch: '#e6e2d6', sequoia: '#8a4a2e', deadtree: '#3e322a', baobab: '#8a7a68' };
const CAPS = ['#c8382e', '#8a4ab8', '#3fa8a0', '#d8a03a'];
const FLOWER_COLOURS = ['#e85a5a', '#f4d35e', '#f7f3e8', '#b07ae0'];
const PETALS = {
  tulips: ['#e03a3a', '#f4c430', '#f08cb8'],
  daisies: ['#f7f3e8'],
  lavender: ['#9a6ad0', '#8458c0'],
  sunflowers: ['#f4c430'],
};
// Parts that look the same on every plant.
export const PART_COLOURS = { stem: '#6f9a3c', stalk: '#e8e0d0', seedhead: '#5a3a1e', reedtop: '#8a6a3a' };
export const LEAF_SHADES = [0.82, 0.91, 1, 1.09, 1.18];
export const PLANT_SIZES = { tree: [0.6, 1.6], bush: [0.75, 1.1], small: [1, 1] };
const pickOf = (list, seed, salt) => list[hs(seed + salt) % list.length];
const sizeClass = (kind) => (kind === 'bush' ? 'bush' : WALK_THROUGH.has(kind) ? 'small' : 'tree');
export function plantLook(kind, seed) {
  const [lo, hi] = PLANT_SIZES[sizeClass(kind)];
  const scale = lo + ((hs(seed + ':size') % 1000) / 1000) * (hi - lo);
  const turned = hs(seed + ':autumn') % 100 < (TURNS[kind] ?? 0);
  const leaf = turned
    ? pickOf(AUTUMN, seed, ':turned')
    : shade(LEAF[kind] ?? LEAF.oak, pickOf(LEAF_SHADES, seed, ':shade'));
  return {
    scale,
    leaf,
    blossom: pickOf(BLOSSOM, seed, ':blossom'),
    bark: BARK_OF[kind] ?? pickOf(BARKS, seed, ':bark'),
    cap: pickOf(CAPS, seed, ':cap'),
    petal: pickOf(PETALS[kind] ?? FLOWER_COLOURS, seed, ':flower'),
  };
}

// A plant as small cubes ("voxels", a third of a tile wide): x and z run -1…1 across its tile (palm and acacia
// reach ±2), y counts up from the ground. part says what each cube is made of: trunk, leaves, blossom, snow,
// cactus, flower, stem, stalk, cap, crystal, seedhead or reedtop.
const blob = (y, rows) =>
  rows.flatMap((row, dz) => [...row].flatMap((c, dx) => (c === '#' ? [{ x: dx - 1, y, z: dz - 1 }] : [])));
const FULL = ['###', '###', '###'];
const PLUS = ['.#.', '###', '.#.'];
const DOT = ['...', '.#.', '...'];
const CORNERS = ['#.#', '...', '#.#'];
const trunk = (from, to) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ x: 0, y: from + i, z: 0, part: 'trunk' }));
const stalk = (x, z, from, to, part) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ x, y: from + i, z, part }));
const as = (part, cubes) => cubes.map((c) => ({ ...c, part }));
const FLAT = [-2, -1, 0, 1, 2].flatMap((x) =>
  [-2, -1, 0, 1, 2].filter((z) => Math.abs(x) + Math.abs(z) < 4).map((z) => ({ x, z })),
);
const PLANTS = {
  oak: (h) => [
    ...trunk(0, h),
    ...as('leaves', [...blob(h + 1, FULL), ...blob(h + 2, FULL), ...blob(h + 3, PLUS)]),
  ],
  cherry: (h) => [...trunk(0, h), ...as('blossom', [...blob(h + 1, FULL), ...blob(h + 2, PLUS)])],
  pine: (h) => [
    ...trunk(0, 1),
    ...as('leaves', [
      ...blob(2, FULL),
      ...blob(3, PLUS),
      ...blob(4, FULL),
      ...blob(5, PLUS),
      ...blob(6, DOT),
    ]),
    ...as(
      'leaves',
      Array.from({ length: h - 2 }, (_, i) => ({ x: 0, y: 7 + i, z: 0 })),
    ),
  ],
  snowpine: (h) => [
    ...PLANTS.pine(h),
    ...as('snow', [...blob(3, DOT), ...blob(5, DOT)]),
    { x: 0, y: 5 + h, z: 0, part: 'snow' },
  ],
  palm: (h) => [
    ...trunk(0, h + 1),
    ...as('leaves', [
      ...blob(h + 2, PLUS),
      ...[
        [2, 0],
        [-2, 0],
        [0, 2],
        [0, -2],
      ].map(([x, z]) => ({ x, y: h + 1, z })), // fronds drooping outward
    ]),
  ],
  jungle: (h) => [
    ...trunk(0, h + 1),
    ...as('leaves', [...blob(h, FULL), ...blob(h + 1, FULL), ...blob(h + 2, FULL), ...blob(h + 3, PLUS)]),
  ],
  cactus: (h) => [
    ...as(
      'cactus',
      Array.from({ length: h + 2 }, (_, i) => ({ x: 0, y: i, z: 0 })),
    ),
    ...as('cactus', [
      { x: 1, y: 1, z: 0 },
      { x: 1, y: 2, z: 0 },
      { x: -1, y: 2, z: 0 },
      { x: -1, y: 3, z: 0 },
    ]),
  ],
  birch: (h) => [
    ...trunk(0, h + 1),
    ...as('leaves', [...blob(h, PLUS), ...blob(h + 1, FULL), ...blob(h + 2, PLUS), ...blob(h + 3, DOT)]),
  ],
  maple: (h) => [
    ...trunk(0, h),
    ...as('leaves', [...blob(h + 1, FULL), ...blob(h + 2, FULL), ...blob(h + 3, FULL), ...blob(h + 4, PLUS)]),
  ],
  willow: (h) => [
    ...trunk(0, h),
    ...as('leaves', [
      ...blob(h + 1, FULL),
      ...blob(h + 2, PLUS),
      ...Array.from({ length: h }, (_, i) => blob(1 + i, CORNERS)).flat(), // hanging curtains of leaves
    ]),
  ],
  cypress: (h) => [
    ...trunk(0, 0),
    ...as('leaves', [
      ...Array.from({ length: h + 1 }, (_, i) => blob(1 + i, PLUS)).flat(),
      ...stalk(0, 0, h + 2, h + 4, 'leaves'),
    ]),
  ],
  acacia: (h) => [
    ...trunk(0, h + 1),
    ...FLAT.map(({ x, z }) => ({ x, y: h + 2, z, part: 'leaves' })),
    ...as('leaves', blob(h + 3, DOT)),
  ],
  baobab: (h) => [
    ...as('trunk', Array.from({ length: h + 1 }, (_, i) => blob(i, i < h ? FULL : PLUS)).flat()),
    ...as('leaves', [...blob(h + 1, CORNERS), ...blob(h + 1, DOT), ...blob(h + 2, PLUS)]),
  ],
  sequoia: (h) => [
    ...trunk(0, h + 3),
    ...as('leaves', [...blob(h, PLUS), ...blob(h + 2, FULL), ...blob(h + 3, PLUS), ...blob(h + 4, DOT)]),
  ],
  bamboo: (h) => [
    ...stalk(0, 0, 0, h + 3, 'stem'),
    ...stalk(1, 1, 0, h + 1, 'stem'),
    ...stalk(-1, 0, 0, h + 2, 'stem'),
    ...stalk(0, -1, 0, h, 'stem'),
    ...as('leaves', [
      { x: 0, y: h + 4, z: 0 },
      { x: 1, y: h + 2, z: 1 },
      { x: -1, y: h + 3, z: 0 },
      { x: 0, y: h + 1, z: -1 },
    ]),
  ],
  mushroom: (h) => [
    ...stalk(0, 0, 0, h, 'stalk'),
    ...as('cap', [...blob(h + 1, FULL), ...blob(h + 2, PLUS)]),
  ],
  crystal: (h) => [
    ...stalk(0, 0, 0, h + 2, 'crystal'),
    ...stalk(1, 0, 0, 1, 'crystal'),
    ...stalk(-1, 1, 0, 2, 'crystal'),
    ...stalk(0, -1, 0, 0, 'crystal'),
  ],
  deadtree: (h) => [
    ...trunk(0, h + 1),
    { x: 1, y: h, z: 0, part: 'trunk' },
    { x: -1, y: h + 1, z: 0, part: 'trunk' },
    { x: 0, y: h - 1, z: 1, part: 'trunk' },
  ],
  bush: () => as('leaves', [...blob(0, PLUS), { x: 0, y: 1, z: 0 }]),
  flowers: () =>
    as('flower', [
      { x: -1, y: 0, z: 0 },
      { x: 1, y: 0, z: 1 },
      { x: 0, y: 0, z: -1 },
    ]),
  tulips: () => [
    ...as('stem', [
      { x: -1, y: 0, z: -1 },
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 0, z: 1 },
    ]),
    ...as('flower', [
      { x: -1, y: 1, z: -1 },
      { x: 1, y: 1, z: 0 },
      { x: 0, y: 1, z: 1 },
    ]),
  ],
  daisies: () => as('flower', blob(0, CORNERS)),
  lavender: () => [...as('leaves', blob(0, PLUS)), ...as('flower', blob(1, PLUS))],
  sunflowers: () => [
    ...stalk(0, 0, 0, 2, 'stem'),
    ...stalk(1, 1, 0, 1, 'stem'),
    { x: 0, y: 3, z: 0, part: 'seedhead' },
    { x: 1, y: 2, z: 1, part: 'flower' },
  ],
  tallgrass: () => as('leaves', [...blob(0, CORNERS), { x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }]),
  fern: () => as('leaves', blob(0, PLUS)),
  reeds: () => [
    ...stalk(-1, 0, 0, 1, 'stem'),
    ...stalk(1, 1, 0, 2, 'stem'),
    ...stalk(0, -1, 0, 1, 'stem'),
    { x: -1, y: 2, z: 0, part: 'reedtop' },
    { x: 1, y: 3, z: 1, part: 'reedtop' },
  ],
};
export const PLANT_KINDS = Object.keys(PLANTS);

// The cubes of one plant; its trunk height varies a little per plant (2–4 cubes). Where two cubes land in one
// spot the later one wins (snow over leaves, a canopy over its own trunk).
export function plantVoxels(kind, seed) {
  const cubes = new Map();
  for (const c of PLANTS[kind](2 + (hs(seed + ':h') % 3))) cubes.set(`${c.x},${c.y},${c.z}`, c);
  return [...cubes.values()];
}

// Giant trees: as tall as towers, built from GIANT_CUBE cubes in a shape of their own (a thick trunk with roots,
// branches and a layered canopy), not a small tree blown up. Each kind grows in one form; bamboo never grows giant.
export const GIANT_FORMS = {
  oak: 'round',
  maple: 'round',
  cherry: 'round',
  jungle: 'round',
  birch: 'round',
  willow: 'round',
  baobab: 'round',
  pine: 'cone',
  snowpine: 'cone',
  sequoia: 'cone',
  cypress: 'cone',
  acacia: 'flat',
  palm: 'palm',
  mushroom: 'dome',
  crystal: 'spire',
  deadtree: 'bare',
  cactus: 'column',
};
// A giant's measure, in cubes: height 14–44 (7–22 blocks, under the free-flying cars at 26), trunk 2–4 thick (a
// baobab's two more), canopy reaching 4–10 out. `reach` and `foot` are in tiles: how far its canopy and its trunk
// (with the roots' flare) spread round its own tile.
export function giantSize(kind, seed) {
  const r = rng(hs(seed + ':giant'));
  const height = 14 + Math.floor(r() * 31);
  const trunkCubes = 2 + Math.floor(r() * 3) + (kind === 'baobab' ? 2 : 0);
  const reachCubes = 4 + Math.floor(r() * 7);
  return {
    height,
    trunk: trunkCubes,
    reachCubes,
    reach: Math.ceil((reachCubes + 1.5) * GIANT_CUBE),
    foot: Math.max(0, Math.ceil((trunkCubes / 2 + 1) * GIANT_CUBE - 0.5)),
  };
}

// How a giant tree is built, as simple pieces in GIANT_CUBE units round its tile's centre (y = 0 is the ground): what
// giantVoxels turns into cubes and the smooth style into rounded shapes (ui/three/smoothGiants.js). Pieces, later ones
// over earlier ones: { ball: [x, y, z], rx, ry, from? (nothing below) }, { line: [from, to] },
// { column: top, thick, roots? }, { cone: from, reach, height }, { frond: angle, long, top },
// { spire: [x, z], tall, base }, each with its `part`.
export function giantPieces(kind, seed) {
  const { height, trunk: t, reachCubes: R } = giantSize(kind, seed);
  const r = rng(hs(seed + ':giantshape'));
  const pieces = [];
  const ball = (x, y, z, rx, ry, part, from) => pieces.push({ ball: [x, y, z], rx, ry, from, part });
  const line = (from, to, part = 'trunk') => pieces.push({ line: [from, to], part });
  const roots = !['spire', 'column', 'dome'].includes(GIANT_FORMS[kind]); // flaring out round the foot of the trunk
  const column = (top, part = 'trunk', thick = t) => pieces.push({ column: top, thick, roots, part });
  const leaf = kind === 'cherry' ? 'blossom' : 'leaves';
  const form = GIANT_FORMS[kind];
  if (form === 'round') {
    const ry = Math.min(R * (kind === 'baobab' ? 0.4 : 0.7), height * 0.3);
    const cy = height - 1 - ry;
    const trunkTop = Math.floor(kind === 'baobab' ? cy : height * 0.5);
    const lobes = 3 + Math.floor(r() * 3);
    for (let i = 0; i < lobes; i++) {
      const a = (i / lobes) * 2 * Math.PI + r();
      const at = [Math.cos(a) * R * 0.6, cy - ry * 0.3 + r() * ry * 0.3, Math.sin(a) * R * 0.6];
      ball(...at, R * (0.45 + r() * 0.2), ry * 0.7, leaf);
      line([0, trunkTop, 0], at);
    }
    ball(0, cy, 0, R * 0.7, ry, leaf);
    if (kind === 'willow')
      for (let i = 0; i < 28; i++) {
        const a = r() * 2 * Math.PI;
        const x = Math.round(Math.cos(a) * R * 0.9),
          z = Math.round(Math.sin(a) * R * 0.9);
        line([x, cy - ry * 0.4, z], [x, cy - ry * 0.4 - R * (0.6 + r() * 0.8), z], 'leaves');
      }
    column(Math.floor(cy));
  } else if (form === 'cone') {
    const from = Math.floor(height * (kind === 'sequoia' ? 0.4 : 0.2));
    const wide = kind === 'cypress' ? 0.45 : kind === 'sequoia' ? 0.7 : 1;
    pieces.push({ cone: from, reach: R * wide, height, part: 'leaves' });
    column(height - 2, 'trunk', kind === 'cypress' ? Math.min(t, 2) : t);
  } else if (form === 'flat') {
    const top = height - 3;
    ball(0, top + 1, 0, R, 1.6, 'leaves');
    for (const side of [-1, 1]) line([0, Math.floor(height * 0.55), 0], [side * R * 0.4, top, 0]);
    column(Math.floor(height * 0.55), 'trunk', Math.min(t, 3));
  } else if (form === 'palm') {
    const top = height - 3;
    for (let i = 0; i < 8; i++)
      pieces.push({ frond: (i / 8) * 2 * Math.PI + r() * 0.3, long: R, top: top + 1, part: 'leaves' });
    ball(0, top + 1, 0, 1.5, 1.2, 'leaves');
    column(top, 'trunk', Math.min(t, 2));
  } else if (form === 'dome') {
    const capBase = Math.floor(height * 0.65);
    ball(0, capBase, 0, R, height - 1 - capBase, 'cap', capBase);
    column(capBase - 1, 'stalk', t + 1);
  } else if (form === 'spire') {
    pieces.push({ spire: [0, 0], tall: height, base: t, part: 'crystal' });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * 2 * Math.PI + r();
      const at = [Math.round(Math.cos(a) * R * 0.5), Math.round(Math.sin(a) * R * 0.5)];
      pieces.push({ spire: at, tall: Math.floor(height * 0.4), base: 1.5, part: 'crystal' });
    }
  } else if (form === 'bare') {
    for (let i = 0; i < 6; i++) {
      const a = r() * 2 * Math.PI;
      const from = [0, Math.floor(height * (0.35 + r() * 0.35)), 0];
      const spread = R * (0.5 + r() * 0.5);
      const to = [Math.cos(a) * spread, from[1] + 3 + r() * 6, Math.sin(a) * spread];
      line(from, to);
      line(to, [to[0] + (r() - 0.5) * 4, to[1] + 2 + r() * 3, to[2] + (r() - 0.5) * 4]);
    }
    column(Math.floor(height * 0.75));
  } else if (form === 'column') {
    const armAt = Math.floor(height * 0.4);
    for (const side of [-1, 1]) {
      const out = Math.round(side * R * 0.6);
      line([0, armAt, 0], [out, armAt, 0], 'cactus');
      line([out, armAt, 0], [out, Math.floor(height * 0.75), 0], 'cactus');
    }
    column(height - 1, 'cactus');
  }
  return pieces;
}

// The cubes of a giant tree, { x, y, z, part } in GIANT_CUBE units round its tile's centre; y = 0 is the ground.
// Cubes buried on every side are left out.
export function giantVoxels(kind, seed) {
  const { height, trunk: t, reachCubes: R } = giantSize(kind, seed);
  const cubes = new Map();
  const put = (x, y, z, part) => {
    if (y < 0 || y >= height || Math.max(Math.abs(x), Math.abs(z)) > R + 1) return;
    [x, y, z] = [x + 0, y + 0, z + 0]; // Math.round can give -0
    cubes.set(`${x},${y},${z}`, { x, y, z, part });
  };
  const DRAW = {
    column({ column: top, thick, part }) {
      const from = -Math.floor(thick / 2);
      for (let y = 0; y <= top; y++)
        for (let x = from; x < from + thick; x++)
          for (let z = from; z < from + thick; z++) put(x, y, z, part);
    },
    line({ line: [[ax, ay, az], [bx, by, bz]], part }) {
      const steps = Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay), Math.abs(bz - az))) || 1;
      for (let i = 0; i <= steps; i++) {
        const k = i / steps;
        put(
          Math.round(ax + (bx - ax) * k),
          Math.round(ay + (by - ay) * k),
          Math.round(az + (bz - az) * k),
          part,
        );
      }
    },
    ball({ ball: [cx, cy, cz], rx, ry, from = -Infinity, part }) {
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++)
          for (let z = Math.floor(cz - rx); z <= Math.ceil(cz + rx); z++) {
            const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rx) ** 2;
            const ragged = ((hs(`${seed}:b${x},${y},${z}`) % 100) / 100) * 0.35; // leafy, uneven edges
            if (y >= from && d <= 1.15 - ragged) put(x, y, z, part);
          }
    },
    cone({ cone: from, reach, height: top, part }) {
      for (let y = from; y < top; y++) {
        const tier = y % 4 === 0 ? 0.75 : 1; // tiers of branches, like a real fir
        const rad = reach * (1 - (y - from) / (top - from)) * tier + 0.6;
        for (let x = -Math.ceil(rad); x <= Math.ceil(rad); x++)
          for (let z = -Math.ceil(rad); z <= Math.ceil(rad); z++)
            if (Math.hypot(x, z) <= rad + ((hs(`${seed}:c${x},${y},${z}`) % 100) / 100 - 0.5) * 0.8)
              put(x, y, z, part);
      }
    },
    frond({ frond: a, long, top, part }) {
      for (let d = 1; d <= long; d++)
        put(
          Math.round(Math.cos(a) * d),
          top - Math.floor((d * d) / (long * 1.2)), // fronds droop toward their tips
          Math.round(Math.sin(a) * d),
          part,
        );
    },
    spire({ spire: [cx, cz], tall, base, part }) {
      for (let y = 0; y < tall; y++) {
        const rad = base * (1 - y / tall) + 0.5;
        for (let x = -Math.ceil(rad); x <= Math.ceil(rad); x++)
          for (let z = -Math.ceil(rad); z <= Math.ceil(rad); z++)
            if (Math.abs(x) + Math.abs(z) <= rad) put(cx + x, y, cz + z, part);
      }
    },
  };
  const pieces = giantPieces(kind, seed);
  for (const piece of pieces) DRAW[Object.keys(DRAW).find((name) => name in piece)](piece);
  // roots flare a cube out round the foot of the trunk
  const lo = -Math.floor(t / 2);
  if (pieces.some((p) => p.roots))
    for (let y = 0; y < 2; y++)
      for (let i = lo; i < lo + t; i++) {
        put(lo - 1, y, i, 'trunk');
        put(lo + t, y, i, 'trunk');
        put(i, y, lo - 1, 'trunk');
        put(i, y, lo + t, 'trunk');
      }
  const has = (x, y, z) => cubes.has(`${x},${y},${z}`);
  const list = [];
  for (const c of cubes.values()) {
    const { x, y, z } = c;
    const buried =
      has(x + 1, y, z) &&
      has(x - 1, y, z) &&
      has(x, y + 1, z) &&
      has(x, y - 1, z) &&
      has(x, y, z + 1) &&
      has(x, y, z - 1);
    if (buried) continue;
    // snow settles on the tops of a snowy fir's branches
    const snowy =
      kind === 'snowpine' && c.part === 'leaves' && !has(x, y + 1, z) && hs(`${seed}:s${x},${z}`) % 3;
    list.push(snowy ? { ...c, part: 'snow' } : c);
  }
  return list;
}

// The land round a street: a ring `width` tiles wide outside the map. Low hills and lakes near the city rise to
// mountains far away (snow-capped where it's cold). Each cell gives its map-grid position (outside 0…W, 0…H),
// its height in blocks (the city's ground is 2), the tile kind and colour of its top block, and its rock colour.
const RING = 14;
const DESERT_ROCK = '#b9774f';
const LAND_COLOURS = {
  [NAMES.grass]: P.grass[0],
  [NAMES.sand]: P.sand[0],
  [NAMES.ice]: P.ice[0],
  [NAMES.forest]: P.forest[0],
  [NAMES.mtn]: P.mtn[0],
  [NAMES.hills]: P.hills[0],
};
// Which land cells a shore street's sea covers: organically curved past the map's edge on that side.
const SEA_SIDE = {
  w: (gx, gy, shift) => gx < shift,
  e: (gx, gy, shift) => gx >= W + shift,
  n: (gx, gy, shift) => gy < shift,
  s: (gx, gy, shift) => gy >= H + shift,
};
export function streetLandscape(seed, width = RING, look = plainLook(seed)) {
  const rock = look.rock; // the colour of mountain rock here
  const cells = [];
  for (let gy = -width; gy < H + width; gy++)
    for (let gx = -width; gx < W + width; gx++) {
      if (gx >= 0 && gx < W && gy >= 0 && gy < H) continue;
      const out = Math.max(-gx, gx - W + 1, -gy, gy - H + 1); // tiles from the map's edge, 1…width
      const v = noise(seed + ':land', gx, gy, 7) * 0.7 + noise(seed + ':land2', gx, gy, 3) * 0.3;
      const shoreShift =
        (noise(seed + ':shore0', gx, gy, 9) - 0.5) * 6 + (noise(seed + ':shore1', gx, gy, 4) - 0.5) * 3;
      const atSea = look.sea || (look.shore && SEA_SIDE[look.shore](gx, gy, shoreShift));
      if (atSea ? v < 0.78 : v < 0.32 && out < 8 && look.lakes) {
        cells.push({ gx, gy, h: 1, n: NAMES.water, c: look.water, rock }); // sea or a lake, a block below the ground
        continue;
      }
      if (atSea) {
        cells.push({ gx, gy, h: 2, n: NAMES.sand, c: look.sand, rock }); // a sandbar out at sea
        continue;
      }
      const h = 2 + Math.floor(v * v * (1 + out * 0.9));
      let n = look.ground;
      if (h >= 11) n = look.peak;
      else if (h >= 6) n = NAMES.mtn;
      const c = n === NAMES.mtn ? rock : n === look.peak ? look.peakColour : look.groundColour;
      cells.push({ gx, gy, h, n, c, rock });
    }
  return cells;
}

// Planet trees: about half the forest tiles grow one, its kind by latitude (pines near the poles, palms and jungle
// near the equator, oaks between).
export function planetPlants(g, seed) {
  const r = rng(hs(seed + ':planetplants'));
  const plants = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (g[y * W + x].n !== NAMES.forest || r() >= 0.55) continue;
      const lat = Math.abs(y + 0.5 - H / 2) / (H / 2);
      const kind =
        lat > 0.6 ? 'snowpine' : lat < 0.25 ? (r() < 0.5 ? 'palm' : 'jungle') : r() < 0.5 ? 'oak' : 'pine';
      plants.push({ x, y, kind });
    }
  return plants;
}

// Mountains far from the equator wear snow, and a few others too.
// How a planet mountain tile's peak is shaped above the usual six layers: `width(level)` is the share of the tile a
// layer covers (each tile narrows at its own uneven pace, never below PEAK_TIP), and `lean` [east, north] (-1…1)
// is the corner its summit drifts toward, so peaks stand off-centre and a range looks ragged, not like a row of
// stacks. Fixed per tile.
export const PEAK_TIP = 0.25;
export function peakShape(seed, x, y) {
  const r = rng(hs(`${seed}:peakShape${x},${y}`));
  const pace = 0.07 + r() * 0.07; // how much narrower each layer is
  const lean = [r() * 2 - 1, r() * 2 - 1];
  const jitter = Array.from({ length: PEAK_MAX }, () => (r() - 0.5) * 0.06);
  const width = (level) => Math.max(PEAK_TIP, Math.min(1, 1 - (level - PEAK_MIN + 1) * pace + jitter[level]));
  return { width, lean };
}

export const snowCap = (seed, x, y) =>
  Math.abs(y + 0.5 - H / 2) / (H / 2) > 0.35 || hs(seed + ':snow:' + x + ',' + y) % 3 === 0;

// Clouds drifting round a planet: how cloudy it is is fixed per planet (from clear to heavily clouded). Each cloud
// is a few puffs (cubes) at a longitude and latitude, offset across the surface by (a, b) cube widths.
export function planetClouds(seed) {
  const r = rng(hs(seed + ':clouds'));
  const count = Math.floor(r() * r() * 40) + 2; // most planets fairly clear, some heavily clouded
  return Array.from({ length: count }, () => {
    const puffs = 3 + Math.floor(r() * 6);
    return {
      lon: r() * 2 * Math.PI,
      lat: (r() - 0.5) * Math.PI * 0.8,
      puffs: Array.from({ length: puffs }, () => ({
        a: Math.floor(r() * 5) - 2,
        b: Math.floor(r() * 3) - 1,
      })),
    };
  });
}
