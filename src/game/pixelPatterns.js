// Pixel art as data: 64×64 tile textures and 16×24 character sprites, Terraria-style. No DOM.
// Each function returns an array of '#rrggbb' colours (null = transparent), row by row; ui/pixelArt.js paints them.
import { NAMES, hs, rng } from './world.js';

export const TILE = 64; // block textures: four times the old 16 px, for finer detail up close
export const SPRITE_W = 16;
export const SPRITE_H = 24;
export const VARIANTS = 3; // each tile kind has 3 looks so a field of grass doesn't repeat

const DIRT = '#7a5230';
const STONE = '#8a8a8a';
const GLASS = '#a9d8f5';
export const GLASS_LIT = '#ffd98a';
export const LAMP_GLASS = '#ffe08a'; // a lamp's head: glass in this colour lights up after dark
const SILL = '#c9c2b5';
const SKINS = ['#f1c9a0', '#e0ac7e', '#c68a5c', '#8d5a3b', '#5e3a24'];
const HAIRS = ['#2b1d14', '#5a3a22', '#a8642c', '#d9b25f', '#e8e2d0', '#6b2c2c', '#3a3f6b'];
export const PANTS = '#3b3f58';
export const BOOTS = '#4a3426';
export const OUTLINE = '#1b1612';
export const HURT = '#ff3030';

const clampByte = (v) => Math.max(0, Math.min(255, Math.round(v)));
const toHex = (r, g, b) =>
  '#' + ((1 << 24) | (clampByte(r) << 16) | (clampByte(g) << 8) | clampByte(b)).toString(16).slice(1);
const parts = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

// Brightness × f, clamped. Only for '#rrggbb' colours (every tile, faction and custom colour is one).
export function shade(c, f) {
  const [r, g, b] = parts(c);
  return toHex(r * f, g * f, b * f);
}

// Which of the VARIANTS a map tile uses; fixed per position so the map doesn't flicker.
export const tileVariant = (x, y) => hs('v' + x + ',' + y) % VARIANTS;

const T = TILE;
const S = TILE / 16; // one cell of the old 16-grid
// Patterns are laid out on the 32-grid: u(n) places a position or size from it. Lines (mortar, cracks, frames,
// grille slats) stay 1 px thin and specks stay single pixels, so the bigger texture gains detail instead of
// only growing. Counts of scattered specks grow with the area (AREA).
const U = TILE / 32;
const u = (n) => Math.round(n * U);
const AREA = U * U;

function canvas(fill) {
  const px = new Array(T * T).fill(fill);
  const set = (x, y, c) => {
    if (x >= 0 && x < T && y >= 0 && y < T) px[y * T + x] = c;
  };
  const get = (x, y) => px[Math.min(T - 1, Math.max(0, y)) * T + Math.min(T - 1, Math.max(0, x))];
  const rect = (x0, y0, w, h, c) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) set(x, y, c);
  };
  return { px, set, get, rect };
}

// Base colour, blotched in soft patches (a coarse grid of shades) with darker and lighter specks on top: the start
// of most patterns. Patches keep a big surface from looking like flat noise.
function speckled(base, r, amount = 0.3, dark = 0.86, light = 1.12, patch = 0.06) {
  const t = canvas(base);
  const cell = T / 4;
  const blotch = Array.from({ length: (T / cell + 1) ** 2 }, () => 1 + (r() - 0.5) * 2 * patch);
  const at = (x, y) => {
    // bilinear between the patch corners
    const gx = x / cell,
      gy = y / cell;
    const x0 = Math.floor(gx),
      y0 = Math.floor(gy);
    const fx = gx - x0,
      fy = gy - y0;
    const n = T / cell + 1;
    const c = (i, j) => blotch[Math.min(n - 1, j) * n + Math.min(n - 1, i)];
    return (
      c(x0, y0) * (1 - fx) * (1 - fy) +
      c(x0 + 1, y0) * fx * (1 - fy) +
      c(x0, y0 + 1) * (1 - fx) * fy +
      c(x0 + 1, y0 + 1) * fx * fy
    );
  };
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      const v = r();
      const f = v < amount / 2 ? dark : v < amount ? light : 1;
      t.set(x, y, shade(base, f * at(x, y)));
    }
  return t;
}

