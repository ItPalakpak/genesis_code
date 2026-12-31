import { describe, it, expect } from 'vitest';
import { gen, W, NAMES, streetFrame } from './world.js';
import { streetLook } from './streetLook.js';
import { groundLift } from './mountains.js';
import {
  streetLift,
  mountainStreet,
  onFootRoad,
  roadHeightAt,
  URBAN_MAX,
  MOUNTAINSIDE,
} from './mountainRoutes.js';
import { elevatedLines } from './elevated.js';
import { streetSubway } from './subway.js';
import { streetHighways, interchangeLand } from './highways.js';
import { getPlanetSea } from './coastalLine.js';
import { findPath, stepRise, CLIFF } from './paths.js';
import { areaRound, townsRound } from './testStreets.js';
import { makeSkyTraffic, stepSky, skySpot, CLEARANCE } from './skyTraffic.js';

// Streets on planets' mountain tiles, where the ground rises in terraces (game/mountainRoutes.js streetLift)
const tileOf = (key) => {
  const f = streetFrame(key);
  return getPlanetSea(f.base, f.wrap).planetG[(f.gy0 / 26) * W + f.gx0 / W].n;
};
const mountainStreets = [];
for (let p = 0; p < 12 && mountainStreets.length < 12; p++)
  for (let i = 0; i < 1040 && mountainStreets.length < 12; i += 37) {
    const key = `p${p}/planet/${i % W},${Math.floor(i / W)}`;
    if (tileOf(key) === NAMES.mtn && streetLift(key)) mountainStreets.push(key);
  }

describe('transport on mountain streets', () => {
  it('runs no elevated railway, subway or highway lane over rising ground: they end at its foot', () => {
    expect(mountainStreets.length).toBeGreaterThan(5);
    for (const key of mountainStreets) {
      const g = gen(0, key);
      expect(elevatedLines(g, key, 1)).toEqual([]);
      expect(streetSubway(g, key, 1).lines).toEqual([]);
      const lift = streetLift(key);
      const hw = streetHighways(interchangeLand(g, key, streetLook(key)), key, 1);
      for (const lane of hw.lanes)
        for (const p of lane.pts) {
          const [x, y] = [Math.floor(p.x), Math.floor(p.y)];
          if (x >= 0 && y >= 0 && x < W && y < 26) expect(lift[y * W + x]).toBe(0);
        }
    }
  });
});

describe('walking on mountain streets', () => {
  // a dressed street on a mountain's terraces, as the game builds it
  const viewOf = (key) => ({
    L: 0,
    seed: key,
    g: gen(0, key),
    look: streetLook(key, 'earthlike', NAMES.mtn),
  });
  const views = mountainStreets.map(viewOf);
  const hasCliff = (v) => v.g.some((_, i) => i % W < W - 1 && Math.abs(stepRise(v, i, i + 1)) >= CLIFF);

  it('climbs the terraces a step at a time and never walks up or down a cliff; flyers cross them', () => {
    let routes = 0;
    for (const v of views)
      for (let n = 0; n < 12; n++) {
        const from = { x: (n * 7) % W, y: (n * 5) % 26 },
          to = { x: (n * 13 + 11) % W, y: (n * 3 + 9) % 26 };
        const path = findPath(v, from, to, 'walk');
        if (!path) continue;
        routes++;
        let at = from.y * W + from.x;
        for (const p of path) {
          const next = p.y * W + p.x;
          expect(Math.abs(stepRise(v, at, next))).toBeLessThan(CLIFF);
          at = next;
        }
      }
    expect(routes).toBeGreaterThan(5); // few: tall mountains (Rex's choice) break steep streets into pockets
    const steep = views.find(hasCliff);
    const cliff = steep.g.findIndex((_, i) => i % W < W - 1 && Math.abs(stepRise(steep, i, i + 1)) >= CLIFF);
    const [a, b] = [
      { x: cliff % W, y: Math.floor(cliff / W) },
      { x: (cliff % W) + 1, y: Math.floor(cliff / W) },
    ];
    expect(findPath(steep, a, b, 'fly')).toEqual([b]);
  });

  it('leaves level streets exactly as before', () => {
    const flat = {
      L: 0,
      seed: 'road/planet/10,12',
      g: gen(0, 'road/planet/10,12'),
      look: streetLook('road/planet/10,12'),
    };
    for (let i = 0; i < flat.g.length - 1; i++) expect(stepRise(flat, i, i + 1)).toBe(0);
  });
});

