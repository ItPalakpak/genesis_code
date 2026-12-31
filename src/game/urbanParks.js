// Parks in towns and cities (Rex, 2026-12-31): the open middle of a built-up street block (buildings stand only along
// roads, world.js isBuildable) becomes a park of its own design. Winding concrete walkways (a loop, a figure of eight, a
// meandering cross or spokes from a plaza) with ways out to the roads round it; a plaza with a big fountain; a lake; a
// small wood; a playground; a gazebo; flower beds; benches along the walkways facing them, and lamps on the other side.
// Lamps and benches stand nowhere else off the roads (structures.js parkFeatures).
// Each park is designed once for its block of the plain road grid, from the planet's own layout (world.js streetLayout),
// in tiles from the block's corner and seeded by the block's planet-wide number, so every cell and every street that
// sees part of it sees the same park. What stands on more than one tile (the fountain, the playground, the gazebo) is
// kept inside one cell. No DOM; nothing here is saved.
import {
  W,
  H,
  NAMES,
  SPAN,
  hs,
  rng,
  noise,
  streetFrame,
  streetLayout,
  isWindow,
  isInTown,
  landCell,
  cellRow,
  plainBase,
  roadFloor,
  roadPos,
  ROAD_PERIOD,
  landName,
} from './world.js';
import { BARK } from './pixelPatterns.js';

export const PARK_LEAST = 12; // tiles: the shortest side of a park's open rectangle
const PARK_MOST = 60; // …and the longest
const KEEP_OFF = 1; // open tiles kept between a park and anything built round it
const TO_ROAD = 16; // tiles a way out may run past the park to reach a road
export const PATH = { main: 1.7, side: 1.2 }; // tiles wide: a walkway of about 5 and 3.5 m
export const PARK_COLOURS = {
  concrete: '#cfcac0',
  kerb: '#a9a59b',
  plaza: '#d6cfbf',
  rubber: '#c2694a',
  deck: '#b89a6a',
};
const SAMPLE = 0.5; // tiles between the points of a walkway's middle line
const BENCH_EVERY = 6; // tiles of walkway from one bench to the next, sides taking turns
const LAMP_EVERY = 8;
const mod = (v, n) => ((v % n) + n) % n;
const KEY = 65536; // more than a planet has columns of tiles
const keyOf = (u, v) => v * KEY + u;

// What the park tiles are, as `cell.park`: the land's look and use. `lawn` is the rest of the park.
export const PARK_TILES = ['path', 'plaza', 'lake', 'grove', 'bed', 'play', 'deck', 'lawn'];
// Things on more than one tile, built as structures (streetParkPieces), and their sizes in tiles.
export const PIECES = {
  bigFountain: { size: [4, 4] },
  playground: { size: [6, 5] },
  gazebo: { size: [3, 3] },
};

// The planet-wide frame of a cell: its window's base, where its tiles lie in the window (gx0, gy0), its real first
// column (`ox`, planet-wide), how far the real columns are from the window's (`offset`), and the name and width of the
// planet for numbering blocks the same from every window.
function realFrame(seed) {
  const frame = streetFrame(seed);
  const { base, gx0, gy0 } = frame;
  if (!isWindow(base)) return { ...frame, ox: gx0, offset: 0, name: base, round: W * W };
  const { col } = landCell(base, cellRow(base, gy0) * W + gx0 / W);
  return { ...frame, ox: col * W, offset: col * W - gx0, name: plainBase(base), round: W * W * SPAN };
}

// The parks whose blocks reach into a cell (its seed): [{ X0, Y0 (the block's corner, real tiles), park }].
export function parksIn(seed, rows = H, past = 0) {
  const f = realFrame(seed);
  if (!f.wrap) return [];
  const out = [];
  for (let a = roadFloor(f.ox - past, 'x'); roadPos(a, 'x') < f.ox + W + past; a++)
    for (let b = roadFloor(f.gy0 - past, 'y'); roadPos(b, 'y') < f.gy0 + rows + past; b++) {
      const park = parkOf(f, a, b);
      if (park) out.push({ X0: roadPos(a, 'x'), Y0: roadPos(b, 'y'), park });
    }
  return out;
}

const parks = new Map(); // window|block → its park, or null
function parkOf(f, a, b) {
  const roads = ROAD_PERIOD * (f.round / (W * W)); // roads round the globe: a block keeps its number across the seam
  const id = `${f.name}:park:${mod(a, roads)},${b}`;
  const cacheKey = f.base + '|' + id;
  if (!parks.has(cacheKey)) {
    if (parks.size > 600) parks.delete(parks.keys().next().value);
    parks.set(cacheKey, planPark(f, a, b, id));
  }
  return parks.get(cacheKey);
}

