import { describe, it, expect } from 'vitest';
import { gen, W, H, NAMES } from './world.js';
import { tileToWorld, worldToTile, streetHeight, streetColumns } from './space.js';

const SEED = '12,8/25,14/19,9/23,12/20,13';

describe('tile ↔ world position', () => {
  it('puts the map centre at the origin and round-trips every corner', () => {
    expect(tileToWorld(20, 13)).toEqual({ x: 0.5, z: 0.5 });
    for (const [x, y] of [
      [0, 0],
      [W - 1, 0],
      [0, H - 1],
      [W - 1, H - 1],
    ]) {
      const p = tileToWorld(x, y);
      expect(worldToTile(p.x, p.z)).toEqual({ x, y });
    }
  });

  it('returns null outside the map', () => {
    expect(worldToTile(-W, 0)).toBeNull();
    expect(worldToTile(0, H)).toBeNull();
  });
});

describe('street columns', () => {
  const g = gen(0, SEED);
  const cols = streetColumns(g, SEED);

  it('has one column per tile in grid order', () => {
    expect(cols).toHaveLength(W * H);
    expect(cols[W + 2]).toMatchObject({ x: 2, y: 1, c: g[W + 2].c });
  });

  it('sinks canals below the ground and raises buildings above it', () => {
    const height = (n) => cols.filter((c) => c.n === n).map((c) => c.h);
    const roads = height(NAMES.road);
    expect(Math.max(...height(NAMES.water))).toBeLessThan(Math.min(...roads));
    expect(Math.min(...height(NAMES.bld))).toBeGreaterThan(Math.max(...roads));
  });

  it('gives a building the same height on every visit, and different seeds can differ', () => {
    const bld = { n: NAMES.bld };
    expect(streetHeight(bld, 3, 4, SEED)).toBe(streetHeight(bld, 3, 4, SEED));
    const heights = new Set(Array.from({ length: 40 }, (_, i) => streetHeight(bld, i, 0, SEED)));
    expect(heights.size).toBeGreaterThan(1);
  });
});