describe('towns on mountains', () => {
  it('stop at 50 blocks on the slopes: above it only level high ground keeps a town, and only a climb goes on', () => {
    let wild = 0;
    for (const key of mountainStreets) {
      const g = mountainStreet(gen(0, key), key, streetLook(key, 'earthlike', NAMES.mtn));
      const lift = streetLift(key);
      // whether tile i and the tiles two round it stand at one height (a plateau's top, a broad summit)
      const level = (i) => {
        const [x, y] = [i % W, Math.floor(i / W)];
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const [u, v] = [x + dx, y + dy];
            if (u >= 0 && v >= 0 && u < W && v < lift.length / W && lift[v * W + u] !== lift[i]) return false;
          }
        return true;
      };
      g.forEach((cell, i) => {
        if (lift[i] > URBAN_MAX && !level(i))
          expect([NAMES.bld, 'stairs', 'lane']).not.toContain(cell.label ?? cell.n);
        if (lift[i] > URBAN_MAX && cell.n === NAMES.road) expect(cell.label).toBe('mountain road');
        if ((cell.label ?? cell.n) === 'lane') expect(level(i)).toBe(true);
        if (cell.label === MOUNTAINSIDE || cell.label === 'scree' || cell.label === 'snowfield') wild++;
      });
    }
    expect(wild).toBeGreaterThan(0);
  });

  it('have level roads round the foot, and stairways where the straight roads were', () => {
    for (const key of mountainStreets) {
      const f = streetFrame(key);
      const g = mountainStreet(gen(0, key), key, streetLook(key, 'earthlike', NAMES.mtn));
      const height = roadHeightAt(key);
      g.forEach((cell, i) => {
        const [x, y] = [i % W, Math.floor(i / W)];
        if (!onFootRoad(f.base, f.gx0 + x, f.gy0 + y)) return;
        expect(cell).toMatchObject({ n: NAMES.road, endsRoad: true });
        expect(streetLift(key)[i]).toBe(0);
        expect(height(x + 0.5, y + 0.5)).toBe(0);
      });
    }
  });

  it('leave level streets untouched', () => {
    const key = 'road/planet/10,12';
    const g = gen(0, key);
    expect(mountainStreet(g, key, streetLook(key))).toBe(g);
  });
});

describe('flying cars round mountains', () => {
  it('keep their lanes off rising ground, and cross the mountains well clear of them', () => {
    let checked = 0,
      lanes = 0;
    // a city with a mountain beside it, as the game's traffic area (two rings of streets), and mountains alone
    const byTown = [];
    for (let p = 0; p < 40 && byTown.length < 5; p++)
      for (let i = 2 * W; i < 23 * W && byTown.length < 5; i++) {
        const [base, x, y] = [`p${p}/planet`, i % W, Math.floor(i / W)];
        if (tileOf(`${base}/${x},${y}`) === NAMES.mtn && townsRound(base, x, y) > 4)
          byTown.push(`${base}/${x},${y}`);
      }
    expect(byTown).toHaveLength(5);
    for (const key of [
      ...byTown,
      ...mountainStreets.filter((k) => Number(k.split(',')[1]) > 1).slice(0, 5),
    ]) {
      const f = streetFrame(key);
      const area = areaRound(f.base, f.gx0 / W, f.gy0 / 26, true);
      const sky = makeSkyTraffic(gen(0, key), key, 3, area);
      lanes += sky.lanes.length;
      const ground = (x, y) =>
        groundLift(
          f.base,
          area.frame.gx0 + Math.floor(x) + 0.5,
          area.frame.gy0 + Math.floor(y) + 0.5,
          f.wrap,
        );
      for (let t = 0; t < 60; t += 0.5) {
        stepSky(sky, 0.5);
        for (const v of sky.vehicles) {
          if (v.off) continue;
          const p = skySpot(sky, v);
          if (!v.free) expect(ground(p.x, p.y)).toBe(0); // a city's lanes end before the mountains
          if (!v.free && !v.hold) expect(v.h).toBe(sky.lanes[v.lane].h); // level: no riding the terrain
          expect(ground(p.x, p.y)).toBeLessThanOrEqual(p.h - CLEARANCE + 1e-9);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
    expect(lanes).toBeGreaterThan(0);
  }, 30000);
});
