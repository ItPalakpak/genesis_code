// The land round a street out to the horizon, with its planet's mountains as real 3D terrain: a polar grid centred
// on the street, finest near it and coarser outward, out past where the haze turns everything to sky. Heights come
// from where the planet's mountain tiles really are (blended between tile centres, so neighbouring tiles join into
// ranges; each rises from its border with level land), shaped by ridged noise in planet-wide coordinates (crests, saddles, summits; the
// same land seen from any street). The same height lifts the streets on mountain and hill tiles (groundLift,
// streetLift): under the drawn streets the terrain runs just below their terraced ground, out of sight, and past them
// it is the ground, so the mountains and the streets on their slopes are one landscape. Colours from the street's look and the
// planet tile under each point: sea, beach, fields and woods on the flats; forest up the slopes, bare rock above a
// ragged tree line and on steep faces, snow over a ragged snow line (none in deserts; volcanic worlds bare rock).
// The 3D view lights it (sun and shadow sides) and fogs it with the street's long haze. No DOM; nothing is saved.
import {
  W,
  H,
  NAMES,
  noise,
  hs,
  streetFrame,
  plainBase,
  cellRow,
  topRow,
  isWindow,
  LAND_ROWS,
} from './world.js';
import { withPeaks, PEAK_MIN, PEAK_MAX } from './space.js';
import { getPlanetSea } from './coastalLine.js';
import { OUTER_HALF } from './viewRange.js';

export const HORIZON_REACH = 12; // cells of land out each way counted as "round the street" (nearbyMountains)
export const TERRAIN = { inner: 90, outer: 1600, rings: 96, segments: 320 }; // tiles from the street's middle
export const MOUNTAIN_HEIGHT = 160; // blocks: the tallest summits could reach (480 m)
export const LAND_Y = 1.9; // flat land just under the far land's tops (GROUND = 2)…
export const SEA_Y = 0.9; // …sea just under its water (1)…
export const UNDER = -1.5; // …and under the drawn streets this far below the lift (below canals, and below terraces)
const SHARP = 1.6; // above 1 lifts the summits clear of the saddles
const TREE_LINE = 40; // blocks: forest gives way to rock… (at mid latitudes)
const SNOW_LINE = 62; // …and rock to snow…
export const TREES_BELOW = SNOW_LINE - TREE_LINE;
export const ICE_ABOVE = 26; // blocks over the snow line: an ice cap, on steep faces too
export const ICE = '#d6e6f2'; // glacier ice, a little bluer than snow
const LAVA = '#d8521e';
const RAGGED = 9; // …each line wandering this much up and down
const STEEP = 1.1; // rise per tile above which a face is bare rock (and too steep for snow)

const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const rgb = (c) => [16, 8, 0].map((s) => (parseInt(c.slice(1), 16) >> s) & 255);
// Colour c faded a share t of the way to colour to.
export function fade(c, to, t) {
  const a = rgb(c),
    b = rgb(to);
  return hex(a.reduce((n, v, k) => (n << 8) | Math.round(v + (b[k] - v) * t), 0));
}
const smooth = (t) => t * t * (3 - 2 * t);

// How near a pole planet-wide tile row gy lies, 0 (the equator) … 1 (a pole).
export function coldAt(base, gy) {
  const rows = isWindow(base) ? LAND_ROWS : H;
  return Math.min(1, Math.abs((2 * gy) / H / rows - 1));
}
// The snow line at that latitude, in blocks: higher than SNOW_LINE in the tropics, far lower by the poles.
export const snowLine = (cold) => SNOW_LINE + 16 - 52 * cold ** 1.4;

// A planet's map with mountain heights and its mountain field, kept per planet.
const lands = new Map();
function landOf(base, wrap) {
  if (!lands.has(base)) {
    const g = withPeaks(getPlanetSea(base, wrap).planetG, base);
    const wide = isWindow(base);
    const deep = deepField(g, topRow(base), wide);
    const field = mountainField(g, topRow(base));
    const land = { g, wide, deep, volcanoes: [], ...field, inside: wavyFoot(base, field.inside, wide, wrap) };
    lands.set(base, land);
    land.volcanoes = volcanoesOf(base, deep, wide, wrap); // they look at the land round them, without volcanoes
    if (lands.size > 120) lands.delete(lands.keys().next().value);
  }
  return lands.get(base);
}