// A wandering line of darker pixels: cracks in rock, asphalt and ice, with a lighter lip on one side.
function crack(t, r, colour, steps, lip = null) {
  let x = Math.floor(r() * T);
  let y = Math.floor(r() * T);
  for (let i = 0; i < steps; i++) {
    t.set(x, y, colour);
    if (lip) t.set(x + 1, y, lip);
    x += Math.floor(r() * 3) - 1;
    y += r() < 0.65 ? 1 : 0;
  }
}

// A small lit stone or pebble: light top-left, dark bottom-right.
function pebble(t, x, y, w, h, base) {
  t.rect(x, y, w, h, base);
  for (let i = 0; i < w; i++) {
    t.set(x + i, y, shade(base, 1.25));
    t.set(x + i, y + h - 1, shade(base, 0.7));
  }
  for (let j = 0; j < h; j++) t.set(x + w - 1, y + j, shade(base, 0.78));
}

function grassTop(base, r, variant) {
  const t = speckled(base, r, 0.35, 0.86, 1.12, 0.08);
  for (let i = 0; i < 70 * AREA; i++) {
    const x = Math.floor(r() * T);
    const y = Math.floor(r() * (T - u(2)));
    const tall = u(2) + Math.floor(r() * u(2));
    for (let k = 0; k < tall; k++) t.set(x, y + k, shade(base, k === 0 ? 1.3 : 1.12)); // a blade, lit at its tip
    t.set(x + 1, y + tall - 1, shade(base, 0.8)); // its shadow
  }
  if (variant === 2)
    for (const [fx, fy, c] of [
      [8, 10, '#f4d35e'],
      [22, 20, '#f7f3e8'],
      [26, 7, '#e85a5a'],
    ]) {
      const x = u(fx),
        y = u(fy);
      t.rect(x - 1, y, 4, 2, c); // a flower: four petals round a lit centre, with a shadow under it
      t.rect(x, y - 1, 2, 4, c);
      t.set(x, y, shade(c, 1.15));
      t.set(x + 1, y + 1, '#f4d35e');
      t.rect(x, y + 3, 2, 1, shade(base, 0.7));
    }
  return t;
}

function soil(r) {
  const t = speckled(DIRT, r, 0.4, 0.78, 1.18, 0.1);
  for (let i = 0; i < 4 * U; i++)
    pebble(
      t,
      Math.floor(r() * u(28)),
      u(6) + Math.floor(r() * u(24)),
      u(3) + Math.floor(r() * u(2)),
      u(2),
      STONE,
    );
  for (let i = 0; i < 2 * U; i++) crack(t, r, shade(DIRT, 0.62), u(8)); // roots and seams
  return t;
}

// Grass block side: a jagged green edge with hanging blades over dirt.
function grassSide(base, r) {
  const t = soil(r);
  for (let x = 0; x < T; x++) {
    const depth = u(6) + (r() < 0.5 ? u(2) : 0) + (r() < 0.15 ? u(2) : 0);
    for (let y = 0; y < depth; y++)
      t.set(x, y, shade(base, y >= depth - 1 ? 0.78 : r() < 0.2 ? 1.12 : 1 - (y / U) * 0.015));
    if (r() < 0.25) t.rect(x, depth, 1, 1 + Math.floor(r() * u(2)), shade(base, 0.7)); // a blade hanging over the dirt
  }
  return t;
}

function roadTop(base, r) {
  const t = speckled(base, r, 0.55, 0.84, 1.14, 0.06); // asphalt: dense aggregate
  for (let i = 0; i < 18 * AREA; i++) t.set(Math.floor(r() * T), Math.floor(r() * T), shade(base, 1.45)); // bright chips
  crack(t, r, shade(base, 0.68), u(14), shade(base, 1.08));
  if (r() < 0.5) {
    const x = Math.floor(r() * u(20)),
      y = Math.floor(r() * u(20));
    for (let j = 0; j < u(6); j++)
      for (let i = 0; i < u(8); i++) if (r() < 0.8) t.set(x + i, y + j, shade(base, 0.8)); // a tar patch
  }
  return t;
}

