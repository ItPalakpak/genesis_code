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

  it('noise changes as much from row to row as from column to column (no stripes)', () => {
    // At whole-number points noise returns its random lattice values; neighbours should differ like random pairs (~1/3).
    let down = 0;
    let across = 0;
    for (let y = 0; y < 20; y++)
      for (let x = 0; x < 20; x++) {
        down += Math.abs(noise('seed', x, y + 1, 1) - noise('seed', x, y, 1));
        across += Math.abs(noise('seed', x + 1, y, 1) - noise('seed', x, y, 1));
      }
    expect(down / 400).toBeGreaterThan(0.2);
    expect(across / 400).toBeGreaterThan(0.2);
  });

  it('gives planets land and sea that vary north to south, not only east to west', () => {
    const g = gen(1, '12,8/25,14/19,9/2,7'); // a planet that came out as vertical stripes
    let same = 0;
    for (let y = 2; y < H - 3; y++)
      for (let x = 0; x < W; x++) same += g[y * W + x].n === g[(y + 1) * W + x].n;
    expect(same / ((H - 5) * W)).toBeLessThan(0.9);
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

  it('keeps the maps of every layer exactly as they are (if this fails on purpose, bump SAVE_VERSION)', () => {
    const prints = LAYERS.map((_, L) => ['root', '12,8', 'a/b'].map((k) => hs(JSON.stringify(gen(L, k)))));
    expect(prints).toEqual([
      [2247391925, 2357160044, 1756924025], // streets: random 16/32/64-tile blocks, main road every 8th (save v14)
      [2430361419, 1011884198, 3503533619],
      [947744050, 1251058558, 814167260],
      [600398284, 1785118434, 895788014],
      [181892383, 1337721661, 3791299112],
      [3125350158, 4224494772, 2452232825],
    ]);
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
  it('makes 3 different factions and 6 NPCs (10 on streets) within the layer tier band', () => {
    LAYERS.forEach((_, L) => {
      const v = mk(L, 'key' + L);
      expect(new Set(v.fac.map((f) => f.n)).size).toBe(3);
      expect(v.npcs).toHaveLength(L === 0 ? 10 : 6);
      for (const n of v.npcs) {
        expect(n.t).toBeGreaterThanOrEqual(BASE[L]);
        expect(n.t).toBeLessThanOrEqual(BASE[L] + 2);
      }
    });
  });

  it('gives streets ten people, the first six exactly as before streets had ten', () => {
    const v = mk(0, 'road/planet/3,5');
    expect(v.npcs).toHaveLength(10);
    expect(v.npcs.slice(0, 6).map((n) => [n.name, n.x, n.y, n.t, n.f, n.ps, n.st.pow])).toEqual([
      ['Lunthu', 9, 16, 8, 0, 'aura', 32],
      ['Exvivi', 9, 19, 8, 1, 'qi', 69],
      ['Vedra', 37, 24, 8, 2, 'ki', 31],
      ['Kari', 29, 17, 7, 0, 'aura', 47],
      ['Viri', 21, 18, 7, 1, 'qi', 71],
      ['Orexri', 30, 23, 6, -1, 'ki', 77],
    ]);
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