// A mountain's foot wanders in and out like a real one's, not along the planet tiles' straight edges: `inside` (how far
// in from level land a point lies) less a slow noise of up to FOOT_WANDER tiles, so the level foot road round it and
// the land where it starts to rise curve with it. Only inward: the land past a mountain tile stays level.
const FOOT_WANDER = { wide: 10, small: 4 }; // tiles
const FOOT_SCALE = { wide: 100, small: 40 }; // tiles: the length of its bends (each divides the planet's width)
function wavyFoot(base, inside, wide, wrap) {
  const plain = plainBase(base);
  const [most, scale] = wide ? [FOOT_WANDER.wide, FOOT_SCALE.wide] : [FOOT_WANDER.small, FOOT_SCALE.small];
  return (gx, gy) => {
    const d = inside(gx, gy);
    if (d < 0 || d === Infinity) return d;
    const v = d - most * slow(plain, ':foot', gx, gy, scale, wrap);
    return v < 0 ? -1 : v;
  };
}

// The planet round the street at `seed`, with mountain heights, or null when the street has no planet round it.
function planetOf(seed) {
  const frame = streetFrame(seed);
  if (!frame.wrap) return null;
  const { g, field } = landOf(frame.base, frame.wrap);
  return { g, field, frame, px: Math.floor(frame.gx0 / W), py: cellRow(frame.base, frame.gy0) };
}

// How far in from its foot planet-wide street tile (gx, gy) lies on a mountain, in tiles (its middle); -1 off them.
export const insideMountain = (base, gx, gy, wrap = W * W) => landOf(base, wrap).inside(gx + 0.5, gy + 0.5);
// The planet's map, with mountain heights.
// How far planet-wide street tile (gx, gy) lies in from the nearest level land, in tiles (0 off the mountains).
export const deepAt = (base, gx, gy, wrap = W * W) => landOf(base, wrap).deep(gx, gy);
export const volcanoesNear = (base, wrap = W * W) => landOf(base, wrap).volcanoes;
export const planetGround = (base, wrap = W * W) => landOf(base, wrap).g;

// How high the ground stands (blocks above the flat land) at planet-wide street tile (gx, gy) on planet `base`:
// 0 off mountain and hill tiles, up to MOUNTAIN_HEIGHT on the tallest summits. The same from every street.
export const groundLift = (base, gx, gy, wrap = W * W) => shapeAt(base, gx, gy, wrap).h;

// What the land is like at planet-wide street tile (gx, gy): { h, form, crater, plateau } with `h` as groundLift,
// `form` the landform with the most say there ('alpine', 'hills', 'plateau', 'volcano' or null off the mountains),
// `crater` 0…1 how far into a volcano's crater it lies and `plateau` 0…1 how much of it is a plateau's level top.
//
// Real mountains, by rules with some chance in them. The planet's mountain tiles say where the high land is; how
// far a point lies in from the nearest level land (`deep`) says how high it may stand, so slopes are as gentle as
// the range is wide, never the cliffs a narrow noise gave. Each stretch of the range is one of four landforms, by a
// slow planet-wide noise, blended where they meet:
// - alpine: foothills, then the range rises to rounded summits and saddles (soft-crested ridges, no spikes);
// - hills: low rolling ground, gentle enough for a road straight up;
// - plateau: steep escarpments up to a level top, in steps of 10 blocks where two plateaus meet (mesas);
// - a volcano now and then where the range is widest: a lone cone, steepest near the top, with a crater.
const SOFT = 0.14; // how round the crest of a ridge is (0: a knife edge)
const RELIEF_FLOOR = 0.3; // the share of the range's height its lowest saddles keep
const HILL_HEIGHT = 44; // blocks: the tallest hills
const PLATEAU_LOW = 30; // blocks: the lowest plateau top…
const PLATEAU_STEPS = 4; // …and how many 10-block steps higher they go
const PLATEAU_STEP = 10;
const VOLCANO_SHARE = 0.5; // of the widest points of the ranges, how many are volcanoes
const FORMS = ['alpine', 'hills', 'plateau'];
// landform weights from the slow noise k: alpine below 0.46, hills to 0.56, plateau above (each about a third)
const CUTS = [0.46, 0.56];
const BLEND = 0.03;
const clamp01 = (t) => Math.min(1, Math.max(0, t));
const formWeights = (k) => {
  const a = clamp01((CUTS[0] + BLEND - k) / (2 * BLEND)),
    p = clamp01((k - CUTS[1] + BLEND) / (2 * BLEND));
  return [smooth(a), 1 - smooth(a) - smooth(p), smooth(p)];
};
// sizes on the wide land of a street window (tiles); a small planet's ranges are a quarter as wide
const SIZES = {
  wide: {
    rise: 170,
    hills: 140,
    cliff: 44,
    form: 800,
    level: 400,
    ridge: [320, 160, 80, 40],
    roll: [320, 160],
  },
  small: { rise: 44, hills: 30, cliff: 20, form: 200, level: 100, ridge: [80, 40, 20, 10], roll: [80, 40] },
};

