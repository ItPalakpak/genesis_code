import { describe, it, expect } from 'vitest';
import { TIERS, tierLabel, duel, BASE, LAYERS, W, H, hs, rng, noise, gen, placeName, mk } from './world.js';

const take = (r, n) => Array.from({ length: n }, r);

describe('hs and rng', () => {
  it('hs is standard 32-bit FNV-1a', () => {
    expect(hs('')).toBe(2166136261);
    expect(hs('a')).toBe(3826002220);
  });

  it('rng gives the same sequence for the same seed, inside [0, 1)', () => {
    const a = take(rng(42), 50);
    expect(take(rng(42), 50)).toEqual(a);
    expect(take(rng(43), 50)).not.toEqual(a);
    for (const v of a) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('noise stays inside [0, 1]', () => {
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const v = noise('seed', x, y, 6);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
  });
});

describe('gen', () => {
  it('builds a full grid of coloured, named tiles for every layer', () => {
    LAYERS.forEach((_, L) => {
      const g = gen(L, 'root');
      expect(g).toHaveLength(W * H);
      for (const tile of g) {
        expect(tile.c).toBeTruthy();
        expect(tile.n).toBeTruthy();
      }
    });
  });

  it('same seed gives the same map, a different seed a different one', () => {
    expect(gen(1, '12,8')).toEqual(gen(1, '12,8'));
    expect(gen(1, '12,8')).not.toEqual(gen(1, '25,14'));
  });
});

describe('names (golden values: these match the starting breadcrumb)', () => {
  it('keeps the starting place names stable', () => {
    expect(placeName(5, 'root')).toBe('Drathu Multiverse');
    expect(placeName(4, '12,8')).toBe('Mardra Universe');
  });
});

describe('mk', () => {
  it('makes 3 different factions and 6 NPCs within the layer tier band', () => {
    LAYERS.forEach((_, L) => {
      const v = mk(L, 'key' + L);
      expect(new Set(v.fac.map((f) => f.n)).size).toBe(3);
      expect(v.npcs).toHaveLength(6);
      for (const n of v.npcs) {
        expect(n.t).toBeGreaterThanOrEqual(BASE[L]);
        expect(n.t).toBeLessThanOrEqual(BASE[L] + 2);
      }
    });
  });

  it('is deterministic for the same key', () => {
    expect(mk(2, 'a/b')).toEqual(mk(2, 'a/b'));
  });
});

describe('tiers', () => {
  it('has 30 unique codes from Microscopic to High Multiverse', () => {
    expect(TIERS).toHaveLength(30);
    expect(new Set(TIERS.map((t) => t.code)).size).toBe(30);
    expect(tierLabel(0)).toBe('Microscopic level');
    expect(tierLabel(12)).toBe('Town level');
    expect(tierLabel(TIERS.length - 1)).toBe('High Multiverse level');
  });

  it('starts each layer at its agreed tier group (PRD slice 2)', () => {
    expect(BASE.map(tierLabel)).toEqual([
      'Street level',
      'Town level',
      'Moon level',
      'Star level',
      'Galaxy level',
      'Low Multiverse level',
    ]);
  });

  it('gives every layer a rising base tier that leaves room for +2', () => {
    expect(BASE).toHaveLength(LAYERS.length);
    BASE.forEach((b, i) => {
      if (i) expect(b).toBeGreaterThan(BASE[i - 1]);
      expect(b + 2).toBeLessThan(TIERS.length);
    });
  });
});

describe('duel', () => {
  const rolls = [0, 0.1, 0.25, 0.5, 0.75, 0.99];

  it('a gap of 2+ tiers always wins, whatever the roll', () => {
    for (const r of rolls) {
      expect(duel(12, 10, r).aWins).toBe(true);
      expect(duel(10, 12, r).aWins).toBe(false);
    }
  });

  it('equal tiers: the roll decides (above 0.5 wins)', () => {
    expect(duel(10, 10, 0.49).aWins).toBe(false);
    expect(duel(10, 10, 0.5).aWins).toBe(false);
    expect(duel(10, 10, 0.51).aWins).toBe(true);
  });

  it('one tier up loses only on a low roll', () => {
    expect(duel(11, 10, 0.1).aWins).toBe(false);
    expect(duel(11, 10, 0.2).aWins).toBe(true);
  });

  it('marks gaps of 3+ as big, either way round', () => {
    expect(duel(13, 10, 0.5).big).toBe(true);
    expect(duel(10, 13, 0.5).big).toBe(true);
    expect(duel(12, 10, 0.5).big).toBe(false);
  });
});
