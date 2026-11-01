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
  bubblePairs,
  webNodes,
  UNIVERSE_SHAPES,
  universeShape,
  universePoint,
  universeAt,
  scatter,
  BIOMES,
  streetBiome,
  streetPlants,
  PLANT_KINDS,
  plantVoxels,
  streetLandscape,
  planetPlants,
  snowCap,
  planetClouds,
  GIANT_FORMS,
  giantSize,
  giantVoxels,
  plantLook,
  biomeLook,
  withPeaks,
  PEAK_MIN,
  PEAK_MAX,
  PEAK_TIP,
  peakShape,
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
  it('floats tiles at fixed heights between -5 and 5, using a good part of that range', () => {
    expect(universeDepth('u', 4, 5)).toBe(universeDepth('u', 4, 5));
    const heights = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) heights.push(universeDepth('u', x, y));
    expect(Math.max(...heights.map(Math.abs))).toBeLessThanOrEqual(5);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(4);
  });

  it('finds the knots where three or more strands meet (diagonal neighbours count)', () => {
    const web = (tiles) => {
      const g = Array.from({ length: W * H }, () => ({ n: NAMES.void }));
      for (const [x, y] of tiles) g[y * W + x] = { n: NAMES.fil };
      return g;
    };
    expect(
      webNodes(
        web([
          [4, 5],
          [5, 5],
          [6, 5],
        ]),
      ),
    ).toEqual([]); // a straight strand has no knot
    const t = web([
      [4, 5],
      [5, 5],
      [6, 5],
      [5, 4],
    ]); // a T: the stem tile also touches all three
    expect(webNodes(t)).toEqual([
      { x: 5, y: 4 },
      { x: 5, y: 5 },
    ]);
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

  it('floats bubbles at different heights, at most 4 above or below the middle', () => {
    expect(list.every((b) => Math.abs(b.y) <= 4)).toBe(true);
    expect(Math.max(...list.map((b) => b.y)) - Math.min(...list.map((b) => b.y))).toBeGreaterThan(3);
  });

  it('pairs the closest bubbles first, each pair once', () => {
    const pairs = bubblePairs(list, 5);
    expect(pairs).toHaveLength(5);
    expect(pairs.every((p) => p.i < p.j)).toBe(true);
    expect(new Set(pairs.map((p) => p.i + '-' + p.j)).size).toBe(5);
    expect(pairs.map((p) => p.d)).toEqual([...pairs.map((p) => p.d)].sort((a, b) => a - b));
  });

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

describe('scatter', () => {
  it('places fixed spots inside the ring and the height band', () => {
    const spots = scatter('s', 200, { inner: 4, outer: 18, height: 6 });
    expect(scatter('s', 200, { inner: 4, outer: 18, height: 6 })).toEqual(spots);
    for (const p of spots) {
      const d = Math.hypot(p.x, p.z);
      expect(d).toBeGreaterThanOrEqual(4 - 1e-9);
      expect(d).toBeLessThanOrEqual(18 + 1e-9);
      expect(Math.abs(p.y)).toBeLessThanOrEqual(3);
      expect(p.k).toBeGreaterThanOrEqual(0);
      expect(p.k).toBeLessThan(1);
    }
  });

  it('spreads evenly over the ring, not bunched at the middle', () => {
    const spots = scatter('s', 2000, { outer: 10 });
    const inside = spots.filter((p) => Math.hypot(p.x, p.z) < 5).length; // a quarter of the area
    expect(inside / 2000).toBeGreaterThan(0.2);
    expect(inside / 2000).toBeLessThan(0.3);
  });
});

describe('universe shapes', () => {
  const seeds = Array.from({ length: 60 }, (_, i) => 'u' + i);
  const seedOf = (name) => seeds.find((s) => universeShape(s).name === name);
  const tiles = (seed) => {
    const out = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) out.push(universeAt(seed, x, y));
    return out;
  };

  it('gives each universe one shape, the same every visit, and uses every kind of shape', () => {
    expect(universeShape('u3')).toEqual(universeShape('u3'));
    expect(new Set(seeds.map((s) => universeShape(s).name))).toEqual(new Set(UNIVERSE_SHAPES));
  });

  for (const name of ['amoeba', 'strip', 'warpedBox', 'ring', 'saddle'])
    it(`${name}: stays within 30 units, keeps neighbouring tiles close, and is not flat`, () => {
      const seed = seedOf(name);
      const pts = tiles(seed);
      expect(Math.max(...pts.map((p) => Math.hypot(p.x, p.y, p.z)))).toBeLessThan(30);
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W - 1; x++) {
          const a = pts[y * W + x];
          const b = pts[y * W + x + 1];
          expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(4);
        }
      const ys = pts.map((p) => p.y);
      expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(6);
    });

  it('bends the map without piling it into one spot', () => {
    for (const name of UNIVERSE_SHAPES) {
      const pts = tiles(seedOf(name));
      const spread = (k) => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k]));
      expect(spread('x') + spread('z')).toBeGreaterThan(30);
    }
    expect(universePoint('u1', 0, 0, 0)).toEqual(universePoint('u1', 0, 0, 0));
  });
});