const shapes = new Map(); // the last few points asked for: the same tile is asked again and again
export function shapeAt(base, gx, gy, wrap = W * W) {
  const key = base + '|' + gx + ',' + gy;
  const known = shapes.get(key);
  if (known) return known;
  const out = shapeOf(base, gx, gy, wrap);
  if (shapes.size > 20000) shapes.clear();
  shapes.set(key, out);
  return out;
}
const FLAT = { h: 0, form: null, crater: 0, plateau: 0 };

// Slow noise (a landform, a plateau's level), read between its values on a planet-wide grid a sixteenth of its scale
// apart, worked out once: far quicker than the noise itself, and the same from every window.
const slowGrids = new Map();
function slow(plain, name, gx, gy, scale, wrap) {
  const step = scale / 16,
    across = Math.round(wrap / step);
  const id = plain + name + scale;
  let grid = slowGrids.get(id);
  if (!grid) {
    slowGrids.set(id, (grid = new Map()));
    if (slowGrids.size > 64) slowGrids.delete(slowGrids.keys().next().value);
  }
  const at = (p, q) => {
    const i = ((p % across) + across) % across,
      k = q * 1e5 + i;
    let v = grid.get(k);
    if (v === undefined) grid.set(k, (v = noise(plain + name, i * step, q * step, scale, wrap)));
    return v;
  };
  const u = gx / step,
    v = gy / step,
    i = Math.floor(u),
    j = Math.floor(v),
    a = u - i,
    b = v - j;
  return (
    (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
  );
}
function shapeOf(base, gx, gy, wrap) {
  const land = landOf(base, wrap);
  const edge = land.inside(gx, gy) - FOOT;
  if (edge <= 0) return FLAT;
  // 0 at the foot road, rising to 1 over EDGE tiles in from it, so slopes never spill onto the level land
  const ramp = smooth(Math.min(1, edge / EDGE));
  const m = land.blendAt(gx, gy);
  const size = land.wide ? SIZES.wide : SIZES.small;
  const plain = plainBase(base);
  const reach = Math.max(0, land.deep(gx, gy) - FOOT); // tiles in from the foot road
  const room = Math.max(4, land.deep.room(gx, gy) - FOOT); // …and at the range's deepest round here
  const span = (way) => Math.min(way, room); // a narrow range rises over its own width…
  const stand = (way) => Math.sqrt(Math.min(1, room / way)); // …and stands lower
  const weights = formWeights(slow(plain, ':form', gx, gy, size.form, wrap));
  // a plateau needs room for its escarpments and a top: where the range is narrower it rises as a ridge instead
  const roomy = smooth(clamp01((room - 0.6 * size.cliff) / (0.6 * size.cliff)));
  weights[0] += weights[2] * (1 - roomy);
  weights[2] *= roomy;
  let h = 0,
    plateau = 0;
  if (weights[0] > 0) {
    const crest = softRidges(plain, gx, gy, wrap, size.ridge) ** SHARP;
    // some ranges rise steeply out of their valleys (fault blocks), others spread wide
    const steep = 0.45 + 1.1 * slow(plain, ':steep', gx, gy, size.form, wrap);
    const way = size.rise * steep;
    const rise = smooth(Math.min(1, reach / span(way)));
    h +=
      weights[0] *
      MOUNTAIN_HEIGHT *
      m ** 1.2 *
      stand(way) *
      rise *
      (RELIEF_FLOOR + (1 - RELIEF_FLOOR) * crest);
  }
  if (weights[1] > 0) {
    let roll = 0;
    for (const scale of size.roll)
      roll += slow(plain, ':roll' + scale, gx, gy, scale, wrap) / size.roll.length;
    const rise = smooth(Math.min(1, reach / span(size.hills)));
    h += weights[1] * HILL_HEIGHT * m * stand(size.hills) * rise * (0.35 + 0.65 * smooth(roll));
  }
  if (weights[2] > 0) {
    // the top's level: whole steps, with a short steep rise from one to the next (a mesa's terraces)
    const q = slow(plain, ':level', gx, gy, size.level, wrap) * (PLATEAU_STEPS + 1);
    const step = Math.min(PLATEAU_STEPS, Math.floor(q));
    const up = step < PLATEAU_STEPS ? smooth(clamp01((q - step - 0.88) / 0.12)) : 0;
    const top = PLATEAU_LOW + PLATEAU_STEP * (step + up);
    const rise = smooth(Math.min(1, reach / span(size.cliff)));
    h += weights[2] * top * rise;
    plateau = weights[2] * (rise >= 1 && up === 0 ? 1 : 0);
  }
  let crater = 0,
    form = FORMS[weights.indexOf(Math.max(...weights))];
  for (const v of land.volcanoes) {
    const dx = Math.abs(gx - v.gx),
      r = Math.hypot(Math.min(dx, wrap - dx), gy - v.gy);
    if (r >= v.r) continue;
    const x = r / v.r;
    const rim = v.h * (1 - v.crater) ** 1.7;
    const cone = x < v.crater ? rim - v.h * 0.12 * (1 - (x / v.crater) ** 2) : v.h * (1 - x) ** 1.7;
    const say = smooth(clamp01((1 - x) / 0.35)); // the cone's foot fades into the land round it
    h = h * (1 - say) + cone * say;
    plateau *= 1 - say;
    if (say > 0.5) form = 'volcano';
    if (x < v.crater) crater = Math.max(crater, 1 - x / v.crater);
  }
  return { h: Math.min(MOUNTAIN_HEIGHT, h * ramp), form, crater, plateau };
}

// Each sample's greatest value within `r` samples along one axis (x wraps round the globe), as a new array.
function maxFilter(d, nx, ny, r, alongX) {
  const out = new Float32Array(d.length);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      let most = 0;
      for (let k = -r; k <= r; k++) {
        const v = alongX
          ? d[j * nx + ((i + k + nx) % nx)]
          : j + k < 0 || j + k >= ny
            ? 0
            : d[(j + k) * nx + i];
        if (v > most) most = v;
      }
      out[j * nx + i] = most;
    }
  return out;
}