// The cut edge of a road: kerb on top, then the pavement layers (surface, binder, base) down into the ground.
function roadSide(base, r) {
  const t = speckled(shade(base, 0.92), r, 0.3);
  t.rect(0, 0, T, u(3), shade(base, 1.18)); // kerb
  t.rect(0, 0, T, 1, shade(base, 1.32)); // its lit edge
  t.rect(0, u(3), T, U, shade(base, 0.7));
  t.rect(0, u(10), T, 1, shade(base, 0.72)); // surface | binder
  t.rect(0, u(20), T, u(8), shade('#8c7a5c', 1)); // base course of crushed stone
  for (let i = 0; i < 20 * AREA; i++)
    t.set(Math.floor(r() * T), u(20) + Math.floor(r() * u(8)), shade('#8c7a5c', r() < 0.5 ? 0.75 : 1.2));
  return t;
}

// The two windows in a brick wall, and which part of one a pixel is (from the window's top-left corner).
const WALL_WINDOW = { lefts: [u(4), u(18)], w: u(10), h: u(15), top: u(7) };
function windowPart(x, y) {
  const { w, h } = WALL_WINDOW;
  if (y < U || y >= h - U || x < U || x >= w - U) return 'frame';
  return x === Math.floor(w / 2) || y === Math.floor(h / 2) ? 'mullion' : 'pane';
}

// One floor of a building: brick courses with bevelled bricks, two four-pane windows with frames, a lintel and a sill.
function buildingSide(base, r) {
  const t = canvas(base);
  const mortar = shade(base, 1.32);
  const brickShade = new Map();
  const bh = u(4),
    bw = u(8);
  for (let y = 0; y < T; y++) {
    const course = Math.floor(y / bh);
    const offset = course % 2 ? bw / 2 : 0;
    for (let x = 0; x < T; x++) {
      const inBrick = (x + offset) % bw;
      const inCourse = y % bh;
      if (inCourse === bh - 1 || inBrick === bw - 1) t.set(x, y, mortar);
      else {
        const brick = course + ':' + Math.floor((x + offset) / bw);
        if (!brickShade.has(brick)) brickShade.set(brick, 0.86 + r() * 0.22);
        // lit top and left edges, shaded bottom
        const f =
          brickShade.get(brick) * (inCourse === 0 || inBrick === 0 ? 1.08 : inCourse === bh - 2 ? 0.92 : 1);
        t.set(x, y, shade(base, r() < 0.06 ? f * 0.9 : f));
      }
    }
  }
  const { w, h, top } = WALL_WINDOW;
  for (const left of WALL_WINDOW.lefts) {
    const lit = r() < 0.25;
    const glass = lit ? GLASS_LIT : GLASS;
    t.rect(left - U, top - u(2), w + u(2), u(2), shade(base, 0.62)); // lintel
    t.rect(left - U, top - u(2), w + u(2), 1, shade(base, 0.78)); // its lit top
    for (let y = top; y < top + h; y++)
      for (let x = left; x < left + w; x++) {
        const part = windowPart(x - left, y - top);
        // the pane is brighter near its top, as if the sky reflects in it
        const pane = shade(glass, 1.08 - ((y - top) / h) * 0.16);
        t.set(x, y, part === 'frame' ? shade(base, 0.5) : part === 'mullion' ? shade(base, 0.62) : pane);
      }
    if (lit) {
      t.rect(left + U, top + U, u(2), h - u(2), shade('#c0504d', 0.9)); // a curtain, with a fold
      for (let y = top + U; y < top + h - U; y++) t.set(left + U + 1, y, shade('#c0504d', 0.72));
    }
    for (let i = 0; i < u(3); i++) t.set(left + u(2) + i, top + u(4) - i, '#f2fbff'); // glint
    t.set(left + U, top + U, glass); // keep the true glass colour in each window
    t.rect(left - u(2), top + h, w + u(4), u(2), SILL); // sill
    t.rect(left - u(2), top + h, w + u(4), 1, shade(SILL, 1.1));
    t.rect(left - u(2), top + h + u(2), w + u(4), U, shade(base, 0.66)); // its shadow
  }
  return t;
}

