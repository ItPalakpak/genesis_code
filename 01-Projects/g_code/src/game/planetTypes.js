// Planet types: each planet's atmosphere decides its colours. A type recolours the planet's tiles (2D and 3D agree,
// like the street park tint), sets the air glow, cloud colour and the sky its streets see, and can give a tile a
// name that fits (a volcanic world's ocean is a lava sea). Picked from the planet's realm key, so nothing is saved.
import { hs, NAMES, P, W, H, planetCityClusters } from './world.js';

const tiles = (ocean, sand, forest, hills, mtn, ice) => ({
  [NAMES.ocean]: ocean,
  [NAMES.sand]: sand,
  [NAMES.forest]: forest,
  [NAMES.hills]: hills,
  [NAMES.mtn]: mtn,
  [NAMES.ice]: ice,
});

// `weight`: earthlike planets are the most common. `labels`: shown in the hint instead of the tile kind.
// `trees`: whether forests grow block trees in 3D; `treeKinds` replaces the usual by-latitude mix.
// `flood`: an ocean world drowns its lowlands. `liquid`: what fills its seas and canals, when not water (liquidOf).
export const PLANET_TYPES = {
  earthlike: {
    weight: 3,
    air: '#7ab8ff',
    clouds: ['#ffffff', 0.88],
    sky: '#9fc6e8',
    trees: true,
    colours: tiles(P.ocean, P.sand, P.forest, P.hills, P.mtn, P.ice),
    labels: {},
  },
  desert: {
    weight: 1,
    air: '#f0a050',
    clouds: ['#f3d9b0', 0.6],
    sky: '#f0c48a',
    trees: true,
    treeKinds: ['cactus', 'cactus', 'palm'],
    colours: tiles(
      ['#2f7f8f', '#358a96'],
      ['#e3b366'],
      ['#b88a4a', '#a87c40'],
      ['#c27a43', '#b56e3b'],
      ['#8a5a3c', '#9a6a4a'],
      ['#f0dcc0', '#e8d0b0'],
    ),
    labels: { [NAMES.ocean]: 'oasis', [NAMES.forest]: 'scrubland', [NAMES.ice]: 'salt flats' },
  },
  ice: {
    weight: 1,
    liquid: 'ice',
    air: '#bfefff',
    clouds: ['#ffffff', 0.95],
    sky: '#d6eaf2',
    trees: true,
    treeKinds: ['snowpine'],
    colours: tiles(
      ['#5a8fb0', '#6a9cba'],
      ['#cfe0e8'],
      ['#3e6a64', '#46756e'],
      ['#b9cfd9', '#c5d8e0'],
      ['#8fa3b3', '#a1b4c2'],
      P.ice,
    ),
    labels: { [NAMES.ocean]: 'frozen sea', [NAMES.sand]: 'snowy shore' },
  },
  jungle: {
    weight: 1,
    air: '#7affd0',
    clouds: ['#e8fff4', 0.9],
    sky: '#9fe0c8',
    trees: true,
    treeKinds: ['jungle', 'palm'],
    colours: tiles(
      ['#1f6f6a', '#26796f'],
      ['#c9b26a'],
      ['#1f7a2e', '#24873a'],
      ['#3f8a3a', '#4a9644'],
      ['#5f6f55', '#6f7f63'],
      ['#d8eadc', '#cfe2d3'],
    ),
    labels: { [NAMES.forest]: 'jungle' },
  },
  volcanic: {
    weight: 1,
    liquid: 'lava',
    air: '#ff6040',
    clouds: ['#5a5050', 0.8],
    sky: '#7a3a2e',
    trees: false,
    colours: tiles(
      ['#e2531f', '#f06a28'],
      ['#3a3330'],
      ['#4a3a30', '#54423a'],
      ['#5a3a2e', '#66423a'],
      ['#2e2a2a', '#3a3434'],
      ['#7a6a66', '#857470'],
    ),
    labels: {
      [NAMES.ocean]: 'lava sea',
      [NAMES.sand]: 'ash shore',
      [NAMES.forest]: 'charred woods',
      [NAMES.ice]: 'ash fields',
    },
  },
  toxic: {
    weight: 1,
    liquid: 'acid',
    air: '#c8ff40',
    clouds: ['#d8e070', 0.75],
    sky: '#b8c860',
    trees: true,
    colours: tiles(
      ['#8fbf2f', '#9ccc36'],
      ['#b0a050'],
      ['#7a3f8a', '#874a96'],
      ['#8a7a3a', '#968640'],
      ['#5a4a6a', '#665676'],
      ['#d8e6a0', '#cfdc96'],
    ),
    labels: { [NAMES.ocean]: 'acid sea', [NAMES.forest]: 'fungal woods' },
  },
  ocean: {
    weight: 1,
    air: '#4080ff',
    clouds: ['#ffffff', 0.9],
    sky: '#6fa8e8',
    trees: true,
    flood: true,
    colours: tiles(
      ['#173f80', '#1c4a8f'],
      ['#e6d08a'],
      ['#2d7a44', '#35864c'],
      ['#6f9a4a', '#7aa652'],
      ['#7d8d95', '#909ea6'],
      P.ice,
    ),
    labels: { [NAMES.ocean]: 'deep ocean' },
  },
  crystal: {
    weight: 1,
    air: '#c080ff',
    clouds: ['#f0d8ff', 0.8],
    sky: '#c8a8f0',
    trees: true,
    treeKinds: ['cherry'],
    colours: tiles(
      ['#3a2a6a', '#46337a'],
      ['#e0b0d8'],
      ['#3fb8a8', '#48c4b4'],
      ['#b070d0', '#bc7ed9'],
      ['#d0a0ff', '#dcb4ff'],
      ['#f0e0ff', '#e8d4ff'],
    ),
    labels: { [NAMES.ocean]: 'starlit sea', [NAMES.forest]: 'crystal groves', [NAMES.mtn]: 'crystal spires' },
  },
};
export const PLANET_TYPE_NAMES = Object.keys(PLANET_TYPES);
const BAG = PLANET_TYPE_NAMES.flatMap((name) => Array(PLANET_TYPES[name].weight).fill(name));