// How far each point of the planet's mountains lies in from the nearest level land, in tiles: worked out on a grid
// of samples (two chamfer passes each way, round the globe east-west) and read between them. 0 off the mountains.
function deepField(g, top, wide) {
  const rows = g.length / W;
  const sx = wide ? 8 : 4,
    sy = wide ? H / 4 : H / 8;
  const nx = (W * W) / sx,
    ny = Math.round((rows * H) / sy);
  const d = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    const row = Math.floor(((j + 0.5) * sy) / H);
    for (let i = 0; i < nx; i++)
      d[j * nx + i] = rises(g[row * W + Math.floor(((i + 0.5) * sx) / W)]) ? 1e5 : 0;
  }
  const diag = Math.hypot(sx, sy);
  const at = (i, j) => d[j * nx + ((i + nx) % nx)];
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        if (!d[k]) continue;
        let v = Math.min(d[k], at(i - 1, j) + sx);
        if (j > 0) v = Math.min(v, at(i, j - 1) + sy, at(i - 1, j - 1) + diag, at(i + 1, j - 1) + diag);
        else v = Math.min(v, sy); // past the map's first row: level land, as mountainField sees it
        d[k] = v;
      }
    for (let j = ny - 1; j >= 0; j--)
      for (let i = nx - 1; i >= 0; i--) {
        const k = j * nx + i;
        if (!d[k]) continue;
        let v = Math.min(d[k], at(i + 1, j) + sx);
        if (j < ny - 1) v = Math.min(v, at(i, j + 1) + sy, at(i + 1, j + 1) + diag, at(i - 1, j + 1) + diag);
        else v = Math.min(v, sy);
        d[k] = v;
      }
  }
  const half = (sx + sy) / 4; // a sample next to level land lies half a step in from its edge
  // how deep the range is round each sample at its widest within `spread` tiles: a narrow range or a lone mountain
  // rises over a shorter way, and less high, than a wide one
  const spread = wide ? 200 : 50;
  const room = maxFilter(
    maxFilter(d, nx, ny, Math.round(spread / sx), true),
    nx,
    ny,
    Math.round(spread / sy),
    false,
  );
  const read = (gx, gy, field = d) => {
    const u = (((gx % (W * W)) + W * W) % (W * W)) / sx - 0.5,
      v = Math.min(ny - 1, Math.max(0, (gy - top * H) / sy - 0.5));
    const i = Math.floor(u),
      j = Math.min(ny - 2, Math.floor(v)),
      a = u - i,
      b = v - j;
    const f = (p, q) => field[q * nx + ((p + nx) % nx)];
    const value =
      f(i, j) * (1 - a) * (1 - b) +
      f(i + 1, j) * a * (1 - b) +
      f(i, j + 1) * (1 - a) * b +
      f(i + 1, j + 1) * a * b;
    return Math.max(0, value - half);
  };
  read.room = (gx, gy) => read(gx, gy, room);
  read.samples = { d, nx, ny, sx, sy, top };
  return read;
}

