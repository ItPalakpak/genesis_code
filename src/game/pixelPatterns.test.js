import { describe, it, expect } from 'vitest';
import { NAMES, P } from './world.js';
import {
  TILE,
  SPRITE_W,
  SPRITE_H,
  VARIANTS,
  SOIL,
  BARK,
  shade,
  tileVariant,
  hasPattern,
  tilePixels,
  lookOf,
  spritePixels,
} from './pixelPatterns.js';

const HEX = /^#[0-9a-f]{6}$/;
const row = (px, y, w = TILE) => px.slice(y * w, (y + 1) * w);

describe('shade', () => {
  it('darkens, lightens and clamps at white and black', () => {
    expect(shade('#808080', 0.5)).toBe('#404040');
    expect(shade('#808080', 3)).toBe('#ffffff');
    expect(shade('#123456', 0)).toBe('#000000');
  });
});

describe('tile textures', () => {
  it('cover every Street and Planet tile, and no space tile', () => {
    for (const n of ['road', 'bld', 'grass', 'water', 'ocean', 'sand', 'forest', 'hills', 'mtn', 'ice'])
      expect(hasPattern(NAMES[n])).toBe(true);
    for (const n of ['space', 'sun', 'star', 'void', 'universe']) expect(hasPattern(NAMES[n])).toBe(false);
    expect(hasPattern(SOIL)).toBe(true);
  });

  it('are 64×64 solid colours and the same every time', () => {
    expect(TILE).toBe(64);
    for (const face of ['top', 'side']) {
      const px = tilePixels(NAMES.grass, face, P.grass[0], 1);
      expect(px).toHaveLength(TILE * TILE);
      expect(px.every((c) => HEX.test(c))).toBe(true);
      expect(tilePixels(NAMES.grass, face, P.grass[0], 1)).toEqual(px);
    }
  });

  it('carry fine detail: many shades per face, and four-pane windows with frames on building sides', () => {
    for (const [name, face] of [
      [NAMES.bld, 'side'],
      [NAMES.road, 'top'],
      [NAMES.grass, 'top'],
      ['stone', 'side'],
      ['glass', 'side'],
      ['metal', 'side'],
    ])
      expect(new Set(tilePixels(name, face, '#8a6a52', 0)).size).toBeGreaterThan(12);
    // a window's middle row and column (its mullions) are frame-coloured, not glass
    const px = tilePixels(NAMES.bld, 'side', P.bld[0], 0);
    const at = (x, y) => px[y * TILE + x];
    const u = (n) => (n * TILE) / 32; // patterns are laid out on the 32-grid
    const glass = (c) => c.startsWith('#a') || c.startsWith('#b') || c.startsWith('#f') || c.startsWith('#9');
    expect(glass(at(u(6), u(10)))).toBe(true); // in a pane
    expect(glass(at(u(9), u(10)))).toBe(false); // on the mullion
  });

  it('give each variant its own look', () => {
    const looks = new Set(
      Array.from({ length: VARIANTS }, (_, v) => tilePixels(NAMES.mtn, 'top', P.mtn[0], v).join()),
    );
    expect(looks.size).toBe(VARIANTS);
  });

  it('draw a grass block side as green on top of dirt', () => {
    const px = tilePixels(NAMES.grass, 'side', P.grass[0], 0);
    const greenish = (c) => parseInt(c.slice(3, 5), 16) > parseInt(c.slice(1, 3), 16);
    expect(row(px, 0).every(greenish)).toBe(true);
    expect(row(px, TILE - 1).some(greenish)).toBe(false);
  });

  it('put windows on building sides but not on roofs', () => {
    const glass = (px) => px.some((c) => c === '#a9d8f5' || c === '#ffd98a');
    expect(glass(tilePixels(NAMES.bld, 'side', P.bld[0], 0))).toBe(true);
    expect(glass(tilePixels(NAMES.bld, 'top', P.bld[0], 0))).toBe(false);
  });

  it('pick a variant per map position that stays put', () => {
    expect(tileVariant(3, 4)).toBe(tileVariant(3, 4));
    const seen = new Set();
    for (let x = 0; x < 40; x++) seen.add(tileVariant(x, 0));
    expect(seen.size).toBe(VARIANTS);
  });
});

describe('bark', () => {
  it('runs its grain up and down: most pixels match the one above them', () => {
    expect(hasPattern(BARK)).toBe(true);
    const px = tilePixels(BARK, 'side', '#6b4a2b', 0);
    expect(px).toHaveLength(TILE * TILE);
    let same = 0;
    for (let i = TILE; i < px.length; i++) same += px[i] === px[i - TILE];
    expect(same / (px.length - TILE)).toBeGreaterThan(0.7);
  });
});

describe('character sprites', () => {
  const look = lookOf('Kari', '#3d8be0');

  it('are 16×24 with see-through corners and the character colour on the clothes', () => {
    const px = spritePixels(0, look);
    expect(px).toHaveLength(SPRITE_W * SPRITE_H);
    expect(px[0]).toBeNull();
    expect(px.at(-1)).toBeNull();
    expect(px).toContain('#3d8be0');
  });

  it('only move the legs between walk frames', () => {
    const a = spritePixels(0, look);
    const b = spritePixels(1, look);
    expect(a.slice(0, 18 * SPRITE_W)).toEqual(b.slice(0, 18 * SPRITE_W));
    expect(a).not.toEqual(b);
  });

  it('keep the same skin and hair for a name, and show a red outline when hurt', () => {
    expect(lookOf('Kari', '#000000').hair).toBe(look.hair);
    expect(spritePixels(0, lookOf('Kari', '#3d8be0', true))).toContain('#ff3030');
    expect(spritePixels(0, look)).not.toContain('#ff3030');
  });
});
