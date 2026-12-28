// The planet's ground as one smooth surface, for the smooth planet style. No Three.js. It passes exactly through
// every tile's own height at the tile's centre (space.js globeSurface), so pins, trees and cities stand where they do
// on the block globe. Only the rows by the poles, where tiles are slivers, are evened out: `tileTop` is what stands. Heights are in block layers above GLOBE_R; positions are in tiles with whole numbers at the
// tile centres (x wraps round the planet; y runs from -0.5 at the north pole to H - 0.5 at the south pole).
import { W, H, NAMES, hs, rng } from './world.js';
import { GLOBE_R, GLOBE_LAYER, planetHeight, snowCap } from './space.js';

export const SEA_LEVEL = 1; // the same height as an ocean column
const SEABED = -1;
const SHORE = 0.25; // open land stays this far above the sea and open sea this far below it: no stray puddles or islets
const DETAIL = 6; // mesh steps per tile; even, so every tile centre is a corner of the mesh
const FLAT_IN = 0.36; // a built-on tile is level this far out from its centre, then eases into the slope by its edge
const SNOW_LINE = 10; // layers: every mountain is white from here up
const SNOW_FADE = 2.5; // layers over which rock turns to snow: on steep slopes a sharp line shows the mesh
const CAP_DEPTH = 1.6; // how far down a snow-capped lower mountain is white
const BORDER_WOBBLE = 0.3; // tiles: how far the edge between two kinds of land wanders
const REACH = 1.6; // tiles: how far a tile's colour is felt
const SPREAD = 2.2; // how fast it fades on the way (higher: borders keep closer to the tiles)
const SEA_SAY = 0.3; // the sea's say in the land's colour: small, or beaches would run far inland
const CRISP = 6; // how sharply one kind of land gives way to the next
const POLAR = 0.36; // tiles this narrow (share of their width at the equator) or narrower are evened out

const wrapX = (x) => ((x % W) + W) % W;
// How wide a tile is at row y, as a share of its width at the equator.
const widthAt = (y) => Math.cos((0.5 - (y + 0.5) / H) * Math.PI);
const ease = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

// The curve from b to c that also heads smoothly for a and d (Catmull-Rom), never past b or c; t = 0 gives b, t = 1
// gives c.
const curve = (a, b, c, d, t) =>
  clamp(
    b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))),
    Math.min(b, c),
    Math.max(b, c),
  );

// Smooth noise (-1 to 1) over the whole map, joined round the back. world.js noise() hashes a string per corner, far
// too slow for the tens of thousands of spots here, so the random corners, `step` tiles apart, are drawn once.
export function wander(seed, step) {
  const across = W / step,
    down = Math.ceil((H + 1) / step) + 2;
  const r = rng(hs(seed));
  const corners = Float32Array.from({ length: across * down }, () => r() * 2 - 1);
  return (x, y) => {
    const X = wrapX(x) / step,
      Y = (y + 1) / step;
    const i = Math.floor(X),
      j = Math.floor(Y);
    const u = ease(X - i),
      v = ease(Y - j);
    const at = (a, b) => corners[(j + b) * across + ((i + a) % across)];
    return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
  };
}

// Which tile a point on (or above) the globe is over: the inverse of space.js globeUp.
export function globeTile({ x, y, z }) {
  const lon = Math.atan2(-z, x) / (2 * Math.PI);
  const lat = Math.asin(clamp(y / Math.hypot(x, y, z), -1, 1)) / Math.PI;
  return { x: Math.floor(wrapX(lon * W)) % W, y: clamp(Math.floor((0.5 - lat) * H), 0, H - 1) };
}

const ROW_WIDTHS = Array.from({ length: H }, (_, y) => widthAt(y));

// Calls visit(tile number, say) for the tiles round a spot, `say` falling with the distance over the ground, so near a
// pole, where tiles are slivers, many of them count.
function tilesNear(x, y, visit) {
  const row = clamp(Math.round(y), 0, H - 1);
  for (let ty = Math.max(0, row - 2); ty <= Math.min(H - 1, row + 2); ty++) {
    const narrow = ROW_WIDTHS[ty];
    const span = Math.min(W / 2 - 1, Math.ceil(REACH / narrow));
    const mid = Math.round(x);
    for (let tx = mid - span; tx <= mid + span; tx++) {
      const far = ((tx - x) * narrow) ** 2 + (ty - y) ** 2;
      if (far < REACH * REACH) visit(ty * W + wrapX(tx), Math.exp(-SPREAD * far));
    }
  }
}