// The volcanoes of a planet: { gx, gy, r, h, crater } (tiles, blocks; crater as a share of r). Candidates lie on a
// planet-wide jittered lattice, so every window agrees; one becomes a volcano by chance where the range is wide
// enough round it for a whole cone, as tall as its width lets it stand.
function volcanoesOf(base, deep, wide, wrap) {
  const out = [];
  const plain = plainBase(base);
  const gap = wide ? 400 : 160, // divides the planet's width, so the lattice goes round the globe
    least = wide ? 50 : 20,
    most = wide ? 420 : 100;
  const { ny, sy, top } = deep.samples;
  for (let cy = Math.floor((top * H) / gap); cy * gap < top * H + ny * sy; cy++)
    for (let cx = 0; cx < wrap / gap; cx++) {
      const id = plain + ':volcano' + cx + ',' + cy;
      if ((hs(id) % 1000) / 1000 >= VOLCANO_SHARE) continue;
      const gx = cx * gap + (hs(id + 'x') % gap),
        gy = cy * gap + (hs(id + 'y') % gap);
      if (gy < top * H || gy >= top * H + ny * sy) continue;
      const room = deep(gx, gy);
      if (room < least) continue;
      const r = Math.min(most, 8 * Math.floor((room * 0.9) / 8)); // in steps, so windows that see a little more agree
      // a volcano stands well above the land round it, or there is none: a cone in a hollow is no volcano
      let round = 0;
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        round = Math.max(
          round,
          shapeOf(base, gx + Math.cos(a) * r * 0.75, gy + Math.sin(a) * r * 0.75, wrap).h,
        );
      }
      const want = Math.max(MOUNTAIN_HEIGHT * (0.3 + (hs(id + 'h') % 40) / 100), round * 1.15 + 8);
      const h = 4 * Math.ceil(want / 4);
      if (h > Math.min(MOUNTAIN_HEIGHT, r)) continue; // too steep a cone for its room
      out.push({ gx, gy, r, h, crater: 0.08 });
    }
  return out;
}

// The horizon terrain's height at (x, z) blocks from the street's middle (the flat land plus groundLift), so sky
// islands can keep clear of the mountains. Null when the street has no planet round it.
export function terrainHeightAt(seed) {
  const planet = planetOf(seed);
  if (!planet) return null;
  const { frame } = planet;
  const cx = frame.gx0 + W / 2,
    cy = frame.gy0 + H / 2;
  return (x, z) => LAND_Y + groundLift(frame.base, cx + x, cy + z, frame.wrap);
}