function roof(base, r) {
  const t = speckled(shade(base, 0.8), r, 0.45, 0.85, 1.12); // gravel
  const rim = shade(base, 1.15);
  for (let i = 0; i < T; i++)
    for (let k = 0; k < u(2); k++) {
      t.set(i, k, rim);
      t.set(i, T - 1 - k, shade(rim, 0.85));
      t.set(k, i, rim);
      t.set(T - 1 - k, i, shade(rim, 0.85));
    }
  const vx = u(6) + Math.floor(r() * u(14));
  const vy = u(6) + Math.floor(r() * u(14));
  const vs = u(7);
  t.rect(vx + U, vy + vs, vs, U, shade(base, 0.6)); // the vent's shadow on the gravel
  t.rect(vx, vy, vs, vs, '#5a5a60'); // a vent with a grille
  for (let k = 2; k < vs - 1; k += 2) t.rect(vx + U, vy + k, vs - u(2), 1, '#3e3e44');
  t.rect(vx, vy, vs, 1, '#7a7a82');
  if (r() < 0.5) {
    const sx = vx > u(16) ? u(4) : u(20);
    t.rect(sx, u(5), u(8), u(6), shade(GLASS, 0.88)); // a skylight in two panes, darker than a wall window from above
    t.rect(sx, u(5), u(8), 1, shade(base, 0.6));
    t.rect(sx + u(4), u(5), 1, u(6), shade(base, 0.6));
    t.set(sx + 1, u(5) + 2, '#f2fbff');
  }
  return t;
}

function water(base, r, variant) {
  const t = speckled(base, r, 0.2, 0.92, 1.05, 0.05);
  for (let y = u(2); y < T; y += u(6))
    for (let x = 0; x < T; x++) {
      const wave = (x + y * 3 + variant * u(9)) % u(19);
      if (wave < u(5)) t.set(x, y + (wave < u(2) ? 0 : 1), shade(base, 1.32)); // ripple crests, slightly curved
      if (wave >= u(5) && wave < u(6)) t.set(x, y + 2, shade(base, 0.85));
    }
  for (let i = 0; i < U; i++) t.set(Math.floor(r() * T), Math.floor(r() * T), '#ffffff'); // a sparkle
  return t;
}

function sand(base, r) {
  const t = speckled(base, r, 0.5, 0.9, 1.08, 0.05);
  for (let y = u(4); y < T; y += u(9))
    for (let x = 0; x < T; x++)
      if ((x + y) % u(7) < u(4)) t.set(x, y + (Math.floor(x / u(4)) % 2), shade(base, 0.86)); // wind ripples
  for (let i = 0; i < 5 * AREA; i++) t.set(Math.floor(r() * T), Math.floor(r() * T), shade(base, 0.72));
  const sx = Math.floor(r() * u(28)),
    sy = Math.floor(r() * u(28));
  t.rect(sx, sy, u(3), u(2), '#f7f3e8'); // a shell, ridged
  for (let i = 1; i < u(3); i += 2) t.set(sx + i, sy + 1, '#e0c8b8');
  return t;
}

// Treetops seen from above: round canopies lit from the top-left, with clumps of leaves and a dark rim.
function forest(base, r) {
  const t = canvas(shade(base, 0.6));
  for (let i = 0; i < 6; i++) {
    const cx = u(4) + r() * u(24);
    const cy = u(4) + r() * u(24);
    const rad = (6 + r() * 5) * U;
    for (let y = 0; y < T; y++)
      for (let x = 0; x < T; x++) {
        const dx = x - cx,
          dy = y - cy;
        const d = Math.hypot(dx, dy);
        if (d > rad) continue;
        const light = 1.15 - ((dx + dy) / rad) * 0.18; // brighter towards the light
        const f = d > rad - 1.5 * U ? 0.7 : r() < 0.22 ? light * 0.86 : light;
        t.set(x, y, shade(base, f));
      }
  }
  return t;
}

function hills(base, r) {
  const t = speckled(base, r, 0.3, 0.86, 1.12, 0.08);
  for (let k = 0; k < 3; k++) {
    const cx = u(5) + r() * u(22);
    const cy = u(8) + r() * u(18);
    const half = u(8);
    for (let x = -half; x <= half; x++) {
      const y = Math.round(cy - Math.sqrt(half * half - x * x) * 0.6);
      t.rect(Math.round(cx + x), y, 1, U, shade(base, 1.22)); // lit hill crest
      t.rect(Math.round(cx + x), y + U, 1, U, shade(base, 1.08));
      t.rect(Math.round(cx + x), y + 2 * U, 1, U, shade(base, 0.8));
    }
  }
  return t;
}

