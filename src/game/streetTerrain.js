// The natural ground of a street and the streets round it as one smooth surface, for the smooth style. No Three.js.
// It passes through every tile's own height at the tile's middle, so whatever stands on a tile stands where it does
// in blocks. Level land stays level; only a mountain's terraces become slopes and shores become banks. Banks lie
// inside the water's tile, so the land keeps its whole width to walk on. Everything built (roads, lots, paving) is not part
// of it: the ground meets it with a straight wall.
// Units: tiles across from the street's corner (tile (x, y) spans x…x+1, neighbours run past 0 and W), blocks up.
import { W, H, NAMES, hs, streetFrame, plainBase } from './world.js';
import { kindMixer } from './globeTerrain.js';
import { TIDE_MAX, isTidal } from './tide.js';
import { landDistance, openness } from './waves.js';
import { surface } from './mountainRoutes.js';

const SOFT = new Set([NAMES.grass, NAMES.sand, NAMES.water]);
const PAD = 0.36; // a tile that carries a fountain or a crop is level this far out from its middle
const ROAD_STRIP = 0.45; // tiles from a climbing road's middle line where the ground is the road's (mountainRoads.js draws it 0.9 wide)
// A climb's tile at (x, y) of a street, from its road heights (mountainRoutes.js roadHeightAt): { tile, at(u, v), middle },
// its surface's height across the tile (u, v 0…1, its edges included) and at its middle.
// How far (u, v) in a tile lies from the line from its middle to the middle of its edge in direction DIRS[d].
const ARM_ENDS = [
  [1, 0.5],
  [0.5, 1],
  [0, 0.5],
  [0.5, 0],
];
function toArm(u, v, d) {
  const [ex, ey] = ARM_ENDS[d];
  const t = clamp(((u - 0.5) * (ex - 0.5) + (v - 0.5) * (ey - 0.5)) / 0.25, 0, 1);
  return Math.hypot(u - 0.5 - t * (ex - 0.5), v - 0.5 - t * (ey - 0.5));
}
const STEPS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
function climbIn(ramp, x, y) {
  const tile = ramp.tile(x, y);
  if (!tile) return undefined;
  // the road runs from the middle to the edges where the climb goes on: back the way it came, and on the way it leaves
  const back = (tile.into + 2) % 4;
  const arms = [back, tile.out].filter((d) => ramp.tile(x + STEPS[d][0], y + STEPS[d][1]));
  return { tile, at: (u, v) => surface(tile, u, v), middle: surface(tile, 0.5, 0.5), arms };
}
const BANK = [0.08, 0.24]; // tiles: how far into its tile the water's edge lies, wandering between these
const ROUND = 2.5; // how tightly shores turn their corners (lower: rounder)
const BANK_TOP = 1; // blocks the land stands above the water
const DEEP = -0.6; // the bed under open water
const DEEP_AT = 0.95; // tiles from the shore where it gets there; under 1, as only the tiles next door are asked
// A sandy shore by the sea: the tiles from the land where the highest and the lowest tide end. Steeper at the top, as beaches are.
const BEACH = { high: 0.06, low: 0.7, curve: 0.6 };
const AFLOAT = 0.3; // blocks of water that lift a swimmer or a boat as high as the waves go
// How far from the land the sea's edge lies on such a beach, in tiles, the tide standing `tide` over its middle level.
export const waterlineAt = (tide) =>
  BEACH.high + (BEACH.low - BEACH.high) * (clamp((TIDE_MAX - tide) / (2 * TIDE_MAX), 0, 1) ** (1 / BEACH.curve)); // prettier-ignore
const WOBBLE = 0.22; // tiles: how far the edge between two kinds of land wanders
const REACH = 1.2; // tiles: how far a tile's colour is felt
const SPREAD = 4; // how fast it fades on the way
const TRAIL_EDGE = 0.16; // of its share (trailAt) over which a trail gives way to grass
const STEEP = [2, 3.2]; // rise per tile: grass gives way to bare rock between these

const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const ease = (t) => t * t * (3 - 2 * t);
const LEVEL = [0, 0];
const NEAR = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => [dx, dy]));

