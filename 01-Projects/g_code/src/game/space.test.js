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
  SYSTEM_ROW,
  GALAXY_ROW,
  discPos,
  discTile,
  galaxyStars,
  galaxyHalo,
  galaxyWarp,
  GALAXY_RADIUS,
  orbitOf,
  orbitSpeed,
  orbitTilt,
  orbitPoint,
  skyPlaces,
  universeDepth,
  filamentLinks,
  bubbles,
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
    expect(discPos(20, 13, SYSTEM_ROW)).toEqual({ x: 0, z: 0 });
    expect(orbitOf(20, 13 + 7).r).toBeCloseTo(10, 10); // 7 rows down on the squashed map = 10 units
    expect(orbitOf(30, 13).r).toBe(10);
  });

  it('maps every tile back to itself and the outside to null', () => {
    for (const [x, y] of [
      [0, 0],
      [W - 1, H - 1],
      [7, 19],
    ]) {
      for (const row of [SYSTEM_ROW, GALAXY_ROW]) {
        const p = discPos(x, y, row);
        expect(discTile(p.x, p.z, row)).toEqual({ x, y });
        expect(discTile(p.x + 0.4, p.z - 0.45 * row, row)).toEqual({ x, y }); // anywhere inside the tile
      }
    }
    expect(discTile(-W, 0, SYSTEM_ROW)).toBeNull();
    expect(discTile(0, H * GALAXY_ROW, GALAXY_ROW)).toBeNull();
  });

  it('moves outer planets more slowly', () => {
    expect(orbitSpeed(14)).toBeLessThan(orbitSpeed(5));
    expect(orbitSpeed(0)).toBe(orbitSpeed(1)); // no divide-by-zero at the sun
  });
});

describe('galaxy star cloud', () => {
  const stars = galaxyStars('12,8/25,14', 3000);
  const dist = (s) => Math.hypot(s.x, s.z);
  const perArea = (lo, hi) => stars.filter((s) => dist(s) >= lo && dist(s) < hi).length / (hi * hi - lo * lo);

  it('makes the asked number of stars, the same ones every time', () => {
    expect(stars).toHaveLength(3000);
    expect(galaxyStars('12,8/25,14', 3000)).toEqual(stars);
  });

  it('is round, with a rim that fades out instead of a straight cut', () => {
    expect(Math.max(...stars.map(dist))).toBeLessThanOrEqual(GALAXY_RADIUS);
    expect(perArea(18, 21)).toBeLessThan(perArea(12, 15) / 2);
    // corners of the old rectangle are empty: nothing past the radius in any direction
    expect(stars.some((s) => Math.abs(s.x) > 18 && Math.abs(s.z) > 18)).toBe(false);
  });

  it('crowds stars toward the core and makes the middle a ball, not a plate', () => {
    expect(perArea(0, 5)).toBeGreaterThan(perArea(10, 15) * 3);
    const core = stars.filter((s) => dist(s) < 2);
    expect(Math.max(...core.map((s) => Math.abs(s.y)))).toBeGreaterThan(1.5);
  });
});

describe('galaxy warp and halo', () => {
  it('is flat at the centre and bends the rim up on one side and down on the other', () => {
    expect(galaxyWarp('g', 0, 0)).toBeCloseTo(0, 10);
    const rim = Array.from({ length: 36 }, (_, i) => {
      const a = (i / 36) * 2 * Math.PI;
      return galaxyWarp('g', GALAXY_RADIUS * Math.cos(a), GALAXY_RADIUS * Math.sin(a));
    });
    expect(Math.max(...rim)).toBeGreaterThan(2);
    expect(Math.min(...rim)).toBeLessThan(-2);
    expect(Math.max(...rim.map(Math.abs))).toBeLessThanOrEqual(2.6);
  });

  it('scatters halo stars all round the galaxy, above and below the disc', () => {
    const halo = galaxyHalo('g', 600);
    expect(halo).toHaveLength(600);
    expect(galaxyHalo('g', 600)).toEqual(halo);
    expect(halo.filter((p) => p.y > 8).length).toBeGreaterThan(20);
    expect(halo.filter((p) => p.y < -8).length).toBeGreaterThan(20);
    expect(halo.every((p) => Math.hypot(p.x, p.y, p.z) <= 26 + 1)).toBe(true);
  });
});