// The park of block (a, b), or null: only in a town or city, where the block has an open rectangle big enough.
function planPark(f, a, b, id) {
  const [X0, X1] = [roadPos(a, 'x'), roadPos(a + 1, 'x')];
  const [Y0, Y1] = [roadPos(b, 'y'), roadPos(b + 1, 'y')];
  const [w, h] = [X1 - X0, Y1 - Y0];
  if (Math.min(w, h) < PARK_LEAST + 2 * KEEP_OFF) return null;
  const gxOf = (u) => X0 + u - f.offset; // the window's column of block column u
  if (!isInTown(f.base, gxOf(w / 2), Y0 + h / 2)) return null;
  const kinds = new Array(w * h);
  for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) kinds[v * w + u] = streetLayout(f, gxOf(u), Y0 + v);
  const kindAt = (u, v) => (u >= 0 && v >= 0 && u < w && v < h ? kinds[v * w + u] : null);
  // a pond of a tile or two the park takes in, as its own water; it keeps it
  const isPuddle = (u, v) => {
    if (kindAt(u, v) !== 'water') return false;
    let wet = 0;
    for (let dv = -2; dv <= 2; dv++)
      for (let du = -2; du <= 2; du++) if (kindAt(u + du, v + dv) === 'water') wet++;
    return wet <= 3;
  };
  const open = (u, v) => kindAt(u, v) === 'grass' || isPuddle(u, v);
  const room = new Uint8Array(w * h);
  for (let v = 0; v < h; v++)
    for (let u = 0; u < w; u++) {
      let ok = true;
      for (let dv = -KEEP_OFF; dv <= KEEP_OFF && ok; dv++)
        for (let du = -KEEP_OFF; du <= KEEP_OFF && ok; du++) ok = open(u + du, v + dv);
      room[v * w + u] = ok ? 1 : 0;
    }
  const rect = biggestRect(room, w, h);
  if (!rect || Math.min(rect.w, rect.h) < PARK_LEAST) return null;
  // the longest side kept to PARK_MOST, round the middle
  for (const [at, size] of [
    ['u', 'w'],
    ['v', 'h'],
  ])
    if (rect[size] > PARK_MOST) {
      rect[at] += Math.floor((rect[size] - PARK_MOST) / 2);
      rect[size] = PARK_MOST;
    }
  const inCell = (u0, v0, u1, v1) =>
    Math.floor((X0 + u0) / W) === Math.floor((X0 + u1 - 1) / W) &&
    Math.floor((Y0 + v0) / H) === Math.floor((Y0 + v1 - 1) / H);
  const isRoad = (u, v) => {
    if (u >= 0 && v >= 0 && u < w && v < h) return kinds[v * w + u] === 'road';
    return streetLayout(f, gxOf(u), Y0 + v) === 'road';
  };
  const park = designPark(rect, rng(hs(id)), { open, isRoad, inCell, salt: id });
  // its puddles stay water
  for (let v = rect.v; v < rect.v + rect.h; v++)
    for (let u = rect.u; u < rect.u + rect.w; u++) if (isPuddle(u, v)) park.tiles.set(keyOf(u, v), 'lake');
  return park;
}

// The biggest rectangle of 1s in a grid (w × h), as { u, v, w, h }, or null.
function biggestRect(grid, w, h) {
  const heights = new Array(w).fill(0);
  let best = null;
  for (let v = 0; v < h; v++) {
    for (let u = 0; u < w; u++) heights[u] = grid[v * w + u] ? heights[u] + 1 : 0;
    const stack = [];
    for (let u = 0; u <= w; u++) {
      const ht = u < w ? heights[u] : 0;
      let start = u;
      while (stack.length && stack.at(-1)[1] >= ht) {
        const [at, top] = stack.pop();
        const width = u - at;
        // the squarest of the big ones: a long strip makes a poor park
        const score = Math.min(width, top) * 1000 + width * top;
        if (top && (!best || score > best.score)) best = { u: at, v: v - top + 1, w: width, h: top, score };
        start = at;
      }
      stack.push([start, ht]);
    }
  }
  if (!best) return null;
  const { u, v, w: bw, h: bh } = best;
  return { u, v, w: bw, h: bh };
}

// A smooth line through `points` (Catmull-Rom), a point every SAMPLE tiles; `loop`: back round to the first.
function smooth(points, loop = false) {
  const n = points.length;
  const at = (k) => (loop ? points[mod(k, n)] : points[Math.min(n - 1, Math.max(0, k))]);
  const out = [];
  const last = loop ? n : n - 1;
  for (let k = 0; k < last; k++) {
    const [p0, p1, p2, p3] = [at(k - 1), at(k), at(k + 1), at(k + 2)];
    const steps = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / SAMPLE));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const [t2, t3] = [t * t, t * t * t];
      const c = (i) =>
        0.5 *
        (2 * p1[i] +
          (-p0[i] + p2[i]) * t +
          (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 +
          (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3);
      out.push([c(0), c(1)]);
    }
  }
  out.push(loop ? out[0] : points.at(-1));
  return out;
}