// Whether a tile is part of the smooth ground: natural land or water, not paved.
// A trail is trodden ground, so its edges blend into the grass; one up a mountain has a height of its own.
const isTrodden = (cell) => cell.n === NAMES.road && cell.label === 'trail' && !cell.endsRoad;
export const isSoft = (cell) =>
  cell.winding ||
  cell.ribbon || // …and so does a mountain road's (mountainRoads.js)
  ((SOFT.has(cell.n) || isTrodden(cell)) && !cell.tex && cell.label !== 'stairs'); // a winding road's asphalt lies on the lawn

// Smooth noise (0 to 1), `perTile` waves a tile, by planet-wide place: a shore or border looks the same from every
// street. `frame`: where the street lies (world.js streetFrame).
function wander(salted, perTile, { gx0, gy0, wrap }) {
  const salt = hs(salted);
  const round = Math.round(wrap * perTile); // the noise joins up behind the planet
  const corner = (i, j) => {
    let h = Math.imul(round ? ((i % round) + round) % round : i, 374761393) + Math.imul(j, 668265263) + salt;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  return (tx, ty) => {
    const [x, y] = [(gx0 + tx) * perTile, (gy0 + ty) * perTile];
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [ease(x - i), ease(y - j)];
    const top = corner(i, j) * (1 - u) + corner(i + 1, j) * u;
    const bottom = corner(i, j + 1) * (1 - u) + corner(i + 1, j + 1) * u;
    return top * (1 - v) + bottom * v;
  };
}

// `streets`: [{ dx, dy, g, groundOf, shut, built, decks, pads }], each `dx, dy` streets away. Sets of tile numbers:
// `shut` are dug out, `built` stand under a building, `decks` are bridges with water under them, `pads` carry
// something that needs level ground. `groundOf`: every tile's height (solids.js groundHeights).
export function streetTerrain(streets, seed) {
  const frame = streetFrame(seed);
  const at = new Map(streets.map((s) => [s.dx + ',' + s.dy, s]));
  const tiles = new Map(); // made once each: the surface asks for them thousands of times
  const key = (x, y) => (y + 512) * 1024 + x + 512;
  function tileAt(x, y) {
    const k = key(x, y);
    if (!tiles.has(k)) tiles.set(k, makeTile(x, y));
    return tiles.get(k);
  }
  function makeTile(x, y) {
    const [dx, dy] = [Math.floor(x / W), Math.floor(y / H)];
    const street = at.get(dx + ',' + dy);
    if (!street) return null;
    const i = (y - dy * H) * W + x - dx * W;
    const cell = street.g[i];
    const deck = Boolean(street.decks?.has(i));
    const soft = !street.shut?.has(i) && !street.built?.has(i) && isSoft(cell);
    return {
      x,
      y,
      dx,
      dy,
      cell,
      deck,
      water: deck || (soft && cell.n === NAMES.water),
      land: soft && !deck && cell.n !== NAMES.water,
      top: street.shut?.has(i) ? 0 : deck ? 1 : street.groundOf[i],
      pad: Boolean(street.pads?.has(i)),
      ...(cell.ribbon && street.ramp?.tile && { climb: climbIn(street.ramp, x - dx * W, y - dy * H) }),
    };
  }
  // Whether the tide moves the water in a tile. The cell of a bridge is road, so there the water beside it tells.
  const isSea = (t) =>
    (t.sea ??= t.deck ? near9(t).some((near) => !near.deck && isTidal(near.cell)) : isTidal(t.cell));

  // The tiles round a tile, itself included; kept, as every corner of the surface asks.
  const near9 = (t) => (t.round ??= NEAR.map(([dx, dy]) => tileAt(t.x + dx, t.y + dy)).filter(Boolean));

  const shoreline = wander(plainBase(frame.base) + ':shore', 0.9, frame);
  const [borderX, borderY] = ['X', 'Y'].map((axis) =>
    wander(plainBase(frame.base) + ':border' + axis, 1.3, frame),
  );

  // The land's height at a spot in tile t (its edges included): the land tiles whose middles are round the spot, each
  // by how near it is. Built tiles have no say, so the ground runs level up to them.
  function landIn(t, x, y) {
    if (t.climb) return onClimb(t, x, y, plainLand(t, x, y));
    return plainLand(t, x, y);
  }
  // A climbing road's tile: level across the road, at the road's own height along it (it rides it), and only at the tile's
  // sides the land round it, so the slopes meet the road without a step.
  function onClimb(t, x, y, h) {
    const { at, middle, arms } = t.climb;
    const [u, v] = [x - t.x, y - t.y];
    // how far the spot lies from the road's middle line, from the tile's middle out to each edge the climb goes on by
    const off = Math.min(...arms.map((d) => toArm(u, v, d)), Math.hypot(u - 0.5, v - 0.5));
    const road = t.top + at(u, v) - middle;
    return road + (h - road) * ease(clamp((off - ROAD_STRIP) / (0.5 - ROAD_STRIP), 0, 1));
  }
  function plainLand(t, x, y) {
    if (isLevel(t)) return t.top;
    const [i, j] = [Math.floor(x - 0.5), Math.floor(y - 0.5)];
    const [u, v] = [x - 0.5 - i, y - 0.5 - j];
    let sum = 0,
      all = 0;
    for (const [tx, ty, say] of [
      [i, j, (1 - u) * (1 - v)],
      [i + 1, j, u * (1 - v)],
      [i, j + 1, (1 - u) * v],
      [i + 1, j + 1, u * v],
    ]) {
      const near = say > 0 ? tileAt(tx, ty) : null;
      if (!near?.land) continue;
      sum += near.top * say;
      all += say;
    }
    const h = all ? sum / all : t.top;
    if (!t.pad) return h;
    const out = Math.max(Math.abs(x - t.x - 0.5), Math.abs(y - t.y - 0.5));
    return h + (t.top - h) * (1 - ease(clamp((out - PAD) / (0.5 - PAD), 0, 1)));
  }

  // The land next to a spot in a water tile: { far (tiles), h (the nearest land's height) }, or null when none is next
  // door. In a corner between two shores `far` is less than the way to either, which rounds the water's edge.
  function shoreOf(t, x, y) {
    let best = null,
      pull = 0;
    for (const land of near9(t)) {
      if (!land.land) continue;
      const [nx, ny] = [clamp(x, land.x, land.x + 1), clamp(y, land.y, land.y + 1)];
      const far = Math.hypot(x - nx, y - ny);
      if (land.x === t.x || land.y === t.y) pull += Math.max(0, Math.exp(-ROUND * far) - Math.exp(-ROUND)); // nothing a tile away
      if (!best || far < best.far) best = { far, h: landIn(land, nx, ny) };
    }
    if (pull) best.far = clamp(-Math.log(pull / (1 - Math.exp(-ROUND))) / ROUND, 0, best.far);
    return best;
  }

  // How much of the tide is felt at a spot of tile t, 0 (a canal, dry land) to 1 (the sea). Where a canal meets the sea its water
  // slopes across a tile: each corner takes the mean of the water tiles that meet there.
  function tidalIn(t, x, y) {
    if (!hasWater(t)) return 0;
    t.felt ??= [0, 1, 2, 3].map((k) => {
      const [cx, cy] = [t.x + (k % 2), t.y + (k >> 1)];
      const met = near9(t).filter((n) => n.water && n.x <= cx && n.x >= cx - 1 && n.y <= cy && n.y >= cy - 1);
      return met.length ? met.filter(isSea).length / met.length : 0;
    });
    const [u, v] = [x - t.x, y - t.y];
    const [a, b, c, d] = t.felt;
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  // What the waves need at a corner (x, y) of the tiles: { far, open } (waves.js); kept, as four tiles ask.
  const coasts = new Map();
  function coastAt(x, y) {
    const k = key(x, y);
    if (!coasts.has(k)) coasts.set(k, { far: landFrom(x, y), open: openAt(x, y) });
    return coasts.get(k);
  }
  function openAt(x, y) {
    let sum = 0,
      all = 0;
    for (let j = y - 1; j <= y; j++)
      for (let i = x - 1; i <= x; i++) {
        const t = tileAt(i, j);
        if (!t?.water || t.deck) continue;
        sum += openness(t.cell);
        all++;
      }
    return all ? sum / all : 0;
  }
  // Tiles from a corner to the nearest land, worked out a street at a time. Land is anything that is not water, bridges too: far
  // streets know of none, and it keeps the waves low under them. Streets not made yet count as water.
  const distances = new Map();
  function landFrom(x, y) {
    const [dx, dy] = [Math.floor(x / W), Math.floor(y / H)];
    const id = dx + ',' + dy;
    if (!distances.has(id)) {
      const round = NEAR.map(([i, j]) => at.get(dx + i + ',' + (dy + j)));
      const isLand = (i, j) => {
        const [sx, sy] = [i < 0 ? 0 : i < W ? 1 : 2, j < 0 ? 0 : j < H ? 1 : 2];
        const street = round[sy * 3 + sx];
        if (!street) return false;
        const n = (j - (sy - 1) * H) * W + i - (sx - 1) * W;
        return street.g[n].n !== NAMES.water || Boolean(street.shut?.has(n) || street.built?.has(n));
      };
      distances.set(id, landDistance(W, H, isLand));
    }
    return distances.get(id)(x - dx * W, y - dy * H);
  }

  // How sandy the land next to a spot of a water tile is, 0 to 1; a tile away it has no say, so tiles agree at their edges.
  function sandNear(t, x, y) {
    let sand = 0,
      all = 0;
    for (const land of near9(t)) {
      if (!land.land) continue;
      const far = Math.hypot(x - clamp(x, land.x, land.x + 1), y - clamp(y, land.y, land.y + 1));
      const say = Math.max(0, 1 - far) ** 4;
      all += say;
      if (land.cell.n === NAMES.sand) sand += say;
    }
    return all ? sand / all : 0;
  }

  // The bed `far` tiles out from sand of height `h`: gentle between the highest and the lowest tide.
  function beachBed(far, h, top) {
    const { high, low, curve } = BEACH;
    if (far < high) return h + (top + TIDE_MAX - h) * (far / high);
    if (far < low) return top + TIDE_MAX - 2 * TIDE_MAX * ((far - high) / (low - high)) ** curve;
    return top - TIDE_MAX + (DEEP - top + TIDE_MAX) * clamp((far - low) / (DEEP_AT - low), 0, 1);
  }

  // The bed under a water tile: a beach where sand meets the sea, else the bank down from the land to the water's edge, then on down to the deep.
  function bedIn(t, x, y) {
    const shore = shoreOf(t, x, y);
    if (!shore) return DEEP;
    const bank = bankBed(shore, x, y, t.top);
    const beach = tidalIn(t, x, y) && sandNear(t, x, y) * tidalIn(t, x, y);
    return beach ? bank + (beachBed(shore.far, shore.h, t.top) - bank) * beach : bank;
  }
  function bankBed({ far, h }, x, y, top) {
    const edge = BANK[0] + (BANK[1] - BANK[0]) * shoreline(x, y);
    if (far < edge) return h + (top - h) * (far / edge) ** 1.5;
    return top + (DEEP - top) * clamp((far - edge) / (DEEP_AT - edge), 0, 1);
  }

  // The surface's height at a spot of tile t (a spot on an edge belongs to two); null when it is not part of it.
  const heightIn = (t, x, y) => (t?.water ? bedIn(t, x, y) : t?.land ? landIn(t, x, y) : null);
  const heightAt = (x, y) => heightIn(tileAt(Math.floor(x), Math.floor(y)), x, y);

  // Where feet are at a spot: on the ground or the water; null on anything built. `tide`: how high the sea stands (tide.js).
  function walkAt(x, y, tide = 0) {
    const t = tileAt(Math.floor(x), Math.floor(y));
    if (!t || t.deck) return null;
    return t.water ? Math.max(levelIn(t, x, y, tide), bedIn(t, x, y)) : heightIn(t, x, y);
  }
  const levelIn = (t, x, y, tide) => t.top + (tide && tide * tidalIn(t, x, y));
  // Whether a spot of a water tile has been left dry by the tide.
  function isBared(x, y, tide) {
    const t = tileAt(Math.floor(x), Math.floor(y));
    return Boolean(t?.water) && bedIn(t, x, y) >= levelIn(t, x, y, tide);
  }

  // How freely something floats at a spot, 0 (on land, or on sand the tide has left) to 1 (deep enough for the waves to lift it).
  function floatAt(x, y, tide) {
    const t = tileAt(Math.floor(x), Math.floor(y));
    if (!t?.water || t.deck) return 0;
    return clamp((levelIn(t, x, y, tide) - bedIn(t, x, y)) / AFLOAT, 0, 1);
  }

  // Which way the ground rises at a spot of height `here`, as rise per tile [east, south]; only across the surface itself.
  const STEP = 0.06;
  function slopeAt(t, x, y, here) {
    if (isLevel(t)) return LEVEL;
    const along = (ex, ey) => {
      const ahead = heightAt(x + ex, y + ey);
      if (ahead !== null) return (ahead - here) / STEP;
      const behind = heightAt(x - ex, y - ey);
      return behind === null ? 0 : (here - behind) / STEP;
    };
    return [along(STEP, 0), along(0, STEP)];
  }

  // How much of a trail a spot is on, 0 to 1. Every tile has its say over the tiles beside it (a quadratic B-spline), so the
  // edge of a winding trail is a curve, not the corners of its tiles.
  const says = (d) => [(0.5 - d) ** 2 / 2, 0.75 - d * d, (0.5 + d) ** 2 / 2];
  function trailAt(x, y) {
    const [tx, ty] = [Math.floor(x), Math.floor(y)];
    const [across, down] = [says(x - tx - 0.5), says(y - ty - 0.5)];
    let share = 0;
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 3; i++) {
        const t = tileAt(tx + i - 1, ty + j - 1);
        if (t && isTrodden(t.cell)) share += across[i] * down[j];
      }
    return ease(clamp((share - 0.5) / TRAIL_EDGE + 0.5, 0, 1));
  }
  const hasTrail = (t) => (t.trodden ??= near9(t).some((near) => isTrodden(near.cell)));

  // Returns colourIn(t, x, y, slope, h), h the height there: the ground's colour as [r, g, b] in the units of `rgb(c)`. Kinds of land meet in
  // a soft, wandering border; banks are sand and steep faces bare rock. `trails` false: without them, for a view that draws
  // them itself (trailAt).
  function painter({ sand, rock, trails = true }, rgb) {
    const [sandy, rocky] = [rgb(sand), rgb(rock)];
    const kinds = new Map();
    const kindOf = ({ cell }) => {
      const name = cell.crop ? 'crop' : cell.winding || cell.ribbon ? NAMES.grass : cell.n;
      return kinds.get(name) ?? kinds.set(name, kinds.size).get(name);
    };
    const mixer = kindMixer(3); // park, sand, crops
    return (t, x, y, [east, south], h) => {
      mixer.clear();
      const px = x + (borderX(x, y) - 0.5) * 2 * WOBBLE,
        py = y + (borderY(x, y) - 0.5) * 2 * WOBBLE;
      let found = false;
      for (const near of near9(t)) {
        if (!near.land || isTrodden(near.cell)) continue;
        const far = (near.x + 0.5 - px) ** 2 + (near.y + 0.5 - py) ** 2;
        if (far > REACH * REACH && near !== t) continue;
        mixer.add(kindOf(near), rgb(near.cell.lawn ?? near.cell.c), Math.exp(-SPREAD * far));
        found = true;
      }
      const out = found ? mixer.mix() : [...sandy];
      const trodden = (trails || !found) && hasTrail(t) ? trailAt(x, y) : 0;
      if (trodden) {
        const trail = rgb(near9(t).find((near) => isTrodden(near.cell)).cell.c);
        for (let k = 0; k < 3; k++) out[k] += (trail[k] - out[k]) * trodden;
      }
      const steep = hasWater(t) ? 0 : Math.hypot(east, south); // a bank is steep too, but no rock face
      const bare = ease(clamp((steep - STEEP[0]) / (STEEP[1] - STEEP[0]), 0, 1));
      const beach = t.water ? ease(clamp((t.top + BANK_TOP - h) / 0.3, 0, 1)) : 0;
      for (let k = 0; k < 3; k++) {
        const ground = out[k] + (rocky[k] - out[k]) * bare;
        out[k] = ground + (sandy[k] - ground) * beach;
      }
      return out;
    };
  }

  // Every tile of the surface, street by street; `some`: only these of the streets.
  const softTiles = (some = streets) =>
    some.flatMap(({ dx, dy, g }) =>
      g.map((_, i) => tileAt(dx * W + (i % W), dy * H + Math.floor(i / W))).filter((t) => t.land || t.water),
    );
  // Whether a land tile and all the land round it lie at one height, away from water: most do, and they need no working out.
  function isLevel(t) {
    t.level ??= t.land && !hasWater(t) && near9(t).every((near) => !near.land || near.top === t.top);
    return t.level;
  }
  const hasWater = (t) => (t.wet ??= near9(t).some((near) => near.water));
  const hasShore = (t) => near9(t).some((near) => near.land);

  return {
    tileAt,
    heightIn,
    heightAt,
    walkAt,
    isBared,
    floatAt,
    tidalIn,
    coastAt,
    isLevel,
    slopeAt,
    painter,
    trailAt,
    hasTrail,
    softTiles,
    hasShore,
  };
}