describe('universe web', () => {
  it('floats tiles at fixed heights between -3 and 3', () => {
    expect(universeDepth('u', 4, 5)).toBe(universeDepth('u', 4, 5));
    for (let x = 0; x < W; x++) expect(Math.abs(universeDepth('u', x, 7))).toBeLessThanOrEqual(3);
  });

  it('links touching filament tiles once each, and nothing else', () => {
    const g = Array.from({ length: W * H }, () => ({ n: NAMES.void }));
    for (const [x, y] of [
      [5, 5],
      [6, 5],
      [6, 6],
      [10, 10],
    ])
      g[y * W + x] = { n: NAMES.fil };
    const links = filamentLinks(g).map(([a, b]) => `${a.x},${a.y}-${b.x},${b.y}`);
    expect(links.sort()).toEqual(['5,5-6,5', '5,5-6,6', '6,5-6,6']);
  });

  it('does not link across the left and right edges', () => {
    const g = Array.from({ length: W * H }, () => ({ n: NAMES.void }));
    g[W - 1] = { n: NAMES.fil };
    g[W] = { n: NAMES.fil }; // (0, 1): next in memory, far away on the map
    expect(filamentLinks(g)).toEqual([]);
  });
});

describe('multiverse bubbles', () => {
  const list = bubbles('root');

  it('makes one bubble per universe seed, the same every time', () => {
    expect(list).toHaveLength(14);
    expect(bubbles('root')).toEqual(list);
  });

  it('keeps neighbouring bubbles apart unless the minimum size forces them together', () => {
    for (const a of list)
      for (const b of list) {
        if (a === b || a.r === 1.5 || b.r === 1.5) continue;
        expect(a.r + b.r).toBeLessThan(Math.hypot(a.x - b.x, a.z - b.z));
      }
  });
});

describe('tilted orbits', () => {
  const len = (p) => Math.hypot(p.x, p.y, p.z);

  it('tilts every orbit between about 6 and 29 degrees, fixed per planet', () => {
    expect(orbitTilt('s', 3, 4)).toEqual(orbitTilt('s', 3, 4));
    for (let x = 0; x < 30; x++) {
      const t = orbitTilt('s', x, 2);
      expect(Math.abs(t.incline)).toBeGreaterThanOrEqual(0.1);
      expect(Math.abs(t.incline)).toBeLessThanOrEqual(0.5);
    }
  });

  it('keeps planets at their distance from the sun all the way round', () => {
    const tilt = { incline: 0.4, node: 1.1 };
    for (let a = 0; a < 6.3; a += 0.5) expect(len(orbitPoint(8, a, tilt))).toBeCloseTo(8, 10);
  });

  it('lifts the orbit out of the flat plane by the tilt, and leaves it flat with no tilt', () => {
    const tilt = { incline: 0.4, node: 0 };
    const highest = Math.max(...Array.from({ length: 64 }, (_, i) => orbitPoint(10, (i / 64) * 6.3, tilt).y));
    expect(highest).toBeCloseTo(10 * Math.sin(0.4), 1);
    expect(orbitPoint(10, 1, { incline: 0, node: 2 }).y).toBeCloseTo(0, 10);
    expect(orbitPoint(10, 0, tilt).y).toBeCloseTo(0, 10); // the node line itself stays in the plane
  });
});

describe('sky places', () => {
  it('spreads fixed spots between the near and far distance', () => {
    const spots = skyPlaces('s', 50, 140, 180);
    expect(skyPlaces('s', 50, 140, 180)).toEqual(spots);
    for (const p of spots) {
      const d = Math.hypot(p.x, p.y, p.z);
      expect(d).toBeGreaterThanOrEqual(140);
      expect(d).toBeLessThanOrEqual(180);
    }
    expect(spots.some((p) => p.y > 0) && spots.some((p) => p.y < 0)).toBe(true);
  });

  it('keeps spots inside a height band when given one', () => {
    for (const p of skyPlaces('s', 50, 140, 180, -0.7, -0.2)) {
      const height = p.y / Math.hypot(p.x, p.y, p.z);
      expect(height).toBeGreaterThanOrEqual(-0.7);
      expect(height).toBeLessThanOrEqual(-0.2);
    }
  });
});