// One park in its rectangle `rect` of the block (tiles from the block's corner): { rect, style, tiles (Map key → kind),
// lines [{ points, width }], pieces [{ kind, u, v, w, h, seed }], things (Map key → { kind: 'bench' | 'lamp', turn }),
// parts (what it has, for a summary) }. `open(u, v)`: open land in the block; `isRoad`; `inCell(u0, v0, u1, v1)`: whether that
// rectangle lies in one cell.
export function designPark(rect, r, { open, isRoad, inCell, salt = 'park' }) {
  const { u: x, v: y, w, h } = rect;
  const tiles = new Map();
  const lines = [];
  const pieces = [];
  const things = new Map();
  const parts = new Set();
  const inside = (u, v) => u >= x && v >= y && u < x + w && v < y + h;
  const kindAt = (u, v) => tiles.get(keyOf(u, v)) ?? (inside(u, v) ? 'lawn' : null);
  const set = (u, v, kind) => inside(u, v) && tiles.set(keyOf(u, v), kind);
  const between = (lo, hi) => lo + r() * (hi - lo);
  const pick = (list) => list[Math.floor(r() * list.length)];
  const [cx, cy] = [x + w / 2 + between(-0.08, 0.08) * w, y + h / 2 + between(-0.08, 0.08) * h];
  const long = w >= h ? 'u' : 'v';
  const style = pick(['loop', 'loop', 'eight', 'meander', 'radial']);
  const plazaR = Math.min(w, h) >= 22 ? between(2.6, 3.6) : 2.2;
  const hasPlaza = style !== 'loop' || r() < 0.8;

  // the walkways
  const add = (points, width, loop = false) => lines.push({ points: smooth(points, loop), width });
  const wobbly = (mx, my, rx, ry, phase = r() * 7, lobes = 2 + Math.floor(r() * 2)) =>
    Array.from({ length: 14 }, (_, k) => {
      const a = (k / 14) * 2 * Math.PI;
      const s = 1 + 0.12 * Math.sin(lobes * a + phase);
      return [mx + Math.cos(a) * rx * s, my + Math.sin(a) * ry * s];
    });
  // a gently bending way from p to q, swinging up to `swing` tiles aside
  const bending = (p, q, swing = between(-2, 2)) => {
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const len = Math.hypot(dx, dy) || 1;
    const [nx, ny] = [-dy / len, dx / len];
    return [p, [p[0] + dx / 3 + nx * swing, p[1] + dy / 3 + ny * swing], [p[0] + (2 * dx) / 3 - nx * swing, p[1] + (2 * dy) / 3 - ny * swing], q]; // prettier-ignore
  };
  const DIR = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  // straight on out of the park from `end` on its side to a road, if one is near over open land: the tiles and its end
  const runOut = (end, side) => {
    const [du, dv] = DIR[side];
    let [u, v] = [Math.floor(end[0]), Math.floor(end[1])];
    const run = [];
    for (let k = 0; k < TO_ROAD; k++) {
      [u, v] = [u + du, v + dv];
      if (isRoad(u, v)) return { run, to: [u + 0.5 - du * 0.5, v + 0.5 - dv * 0.5] };
      if (!open(u, v)) return null;
      run.push([u, v]);
    }
    return null;
  };
  // a way in on the park's side (0 N, 1 E, 2 S, 3 W), not too near its corners, where it leads on to a road if it can
  const edgeOut = (side) => {
    const len = side % 2 ? h : w;
    const want = between(0.3, 0.7) * len;
    const point = (k) =>
      [
        [x + k, y + 0.5],
        [x + w - 0.5, y + k],
        [x + k, y + h - 0.5],
        [x + 0.5, y + k],
      ][side];
    const tries = Array.from({ length: Math.max(0, len - 6) }, (_, k) => k + 3).sort(
      (a, b) => Math.abs(a - want) - Math.abs(b - want),
    );
    for (const k of tries) {
      const end = point(k + 0.5);
      const out = runOut(end, side);
      if (out) {
        doors.set(end, out);
        return end;
      }
    }
    return point(want);
  };
  const doors = new Map(); // the end of a way in → its way out to the road
  const toHub = (p) => {
    const [dx, dy] = [p[0] - cx, p[1] - cy];
    const len = Math.hypot(dx, dy) || 1;
    const r0 = hasPlaza ? plazaR : 0;
    return [cx + (dx / len) * r0, cy + (dy / len) * r0];
  };
  const sides = [0, 1, 2, 3].sort(() => r() - 0.5);
  const entries = [];
  if (style === 'loop') {
    const ring = wobbly(cx, cy, w / 2 - 4, h / 2 - 4);
    add(ring, PATH.main, true);
    const out = 2 + Math.floor(r() * 2);
    for (const side of sides.slice(0, out)) {
      const end = edgeOut(side);
      const near = ring.reduce((a, b) => (Math.hypot(b[0] - end[0], b[1] - end[1]) < Math.hypot(a[0] - end[0], a[1] - end[1]) ? b : a)); // prettier-ignore
      add(bending(near, end, between(-1, 1)), PATH.side);
      entries.push({ end, side });
      if (hasPlaza) add(bending(toHub(near), near, between(-1.5, 1.5)), PATH.side);
    }
  } else if (style === 'eight') {
    const [ax, ay, rx, ry] =
      long === 'u' ? [w / 4 - 0.5, 0, w / 4 - 2.5, h / 2 - 4] : [0, h / 4 - 0.5, w / 2 - 4, h / 4 - 2.5];
    add(wobbly(cx - ax, cy - ay, rx, ry), PATH.main, true);
    add(wobbly(cx + ax, cy + ay, rx, ry), PATH.main, true);
    for (const side of long === 'u' ? [1, 3] : [0, 2]) {
      const end = edgeOut(side);
      const sign = side === 1 || side === 2 ? 1 : -1;
      const near = long === 'u' ? [cx + sign * (ax + rx), cy] : [cx, cy + sign * (ay + ry)];
      add(bending(near, end, between(-1, 1)), PATH.side);
      entries.push({ end, side });
    }
  } else if (style === 'meander') {
    for (const [s0, s1, width] of [
      [long === 'u' ? 3 : 0, long === 'u' ? 1 : 2, PATH.main],
      [long === 'u' ? 0 : 3, long === 'u' ? 2 : 1, PATH.side],
    ]) {
      const [p, q] = [edgeOut(s0), edgeOut(s1)];
      const waves = 1 + Math.floor(r() * 2);
      const amp = between(2.5, 4.5) * (r() < 0.5 ? 1 : -1);
      const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
      const len = Math.hypot(dx, dy) || 1;
      const [nx, ny] = [-dy / len, dx / len];
      const pts = Array.from({ length: 9 }, (_, k) => {
        const t = k / 8;
        const off = Math.sin(t * Math.PI * 2 * waves) * amp * Math.sin(t * Math.PI);
        // through the hub at the middle
        const [bx, by] = [p[0] + dx * t, p[1] + dy * t];
        const pull = Math.sin(t * Math.PI);
        return [
          bx + nx * off + (cx - (p[0] + q[0]) / 2) * pull,
          by + ny * off + (cy - (p[1] + q[1]) / 2) * pull,
        ];
      });
      add(pts, width);
      entries.push({ end: p, side: s0 }, { end: q, side: s1 });
    }
  } else {
    const spokes = 3 + Math.floor(r() * 3);
    for (const side of sides.concat(sides).slice(0, spokes)) {
      const end = edgeOut(side);
      add(bending(toHub(end), end, between(-2.5, 2.5)), PATH.side);
      entries.push({ end, side });
    }
    add(wobbly(cx, cy, Math.min(w, h) / 2 - 6, Math.min(w, h) / 2 - 6), PATH.side, true);
  }
  if (hasPlaza) parts.add('plaza');

  // the ways out: on from each way's end at the park's side, straight to the road beyond
  for (const { end } of entries) {
    const out = doors.get(end);
    if (!out) continue;
    lines.push({ points: [end, out.to], width: PATH.side, out: true });
    for (const [a, b] of out.run) tiles.set(keyOf(a, b), 'path');
  }

  // walkway tiles: within half a walkway of a middle line
  for (const { points, width } of lines)
    for (const [px, py] of points) {
      const reach = width / 2 + 0.15;
      for (let v = Math.floor(py - reach - 0.5); v <= Math.ceil(py + reach); v++)
        for (let u = Math.floor(px - reach - 0.5); u <= Math.ceil(px + reach); u++)
          if (Math.hypot(u + 0.5 - px, v + 0.5 - py) <= reach && inside(u, v)) tiles.set(keyOf(u, v), 'path');
    }
  parts.add('walkways');

  // the plaza, and its fountain if it fits in one cell
  if (hasPlaza) {
    for (let v = Math.floor(cy - plazaR); v <= Math.ceil(cy + plazaR); v++)
      for (let u = Math.floor(cx - plazaR); u <= Math.ceil(cx + plazaR); u++)
        if (Math.hypot(u + 0.5 - cx, v + 0.5 - cy) <= plazaR) set(u, v, 'plaza');
    const [fw, fh] = PIECES.bigFountain.size;
    const size = plazaR >= 3 ? fw : 3;
    const [u0, v0] = [Math.round(cx - size / 2), Math.round(cy - size / 2)];
    if (
      r() < 0.85 &&
      inCell(u0, v0, u0 + size, v0 + size) &&
      [...cellsOf(u0, v0, size, size)].every(([u, v]) => kindAt(u, v) === 'plaza')
    ) {
      pieces.push({
        kind: 'bigFountain',
        u: u0,
        v: v0,
        w: size,
        h: Math.min(size, fh),
        seed: salt + ':fountain',
      });
      parts.add('fountain');
    }
  }

  // how far each tile of the park is from the walkways and the plaza
  const far = distances(x, y, w, h, (u, v) => ['path', 'plaza'].includes(kindAt(u, v)));
  const farAt = (u, v) => (inside(u, v) ? far[(v - y) * w + (u - x)] : 0);
  const isFree = (u, v) => kindAt(u, v) === 'lawn';
  const fromEdge = (u, v) => Math.min(u - x, v - y, x + w - 1 - u, y + h - 1 - v);

  // a lake where the land is furthest from the walkways
  if (Math.min(w, h) >= 18 && r() < 0.7) {
    const spots = cellsOf(x, y, w, h).filter(([u, v]) => farAt(u, v) >= 4 && fromEdge(u, v) >= 4);
    if (spots.length) {
      const most = Math.max(...spots.map(([u, v]) => farAt(u, v)));
      const best = spots.filter(([u, v]) => farAt(u, v) >= most - 1);
      const [lu, lv] = pick(best);
      const most2 = Math.min(most, fromEdge(lu, lv) - 1);
      const [rx, ry] = [between(0.75, 1.05), between(0.75, 1.05)].map((k) => Math.min(9, k * (most2 - 1))); // prettier-ignore
      const lake = [];
      for (const [u, v] of cellsOf(lu - 10, lv - 10, 21, 21)) {
        if (!isFree(u, v) || farAt(u, v) < 2 || fromEdge(u, v) < 2) continue;
        const wob = 0.85 + 0.3 * noise(salt + ':lake', u, v, 4);
        if (Math.hypot((u - lu) / rx, (v - lv) / ry) <= wob) lake.push([u, v]);
      }
      if (lake.length >= 10) {
        for (const [u, v] of lake) set(u, v, 'lake');
        parts.add('lake');
      }
    }
  }

  // a playground and a gazebo beside a walkway, each in one cell
  const besidePath = (u0, v0, pw, ph) =>
    cellsOf(u0, v0, pw, ph).some(([u, v]) =>
      DIR.some(([du, dv]) => ['path', 'plaza'].includes(kindAt(u + du, v + dv))),
    );
  const place = (kind, chance, tile) => {
    if (r() >= chance) return;
    for (const [pw, ph] of [PIECES[kind].size, [...PIECES[kind].size].reverse()]) {
      const spots = [];
      for (let v0 = y + 1; v0 + ph <= y + h - 1; v0++)
        for (let u0 = x + 1; u0 + pw <= x + w - 1; u0++) {
          if (!inCell(u0, v0, u0 + pw, v0 + ph)) continue;
          const all = cellsOf(u0, v0, pw, ph);
          if (!all.every(([u, v]) => isFree(u, v)) || !besidePath(u0, v0, pw, ph)) continue;
          spots.push([u0, v0]);
        }
      if (!spots.length) continue;
      const [u0, v0] = pick(spots);
      for (const [u, v] of cellsOf(u0, v0, pw, ph)) set(u, v, tile);
      pieces.push({ kind, u: u0, v: v0, w: pw, h: ph, seed: `${salt}:${kind}` });
      parts.add(kind);
      return;
    }
  };
  place('playground', 0.75, 'play');
  place('gazebo', 0.45, 'deck');

  // a small wood or two, away from the walkways
  if (r() < 0.8) {
    const spots = cellsOf(x, y, w, h).filter(([u, v]) => isFree(u, v) && farAt(u, v) >= 2.5);
    for (let n = 0; n < 1 + Math.floor(r() * 2) && spots.length; n++) {
      const [gu, gv] = pick(spots);
      const reach = between(3.5, 7);
      for (const [u, v] of cellsOf(
        Math.floor(gu - reach),
        Math.floor(gv - reach),
        Math.ceil(2 * reach) + 1,
        Math.ceil(2 * reach) + 1,
      )) {
        // prettier-ignore
        if (!isFree(u, v) || farAt(u, v) < 2) continue;
        if (DIR.some(([du, dv]) => kindAt(u + du, v + dv) === 'lake')) continue; // the shore stays open
        const wob = 0.75 + 0.5 * noise(salt + ':wood', u, v, 3);
        if (Math.hypot(u - gu, v - gv) <= reach * wob) set(u, v, 'grove');
      }
      parts.add('wood');
    }
  }

  // flower beds round the plaza, and here and there by a walkway
  if (hasPlaza)
    for (const [u, v] of cellsOf(
      Math.floor(cx - plazaR - 2),
      Math.floor(cy - plazaR - 2),
      Math.ceil(2 * plazaR) + 5,
      Math.ceil(2 * plazaR) + 5,
    )) {
      // prettier-ignore
      const d = Math.hypot(u + 0.5 - cx, v + 0.5 - cy);
      if (isFree(u, v) && d > plazaR && d <= plazaR + 1.3) set(u, v, 'bed');
    }
  for (let n = 0; n < 3 + Math.floor(r() * 4); n++) {
    const [u, v] = [x + 1 + Math.floor(r() * (w - 3)), y + 1 + Math.floor(r() * (h - 3))];
    const two = cellsOf(u, v, 2, 2);
    if (two.every(([a, b]) => isFree(a, b) && farAt(a, b) >= 1 && farAt(a, b) <= 2.5)) for (const [a, b] of two) set(a, b, 'bed'); // prettier-ignore
  }
  parts.add('flower beds');

  // benches facing the walkways, lamps across from them
  const putThing = (u, v, kind, facing) => {
    if (!isFree(u, v) || things.has(keyOf(u, v))) return false;
    const near = [...things.keys()].some((k) => {
      const [tu, tv] = [k % KEY, Math.floor(k / KEY)];
      return Math.abs(tu - u) <= 1 && Math.abs(tv - v) <= 1;
    });
    if (near) return false;
    things.set(keyOf(u, v), { kind, turn: turnToward(facing) });
    return true;
  };
  for (const { points, width, out } of lines) {
    if (out) continue;
    let [walked, bench, lamp, side] = [0, BENCH_EVERY / 2, LAMP_EVERY / 2 + 2, r() < 0.5 ? 1 : -1];
    for (let k = 1; k < points.length; k++) {
      const [a, b] = [points[k - 1], points[k]];
      const step = Math.hypot(b[0] - a[0], b[1] - a[1]);
      walked += step;
      if (!step) continue;
      const [nx, ny] = [-(b[1] - a[1]) / step, (b[0] - a[0]) / step];
      const off = width / 2 + 0.7;
      if (walked >= bench) {
        const [u, v] = [Math.floor(b[0] + nx * off * side), Math.floor(b[1] + ny * off * side)];
        if (putThing(u, v, 'bench', [-nx * side, -ny * side])) [bench, side] = [walked + BENCH_EVERY, -side];
      }
      if (walked >= lamp) {
        const [u, v] = [Math.floor(b[0] - nx * off * side), Math.floor(b[1] - ny * off * side)];
        if (putThing(u, v, 'lamp', [nx * side, ny * side])) lamp = walked + LAMP_EVERY;
      }
    }
  }
  if (hasPlaza)
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * 2 * Math.PI + 0.3;
      const [u, v] = [
        Math.floor(cx + Math.cos(a) * (plazaR + 1)),
        Math.floor(cy + Math.sin(a) * (plazaR + 1)),
      ];
      putThing(u, v, k % 2 ? 'lamp' : 'bench', [cx - u - 0.5, cy - v - 0.5]);
    }
  // by the lake, facing the water, and by the playground
  for (const [u, v] of cellsOf(x, y, w, h).sort(() => r() - 0.5)) {
    const water = DIR.find(([du, dv]) => kindAt(u + du, v + dv) === 'lake');
    if (water && [...things.values()].filter((t) => t.lake).length < 3 && putThing(u, v, 'bench', water))
      things.get(keyOf(u, v)).lake = true;
  }
  parts.add('benches');
  parts.add('lamps');
  return { rect, style, tiles, lines, pieces, things, parts: [...parts] };
}

