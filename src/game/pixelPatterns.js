// Pixel art as data: 16×16 tile textures and 16×24 character sprites, Terraria-style. No DOM.
// Each function returns an array of '#rrggbb' colours (null = transparent), row by row; ui/pixelArt.js paints them.
import { NAMES, hs, rng } from './world.js';

export const TILE = 16;
export const SPRITE_W = 16;
export const SPRITE_H = 24;
export const VARIANTS = 3; // each tile kind has 3 looks so a field of grass doesn't repeat

const DIRT = '#7a5230';
const STONE = '#8a8a8a';
const GLASS = '#a9d8f5';
const GLASS_LIT = '#ffd98a';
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

function canvas16(fill) {
  const px = new Array(TILE * TILE).fill(fill);
  const set = (x, y, c) => {
    if (x >= 0 && x < TILE && y >= 0 && y < TILE) px[y * TILE + x] = c;
  };
  return { px, set };
}

// Base colour with darker and lighter specks; the start of most patterns.
function speckled(base, r, amount = 0.3, dark = 0.86, light = 1.12) {
  const t = canvas16(base);
  for (let i = 0; i < t.px.length; i++) {
    const v = r();
    if (v < amount / 2) t.px[i] = shade(base, dark);
    else if (v < amount) t.px[i] = shade(base, light);
  }
  return t;
}

// A short random walk of darker pixels: cracks in rock, asphalt and ice.
function crack(t, r, colour, steps) {
  let x = Math.floor(r() * TILE);
  let y = Math.floor(r() * TILE);
  for (let i = 0; i < steps; i++) {
    t.set(x, y, colour);
    x += Math.floor(r() * 3) - 1;
    y += r() < 0.6 ? 1 : 0;
  }
}

function grassTop(base, r, variant) {
  const t = speckled(base, r, 0.35);
  for (let i = 0; i < 12; i++) {
    const x = Math.floor(r() * TILE);
    const y = Math.floor(r() * (TILE - 1));
    t.set(x, y, shade(base, 1.22)); // blades of grass, 2 px tall
    t.set(x, y + 1, shade(base, 1.08));
  }
  if (variant === 2) {
    t.set(4, 5, '#f4d35e');
    t.set(11, 10, '#f7f3e8');
  }
  return t;
}

function soil(r) {
  const t = speckled(DIRT, r, 0.4, 0.78, 1.18);
  for (let i = 0; i < 2; i++) {
    const x = Math.floor(r() * 14);
    const y = 6 + Math.floor(r() * 8);
    t.set(x, y, STONE);
    t.set(x + 1, y, shade(STONE, 0.8));
  }
  return t;
}

// Grass block side: a jagged green edge over dirt.
function grassSide(base, r) {
  const t = soil(r);
  for (let x = 0; x < TILE; x++) {
    const depth = 3 + (r() < 0.5 ? 1 : 0) + (r() < 0.15 ? 1 : 0);
    for (let y = 0; y < depth; y++) t.set(x, y, shade(base, y === depth - 1 ? 0.82 : r() < 0.2 ? 1.12 : 1));
  }
  return t;
}

function roadTop(base, r) {
  const t = speckled(base, r, 0.4, 0.88, 1.1);
  crack(t, r, shade(base, 0.72), 6);
  return t;
}

function roadSide(base, r) {
  const t = speckled(shade(base, 0.92), r, 0.3);
  for (let x = 0; x < TILE; x++) {
    t.set(x, 0, shade(base, 1.15)); // kerb edge
    t.set(x, 8, shade(base, 0.7)); // layer line
  }
  return t;
}

