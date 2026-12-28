// A planet's 2D map in the smooth style: the ground of its 3D globe (game/globeTerrain.js) laid out flat, lit from the
// north-west, with its trees, cities, bases and spaceports.
import { W, H, T, NAMES, hs, rng } from '../game/world.js';
import { globeTerrain, wander } from '../game/globeTerrain.js';
import { softBorders } from '../game/softBorders.js';
import { PLANET_TYPES, planetCities, planetType } from '../game/planetTypes.js';
import { civSites } from '../game/planetCiv.js';
import { planetPlants } from '../game/space.js';

const PER_TILE = 4; // spots a tile the ground is worked out at; between them it is blended
const ACROSS = W * PER_TILE + 1;
const DOWN = H * PER_TILE + 1;
const LAYERS = 5; // what is worked out at a spot: red, green, blue, light, shore
const [LIT, SHORE] = [3, 4];
const LIGHT = 0.045; // how much a slope brightens or darkens the ground…
const DARKEST = 0.7; // …and between what bounds
const BRIGHTEST = 1.2;
const COAST_STEP = 1.25; // tiles between the bends of the coast…
const COAST_BEND = 0.55; // …and how far it wanders, never over a tile's middle
// Out from the coast, by softBorders' lead (about a tile and a half from 0 to 1):
const SOFT = 0.05; // land turns to water: no jagged edge
const FOAM = 0.16; // the sea breaks
const DEEP = 0.85; // the shallows end
const SHALLOW = 0.4; // how much paler the shallows are
const WHITE = [255, 255, 255];
const LAVA_FOAM = [255, 210, 74];

const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const ease = (t) => t * t * (3 - 2 * t);
const rgbOf = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// Paints the planet at `seed` (its realm key) onto ctx, W × H tiles of T pixels. A generator: yields between rows.
export function* planetSteps(ctx, view, seed, civ) {
  const type = PLANET_TYPES[planetType(seed)];
  const cities = planetCities(view.g, seed, civ);
  const { bases, ports } = civSites(view.g, seed, civ, cities);
  const built = new Set([...cities, ...bases, ...ports].map((t) => t.y * W + t.x));

  const spots = blur(yield* groundSpots(view.g, seed, type, built));
  yield;
  const sea = seaColours(type);
  const image = ctx.createImageData(W * T, H * T);
  for (let py = 0; py < H * T; py++) {
    paintRow(image, py, spots, sea);
    if (py % 8 === 7) yield;
  }
  ctx.putImageData(image, 0, 0);
  yield;
  if (type.trees) drawTrees(ctx, view.g, seed, built, rgbOf(type.colours[NAMES.forest][0]));
  for (const at of cities) drawCity(ctx, at);
  for (const at of bases) drawDome(ctx, at, '#e8e4da');
  for (const at of ports) drawDome(ctx, at, '#9fc3d8');
}

// The ground at every spot, LAYERS numbers each. The shore is below 0 on land and above it at sea.
function* groundSpots(g, seed, type, built) {
  const { heightAt, painter } = globeTerrain(g, seed, built);
  const colourAt = painter(type.colours, rgbOf);
  const coast = softBorders(g.map((cell) => (cell.n === NAMES.ocean ? 0 : -1)));
  const [bendX, bendY] = [wander(seed + ':coastX', COAST_STEP), wander(seed + ':coastY', COAST_STEP)];
  yield;
  const spots = new Float32Array(ACROSS * DOWN * LAYERS);
  const near = 1 / PER_TILE;
  for (let j = 0; j < DOWN; j++) {
    for (let i = 0; i < ACROSS; i++) {
      const [x, y] = [i * near - 0.5, j * near - 0.5];
      const h = heightAt(x, y);
      const slope = heightAt(x + near, y) + heightAt(x, Math.min(H - 0.5, y + near)) - 2 * h;
      const bend = COAST_BEND * (1 - (Math.cos(Math.PI * x) * Math.cos(Math.PI * y)) ** 2); // none at a tile's middle
      const { owner, lead } = coast(x + bendX(x, y) * bend, y + bendY(x, y) * bend);
      const k = (j * ACROSS + i) * LAYERS;
      spots.set(colourAt(x, y, h), k);
      spots[k + LIT] = clamp(1 + slope * PER_TILE * LIGHT, DARKEST, BRIGHTEST);
      spots[k + SHORE] = owner < 0 ? -lead : lead;
    }
    yield;
  }
  return spots;
}

