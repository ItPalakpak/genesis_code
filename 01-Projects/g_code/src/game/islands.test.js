import { describe, it, expect } from 'vitest';
import { gen, NAMES, W, H } from './world.js';
import {
  islandVoxels,
  planetIslands,
  skyIslands,
  islandCount,
  islandDepth,
  dressIsland,
  describeIsland,
} from './islands.js';
import { streetLook } from './streetLook.js';
import { WALK_THROUGH } from './space.js';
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

  it('keeps big street sky islands clear of the city, high up, with their points above the rooftops', () => {
    for (let i = 0; i < 20; i++)
      for (const isle of skyIslands('s' + i, 'jungle')) {
        expect(Math.hypot(isle.x, isle.z) - isle.radius * 1.9).toBeGreaterThan(Math.hypot(W / 2, H / 2));
        expect(isle.y).toBeGreaterThanOrEqual(48);
        expect(isle.radius).toBeGreaterThanOrEqual(15);
        expect(isle.y - islandDepth(isle.seed, isle.radius)).toBeGreaterThan(23.25); // the tallest building
      }
  });

  it('varies the shapes: big islands differ in width, depth and hills', () => {
    const shapes = Array.from({ length: 8 }, (_, i) => islandVoxels('v' + i, 20));
    const widths = new Set(shapes.map((c) => c.filter((q) => q.y === 0).length));
    const hills = shapes.filter((c) => c.some((q) => q.y > 0));
    expect(widths.size).toBe(8);
    expect(hills.length).toBeGreaterThan(0);
  });
});

describe('dressIsland', () => {
  const dress = (typeName, tileN) => {
    const look = streetLook('d', typeName, tileN);
    return { look, ...dressIsland('d:sky0', islandVoxels('d:sky0', 18), look) };
  };

  it("grows the street's own trees on a lush island", () => {
    const { look, plants } = dress('jungle');
    const trees = plants.filter((p) => p.kind !== 'bush' && !WALK_THROUGH.has(p.kind));
    expect(trees.length).toBeGreaterThan(10);
    expect(trees.every((p) => look.trees.includes(p.kind))).toBe(true);
  });

  it('keeps a desert island dry and a volcanic one bare, with lava for water', () => {
    expect(dress('desert').cubes.some((c) => c.name === 'canal')).toBe(false);
    const volcanic = dress('volcanic');
    expect(volcanic.plants).toHaveLength(0);
    for (const c of volcanic.cubes.filter((q) => q.name === 'canal'))
      expect(c.colour).toBe(volcanic.look.water);
  });

  it("wears the planet's rock colour underneath", () => {
    const { look, cubes } = dress('toxic');
    expect(cubes.filter((c) => c.name === 'mountains').every((c) => c.colour === look.rock)).toBe(true);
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

describe('describeIsland', () => {
  it('names the island by number, size, biome and what is on it', () => {
    const look = streetLook('d', 'jungle');
    const isle = { radius: 28 };
    const voxels = islandVoxels('d:sky0', 18);
    const dressed = dressIsland('d:sky0', voxels, look);
    const line = describeIsland(1, 4, isle, voxels, dressed, look);
    expect(line).toMatch(/^Sky island 2 of 4: a giant tropical island with /);
    expect(line).toMatch(/\d+ trees$/);
  });

  it('calls a volcanic island bare when nothing grows or flows on it', () => {
    const look = { biome: 'volcanic' };
    const line = describeIsland(
      0,
      1,
      { radius: 15 },
      [{ x: 0, y: 0, z: 0 }],
      { cubes: [], plants: [] },
      look,
    );
    expect(line).toBe('Sky island 1 of 1: a bare large volcanic island');
  });
});