// The tiles of a rectangle, as [u, v].
function cellsOf(u0, v0, w, h) {
  const out = [];
  for (let v = v0; v < v0 + h; v++) for (let u = u0; u < u0 + w; u++) out.push([u, v]);
  return out;
}

// How far each tile of a rectangle is from the nearest tile `isFrom` says (tiles, eight ways round), at most 99.
function distances(x, y, w, h, isFrom) {
  const far = new Float32Array(w * h).fill(99);
  const queue = [];
  for (let v = 0; v < h; v++)
    for (let u = 0; u < w; u++)
      if (isFrom(x + u, y + v)) {
        far[v * w + u] = 0;
        queue.push(v * w + u);
      }
  // two sweeps (chamfer distance): near enough to the real distance for placing things
  const pass = (order) => {
    for (const i of order) {
      const [u, v] = [i % w, Math.floor(i / w)];
      for (const [du, dv, c] of [
        [-1, 0, 1],
        [0, -1, 1],
        [-1, -1, 1.4],
        [1, -1, 1.4],
        [1, 0, 1],
        [0, 1, 1],
        [1, 1, 1.4],
        [-1, 1, 1.4],
      ]) {
        // prettier-ignore
        const [a, b] = [u + du, v + dv];
        if (a < 0 || b < 0 || a >= w || b >= h) continue;
        far[i] = Math.min(far[i], far[b * w + a] + c);
      }
    }
  };
  const all = Array.from({ length: w * h }, (_, i) => i);
  pass(all);
  pass(all.reverse());
  pass(all.reverse());
  return far;
}