// Near the poles a mountain tile is a needle beside its neighbours: give each tile there the mean height of the land
// (or sea) round it.
function evenPoles(g, heights) {
  return heights.map((h, i) => {
    const y = Math.floor(i / W);
    if (widthAt(y) > POLAR) return h;
    let sum = 0,
      all = 0;
    tilesNear(i % W, y, (k, say) => {
      if ((g[k].n === NAMES.ocean) !== (g[i].n === NAMES.ocean)) return;
      sum += heights[k] * say;
      all += say;
    });
    return sum / all;
  });
}

// Mixes the colours of the tiles round a spot: add() each with its kind and its say; mix() gives the colour as [r, g, b].
// The kind with the most say wins, in a soft border. Also used by the streets (streetTerrain.js).
export function kindMixer(kinds) {
  const says = new Float64Array(kinds);
  const sums = new Float64Array(kinds * 3);
  return {
    clear() {
      says.fill(0);
      sums.fill(0);
    },
    add(kind, rgb, say) {
      says[kind] += say;
      for (let j = 0; j < 3; j++) sums[kind * 3 + j] += rgb[j] * say;
    },
    mix() {
      const most = Math.max(...says);
      const out = [0, 0, 0];
      let total = 0;
      for (let k = 0; k < kinds; k++) {
        if (!says[k]) continue;
        const share = (says[k] / most) ** CRISP;
        total += share;
        for (let j = 0; j < 3; j++) out[j] += (sums[k * 3 + j] / says[k]) * share;
      }
      return out.map((v) => v / total);
    },
  };
}

