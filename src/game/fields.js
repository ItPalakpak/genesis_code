// Crop fields: rectangles of farmland on a civilized street's open park land outside the cities, each its own size
// (2×2 up to 10×14 tiles, most small) and crop, picked from what grows in the street's biome: wheat, corn, rice
// paddies, vegetable rows, pumpkins, vineyards, orchards, sunflowers, lavender, sugarcane. Field tiles stay park
// tiles for walking (`n` unchanged) with a crop, a row direction and a label ('wheat field'); no trees, bushes or
// park features grow on them. fieldBoxes() gives the 3D crop on one tile. Sky islands use the same crops.
import { W, NAMES, hs, rng, streetFrame, cityStreetAt, landName } from './world.js';
import { BARK } from './pixelPatterns.js';

const SOIL_BROWN = '#7a5a38';
export const CROPS = {
  wheat: { label: 'wheat field', ground: '#8a6a42' },
  corn: { label: 'corn field', ground: SOIL_BROWN },
  rice: { label: 'rice paddy', ground: '#4a6a5a' },
  vegetables: { label: 'vegetable field', ground: SOIL_BROWN },
  pumpkins: { label: 'pumpkin patch', ground: SOIL_BROWN },
  vineyard: { label: 'vineyard', ground: '#8a6a48' },
  orchard: { label: 'orchard', ground: '#5a8a3c' },
  sunflowers: { label: 'sunflower field', ground: SOIL_BROWN },
  lavender: { label: 'lavender field', ground: '#6a5a48' },
  sugarcane: { label: 'sugarcane field', ground: SOIL_BROWN },
};
// What each biome farms; frozen, burnt and poisoned land grows nothing.
export const CROPS_BY_BIOME = {
  temperate: ['wheat', 'corn', 'vegetables', 'pumpkins', 'orchard', 'sunflowers', 'lavender', 'vineyard'],
  tropical: ['rice', 'sugarcane', 'corn'],
  beach: ['rice', 'vegetables', 'sugarcane'],
  desert: ['vegetables', 'sunflowers'],
  alpine: ['wheat', 'vegetables', 'lavender'],
  crystal: ['lavender'],
};
export const FIELD_MAX = { w: 10, h: 14 };

// A field's size: 2 up to FIELD_MAX each way, small ones far more often than big ones.
export const fieldSize = (r) => ({
  w: 2 + Math.floor(r() * r() * (FIELD_MAX.w - 1)),
  h: 2 + Math.floor(r() * r() * (FIELD_MAX.h - 1)),
});

// Open park land nothing else has a claim on: no ramp over it, no label (interchange greens, verges, wild land).
const free = (cell) =>
  cell?.n === NAMES.grass &&
  !cell.label &&
  !cell.noPlant &&
  !cell.noTree &&
  !cell.noFeature &&
  !cell.crop &&
  !cell.park;

// The street map with up to five crop fields laid on its open park land. None at sea or in a city street.
export function addFields(g, seed, look) {
  const crops = CROPS_BY_BIOME[look.biome] ?? [];
  if (!crops.length || look.sea || look.oceanMode) return g;
  const frame = streetFrame(seed);
  if (cityStreetAt(frame.base, frame.gx0 + W / 2, frame.gy0 + g.length / W / 2)) return g;
  const r = rng(hs(landName(seed) + ':fields'));
  const rows = g.length / W;
  const want = Math.floor(r() * 6);
  const out = g.slice();
  let made = 0;
  for (let tries = 0; tries < 80 && made < want; tries++) {
    const { w, h } = fieldSize(r);
    const x0 = Math.floor(r() * (W - w + 1)),
      y0 = Math.floor(r() * (rows - h + 1));
    if (w > W || h > rows) continue;
    let ok = true;
    for (let y = y0; y < y0 + h && ok; y++) for (let x = x0; x < x0 + w && ok; x++) ok = free(out[y * W + x]);
    if (!ok) continue;
    const crop = crops[Math.floor(r() * crops.length)];
    const cropDir = r() < 0.5 ? 'x' : 'y';
    for (let y = y0; y < y0 + h; y++)
      for (let x = x0; x < x0 + w; x++) {
        const i = y * W + x;
        out[i] = { ...out[i], c: CROPS[crop].ground, label: CROPS[crop].label, crop, cropDir };
      }
    made++;
  }
  return out;
}

