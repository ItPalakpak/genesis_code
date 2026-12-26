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
  it('stop at 50 blocks: above it buildings and stairways give way to mountainside, and only a climb goes on', () => {
    let wild = 0;
    for (const key of mountainStreets) {
      const g = mountainStreet(gen(0, key), key, streetLook(key, 'earthlike', NAMES.mtn));
      const lift = streetLift(key);
      g.forEach((cell, i) => {
        if (lift[i] > URBAN_MAX) expect([NAMES.bld, 'stairs']).not.toContain(cell.label ?? cell.n);
        if (lift[i] > URBAN_MAX && cell.n === NAMES.road) expect(cell.label).toBe('mountain road');
        if (cell.label === MOUNTAINSIDE) wild++;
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
  it('fly level and never come within the clearance of the ground: they turn off before a mountain', () => {
    let checked = 0,
      walled = 0;
    for (const key of mountainStreets.slice(0, 8)) {
      const f = streetFrame(key);
      // the mountain street and the land round it, as the game's traffic area (two rings of streets)
      const area = {
        cols: W * 5,
        g: new Array(W * 5 * 26 * 5).fill({ n: NAMES.grass }),
        frame: { ...f, gx0: f.gx0 - 2 * W, gy0: f.gy0 - 2 * 26 },
        origin: [2 * W, 2 * 26],
      };
      const sky = makeSkyTraffic(gen(0, key), key, 3, area);
      walled += sky.lanes.filter((l) => l.walls.length).length; // lanes a mountain cuts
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
          if (!v.free && !v.hold) expect(v.h).toBe(sky.lanes[v.lane].h); // level: no riding the terrain
          expect(ground(p.x, p.y)).toBeLessThanOrEqual(p.h - CLEARANCE + 1e-9);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
    expect(walled).toBeGreaterThan(0);
  }, 30000);
});