export const planetType = (key) => BAG[hs(key + ':atmosphere') % BAG.length];

// An ocean world keeps its mountains and hills as islands; coasts and forests go under the sea.
const FLOODED = { [NAMES.sand]: NAMES.ocean, [NAMES.forest]: NAMES.ocean, [NAMES.hills]: NAMES.sand };
const KIND_OF_NAME = Object.fromEntries(Object.entries(NAMES).map(([k, n]) => [n, k]));

// A planet map recoloured for its type. Tiles of other kinds (player-added realms, erased) are left alone.
export function tintPlanet(g, typeName) {
  const type = PLANET_TYPES[typeName];
  return g.map((cell) => {
    const n = type.flood && FLOODED[cell.n] ? FLOODED[cell.n] : cell.n;
    const palette = type.colours[n];
    if (!palette) return cell;
    const original = P[KIND_OF_NAME[cell.n]];
    const c = palette[Math.max(0, original.indexOf(cell.c)) % palette.length];
    const label = type.labels[n];
    const out = label ? { ...cell, n, c, label } : { ...cell, n, c };
    if (type.liquid && n === NAMES.ocean) out.liquid = type.liquid;
    return out;
  });
}

// Planet sizes and city areas live in world.js (the road layout needs the cities); re-exported here.
export { PLANET_SIZES, planetSize, planetCityClusters } from './world.js';

// Tiles covered by cities: a seed tile on dry, flat-enough land, spreading to some neighbours. Each tile appears once.
export function planetCities(g, key, civ = 1) {
  const clusters = planetCityClusters(g, key, civ);
  const taken = new Set(clusters.flatMap((c) => c.tiles.map((t) => t.y * W + t.x)));
  return [...taken].sort((a, b) => a - b).map((i) => ({ x: i % W, y: Math.floor(i / W) }));
}

// Ocean modes for water tiles: 'open' (clean open ocean), 'abyss' (deep ocean abyss, unclickable),
// 'floating' (cities on top of floating landmasses connected via bridges), or 'underwater' (subaquatic cities).
export function oceanTileMode(planetG, px, py, key, civ = 1) {
  if (!planetG || py < 0 || py >= H || px < 0 || px >= W) return 'land';
  if (planetG[py * W + px].n !== NAMES.ocean) return 'land';

  let oceanNeighbours = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const ny = py + dy;
      if (ny < 0 || ny >= H) continue;
      const nx = (((px + dx) % W) + W) % W;
      if (planetG[ny * W + nx].n === NAMES.ocean) oceanNeighbours++;
    }
  }
  const isDeep = oceanNeighbours >= 6;

  if (civ === null || civ === 0) {
    if (isDeep && hs(`${key}:abyss:${px},${py}`) % 3 === 0) return 'abyss';
    return 'open';
  }

  const hab = hs(`${key}:oceanHab:${px},${py}`) % 8;
  if (isDeep) {
    if (hab === 0) {
      if (civ >= 2 && hs(`${key}:subsea:${px},${py}`) % 2 === 0) return 'underwater';
      return 'floating';
    }
    if (hab === 1) return 'abyss';
    return 'open';
  }
  if (hab === 0) return 'floating';
  return 'open';
}
