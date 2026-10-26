import { describe, it, expect } from 'vitest';
import { gen, NAMES, W, H } from './world.js';
import { islandVoxels, planetIslands, skyIslands, islandCount } from './islands.js';
import { PLANET_SIZES, planetSize, planetCities, PLANET_TYPE_NAMES } from './planetTypes.js';

describe('islandVoxels', () => {
  it('is widest on top and narrows toward a rocky bottom', () => {
    for (let i = 0; i < 20; i++) {
      const cubes = islandVoxels('i' + i, 3).filter((c) => c.part !== 'water');
      const width = (y) => cubes.filter((c) => c.y === y).length;
      const bottom = Math.min(...cubes.map((c) => c.y));
      expect(width(0)).toBeGreaterThan(width(bottom));
      expect(cubes.filter((c) => c.y === 0).every((c) => c.part === 'top')).toBe(true);
      expect(cubes.find((c) => c.y === bottom).part).toBe('rock');
    }
  });

  it('gives some islands a waterfall that falls past the bottom, and is the same for the same seed', () => {
    const falls = Array.from({ length: 40 }, (_, i) => islandVoxels('w' + i, 3)).filter((c) =>
      c.some((q) => q.part === 'water'),
    );
    expect(falls.length).toBeGreaterThan(0);
    for (const cubes of falls) {
      const rockBottom = Math.min(...cubes.filter((c) => c.part !== 'water').map((c) => c.y));
      expect(Math.min(...cubes.filter((c) => c.part === 'water').map((c) => c.y))).toBeLessThan(rockBottom);
    }
    expect(islandVoxels('same', 3)).toEqual(islandVoxels('same', 3));
  });
});

describe('island placement', () => {
  it('floats a type-dependent number of islands between the mountains and the clouds', () => {
    for (const type of PLANET_TYPE_NAMES) {
      const list = planetIslands('p', type);
      expect(list).toHaveLength(islandCount(type));
      for (const isle of list) {
        expect(isle.lift).toBeGreaterThanOrEqual(0);
        expect(isle.lift).toBeLessThan(1);
        expect(Math.abs(isle.lat)).toBeLessThan(Math.PI / 2);
      }
    }
    expect(islandCount('crystal')).toBeGreaterThan(islandCount('desert'));
  });

  it('keeps street sky islands outside the city and high up', () => {
    for (const isle of skyIslands('s', 'jungle')) {
      expect(Math.hypot(isle.x, isle.z)).toBeGreaterThan(Math.hypot(W / 2, H / 2));
      expect(isle.y).toBeGreaterThan(10);
    }
  });
});

describe('planet size and cities', () => {
  it('uses every size, and bigger sizes are drawn bigger and hold more cities', () => {
    const seen = new Set(Array.from({ length: 200 }, (_, i) => planetSize('k' + i)));
    expect(seen.size).toBe(Object.keys(PLANET_SIZES).length);
    const sizes = Object.values(PLANET_SIZES);
    sizes.slice(1).forEach((s, i) => {
      expect(s.scale).toBeGreaterThan(sizes[i].scale);
      expect(s.cities).toBeGreaterThan(sizes[i].cities);
    });
  });

  it('builds cities only on dry, open land, far more on giant planets than small ones', () => {
    const land = new Set([NAMES.sand, NAMES.forest, NAMES.hills]);
    const byName = { small: [], giant: [] };
    for (let i = 0; i < 300; i++) {
      const key = 'c' + i;
      const g = gen(1, key);
      const tiles = planetCities(g, key);
      for (const t of tiles) expect(land.has(g[t.y * W + t.x].n)).toBe(true);
      expect(new Set(tiles.map((t) => t.y * W + t.x)).size).toBe(tiles.length);
      if (byName[planetSize(key)]) byName[planetSize(key)].push(tiles.length);
    }
    const avg = (a) => a.reduce((s, n) => s + n, 0) / a.length;
    expect(avg(byName.small)).toBeLessThan(avg(byName.giant) / 4); // a small planet still has a town or so
    expect(avg(byName.giant)).toBeGreaterThan(5);
  });
});