function rock(base, r, variant) {
  const t = speckled(base, r, 0.35, 0.85, 1.12, 0.1);
  for (let y = u(5); y < T; y += u(8))
    for (let x = 0; x < T; x++) if (r() < 0.7) t.set(x, y + (x % u(9) < u(4) ? 0 : 1), shade(base, 0.82)); // strata
  for (let i = 0; i < 4 * U; i++) crack(t, r, shade(base, 0.64), u(10), shade(base, 1.1));
  if (variant === 2)
    for (let i = 0; i < 30 * AREA; i++) t.set(Math.floor(r() * T), Math.floor(r() * u(9)), '#f4f6f8'); // snow on the top
  return t;
}

function ice(base, r) {
  const t = speckled(base, r, 0.2, 0.96, 1.04, 0.04);
  for (let i = 0; i < 3 * U; i++) crack(t, r, '#9cc9dc', u(14), '#ffffff');
  for (let i = 0; i < u(6); i++) t.rect(u(6) + i, u(4) + i, U, 1, shade(base, 1.08)); // a sheen
  for (let i = 0; i < U; i++) t.set(Math.floor(r() * T), Math.floor(r() * T), '#ffffff');
  return t;
}

const TOPS = {
  [NAMES.grass]: grassTop,
  [NAMES.road]: roadTop,
  [NAMES.bld]: roof,
  [NAMES.water]: water,
  [NAMES.ocean]: water,
  [NAMES.sand]: sand,
  [NAMES.forest]: forest,
  [NAMES.hills]: hills,
  [NAMES.mtn]: rock,
  [NAMES.ice]: ice,
};
const SIDES = {
  [NAMES.grass]: grassSide,
  [NAMES.road]: roadSide,
  [NAMES.bld]: buildingSide,
};
export const SOIL = 'soil'; // the blocks under a ground tile in 3D
export const BARK = 'bark'; // tree trunks and cacti in 3D: vertical streaks in the given colour

function bark(base, r) {
  const t = canvas(base);
  for (let x = 0; x < T; x++) {
    const f = 0.82 + r() * 0.3; // each column of bark its own shade, so the grain runs up the trunk
    for (let y = 0; y < T; y++) t.set(x, y, shade(base, r() < 0.08 ? f * 0.8 : f));
  }
  for (let x = u(3); x < T; x += u(7))
    for (let y = 0; y < T; y++)
      if (r() < 0.85) {
        t.set(x, y, shade(base, 0.68)); // furrows, with a lit ridge beside them
        t.set(x - 1, y, shade(base, 1.08));
      }
  const kx = u(6) + Math.floor(r() * u(20));
  const ky = u(6) + Math.floor(r() * u(20));
  t.rect(kx - 1, ky - 1, u(3) + 2, u(2) + 2, shade(base, 0.72)); // a knot with a ring round it
  t.rect(kx, ky, u(3), u(2), shade(base, 0.55));
  return t;
}

// Building materials for street structures (3D only; they are never map tiles). Each takes its base colour.
function glassPanel(base, r) {
  const t = speckled(base, r, 0.08, 0.96, 1.04, 0.03);
  const frame = shade(base, 0.52);
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      const pane = y % (T / 2);
      if (!(x % (T / 2) === 0 || pane === 0)) t.set(x, y, shade(t.get(x, y), 1.1 - (pane / U) * 0.014)); // sky reflects at the top
    }
  for (let i = 0; i < T; i++)
    for (const k of [0, T / 2]) {
      t.set(i, k, frame);
      t.set(k, i, frame);
      t.set(i, k + 1, shade(frame, 1.25)); // the frame's lit edge
    }
  for (let i = 0; i < u(9); i++) {
    t.set(u(4) + i, u(13) - i, shade(base, 1.5)); // a glint across one pane
    t.set(u(4) + 1 + i, u(13) - i, shade(base, 1.3));
    if (i < u(4)) t.set(u(4) + u(2) + i, u(13) - i, shade(base, 1.2)); // and a short second one
  }
  return t;
}