// The crop on one field tile as boxes { u, v, y, wu, wv, h, mat, c, shape }: (u, v) is the box's centre across the tile
// (0…1, u along the rows), y its bottom above the ground, wu × wv its footprint and h its height, all in tiles.
// `key` varies the plants from tile to tile; `water` colours a rice paddy; `shape` is what the smooth style draws inside
// the box (ui/three/smoothPark.js).
export function fieldBoxes(crop, key, water = '#3668a8') {
  const boxes = [];
  const roll = (salt) => (hs(key + salt) % 1000) / 1000;
  const put = (u, v, y, wu, wv, h, mat, c, shape) => boxes.push({ u, v, y, wu, wv, h, mat, c, shape });
  const grid = (rows, per, plant) => {
    for (let i = 0; i < rows; i++)
      for (let k = 0; k < per; k++) plant((k + 0.5) / per, (i + 0.5) / rows, roll(`:${i},${k}`));
  };
  if (crop === 'wheat')
    grid(3, 3, (u, v, n) =>
      put(u, v, 0, 0.3, 0.26, 0.26 + n * 0.08, 'plain', n < 0.5 ? '#d8b850' : '#e2c866', 'ears'),
    );
  else if (crop === 'corn')
    grid(2, 2, (u, v) => {
      put(u, v, 0, 0.12, 0.12, 0.7, 'plain', '#5a8a2e', 'stalk');
      put(u, v, 0.7, 0.16, 0.16, 0.08, 'plain', '#d8c050', 'tassel');
    });
  else if (crop === 'rice') {
    put(0.5, 0.5, 0, 0.94, 0.94, 0.04, NAMES.water, water, 'sheet');
    grid(3, 3, (u, v) => put(u, v, 0.04, 0.1, 0.1, 0.22, 'plain', '#7ab04a', 'blades'));
  } else if (crop === 'vegetables')
    grid(3, 3, (u, v, n) =>
      put(u, v, 0, 0.22, 0.22, 0.16, NAMES.forest, n < 0.3 ? '#8a4a8a' : '#6aa84a', 'cabbage'),
    );
  else if (crop === 'pumpkins')
    grid(2, 2, (u, v, n) => {
      put(u, v, 0, 0.32, 0.28, 0.07, NAMES.forest, '#4f8a34', 'leaves');
      if (n < 0.55) put(u, v, 0.02, 0.2, 0.2, 0.17, 'plain', '#e07a20', 'pumpkin');
    });
  else if (crop === 'vineyard')
    grid(2, 1, (u, v, n) => {
      put(0.5, v, 0.05, 0.94, 0.2, 0.45, NAMES.forest, '#4a7a2e', 'hedge');
      put(0.25 + n * 0.5, v, 0.15, 0.1, 0.26, 0.12, 'plain', '#5a2a6a', 'grapes');
    });
  else if (crop === 'orchard') {
    put(0.5, 0.5, 0, 0.12, 0.12, 0.4, BARK, '#6b4a2b', 'post');
    put(0.5, 0.5, 0.4, 0.6, 0.6, 0.42, NAMES.forest, '#3f8a3c', 'canopy');
    const fruit = roll(':fruit') < 0.5 ? '#d8382e' : '#f0a020';
    for (const [u, v] of [
      [0.22, 0.4],
      [0.7, 0.24],
      [0.6, 0.78],
    ])
      put(u, v, 0.55, 0.08, 0.08, 0.08, 'plain', fruit, 'fruit');
  } else if (crop === 'sunflowers')
    grid(2, 2, (u, v) => {
      put(u, v, 0, 0.06, 0.06, 0.6, 'plain', '#5a8a2e', 'stalk');
      put(u, v, 0.6, 0.24, 0.24, 0.06, 'plain', '#f4c430', 'petals');
      put(u, v, 0.66, 0.1, 0.1, 0.02, 'plain', '#5a3a1e', 'fruit');
    });
  else if (crop === 'lavender')
    grid(3, 3, (u, v) => put(u, v, 0, 0.24, 0.24, 0.2, NAMES.forest, '#9a6ad0', 'spikes'));
  else if (crop === 'sugarcane')
    grid(3, 3, (u, v) => {
      put(u, v, 0, 0.08, 0.08, 0.85, 'plain', '#8ab04a', 'post');
      put(u, v, 0.85, 0.22, 0.22, 0.05, NAMES.forest, '#6a9a3a', 'leaves');
    });
  return boxes;
}

// The crop on the field tile at (x, y) of street map g, as boxes { x, z, y, w, d, h, mat, c } measured from the tile's
// corner, with room to walk: a lane beside the rows of every tile, a path across them every few tiles, and none of it
// on the pavement of a road beside the field.
const LANE = 0.36;
const PATH_EVERY = 4;
export const PAVEMENT = 0.5; // of a tile beside a road
export function fieldTile(g, x, y, key, water) {
  const cell = g[y * W + x];
  const alongX = cell.cropDir === 'x';
  const road = (dx, dy) => {
    const [nx, ny] = [x + dx, y + dy];
    return nx >= 0 && ny >= 0 && nx < W && ny < g.length / W && g[ny * W + nx].n === NAMES.road;
  };
  const [before, after, left, right] = alongX
    ? [road(-1, 0), road(1, 0), road(0, -1), road(0, 1)]
    : [road(0, -1), road(0, 1), road(-1, 0), road(1, 0)];
  // the free share at each end of the rows (u) and on each side of them (v)
  const u0 = before ? PAVEMENT : (alongX ? x : y) % PATH_EVERY === 0 ? LANE : 0,
    u1 = after ? PAVEMENT : 0,
    v0 = left ? PAVEMENT : 0,
    v1 = right ? PAVEMENT : left ? 0 : LANE;
  const [long, wide] = [1 - u0 - u1, 1 - v0 - v1];
  if (long <= 0 || wide <= 0) return [];
  return fieldBoxes(cell.crop, key, water).map(({ u, v, wu, wv, ...b }) => {
    const [along, aside, length, width] = [u0 + u * long, v0 + v * wide, wu * long, wv * wide];
    return alongX
      ? { ...b, x: along, z: aside, w: length, d: width }
      : { ...b, x: aside, z: along, w: width, d: length };
  });
}
