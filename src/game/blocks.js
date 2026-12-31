// What town parks (urbanParks.js) and sports venues (venues.js) share: where a cell lies in its planet, and the open land in
// the middle of a block of the plain road grid. Each is worked out from the planet's own layout (world.js streetLayout), in
// tiles from the block's corner, so every cell and street that sees a block sees the same. No DOM; nothing here is saved.
import {
  W,
  SPAN,
  streetFrame,
  streetLayout,
  isWindow,
  landCell,
  cellRow,
  plainBase,
  roadPos,
} from './world.js';

// The planet-wide frame of a cell: its window's base, where its tiles lie in the window (gx0, gy0), its real first
// column (`ox`, planet-wide), how far the real columns are from the window's (`offset`), and the name and width of the
// planet for numbering blocks the same from every window.
export function realFrame(seed) {
  const frame = streetFrame(seed);
  const { base, gx0, gy0 } = frame;
  if (!isWindow(base)) return { ...frame, ox: gx0, offset: 0, name: base, round: W * W };
  const { col } = landCell(base, cellRow(base, gy0) * W + gx0 / W);
  return { ...frame, ox: col * W, offset: col * W - gx0, name: plainBase(base), round: W * W * SPAN };
}

// What each tile of block (a, b) is on the planet's layout ('grass', 'road', 'bld', 'water', 'winding'…): { X0, Y0 (the
// block's corner, real tiles), w, h, kinds, gxOf (the window's column of block column u) }. Kept for the last blocks asked.
const blocks = new Map();
export function blockKinds(f, a, b) {
  const key = `${f.base}|${a},${b}`;
  if (blocks.has(key)) return blocks.get(key);
  const [X0, X1] = [roadPos(a, 'x'), roadPos(a + 1, 'x')];
  const [Y0, Y1] = [roadPos(b, 'y'), roadPos(b + 1, 'y')];
  const [w, h] = [X1 - X0, Y1 - Y0];
  const gxOf = (u) => X0 + u - f.offset;
  const kinds = new Array(w * h);
  for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) kinds[v * w + u] = streetLayout(f, gxOf(u), Y0 + v);
  const out = { X0, Y0, w, h, kinds, gxOf };
  if (blocks.size > 300) blocks.delete(blocks.keys().next().value);
  blocks.set(key, out);
  return out;
}

// The biggest rectangle of 1s in a grid (w × h), as { u, v, w, h }, or null: the squarest of the big ones, as a long
// strip makes a poor park or pitch.
export function biggestRect(grid, w, h) {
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

// The grid of tiles of a block that are open land `keep` tiles from anything else (1) or not (0). `open(u, v)` says which are.
export function roomOf(w, h, open, keep) {
  const room = new Uint8Array(w * h);
  for (let v = 0; v < h; v++)
    for (let u = 0; u < w; u++) {
      let ok = true;
      for (let dv = -keep; dv <= keep && ok; dv++)
        for (let du = -keep; du <= keep && ok; du++) ok = open(u + du, v + dv);
      room[v * w + u] = ok ? 1 : 0;
    }
  return room;
}