// The ground out to the horizon round the street at `seed`, for what stands out there (game/skyline.js): `height(x, z)`
// as terrainHeightAt and `isSea(x, z)`, both at (x, z) blocks from the street's middle. Null with no planet round it.
export function horizonGround(seed) {
  const planet = planetOf(seed);
  if (!planet) return null;
  const { g, frame } = planet;
  const cx = frame.gx0 + W / 2,
    cy = frame.gy0 + H / 2;
  const top = topRow(frame.base);
  const isSea = (x, z) => tileAt(g, cx + x, cy + z, top)?.n === NAMES.ocean;
  return {
    isSea,
    height: (x, z) => (isSea(x, z) ? SEA_Y : LAND_Y + groundLift(frame.base, cx + x, cy + z, frame.wrap)),
  };
}

// The mountain tiles of the planet round the street at `seed`: { dx, dy, h } in planet tiles from its own tile.
export function nearbyMountains(seed) {
  const planet = planetOf(seed);
  if (!planet) return [];
  const out = [];
  for (let dy = -HORIZON_REACH; dy <= HORIZON_REACH; dy++)
    for (let dx = -HORIZON_REACH; dx <= HORIZON_REACH; dx++) {
      const y = planet.py + dy;
      if ((!dx && !dy) || y < 0 || y >= planet.g.length / W) continue;
      const cell = planet.g[y * W + ((((planet.px + dx) % W) + W) % W)];
      if (cell.n === NAMES.mtn) out.push({ dx, dy, h: cell.h ?? PEAK_MIN });
    }
  return out;
}

// The planet tile under planet-wide street tile (gx, gy), or null past a pole.
const tileAt = (g, gx, gy, top) => {
  const py = Math.floor(gy / H) - top;
  return py < 0 || py >= g.length / W ? null : g[py * W + (((Math.floor(gx / W) % W) + W) % W)];
};

// How mountainous the planet is at planet-wide street tile (gx, gy), 0…1: a mountain tile by its height, blended
// smoothly between neighbouring mountain tiles. It is 0 on every other tile (hills too: level ground, as roads and
// railways cross them) and rises from 0 over EDGE tiles in from a mountain tile's border with level land, so slopes
// never spill onto the tiles where roads, highways and railways run.
export const FOOT = 2; // tiles round a mountain's foot left level, for the road that goes round it (mountainRoutes.js)
const EDGE = 12;
const rises = (cell) => cell?.n === NAMES.mtn; // hills stay level ground: roads and railways cross them
// `top`: the row of cells the map starts at (world.js topRow).
function mountainField(g, top) {
  const cellAt = (px, row) => {
    const py = row - top;
    return py < 0 || py >= g.length / W ? null : g[py * W + (((px % W) + W) % W)];
  };
  const at = (px, py) => {
    const cell = cellAt(px, py);
    if (cell?.n === NAMES.mtn)
      return 0.55 + (0.45 * ((cell.h ?? PEAK_MIN) - PEAK_MIN)) / (PEAK_MAX - PEAK_MIN);
    return 0;
  };
  // how far (gx, gy) lies in from the nearest border with land that stays flat (edges and corners), in tiles; -1 off
  // the mountains
  const inside = (gx, gy) => {
    const px = Math.floor(gx / W),
      py = Math.floor(gy / H);
    if (!rises(cellAt(px, py))) return -1;
    const [fx, fy] = [gx - px * W, gy - py * H];
    let least = Infinity;
    for (const [dx, dy] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      if (rises(cellAt(px + dx, py + dy))) continue;
      const ex = dx < 0 ? fx : dx > 0 ? W - fx : 0,
        ey = dy < 0 ? fy : dy > 0 ? H - fy : 0;
      least = Math.min(least, dx && dy ? Math.hypot(ex, ey) : ex + ey);
    }
    return least;
  };
  // the mountain tiles' heights blended between their middles, before the rise from the foot
  const blendAt = (gx, gy) => {
    const px = Math.floor(gx / W),
      py = Math.floor(gy / H);
    const u = gx / W - 0.5,
      v = gy / H - 0.5;
    const i = Math.floor(u),
      j = Math.floor(v),
      a = smooth(u - i),
      b = smooth(v - j);
    const top = at(i, j) * (1 - a) + at(i + 1, j) * a;
    const bottom = at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a;
    return Math.max(top * (1 - b) + bottom * b, at(px, py) * 0.5); // a lone tile still stands up
  };
  const field = (gx, gy) => {
    const deep = inside(gx, gy) - FOOT;
    return deep <= 0 ? 0 : blendAt(gx, gy) * smooth(Math.min(1, deep / EDGE));
  };
  return { field, blendAt, inside };
}