// One floor of a building: brick rows with two windows and a sill.
function buildingSide(base, r) {
  const t = canvas16(base);
  const mortar = shade(base, 1.28);
  const brickShade = new Map();
  for (let y = 0; y < TILE; y++) {
    const row = Math.floor(y / 4);
    const offset = row % 2 ? 4 : 0;
    for (let x = 0; x < TILE; x++) {
      if (y % 4 === 3 || (x + offset) % 8 === 7) t.set(x, y, mortar);
      else {
        const brick = row + ':' + Math.floor((x + offset) / 8);
        if (!brickShade.has(brick)) brickShade.set(brick, 0.88 + r() * 0.2);
        t.set(x, y, shade(base, brickShade.get(brick)));
      }
    }
  }
  for (const left of [2, 9]) {
    const glass = r() < 0.25 ? GLASS_LIT : GLASS;
    for (let y = 4; y <= 11; y++)
      for (let x = left; x <= left + 4; x++) {
        const edge = y === 4 || y === 11 || x === left || x === left + 4;
        t.set(x, y, edge ? shade(base, 0.55) : glass);
      }
    t.set(left + 1, 5, '#f2fbff'); // glint
    for (let x = left - 1; x <= left + 5; x++) t.set(x, 12, SILL);
  }
  return t;
}

function roof(base, r) {
  const t = speckled(shade(base, 0.8), r, 0.3);
  for (let i = 0; i < TILE; i++) {
    const rim = shade(base, 1.15);
    t.set(i, 0, rim);
    t.set(i, TILE - 1, rim);
    t.set(0, i, rim);
    t.set(TILE - 1, i, rim);
  }
  const vx = 3 + Math.floor(r() * 8);
  const vy = 3 + Math.floor(r() * 8);
  for (let y = vy; y < vy + 3; y++) for (let x = vx; x < vx + 3; x++) t.set(x, y, '#5a5a60');
  t.set(vx, vy, '#7a7a82');
  return t;
}

function water(base, r, variant) {
  const t = speckled(base, r, 0.2, 0.9, 1.06);
  for (let y = 1; y < TILE; y += 4)
    for (let x = 0; x < TILE; x++) {
      if ((x + y * 3 + variant * 5) % 11 < 3) t.set(x, y, shade(base, 1.3)); // ripple dashes
    }
  return t;
}

function sand(base, r) {
  const t = speckled(base, r, 0.45, 0.9, 1.08);
  for (let i = 0; i < 3; i++) t.set(Math.floor(r() * TILE), Math.floor(r() * TILE), shade(base, 0.72));
  t.set(Math.floor(r() * TILE), Math.floor(r() * TILE), '#f7f3e8'); // a shell
  return t;
}

// Treetops seen from above: round canopies lit from the top-left, with a dark rim.
function forest(base, r) {
  const t = canvas16(shade(base, 0.62));
  for (let i = 0; i < 4; i++) {
    const cx = 2 + r() * 12;
    const cy = 2 + r() * 12;
    const rad = 3 + r() * 2.5;
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const d = Math.hypot(dx, dy);
        if (d > rad) continue;
        const f = d > rad - 1 ? 0.7 : dx + dy < -rad / 2 ? 1.2 : r() < 0.2 ? 0.88 : 1;
        t.set(x, y, shade(base, f));
      }
  }
  return t;
}

function hills(base, r) {
  const t = speckled(base, r, 0.3);
  for (let k = 0; k < 2; k++) {
    const cx = 3 + r() * 10;
    const cy = 4 + r() * 9;
    for (let x = -4; x <= 4; x++) {
      const y = Math.round(cy - Math.sqrt(16 - x * x) * 0.6);
      t.set(Math.round(cx + x), y, shade(base, 1.2)); // lit hill crest
      t.set(Math.round(cx + x), y + 1, shade(base, 0.8));
    }
  }
  return t;
}

function rock(base, r, variant) {
  const t = speckled(base, r, 0.35, 0.85, 1.12);
  for (let i = 0; i < 3; i++) crack(t, r, shade(base, 0.68), 5);
  if (variant === 2)
    for (let i = 0; i < 10; i++) t.set(Math.floor(r() * TILE), Math.floor(r() * 5), '#f4f6f8');
  return t;
}