// `built`: tile numbers (y * W + x) that carry buildings and need level ground.
export function globeTerrain(g, seed, built = new Set()) {
  const heights = evenPoles(
    g,
    g.map((cell) => (cell.n === NAMES.ocean ? SEABED : planetHeight(cell))),
  );
  const ridge = wander(seed + ':ridge', 0.625);
  const [borderX, borderY] = [wander(seed + ':borderX', 1.25), wander(seed + ':borderY', 1.25)];
  // Past a pole the map carries on down the other side of the planet.
  const at = (x, y) => {
    const over = y < 0 || y >= H;
    const row = y < 0 ? -1 - y : y >= H ? 2 * H - 1 - y : y;
    return heights[row * W + wrapX(over ? x + W / 2 : x)];
  };
  const poleHeight = (row) => {
    let sum = 0;
    for (let x = 0; x < W; x++) sum += heights[row * W + x];
    return sum / W;
  };
  const poles = [poleHeight(0), poleHeight(H - 1)];

  function heightAt(x, y) {
    const i = Math.floor(x),
      j = Math.floor(y);
    const u = x - i,
      v = y - j;
    const along = (row) => curve(at(i - 1, row), at(i, row), at(i + 1, row), at(i + 2, row), u);
    let h = v ? curve(along(j - 1), along(j), along(j + 1), along(j + 2), v) : along(j);
    // Ridges and a ragged shoreline between the tile centres, nothing at the centres themselves.
    const between = 1 - (Math.cos(Math.PI * u) * Math.cos(Math.PI * v)) ** 2;
    if (between > 1e-9) {
      const room = ease(clamp((widthAt(y) - 0.1) / 0.5, 0, 1)); // none by the poles, where it would crease
      const rough = (0.3 + Math.max(0, h - 4) * 0.3) * room;
      h += ridge(x, y) * rough * between;
    }
    const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)]; // the tiles round it
    if (Math.min(a, b, c, d) > SEA_LEVEL) h = Math.max(h, SEA_LEVEL + SHORE);
    if (Math.max(a, b, c, d) < SEA_LEVEL) h = Math.min(h, SEA_LEVEL - SHORE);
    // every longitude meets at one height at the pole
    const past = Math.max(-y, y - (H - 1), 0) * 2;
    if (past > 0) h += (poles[y < 0 ? 0 : 1] - h) * ease(Math.min(1, past));
    const [tx, ty] = [Math.round(x), clamp(Math.round(y), 0, H - 1)];
    if (!built.has(ty * W + wrapX(tx))) return h;
    const out = Math.max(Math.abs(x - tx), Math.abs(y - ty));
    return h + (at(tx, ty) - h) * (1 - ease(clamp((out - FLAT_IN) / (0.5 - FLAT_IN), 0, 1)));
  }

  // Returns colourAt(x, y, h): the ground's colour at a spot of height h, as [r, g, b] in the units of `rgb(c)`. Every
  // tile nearby has a say by its distance; the kind with the most say wins, in a soft border, so tile corners don't
  // show. Beaches ring the sea and snow lies on the peaks. `colours`: the planet type's tile colours. What each tile
  // brings is worked out once: this runs for tens of thousands of spots.
  function painter(colours, rgb) {
    const [white, sand] = [rgb(colours[NAMES.ice][0]), rgb(colours[NAMES.sand][0])];
    const kindNames = [NAMES.sand]; // the sea's bed counts as sand
    const tiles = g.map((cell, i) => {
      const sea = cell.n === NAMES.ocean;
      const name = sea ? NAMES.sand : cell.n;
      if (!kindNames.includes(name)) kindNames.push(name);
      const capped = snowCap(seed, i % W, Math.floor(i / W));
      return {
        kind: kindNames.indexOf(name),
        rgb: sea ? sand : rgb(cell.c),
        weight: sea ? SEA_SAY : 1,
        snowLine:
          cell.n !== NAMES.mtn ? Infinity : capped ? Math.min(SNOW_LINE, heights[i] - CAP_DEPTH) : SNOW_LINE,
      };
    });
    const mixer = kindMixer(kindNames.length);

    return (x, y, h) => {
      mixer.clear();
      let snow = 0,
        rock = 0;
      const ragged = h + SNOW_FADE / 2 + ridge(x, y) * 0.4;
      tilesNear(x + borderX(x, y) * BORDER_WOBBLE, y + borderY(x, y) * BORDER_WOBBLE, (i, near) => {
        const tile = tiles[i];
        const say = near * tile.weight;
        mixer.add(tile.kind, tile.rgb, say);
        if (tile.snowLine === Infinity) return;
        snow += near * ease(clamp((ragged - tile.snowLine) / SNOW_FADE, 0, 1));
        rock += near;
      });
      const out = mixer.mix();
      const beach = 1 - ease(clamp((h - SEA_LEVEL - 0.1) / SHORE, 0, 1));
      const cover = rock && h > 4 ? snow / rock : 0;
      for (let j = 0; j < 3; j++) {
        const ground = mix(out[j], white[j], cover);
        out[j] = mix(ground, sand[j], beach);
      }
      return out;
    };
  }
  return { heightAt, painter, tileTop: (x, y) => Math.max(SEA_LEVEL, heights[y * W + x]) };
}

// The corners of the globe's mesh: one at each pole and rings of W * DETAIL between them, joined round the back, so
// there is no seam. Triangles face outward.
export function globeGrid(detail = DETAIL) {
  const across = W * detail,
    rings = H * detail - 1;
  const spots = [{ x: 0, y: -0.5 }];
  for (let r = 1; r <= rings; r++)
    for (let k = 0; k < across; k++) spots.push({ x: k / detail, y: r / detail - 0.5 });
  spots.push({ x: 0, y: H - 0.5 });
  const corner = (r, k) => 1 + (r - 1) * across + (k % across);
  const last = spots.length - 1;
  const index = [];
  for (let k = 0; k < across; k++) {
    index.push(0, corner(1, k), corner(1, k + 1));
    for (let r = 1; r < rings; r++) {
      const [a, b, c, d] = [corner(r, k), corner(r, k + 1), corner(r + 1, k), corner(r + 1, k + 1)];
      index.push(a, c, b, b, c, d);
    }
    index.push(last, corner(rings, k + 1), corner(rings, k));
  }
  return { spots, index };
}

export const layerRadius = (h) => GLOBE_R + h * GLOBE_LAYER;