describe('street landscapes', () => {
  const seeds = Array.from({ length: 40 }, (_, i) => 'st' + i);
  const g = gen(0, SEED);

  it('gives a street with no planet to ask one of the four plain biomes, the same every visit', () => {
    expect(streetBiome(SEED)).toBe(streetBiome(SEED));
    expect(new Set(seeds.map(streetBiome))).toEqual(new Set(['temperate', 'desert', 'snowy', 'tropical']));
    for (const biome of Object.keys(BIOMES)) expect(BIOMES[biome].sky).toBeGreaterThan(0);
  });

  it("grows plants only on park tiles, with trees of the street's own biome", () => {
    const plants = streetPlants(g, SEED);
    expect(plants.length).toBeGreaterThan(0);
    expect(plants.every((p) => g[p.y * W + p.x].n === NAMES.grass)).toBe(true);
    const { trees, small } = BIOMES[streetBiome(SEED)];
    expect(plants.every((p) => trees.includes(p.kind) || small.includes(p.kind) || p.kind === 'reeds')).toBe(
      true,
    );
    expect(streetPlants(g, SEED)).toEqual(plants);
  });

  it('builds every plant from cubes standing on the ground, inside its tile or just over the edge', () => {
    for (const kind of PLANT_KINDS) {
      const cubes = plantVoxels(kind, 'p1');
      expect(cubes.length).toBeGreaterThan(0);
      expect(Math.min(...cubes.map((c) => c.y))).toBe(0);
      expect(cubes.every((c) => Math.abs(c.x) <= 2 && Math.abs(c.z) <= 2)).toBe(true);
      expect(new Set(cubes.map((c) => `${c.x},${c.y},${c.z}`)).size).toBe(cubes.length); // no two cubes in one spot
    }
    expect(plantVoxels('oak', 'p1')).toEqual(plantVoxels('oak', 'p1'));
  });

  it('surrounds the city with land that rises from hills near the edge to mountains far away', () => {
    const land = streetLandscape(SEED);
    expect(land.every((c) => c.gx < 0 || c.gx >= W || c.gy < 0 || c.gy >= H)).toBe(true); // never on the map
    expect(land).toHaveLength((W + 28) * (H + 28) - W * H);
    const near = land.filter(
      (c) => Math.min(Math.abs(c.gx + 0.5 - W / 2) - W / 2, 99) < 3 && c.gy >= 0 && c.gy < H,
    );
    const far = land.filter((c) => c.gx < -10 || c.gx >= W + 10);
    const mean = (list) => list.reduce((s, c) => s + c.h, 0) / list.length;
    expect(mean(far)).toBeGreaterThan(mean(near));
    expect(land.every((c) => c.h >= 1 && /^#[0-9a-f]{6}$/i.test(c.c))).toBe(true);
  });

  it('differs from street to street', () => {
    const a = streetLandscape('st1')
      .map((c) => c.h)
      .join();
    const b = streetLandscape('st2')
      .map((c) => c.h)
      .join();
    expect(a).not.toBe(b);
  });
});

describe('planet landscapes', () => {
  const g = gen(1, '12,8/25,14/19,9/23,12');

  it('grows trees only on forest tiles, pines toward the poles and palms or jungle near the equator', () => {
    const plants = planetPlants(g, 'p');
    expect(plants.length).toBeGreaterThan(0);
    expect(plants.every((p) => g[p.y * W + p.x].n === NAMES.forest)).toBe(true);
    const lat = (p) => Math.abs(p.y + 0.5 - H / 2) / (H / 2);
    expect(plants.filter((p) => lat(p) > 0.6).every((p) => p.kind === 'snowpine')).toBe(true);
    expect(plants.filter((p) => lat(p) < 0.25).every((p) => p.kind === 'palm' || p.kind === 'jungle')).toBe(
      true,
    );
  });

  it('caps mountains with snow away from the equator', () => {
    expect(snowCap('p', 5, 1)).toBe(true);
    expect(snowCap('p', 5, H - 2)).toBe(true);
  });

  it('gives each planet its own cloud cover, from clear to cloudy', () => {
    const counts = Array.from({ length: 40 }, (_, i) => planetClouds('pl' + i).length);
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(2);
    expect(Math.max(...counts)).toBeGreaterThan(15);
    expect(planetClouds('pl1')).toEqual(planetClouds('pl1'));
    for (const cloud of planetClouds('pl1')) expect(Math.abs(cloud.lat)).toBeLessThanOrEqual(Math.PI * 0.4);
  });
});

describe('vegetation variety', () => {
  // wild land everywhere but a few roads: room for big trees and giants
  const KEYS = Array.from({ length: 80 }, (_, i) => `veg/${i % 40},${3 + (i % 17)}`);
  const open = (cell) => cell?.n === NAMES.grass && !cell.noTree && !cell.noPlant && !cell.crop;
  const all = KEYS.flatMap((key) => {
    const g = gen(0, key);
    return streetPlants(g, key, biomeLook('temperate')).map((p) => ({ ...p, g, key }));
  });

  it('grows trees of many sizes: big ones 2–4 times the usual where their canopy hangs over park only', () => {
    const big = all.filter((p) => p.size);
    expect(big.length).toBeGreaterThan(5);
    for (const p of big) {
      expect(p.size).toBeGreaterThanOrEqual(2);
      expect(p.size).toBeLessThanOrEqual(4);
      const half = (1.5 * plantLook(p.kind, `${p.key}:${p.x},${p.y}`).scale * p.size) / 3;
      const reach = Math.ceil(half - 0.5);
      for (let dy = -reach; dy <= reach; dy++)
        for (let dx = -reach; dx <= reach; dx++)
          if (Math.hypot(dx, dy) <= reach + 0.5) expect(open(p.g[(p.y + dy) * W + p.x + dx])).toBe(true);
    }
    const scales = new Set(all.map((p) => plantLook(p.kind, `${p.key}:${p.x},${p.y}`).scale.toFixed(1)));
    expect(scales.size).toBeGreaterThan(6);
  });

  it('grows a few giants as tall as towers, with open park all round under their canopy', () => {
    const giants = all.filter((p) => p.giant);
    expect(giants.length).toBeGreaterThan(0);
    for (const p of giants) {
      const { reach } = giantSize(p.kind, `${p.key}:${p.x},${p.y}`);
      for (let dy = -reach; dy <= reach; dy++)
        for (let dx = -reach; dx <= reach; dx++) {
          if (Math.hypot(dx, dy) > reach + 0.5) continue;
          expect(p.x + dx).toBeGreaterThanOrEqual(0);
          expect(p.x + dx).toBeLessThan(W);
          expect(open(p.g[(p.y + dy) * W + p.x + dx])).toBe(true);
        }
    }
  });

  it('builds every giant in its own form, under the free-flying cars and inside its reach', () => {
    for (const kind of Object.keys(GIANT_FORMS))
      for (const seed of ['a', 'b', 'c']) {
        const { height, reachCubes } = giantSize(kind, seed);
        const cubes = giantVoxels(kind, seed);
        expect(cubes.length).toBeGreaterThan(20);
        expect(Math.min(...cubes.map((c) => c.y))).toBe(0);
        expect(Math.max(...cubes.map((c) => c.y))).toBeLessThan(height);
        expect(height * 0.5).toBeLessThanOrEqual(22); // blocks; free flyers start at 26
        expect(cubes.every((c) => Math.max(Math.abs(c.x), Math.abs(c.z)) <= reachCubes + 1)).toBe(true);
        expect(new Set(cubes.map((c) => `${c.x},${c.y},${c.z}`)).size).toBe(cubes.length);
      }
    expect(giantVoxels('oak', 'a')).toEqual(giantVoxels('oak', 'a'));
  });

  it('gives each biome its own trees and small plants, all of them buildable', () => {
    for (const { trees, small } of Object.values(BIOMES))
      for (const kind of [...trees, ...small]) expect(PLANT_KINDS).toContain(kind);
    const kinds = new Set(all.map((p) => p.kind));
    expect(kinds.size).toBeGreaterThan(10);
  });
});

describe('planet mountains', () => {
  const maps = Array.from({ length: 30 }, (_, i) => ({ seed: 'peaks' + i, g: gen(1, 'peaks' + i) }));
  const peaked = maps.map(({ seed, g }) => ({ g, p: withPeaks(g, seed) }));
  const mountains = peaked.flatMap(({ g, p }) =>
    p.map((cell, i) => ({ cell, i, g })).filter(({ cell }) => cell.n === NAMES.mtn),
  );
  const around = (g, i) => {
    const x = i % W,
      y = Math.floor(i / W);
    let n = 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++)
        if ((dx || dy) && g[(y + dy) * W + ((x + dx + W) % W)]?.n === NAMES.mtn) n++;
    return n;
  };

  it('gives every mountain its own height, 6 to 13 layers, and leaves other tiles alone', () => {
    expect(mountains.length).toBeGreaterThan(50);
    for (const { cell } of mountains) {
      expect(planetHeight(cell)).toBeGreaterThanOrEqual(PEAK_MIN);
      expect(planetHeight(cell)).toBeLessThanOrEqual(PEAK_MAX);
    }
    expect(new Set(mountains.map(({ cell }) => cell.h)).size).toBeGreaterThan(5);
    for (const { g, p } of peaked) p.forEach((cell, i) => cell.n !== NAMES.mtn && expect(cell).toBe(g[i]));
    expect(withPeaks(maps[0].g, maps[0].seed)).toEqual(peaked[0].p);
  });

  it('raises the peaks inside a range above the ridges at its edge', () => {
    const mean = (list) => list.reduce((s, { cell }) => s + cell.h, 0) / list.length;
    const inner = mountains.filter(({ g, i }) => around(g, i) === 8);
    const edge = mountains.filter(({ g, i }) => around(g, i) <= 2);
    expect(inner.length).toBeGreaterThan(5);
    expect(mean(inner)).toBeGreaterThan(mean(edge) + 3);
  });

  it('reads a mountain without a height, or a changed tile, at the usual height', () => {
    expect(planetHeight({ n: NAMES.mtn })).toBe(PEAK_MIN);
    expect(planetHeight({ n: NAMES.forest, h: 12 })).toBe(3);
  });
});

describe('planet peak shapes', () => {
  const shapes = Array.from({ length: 200 }, (_, i) => peakShape('peaks', i % 40, Math.floor(i / 40)));

  it('narrow each peak at its own uneven pace, never wider than the tile or thinner than the tip', () => {
    for (const s of shapes)
      for (let level = PEAK_MIN; level < PEAK_MAX; level++) {
        expect(s.width(level)).toBeLessThanOrEqual(1);
        expect(s.width(level)).toBeGreaterThanOrEqual(PEAK_TIP);
      }
    expect(new Set(shapes.map((s) => s.width(PEAK_MAX - 2).toFixed(3))).size).toBeGreaterThan(50);
  });

  it('lean summits off centre toward every side, the same every visit', () => {
    const leans = shapes.map((s) => s.lean);
    for (const [e, n] of leans) {
      expect(Math.abs(e)).toBeLessThanOrEqual(1);
      expect(Math.abs(n)).toBeLessThanOrEqual(1);
    }
    for (const side of [(l) => l[0] > 0.5, (l) => l[0] < -0.5, (l) => l[1] > 0.5, (l) => l[1] < -0.5])
      expect(leans.some(side)).toBe(true);
    expect(peakShape('peaks', 3, 4).lean).toEqual(peakShape('peaks', 3, 4).lean);
  });
});