function metalPanel(base, r) {
  const t = canvas(base);
  for (let y = 0; y < T; y++) {
    const f = 0.94 + r() * 0.1; // brushed: each row its own sheen
    for (let x = 0; x < T; x++) t.set(x, y, shade(base, r() < 0.1 ? f * 0.95 : f));
  }
  for (let x = 0; x < T; x++) {
    t.set(x, T / 2 - 1, shade(base, 0.66)); // seam
    t.set(x, T / 2, shade(base, 1.22));
  }
  for (const [x, y] of [
    [3, 3],
    [28, 3],
    [3, 12],
    [28, 12],
    [3, 19],
    [28, 19],
    [3, 28],
    [28, 28],
  ]) {
    t.rect(u(x) + 1, u(y) + 1, U, U, shade(base, 0.7)); // rivets, lit with a shadow
    t.rect(u(x), u(y), U, U, shade(base, 1.25));
    t.set(u(x), u(y), shade(base, 1.5));
  }
  return t;
}

function roofTiles(base, r) {
  const t = canvas(base);
  for (let y = 0; y < T; y++) {
    const row = u(6);
    const offset = Math.floor(y / row) % 2 ? u(3) : 0;
    for (let x = 0; x < T; x++) {
      const inRow = y % row;
      const edge = inRow === row - 1 || (x + offset) % row === row - 1;
      // each tile curved: lit at the top of the row, darker towards the overlap
      t.set(x, y, shade(base, edge ? 0.64 : 1.06 - (inRow / U) * 0.05 + r() * 0.04));
    }
  }
  return t;
}

function stoneBlocks(base, r) {
  const t = speckled(base, r, 0.25, 0.92, 1.06, 0.05);
  const mortar = shade(base, 0.7);
  for (let y = 0; y < T; y++) {
    const block = T / 2;
    const course = Math.floor(y / block);
    const offset = course % 2 ? block / 2 : 0;
    for (let x = 0; x < T; x++) {
      const bx = (x + offset) % block,
        by = y % block;
      if (by === block - 1 || bx === block - 1) t.set(x, y, mortar);
      else if (by < U || bx < U)
        t.set(x, y, shade(t.get(x, y), 1.14)); // bevelled, lit top-left
      else if (by >= block - 1 - U || bx >= block - 1 - U) t.set(x, y, shade(t.get(x, y), 0.84));
    }
  }
  return t;
}

function plaster(base, r) {
  const t = speckled(base, r, 0.18, 0.95, 1.04, 0.04);
  if (r() < 0.6) crack(t, r, shade(base, 0.86), u(9)); // a hairline crack
  return t;
}

function goldLeaf(base, r) {
  const t = speckled(base, r, 0.35, 0.85, 1.2, 0.08);
  for (let i = 0; i < 8 * U; i++) {
    const x = u(3) + ((i * 7 * U + (i >= 8 ? u(3) : 0)) % u(26)),
      y = u(3) + ((i * 11 * U + (i >= 8 ? u(5) : 0)) % u(26));
    t.set(x, y, '#fff6c8'); // sparkles: a little cross of light
    t.set(x - 1, y, '#f4dc80');
    t.set(x + 1, y, '#f4dc80');
    t.set(x, y - 1, '#f4dc80');
    t.set(x, y + 1, '#f4dc80');
  }
  return t;
}

// Flat colour with a darker rim: far-away streets, where any pattern would only smear when stretched.
function plain(base) {
  const t = canvas(base);
  for (let i = 0; i < T; i++)
    for (let k = 0; k < S; k++) {
      t.set(i, k, shade(base, 0.8));
      t.set(k, i, shade(base, 0.8));
    }
  return t;
}

// Light that glows (holo bands, landing lights, engines): a bright face with a brighter rim and inner glow.
// Drawn unlit (blocks.js).
function glowPanel(base) {
  const t = canvas(base);
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      const edge = Math.min(x, y, T - 1 - x, T - 1 - y);
      t.set(x, y, shade(base, edge < S ? 1.3 : edge < 3 * S ? 1.12 : 1));
    }
  return t;
}

