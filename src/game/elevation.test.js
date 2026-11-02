import { describe, it, expect } from 'vitest';
import { gen, W, NAMES, streetFrame } from './world.js';
import { streetLook } from './streetLook.js';
import { streetLift } from './mountains.js';
import { elevatedLines } from './elevated.js';
import { streetSubway } from './subway.js';
import { streetHighways, interchangeLand } from './highways.js';
import { getPlanetSea } from './coastalLine.js';

// Streets on planets' mountain tiles, where the ground rises in terraces (game/mountains.js streetLift)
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