// Ridged noise at planet-wide (gx, gy), 0…1: sharp crests where value noise crosses its middle, four octaves (big
// ranges, their summits, spurs, jagged detail). Scales divide the planet's width, so it wraps round the globe.
export function ridges(base, gx, gy, wrap) {
  let sum = 0,
    weight = 0;
  for (const [scale, w] of [
    [64, 0.45],
    [32, 0.3],
    [16, 0.17],
    [8, 0.08],
  ]) {
    const n = noise(plainBase(base) + ':ridge' + scale, gx, gy, scale, wrap);
    sum += (1 - Math.abs(2 * n - 1)) ** 2 * w;
    weight += w;
  }
  return sum / weight;
}

// Ridged noise with rounded crests, 0…1: where value noise crosses its middle the ridge is a smooth arch SOFT wide,
// not a knife edge, so summits and crests come out rounded. `plain`: the planet's own key; `scales`: the octaves,
// biggest first (each divides the planet's width).
const RIDGE_WEIGHTS = [0.45, 0.3, 0.17, 0.08];
function softRidges(plain, gx, gy, wrap, scales) {
  let sum = 0;
  scales.forEach((scale, k) => {
    const n = 2 * noise(plain + ':ridge' + scale, gx, gy, scale, wrap) - 1;
    sum += clamp01(1 + SOFT - Math.sqrt(n * n + SOFT * SOFT)) ** 2 * RIDGE_WEIGHTS[k];
  });
  return sum;
}

// A street's lift with every building lot (`rects`, { x, y, w, h }) levelled to its lowest tile, so a building
// stands whole on one level, cut into the slope; null stays null.
export function levelLots(lift, rects) {
  if (!lift) return null;
  const out = lift.slice();
  for (const r of rects) {
    let low = Infinity;
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) low = Math.min(low, lift[y * W + x]);
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) out[y * W + x] = low;
  }
  return out;
}

// Whether (x, z) from the street's middle lies under the drawn streets, whose own ground hides the terrain (`half`:
// how far they reach, viewRange.js).
export const underDrawn = (x, z, half = OUTER_HALF) => Math.abs(x) < half.x && Math.abs(z) < half.z;

// The terrain round the street: { positions, colours (0…1 rgb), index, rise } for an indexed triangle mesh, in world
// units centred on the street's middle (x east, z south, y up; `rise` = each point's height above the flat land),
// or null when the street has no planet round it.
// `groundAt`: the flat land's own colours, in the smooth style (farGround.js). `half`: see underDrawn.
export function horizonTerrain(seed, look, groundAt = null, half = OUTER_HALF) {
  const planet = planetOf(seed);
  if (!planet) return null;
  const { g, frame } = planet;
  const cx = frame.gx0 + W / 2,
    cy = frame.gy0 + H / 2;
  const { inner, outer, rings, segments } = TERRAIN;
  const radius = (i) => inner * (outer / inner) ** (i / (rings - 1)); // finer near the street
  const count = rings * segments;
  const positions = new Float32Array(count * 3);
  const rise = new Float32Array(count);
  const kinds = new Array(count);
  const flats = new Array(count); // each point's colour from `groundAt`
  const lands = new Array(count); // each point's landform (shapeAt), for its colours
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < segments; j++) {
      const k = i * segments + j;
      const a = (j / segments) * 2 * Math.PI,
        r = radius(i);
      const x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      const gx = cx + x,
        gy = cy + z;
      const cell = tileAt(g, gx, gy, topRow(frame.base));
      const land = shapeOf(frame.base, gx, gy, frame.wrap); // every point once: not worth keeping
      const h = land.h;
      lands[k] = { ...land, cold: coldAt(frame.base, gy) };
      const flat = underDrawn(x, z, half) ? UNDER : cell?.n === NAMES.ocean ? SEA_Y : LAND_Y;
      positions.set([x, flat + h, z], k * 3);
      rise[k] = h;
      kinds[k] = cell?.n ?? NAMES.ice; // past a pole: the ice cap
      if (groundAt && h < 2 && !underDrawn(x, z, half)) flats[k] = groundAt(gx, gy)?.c;
    }
  const colours = colourTerrain(frame.base, look, positions, rise, kinds, flats, lands);
  const index = [];
  for (let i = 0; i < rings - 1; i++)
    for (let j = 0; j < segments; j++) {
      const a = i * segments + j,
        b = i * segments + ((j + 1) % segments),
        c = a + segments,
        d = b + segments;
      index.push(a, b, c, b, d, c); // counter-clockwise seen from above: the faces look up
    }
  return { positions, colours, index, rise };
}