// The quarter turns (featureCubes `turn`) that face a bench toward [dx, dy]: 0 north, 1 west, 2 south, 3 east.
function turnToward([dx, dy]) {
  if (Math.abs(dy) >= Math.abs(dx)) return dy < 0 ? 0 : 2;
  return dx < 0 ? 1 : 3;
}

// Whether a ground tile is plain open land that a park may take.
const isPlain = (cell) =>
  cell?.n === NAMES.grass &&
  !cell.tex &&
  !cell.crop &&
  !cell.camp &&
  !cell.ruin &&
  !cell.noPlant &&
  !cell.corner &&
  !cell.cable &&
  !cell.headroom;

// Lays the parks reaching into a cell (its seed) on its ground `g`: each park tile gets `park` (PARK_TILES) and its look;
// a walkway is lawn under the concrete drawn over it (parkPathBoxes), level like the plaza and the playground; a lake
// is water; the corner tile of a piece gets `parkPiece`, the tile of a bench or lamp `parkThing`. Only plain open land is
// taken: a piece needs all its tiles. `look` gives the water's and the lawn's colours.
export function addParks(g, seed, look, civ) {
  if (civ === null || civ === undefined) return g;
  const f = realFrame(seed);
  if (!f.wrap || !isWindow(f.base)) return g;
  const rows = g.length / W;
  const found = parksIn(seed, rows);
  if (!found.length) return g;
  const out = g.slice();
  const lawn = (cell) => ({ ...cell, tex: NAMES.grass });
  const hasWater = !look.liquid || look.liquid === 'water';
  for (const { X0, Y0, park } of found) {
    const local = (u, v) => [X0 + u - f.ox, Y0 + v - f.gy0];
    const at = (u, v) => {
      const [x, y] = local(u, v);
      return x >= 0 && y >= 0 && x < W && y < rows ? y * W + x : -1;
    };
    // the pieces first: those that find room keep their tiles
    const held = new Set();
    for (const piece of park.pieces) {
      const idx = cellsOf(piece.u, piece.v, piece.w, piece.h).map(([u, v]) => at(u, v));
      if (idx.some((i) => i < 0)) continue; // in the cell next door
      if (!idx.every((i) => isPlain(out[i]))) continue;
      idx.forEach((i) => held.add(i));
      const [i0] = idx;
      out[i0] = { ...out[i0], parkPiece: { kind: piece.kind, w: piece.w, h: piece.h, seed: piece.seed } };
    }
    for (const [k, kind] of park.tiles) {
      const i = at(k % KEY, Math.floor(k / KEY));
      if (i < 0) continue;
      const cell = out[i];
      if (!isPlain(cell)) continue;
      if (['play', 'deck'].includes(kind) && !held.has(i)) {
        out[i] = { ...cell, park: 'lawn' };
        continue;
      }
      out[i] = parkTile(cell, kind, look, hasWater, lawn);
    }
    // the rest of the rectangle is lawn
    for (const [u, v] of cellsOf(park.rect.u, park.rect.v, park.rect.w, park.rect.h)) {
      const i = at(u, v);
      if (i >= 0 && isPlain(out[i]) && !out[i].park) out[i] = { ...out[i], park: 'lawn' };
    }
    for (const [k, thing] of park.things) {
      const i = at(k % KEY, Math.floor(k / KEY));
      if (i < 0 || out[i].park !== 'lawn' || out[i].parkPiece) continue;
      out[i] = { ...out[i], parkThing: { kind: thing.kind, turn: thing.turn }, noPlant: true };
    }
  }
  return out;
}

