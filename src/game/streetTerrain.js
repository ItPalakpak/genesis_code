// The natural ground of a street and the streets round it as one smooth surface, for the smooth style. No Three.js.
// It passes through every tile's own height at the tile's middle, so whatever stands on a tile stands where it does
// in blocks. Level land stays level; only a mountain's terraces become slopes and shores become banks. Banks lie
// inside the water's tile, so the land keeps its whole width to walk on. Everything built (roads, lots, paving) is not part
// of it: the ground meets it with a straight wall.
// Units: tiles across from the street's corner (tile (x, y) spans x…x+1, neighbours run past 0 and W), blocks up.
import { W, H, NAMES, hs, streetFrame, plainBase } from './world.js';
import { kindMixer } from './globeTerrain.js';

const SOFT = new Set([NAMES.grass, NAMES.sand, NAMES.water]);
const PAD = 0.36; // a tile that carries a fountain or a crop is level this far out from its middle
const BANK = [0.08, 0.24]; // tiles: how far into its tile the water's edge lies, wandering between these
const ROUND = 2.5; // how tightly shores turn their corners (lower: rounder)
const BANK_TOP = 1; // blocks the land stands above the water
const DEEP = -0.6; // the bed under open water
const DEEP_AT = 0.95; // tiles from the shore where it gets there; under 1, as only the tiles next door are asked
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
export const isSoft = (cell) => (SOFT.has(cell.n) || isTrodden(cell)) && !cell.tex && cell.label !== 'stairs';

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
    };
  }

  // The tiles round a tile, itself included; kept, as every corner of the surface asks.
  const near9 = (t) => (t.round ??= NEAR.map(([dx, dy]) => tileAt(t.x + dx, t.y + dy)).filter(Boolean));

  const shoreline = wander(plainBase(frame.base) + ':shore', 0.9, frame);
  const [borderX, borderY] = ['X', 'Y'].map((axis) =>
    wander(plainBase(frame.base) + ':border' + axis, 1.3, frame),
  );

  // The land's height at a spot in tile t (its edges included): the land tiles whose middles are round the spot, each
  // by how near it is. Built tiles have no say, so the ground runs level up to them.
  function landIn(t, x, y) {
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

  // The bed under a water tile: the bank down from the land to the water's edge, then on down to the deep.
  function bedIn(t, x, y) {
    const shore = shoreOf(t, x, y);
    if (!shore) return DEEP;
    const edge = BANK[0] + (BANK[1] - BANK[0]) * shoreline(x, y);
    if (shore.far < edge) return shore.h + (t.top - shore.h) * (shore.far / edge) ** 1.5;
    return t.top + (DEEP - t.top) * clamp((shore.far - edge) / (DEEP_AT - edge), 0, 1);
  }

  // The surface's height at a spot of tile t (a spot on an edge belongs to two); null when it is not part of it.
  const heightIn = (t, x, y) => (t?.water ? bedIn(t, x, y) : t?.land ? landIn(t, x, y) : null);
  const heightAt = (x, y) => heightIn(tileAt(Math.floor(x), Math.floor(y)), x, y);

  // Where feet are at a spot: on the ground or the water; null on anything built.
  function walkAt(x, y) {
    const t = tileAt(Math.floor(x), Math.floor(y));
    if (!t || t.deck) return null;
    return t.water ? Math.max(t.top, bedIn(t, x, y)) : heightIn(t, x, y);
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
      const name = cell.crop ? 'crop' : cell.n;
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
        mixer.add(kindOf(near), rgb(near.cell.c), Math.exp(-SPREAD * far));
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
    isLevel,
    slopeAt,
    painter,
    trailAt,
    hasTrail,
    softTiles,
    hasShore,
  };
}
