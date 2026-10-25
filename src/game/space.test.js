import { describe, it, expect } from 'vitest';
import { gen, W, H, NAMES } from './world.js';
import {
  tileToWorld,
  streetHeight,
  streetColumns,
  GLOBE_R,
  GLOBE_LAYER,
  planetHeight,
  planetColumns,
  globeUp,
  globeSurface,
  discPos,
  discTile,
  orbitOf,
  orbitSpeed,
} from './space.js';

const SEED = '12,8/25,14/19,9/23,12/20,13';

describe('tile → world position', () => {
  it('puts the map centre at the origin, one unit per tile', () => {
    expect(tileToWorld(20, 13)).toEqual({ x: 0.5, z: 0.5 });
    expect(tileToWorld(0, 0)).toEqual({ x: -W / 2 + 0.5, z: -H / 2 + 0.5 });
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

describe('planet globe', () => {
  const g = gen(1, '12,8/25,14/19,9/23,12');
  const len = (v) => Math.hypot(v.x, v.y, v.z);
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

  it('points "up" away from the centre, north at the top row and south at the bottom', () => {
    expect(len(globeUp(7, 9))).toBeCloseTo(1, 10);
    expect(globeUp(0, 0).y).toBeGreaterThan(0.99);
    expect(globeUp(0, H - 1).y).toBeLessThan(-0.99);
  });

  it('wraps around: the first and last columns are neighbours like any other two', () => {
    const step = dot(globeUp(5, 13), globeUp(6, 13));
    expect(dot(globeUp(0, 13), globeUp(W - 1, 13))).toBeCloseTo(step, 10);
  });

  it('raises mountains above land and land above oceans', () => {
    const h = (n) => planetHeight({ n });
    expect(h(NAMES.mtn)).toBeGreaterThan(h(NAMES.forest));
    expect(h(NAMES.forest)).toBeGreaterThan(h(NAMES.ocean));
    expect(h('something new')).toBe(h(NAMES.sand));
    expect(globeSurface({ n: NAMES.ocean })).toBeCloseTo(GLOBE_R + GLOBE_LAYER, 10);
  });

  it('has one column per tile with the tile colour', () => {
    const cols = planetColumns(g);
    expect(cols).toHaveLength(W * H);
    expect(cols[3]).toMatchObject({ x: 3, y: 0, c: g[3].c, h: planetHeight(g[3]) });
  });
});

describe('star system disc', () => {
  it('puts the sun tile at the centre and undoes the 2D squash', () => {
    expect(discPos(20, 13)).toEqual({ x: 0, z: 0 });
    expect(orbitOf(20, 13 + 7).r).toBeCloseTo(10, 10); // 7 rows down on the squashed map = 10 units
    expect(orbitOf(30, 13).r).toBe(10);
  });

  it('maps every tile back to itself and the outside to null', () => {
    for (const [x, y] of [
      [0, 0],
      [W - 1, H - 1],
      [7, 19],
    ]) {
      const p = discPos(x, y);
      expect(discTile(p.x, p.z)).toEqual({ x, y });
      expect(discTile(p.x + 0.4, p.z - 0.5)).toEqual({ x, y }); // anywhere inside the tile
    }
    expect(discTile(-W, 0)).toBeNull();
    expect(discTile(0, H)).toBeNull();
  });

  it('moves outer planets more slowly', () => {
    expect(orbitSpeed(14)).toBeLessThan(orbitSpeed(5));
    expect(orbitSpeed(0)).toBe(orbitSpeed(1)); // no divide-by-zero at the sun
  });
});
