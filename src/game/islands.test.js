import { describe, it, expect } from 'vitest';
import { gen, NAMES, W } from './world.js';
import { islandOutline, islandVoxels, planetIslands, islandCount } from './islands.js';
import { PLANET_SIZES, planetSize, planetCities, PLANET_TYPE_NAMES } from './planetTypes.js';

describe('islandVoxels', () => {
  it('is widest on top and narrows toward a rocky bottom', () => {
    for (let i = 0; i < 20; i++) {
      const cubes = islandVoxels('i' + i, 3).filter((c) => c.part !== 'water');
      const width = (y) => cubes.filter((c) => c.y === y).length;
      const bottom = Math.min(...cubes.map((c) => c.y));
      expect(width(0)).toBeGreaterThan(width(bottom));
      const colTop = new Map();
      for (const c of cubes) colTop.set(c.x + ',' + c.z, Math.max(colTop.get(c.x + ',' + c.z) ?? -99, c.y));
      expect(cubes.filter((c) => c.y === colTop.get(c.x + ',' + c.z)).every((c) => c.part === 'top')).toBe(
        true,
      );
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

describe('islandOutline', () => {
  it('goes round the block island: no further than its cubes, never through the middle, same every time', () => {
    for (let i = 0; i < 20; i++) {
      const cubes = islandVoxels('i' + i, 3);
      const land = cubes.filter((c) => c.part !== 'water');
      const { reach, depth, fall } = islandOutline('i' + i, 3);
      const furthest = Math.max(...land.map((c) => Math.hypot(Math.abs(c.x) + 0.5, Math.abs(c.z) + 0.5)));
      for (const r of reach) {
        expect(r).toBeGreaterThan(0.5);
        expect(r).toBeLessThanOrEqual(furthest);
      }
      expect(depth).toBeGreaterThanOrEqual(-Math.min(...land.map((c) => c.y)));
      expect(fall).toBe(land.length < cubes.length);
      expect(islandOutline('i' + i, 3)).toEqual({ reach, depth, fall });
    }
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

  it('varies the shapes: big islands differ in width, depth and hills', () => {
    const shapes = Array.from({ length: 8 }, (_, i) => islandVoxels('v' + i, 20));
    const widths = new Set(shapes.map((c) => c.filter((q) => q.y === 0).length));
    const hills = shapes.filter((c) => c.some((q) => q.y > 0));
    expect(widths.size).toBe(8);
    expect(hills.length).toBeGreaterThan(0);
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