function ice(base, r) {
  const t = speckled(base, r, 0.2, 0.96, 1.04);
  for (let i = 0; i < 2; i++) crack(t, r, '#9cc9dc', 7);
  t.set(Math.floor(r() * TILE), Math.floor(r() * TILE), '#ffffff');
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
  const t = canvas16(base);
  for (let x = 0; x < TILE; x++) {
    const f = 0.82 + r() * 0.3; // each column of bark its own shade, so the grain runs up the trunk
    for (let y = 0; y < TILE; y++) t.set(x, y, shade(base, r() < 0.1 ? f * 0.8 : f));
  }
  const kx = 3 + Math.floor(r() * 10);
  const ky = 3 + Math.floor(r() * 10);
  t.set(kx, ky, shade(base, 0.55)); // a knot
  t.set(kx + 1, ky, shade(base, 0.65));
  return t;
}

// Building materials for street structures (3D only; they are never map tiles). Each takes its base colour.
function glassPanel(base, r) {
  const t = speckled(base, r, 0.12, 0.94, 1.06);
  const frame = shade(base, 0.55);
  for (let i = 0; i < TILE; i++) {
    t.set(i, 0, frame);
    t.set(0, i, frame);
    t.set(i, 8, frame);
    t.set(8, i, frame);
  }
  for (let i = 0; i < 5; i++) t.set(2 + i, 6 - i, shade(base, 1.45)); // a glint across one pane
  return t;
}

function metalPanel(base, r) {
  const t = speckled(base, r, 0.15, 0.92, 1.08);
  for (let x = 0; x < TILE; x++) {
    t.set(x, 7, shade(base, 0.7)); // seam
    t.set(x, 8, shade(base, 1.18));
  }
  for (const [x, y] of [
    [2, 2],
    [13, 2],
    [2, 12],
    [13, 12],
  ])
    t.set(x, y, shade(base, 1.35)); // rivets
  return t;
}

function roofTiles(base, r) {
  const t = canvas16(base);
  for (let y = 0; y < TILE; y++) {
    const offset = Math.floor(y / 4) % 2 ? 2 : 0;
    for (let x = 0; x < TILE; x++) {
      const edge = y % 4 === 3 || (x + offset) % 4 === 3;
      t.set(x, y, shade(base, edge ? 0.68 : 0.92 + (y % 4) * 0.06 + r() * 0.04));
    }
  }
  return t;
}

function stoneBlocks(base, r) {
  const t = speckled(base, r, 0.25, 0.92, 1.06);
  const mortar = shade(base, 0.72);
  for (let y = 0; y < TILE; y++) {
    const offset = Math.floor(y / 8) % 2 ? 4 : 0;
    for (let x = 0; x < TILE; x++) if (y % 8 === 7 || (x + offset) % 8 === 7) t.set(x, y, mortar);
  }
  return t;
}

function plaster(base, r) {
  return speckled(base, r, 0.18, 0.95, 1.04);
}

function goldLeaf(base, r) {
  const t = speckled(base, r, 0.35, 0.85, 1.2);
  for (let i = 0; i < 4; i++) t.set(3 + i * 3, 3 + ((i * 5) % 9), '#fff6c8');
  return t;
}

// Flat colour with a darker rim: far-away streets, where any pattern would only smear when stretched.
function plain(base) {
  const t = canvas16(base);
  for (let i = 0; i < TILE; i++) {
    t.set(i, 0, shade(base, 0.8));
    t.set(0, i, shade(base, 0.8));
  }
  return t;
}

// Light that glows (holo bands, landing lights, engines): a bright face with a brighter rim. Drawn unlit (blocks.js).
function glowPanel(base) {
  const t = canvas16(base);
  for (let i = 0; i < TILE; i++) {
    t.set(i, 0, shade(base, 1.3));
    t.set(0, i, shade(base, 1.3));
    t.set(i, TILE - 1, shade(base, 1.3));
    t.set(TILE - 1, i, shade(base, 1.3));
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

// Street and Planet tiles have pixel art; space tiles (stars, nebulae…) keep their flat colour.
export const hasPattern = (name) => name in TOPS || name in MATERIALS || name === SOIL || name === BARK;

// 16×16 colours for one face ('top' or 'side') of a tile kind. Sides without art of their own use the top, darker.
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