export const MATERIALS = {
  plain,
  glow: glowPanel,
  glass: glassPanel,
  metal: metalPanel,
  rooftile: roofTiles,
  stone: stoneBlocks,
  plaster,
  gold: goldLeaf,
};

// Which pixels of a block's side are window panes, white on black (what glows after dark), or null for a kind
// without windows.
export function windowPixels(name) {
  const t = canvas('#000000');
  if (name === NAMES.bld) {
    const { lefts, w, h, top } = WALL_WINDOW;
    for (const left of lefts)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) if (windowPart(x, y) === 'pane') t.set(left + x, top + y, '#ffffff');
    return t.px;
  }
  if (name !== 'glass') return null;
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) if (x % (T / 2) > 0 && y % (T / 2) > 1) t.set(x, y, '#ffffff');
  return t.px;
}

// Street and Planet tiles have pixel art; space tiles (stars, nebulae…) keep their flat colour.
export const hasPattern = (name) => name in TOPS || name in MATERIALS || name === SOIL || name === BARK;

// TILE × TILE colours for one face ('top' or 'side') of a tile kind. Sides without art of their own use the top, darker.
export function tilePixels(name, face, base, variant) {
  const r = rng(hs(name + ':' + face + ':' + variant));
  if (name === SOIL) return soil(r).px;
  if (name === BARK) return bark(base, r).px;
  if (MATERIALS[name]) return MATERIALS[name](base, r).px;
  if (face === 'side' && SIDES[name]) return SIDES[name](base, r, variant).px;
  const top = TOPS[name](base, r, variant).px;
  return face === 'side' ? top.map((c) => shade(c, 0.85)) : top;
}

// Sprite rows. O outline, H hair, S skin, E eye, C clothes, D belt, P trousers, B boots, . transparent.
const BODY = [
  '................',
  '.....OOOOOO.....',
  '....OHHHHHHO....',
  '...OHHHHHHHHO...',
  '...OHHSSSSHHO...',
  '...OHSSSSSSHO...',
  '...OSSESSESSO...',
  '...OSSSSSSSSO...',
  '....OSSSSSSO....',
  '.....OOSSOO.....',
  '....OCCCCCCO....',
  '...OCCCCCCCCO...',
  '..OCCOCCCCOCCO..',
  '..OCCOCCCCOCCO..',
  '..OCCODDDDOCCO..',
  '..OSSOCCCCOSSO..',
  '...OOOCCCCOOO...',
  '....OPPPPPPO....',
];
const LEGS = [
  [
    '....OPPOOPPO....',
    '....OPPOOPPO....',
    '....OPPOOPPO....',
    '....OPPOOPPO....',
    '....OBBOOBBO....',
    '....OOO..OOO....',
  ],
  [
    '....OPPOOPPO....',
    '...OPPO..OPPO...',
    '...OPPO..OPPO...',
    '..OPPO....OPPO..',
    '..OBBO....OBBO..',
    '..OOO......OOO..',
  ],
];
const SHADED = new Set(['H', 'S', 'C', 'P']); // the right side of these is in shadow (light from the left)

// A character's fixed looks: clothes in their colour, skin and hair picked from their name.
export const lookOf = (name, colour, hurt = false) => ({
  cloth: colour,
  skin: SKINS[hs(name + ':skin') % SKINS.length],
  hair: HAIRS[hs(name + ':hair') % HAIRS.length],
  hurt: Boolean(hurt),
});

// 16×24 colours for walk frame 0 or 1.
export function spritePixels(frame, look) {
  const roles = {
    O: look.hurt ? HURT : OUTLINE,
    H: look.hair,
    S: look.skin,
    E: OUTLINE,
    C: look.cloth,
    D: shade(look.cloth, 0.55),
    P: PANTS,
    B: BOOTS,
  };
  const rows = BODY.concat(LEGS[frame % 2]);
  const px = [];
  for (const row of rows)
    for (let x = 0; x < SPRITE_W; x++) {
      const k = row[x];
      if (k === '.') px.push(null);
      else px.push(SHADED.has(k) && x >= 9 ? shade(roles[k], 0.82) : roles[k]);
    }
  return px;
}