function parkTile(cell, kind, look, hasWater, lawn) {
  switch (kind) {
    case 'path':
      return { ...lawn(cell), park: 'path', noPlant: true, label: 'park walkway' };
    case 'plaza':
      return {
        ...cell,
        tex: 'stone',
        c: PARK_COLOURS.plaza,
        park: 'plaza',
        noPlant: true,
        label: 'park plaza',
      };
    case 'play':
      return {
        ...cell,
        tex: 'plain',
        c: PARK_COLOURS.rubber,
        park: 'play',
        noPlant: true,
        label: 'playground',
      };
    case 'deck':
      return { ...cell, tex: 'stone', c: PARK_COLOURS.deck, park: 'deck', noPlant: true, label: 'gazebo' };
    case 'lake':
      return hasWater
        ? { ...cell, n: NAMES.water, c: look.water, park: 'lake', noTree: true } // no label: a labelled water is the sea's
        : { ...cell, park: 'lawn' };
    case 'grove':
      return { ...cell, park: 'grove' };
    case 'bed':
      return { ...cell, park: 'bed', noTree: true };
    default:
      return { ...cell, park: 'lawn' };
  }
}

// The walkways of the parks on a cell as flat strips of concrete with a kerb-coloured edge, like windingBoxes: { x, y, z, w,
// h, d, yaw, mat, c } in the cell's tiles. Only where the cell has a walkway (`g`), or `past` tiles out from its edges.
const TOP = 0.025;
const EDGE = 0.012;
export function parkPathBoxes(g, seed, { past = 0, rise = TOP } = {}) {
  if (!g.some((cell) => cell.park === 'path')) return [];
  const f = realFrame(seed);
  const rows = g.length / W;
  const out = [];
  for (const { X0, Y0, park } of parksIn(seed, rows, past + 2))
    for (const { points, width } of park.lines)
      for (let k = 1; k < points.length; k++) {
        const [a, b] = [points[k - 1], points[k]];
        const [x, z] = [X0 + (a[0] + b[0]) / 2 - f.ox, Y0 + (a[1] + b[1]) / 2 - f.gy0];
        if (x < -past || z < -past || x >= W + past || z >= rows + past) continue;
        const [tx, tz] = [Math.floor(x), Math.floor(z)];
        if (tx >= 0 && tz >= 0 && tx < W && tz < rows && !['path', 'plaza'].includes(g[tz * W + tx].park))
          continue;
        const [long, yaw] = [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.atan2(b[1] - a[1], b[0] - a[0])];
        if (!long) continue;
        out.push({
          x,
          z,
          y: 0,
          w: long + 0.25,
          h: rise - EDGE,
          d: width + 0.3,
          yaw,
          mat: 'stone',
          c: PARK_COLOURS.kerb,
        });
        out.push({
          x,
          z,
          y: rise - EDGE,
          w: long + 0.2,
          h: EDGE,
          d: width,
          yaw,
          mat: 'plain',
          c: PARK_COLOURS.concrete,
        });
      }
  return out;
}

