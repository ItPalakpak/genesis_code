import { describe, it, expect } from 'vitest';
import { gen, NAMES, W } from './world.js';
import { lotRects, buildingLots, streetStructures, STRUCTURE_TYPES } from './structures.js';
import { hasPattern } from './pixelPatterns.js';

const streets = Array.from({ length: 12 }, (_, i) => 'struct' + i);

describe('lots', () => {
  it('cuts every building tile into exactly one rectangle of building tiles, at most 5 a side', () => {
    for (const key of streets) {
      const g = gen(0, key);
      const covered = new Map();
      for (const rect of lotRects(g)) {
        expect(rect.w).toBeLessThanOrEqual(5);
        expect(rect.h).toBeLessThanOrEqual(5);
        for (let y = rect.y; y < rect.y + rect.h; y++)
          for (let x = rect.x; x < rect.x + rect.w; x++) {
            expect(g[y * W + x].n).toBe(NAMES.bld);
            covered.set(y * W + x, (covered.get(y * W + x) ?? 0) + 1);
          }
      }
      const blds = g.flatMap((c, i) => (c.n === NAMES.bld ? [i] : []));
      expect([...covered.keys()].sort((a, b) => a - b)).toEqual(blds);
      expect([...covered.values()].every((n) => n === 1)).toBe(true);
    }
  });

  it('groups only touching tiles into one lot', () => {
    const g = gen(0, streets[0]);
    for (const lot of buildingLots(g))
      if (lot.length > 1)
        for (const i of lot)
          expect(
            lot.some(
              (j) =>
                j !== i &&
                Math.abs((j % W) - (i % W)) + Math.abs(Math.floor(j / W) - Math.floor(i / W)) === 1,
            ),
          ).toBe(true);
  });
});

describe('streetStructures', () => {
  it('is the same every visit', () => {
    const g = gen(0, streets[1]);
    expect(streetStructures(g, streets[1])).toEqual(streetStructures(g, streets[1]));
  });

  it('mixes many kinds on one street instead of repeating a few', () => {
    for (const key of streets) {
      const { structures } = streetStructures(gen(0, key), key);
      if (structures.length < 15) continue;
      expect(new Set(structures.map((s) => s.kind)).size).toBeGreaterThanOrEqual(10);
    }
  });

  it('uses every structure type across a handful of streets', () => {
    const seen = new Set();
    for (const key of streets)
      for (const s of streetStructures(gen(0, key), key).structures) seen.add(s.kind);
    expect([...seen].sort()).toEqual([...STRUCTURE_TYPES].sort());
  });

  it('builds from drawable cubes that stand on or above the ground, near their own rectangle', () => {
    for (const key of streets.slice(0, 4))
      for (const { rect, cubes } of streetStructures(gen(0, key), key).structures) {
        expect(cubes.length).toBeGreaterThan(0);
        for (const c of cubes) {
          expect(hasPattern(c.mat)).toBe(true);
          expect(c.c).toMatch(/^#[0-9a-f]{6}$/i);
          expect([1, 0.5, 0.25]).toContain(c.s);
          expect(c.y).toBeGreaterThanOrEqual(0);
          expect(c.x).toBeGreaterThan(rect.x - 1);
          expect(c.x).toBeLessThan(rect.x + rect.w + 1);
          expect(c.z).toBeGreaterThan(rect.y - 1);
          expect(c.z).toBeLessThan(rect.y + rect.h + 1);
        }
      }
  });

  it('records how high a character stands on each built tile', () => {
    const key = streets[2];
    const g = gen(0, key);
    const { tops } = streetStructures(g, key);
    expect(tops.size).toBeGreaterThan(0);
    for (const [i, top] of tops) {
      expect(g[i].n).toBe(NAMES.bld);
      expect(top).toBeGreaterThan(0);
    }
  });
});