// Each point's colour: what grows or lies there by height, steepness, latitude and landform. Snow lies lower towards
// the poles (snowLine); higher still an ice cap covers even the steep faces; the tree line sits below the snow.
// Volcanoes are bare ash above their foot, their craters dark (glowing lava on volcanic worlds) and, where they
// stand high enough, snow-capped like the rest. A plateau's level top stays meadow up to the snow.
function colourTerrain(base, look, positions, rise, kinds, flats, lands = []) {
  const { rings, segments } = TERRAIN;
  const bare = look.biome === 'volcanic' || look.biome === 'desert';
  const snows = look.biome !== 'desert';
  const flatColour = {
    [NAMES.ocean]: look.water,
    [NAMES.sand]: look.sand,
    [NAMES.forest]: fade(look.park[0], '#000000', 0.15),
    [NAMES.hills]: look.park[1] ?? look.park[0],
    [NAMES.mtn]: look.rock,
    [NAMES.ice]: look.peakColour,
  };
  const forest = bare ? look.rock : fade(look.park[0], '#000000', 0.3);
  const meadow = bare ? look.rock : (look.park[1] ?? look.park[0]);
  const ash = fade(look.rock, '#000000', 0.45);
  const crater = look.biome === 'volcanic' ? LAVA : fade(look.rock, '#000000', 0.65);
  const colours = new Float32Array(rings * segments * 3);
  const y = (k) => positions[k * 3 + 1];
  const apart = (k1, k2) =>
    Math.hypot(positions[k1 * 3] - positions[k2 * 3], positions[k1 * 3 + 2] - positions[k2 * 3 + 2]);
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < segments; j++) {
      const k = i * segments + j;
      const out = i < rings - 1 ? k + segments : k - segments;
      const side = i * segments + ((j + 1) % segments);
      const slope = Math.max(
        Math.abs(y(out) - y(k)) / apart(out, k),
        Math.abs(y(side) - y(k)) / apart(side, k),
      );
      const wobble =
        (noise(plainBase(base) + ':lines', positions[k * 3], positions[k * 3 + 2], 40) - 0.5) * 2 * RAGGED;
      const h = rise[k];
      const land = lands[k] ?? FLAT;
      const snow = snowLine(land.cold ?? 0) + wobble;
      let c;
      if (h < 2) c = flats[k] ?? flatColour[kinds[k]] ?? look.groundColour;
      else if (land.crater > 0.15) c = crater;
      else if (snows && h > snow + ICE_ABOVE) c = ICE;
      else if (snows && h > snow && slope < STEEP) c = look.peakColour;
      else if (land.form === 'volcano' && h > 8) c = ash;
      else if (land.plateau >= 1 && slope < STEEP / 2) c = meadow;
      else if (h > snow - TREES_BELOW || slope > STEEP) c = look.rock;
      else c = forest;
      colours.set(
        rgb(c).map((v) => v / 255),
        k * 3,
      );
    }
  return colours;
}