// What a cell's parks hold, for a summary: { parks, lakes, fountains, playgrounds, gazebos, woods }.
export function parkSummary(seed, rows = H) {
  const found = parksIn(seed, rows);
  const has = (what) => found.filter(({ park }) => park.parts.includes(what)).length;
  return {
    parks: found.length,
    lakes: has('lake'),
    fountains: has('fountain'),
    playgrounds: has('playground'),
    gazebos: has('gazebo'),
    woods: has('wood'),
    styles: found.map(({ park }) => park.style),
  };
}

// The pieces on a cell's ground as structures, like streetRuins: [{ kind, rect, cubes, movers }]. Cubes are { x, y, z, s,
// mat, c }: middle (x, z) in the cell's tiles, bottom y in blocks.
export function streetParkPieces(g, seed) {
  const out = [];
  g.forEach((cell, i) => {
    if (!cell.parkPiece) return;
    const [x, y] = [i % W, Math.floor(i / W)];
    const { kind, w, h } = cell.parkPiece;
    const r = rng(hs(`${landName(seed)}:${cell.parkPiece.seed}`));
    out.push({ kind, rect: { x, y, w, h }, cubes: pieceCubes(kind, x, y, w, h, r, cell), movers: [] });
  });
  return out;
}

const STONE = '#cfc8b8';
const PAINT = ['#d23c3c', '#f0b429', '#2f7fd0', '#3fae5a'];
// The cubes of one piece with its corner at tile (x, y), `w` × `h` tiles. `cell`: its corner tile (water colour).
export function pieceCubes(kind, x, y, w, h, r, cell = {}) {
  const cubes = [];
  const put = (px, py, pz, s, mat, c) => cubes.push({ x: x + px, y: py, z: y + pz, s, mat, c });
  // a column of cubes of size s from y0 up to y1, its middle at (px, pz)
  const column = (px, pz, y0, y1, s, mat, c) => {
    for (let py = y0; py < y1 - 1e-6; py += s) put(px, py, pz, s, mat, c);
  };
  // a row of cubes from (ax, az) to (bx, bz) at height py
  const row = (ax, az, bx, bz, py, s, mat, c) => {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / s));
    for (let k = 0; k <= n; k++) put(ax + ((bx - ax) * k) / n, py, az + ((bz - az) * k) / n, s, mat, c);
  };
  const paint = () => PAINT[Math.floor(r() * PAINT.length)];
  if (kind === 'bigFountain') {
    // a round basin two stones high, water in it, and a pedestal with a bowl and a spout in the middle
    const [mx, mz] = [w / 2, h / 2];
    const R = Math.min(w, h) / 2 - 0.2;
    const water = cell.water ?? '#3f7fbf';
    for (let a = 0; a < 2 * Math.PI; a += 0.25 / R) {
      const [px, pz] = [mx + Math.cos(a) * R, mz + Math.sin(a) * R];
      put(px, 0, pz, 0.25, 'stone', STONE);
      put(px, 0.25, pz, 0.25, 'stone', STONE);
    }
    for (let pz = 0.25; pz < h; pz += 0.5)
      for (let px = 0.25; px < w; px += 0.5)
        if (Math.hypot(px - mx, pz - mz) < R - 0.35) put(px, 0, pz, 0.5, NAMES.water, water);
    column(mx, mz, 0, 1.25, 0.5, 'stone', STONE);
    for (const [dx, dz] of [
      [-0.5, -0.5],
      [0, -0.5],
      [0.5, -0.5],
      [-0.5, 0],
      [0.5, 0],
      [-0.5, 0.5],
      [0, 0.5],
      [0.5, 0.5],
    ])
      // prettier-ignore
      put(mx + dx, 1.25, mz + dz, 0.25, 'stone', STONE);
    put(mx, 1.25, mz, 0.25, NAMES.water, water);
    column(mx, mz, 1.5, 2, 0.25, 'stone', STONE);
    put(mx, 2, mz, 0.25, NAMES.water, water);
  } else if (kind === 'playground') {
    const wide = w >= h; // the long way
    const at = (along, across) => (wide ? [along, across] : [across, along]);
    const [L, S] = wide ? [w, h] : [h, w];
    // a swing set: A-frames at both ends, a beam, two seats on chains
    const swing = paint();
    for (const along of [0.6, 2.4])
      for (const d of [-0.35, 0.35]) {
        const [px, pz] = at(along, 1 + d);
        column(px, pz, 0, 1.5, 0.125, 'metal', swing);
      }
    const [b0x, b0z] = at(0.6, 1);
    const [b1x, b1z] = at(2.4, 1);
    row(b0x, b0z, b1x, b1z, 1.5, 0.125, 'metal', swing);
    for (const along of [1.15, 1.85]) {
      for (const d of [-0.15, 0.15]) {
        const [px, pz] = at(along + d, 1);
        column(px, pz, 0.45, 1.5, 0.0625, 'metal', '#3a3f48');
      }
      const [sx, sz] = at(along, 1);
      put(sx - 0.0625, 0.375, sz, 0.125, 'plaster', '#2a2a2a');
      put(sx + 0.0625, 0.375, sz, 0.125, 'plaster', '#2a2a2a');
    }
    // a slide: a ladder up to a platform, the chute stepping down
    const slide = paint();
    const [lx, lz] = at(L - 2.2, S - 1.3);
    for (const d of [-0.2, 0.2])
      column(lx + (wide ? 0 : d), lz + (wide ? d : 0), 0, 1.25, 0.125, 'metal', '#3a3f48');
    for (let py = 0.25; py < 1.25; py += 0.25) put(lx, py, lz, 0.125, 'metal', '#3a3f48');
    put(lx + (wide ? 0.25 : 0), 1.0, lz + (wide ? 0 : 0.25), 0.25, 'plaster', slide);
    for (let k = 0; k < 6; k++) {
      const [px, pz] = at(L - 2.2 + 0.5 + k * 0.25, S - 1.3);
      put(px, Math.max(0, 1.0 - (k + 1) * 0.17), pz, 0.25, 'plaster', slide);
    }
    // a climbing frame: a cube of bars
    const climb = paint();
    const [fx, fz] = at(L - 1.6, 1.0);
    for (const dx of [-0.45, 0.45])
      for (const dz of [-0.45, 0.45]) column(fx + dx, fz + dz, 0, 1.0, 0.125, 'metal', climb);
    for (const py of [0.5, 1.0])
      for (const d of [-0.45, 0.45]) {
        row(fx - 0.45, fz + d, fx + 0.45, fz + d, py, 0.125, 'metal', climb);
        row(fx + d, fz - 0.45, fx + d, fz + 0.45, py, 0.125, 'metal', climb);
      }
    // a sandpit with a wooden edge
    const [px0, pz0] = at(0.4, S - 1.9);
    for (let k = 0; k < 6; k++)
      for (let j = 0; j < 6; j++) {
        const isEdge = k === 0 || j === 0 || k === 5 || j === 5;
        put(
          px0 + k * 0.25 + 0.125,
          0,
          pz0 + j * 0.25 + 0.125,
          0.25,
          isEdge ? BARK : NAMES.sand,
          isEdge ? '#8a5a34' : '#e3cf8f',
        );
      }
    // a seesaw
    const see = paint();
    const [qx, qz] = at(L / 2 + 0.2, S - 0.9);
    put(qx, 0, qz, 0.25, 'metal', '#3a3f48');
    for (let k = -3; k <= 3; k++) {
      const [ex, ez] = wide ? [qx + k * 0.25, qz] : [qx, qz + k * 0.25];
      put(ex, 0.25 + k * 0.03, ez, 0.125, 'plaster', see);
    }
  } else if (kind === 'gazebo') {
    // a round-ish pavilion: a raised floor, six posts and a stepped roof
    const [mx, mz] = [w / 2, h / 2];
    const roof = ['#7a4a3a', '#4a6a5a', '#5a5a7a'][Math.floor(r() * 3)];
    for (let pz = 0.25; pz < h; pz += 0.5)
      for (let px = 0.25; px < w; px += 0.5)
        if (Math.hypot(px - mx, pz - mz) < 1.35) put(px, 0, pz, 0.5, BARK, '#b89a6a');
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * 2 * Math.PI;
      column(mx + Math.cos(a) * 1.15, mz + Math.sin(a) * 1.15, 0.5, 1.75, 0.125, 'plaster', '#f4f1e8');
    }
    for (const [ring, py, s] of [
      [1.4, 1.75, 0.5],
      [0.9, 2.25, 0.5],
      [0.4, 2.75, 0.25],
    ]) {
      // prettier-ignore
      for (let pz = s / 2; pz < h; pz += s)
        for (let px = s / 2; px < w; px += s)
          if (Math.hypot(px - mx, pz - mz) < ring) put(px, py, pz, s, 'rooftile', roof);
    }
  }
  return cubes;
}