// Every spot mixed with those round it, or the squares between them show. The shore is left as it is: small lakes stay.
function blur(spots) {
  const out = spots.slice();
  for (let j = 1; j < DOWN - 1; j++)
    for (let i = 1; i < ACROSS - 1; i++) {
      const k = (j * ACROSS + i) * LAYERS;
      for (let q = k; q <= k + LIT; q++) {
        const [up, down] = [q - ACROSS * LAYERS, q + ACROSS * LAYERS];
        const corners = spots[up - LAYERS] + spots[up + LAYERS] + spots[down - LAYERS] + spots[down + LAYERS];
        const sides = spots[up] + spots[down] + spots[q - LAYERS] + spots[q + LAYERS];
        out[q] = (corners + 2 * sides + 4 * spots[q]) / 16;
      }
    }
  return out;
}

function seaColours(type) {
  const deep = rgbOf(type.colours[NAMES.ocean][0]);
  return { deep, shallow: mix(deep, WHITE, SHALLOW), foam: type.liquid === 'lava' ? LAVA_FOAM : WHITE };
}

// One row of pixels. Plain sums, no arrays per pixel: there are 266,000 of them.
const here = new Float64Array(LAYERS);
function paintRow(image, py, spots, { deep, shallow, foam }) {
  const step = PER_TILE / T;
  const v = (py + 0.5) * step;
  const j = Math.floor(v);
  const fy = v - j;
  for (let px = 0; px < W * T; px++) {
    const u = (px + 0.5) * step;
    const i = Math.floor(u);
    const fx = u - i;
    const a = (j * ACROSS + i) * LAYERS;
    const c = a + ACROSS * LAYERS;
    for (let q = 0; q < LAYERS; q++) {
      const top = spots[a + q] * (1 - fx) + spots[a + LAYERS + q] * fx;
      const bottom = spots[c + q] * (1 - fx) + spots[c + LAYERS + q] * fx;
      here[q] = top * (1 - fy) + bottom * fy;
    }
    const out = here[SHORE];
    const wet = ease(clamp(out / SOFT / 2 + 0.5, 0, 1));
    const breaks = 1 - ease(clamp(out / FOAM - 0.5, 0, 1));
    const depth = ease(clamp((out - FOAM) / (DEEP - FOAM), 0, 1));
    const at = (py * W * T + px) * 4;
    for (let q = 0; q < 3; q++) {
      const land = here[q] * here[LIT];
      const water = shallow[q] + (deep[q] - shallow[q]) * depth;
      image.data[at + q] = land + (water + (foam[q] - water) * breaks - land) * wet;
    }
    image.data[at + 3] = 255;
  }
}

const middleOf = ({ x, y }) => [(x + 0.5) * T, (y + 0.5) * T];
const css = (rgb) => `rgb(${rgb.map(Math.round).join(' ')})`;
const SHADOW = 'rgb(20 20 30 / 0.3)';

function dot(ctx, x, y, r, colour) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fill();
}

// Each of the globe's trees as a small wood, in the planet's own forest colour.
const CROWNS = [
  [-3.5, 1.5, 3.2],
  [3.2, 2.2, 3],
  [0.2, -2.4, 3.6],
];
function drawTrees(ctx, g, seed, built, forest) {
  const [dark, light] = [css(mix(forest, [0, 0, 0], 0.35)), css(mix(forest, WHITE, 0.14))];
  for (const plant of planetPlants(g, seed)) {
    if (built.has(plant.y * W + plant.x)) continue;
    const r = rng(hs(`${seed}:mapwood:${plant.x},${plant.y}`)); // off the middle, or they stand in rows
    const [x, y] = middleOf(plant).map((v) => v + (r() - 0.5) * 9);
    for (const [dx, dy, r] of CROWNS) dot(ctx, x + dx + 0.8, y + dy + 1, r, dark);
    for (const [dx, dy, r] of CROWNS) dot(ctx, x + dx - 0.3, y + dy - 0.4, r * 0.72, light);
  }
}

const BLOCKS = [
  [-6, -6, 5, 5, '#c9c2b6'],
  [1, -6.5, 5.5, 4, '#a9b9c8'],
  [-6.5, 1, 4, 5.5, '#b08a78'],
  [-0.5, 0, 6.5, 6, '#dcd6ca'],
];
function drawCity(ctx, at) {
  const [x, y] = middleOf(at);
  for (const [dx, dy, w, h, colour] of BLOCKS)
    for (const [off, fill] of [[1.2, SHADOW], [0, colour]]) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(x + dx + off, y + dy + off, w, h, 1.2);
      ctx.fill();
    } // prettier-ignore
}

function drawDome(ctx, at, colour) {
  const [x, y] = middleOf(at);
  dot(ctx, x + 1.2, y + 1.4, 5, SHADOW);
  dot(ctx, x, y, 5, '#5a6470');
  dot(ctx, x, y, 3.8, colour);
  dot(ctx, x - 1.2, y - 1.3, 1.2, '#ffffff');
}
