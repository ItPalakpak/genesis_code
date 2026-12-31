import { describe, it, expect } from 'vitest';
import { W, H, NAMES, windowBase, topRow } from './world.js';
import { getPlanetSea } from './coastalLine.js';
import {
  shapeAt,
  groundLift,
  volcanoesNear,
  snowLine,
  coldAt,
  deepAt,
  MOUNTAIN_HEIGHT,
} from './mountains.js';
import { mountainStreet, streetLift, URBAN_MAX } from './mountainRoutes.js';
import { gen } from './world.js';
import { streetLook } from './streetLook.js';

// The wide land of street windows round some of the test planets' mountain tiles (as the game sees it).
const windowsOf = (planet, every = 3) =>
  getPlanetSea(planet, W * W)
    .planetG.flatMap((c, i) => (c.n === NAMES.mtn ? [{ x: i % W, y: Math.floor(i / W) }] : []))
    .filter((_, k) => k % every === 0)
    .map((t) => windowBase(planet, t));
const WINDOWS = ['road/planet', 'p5/planet'].flatMap((p) => windowsOf(p)).slice(0, 10);
// Points every few tiles over each window's mountain cells.
function pointsOf(base, step = 5) {
  const g = getPlanetSea(base, W * W).planetG;
  const top = topRow(base);
  const out = [];
  g.forEach((cell, i) => {
    if (cell.n !== NAMES.mtn) return;
    for (let y = 0.5; y < H; y += step)
      for (let x = 0.5; x < W; x += step) out.push([(i % W) * W + x, (Math.floor(i / W) + top) * H + y]);
  });
  return out;
}

describe('landforms', () => {
  it('rise as gently as real mountains on the wide land: no spikes', () => {
    const slopes = [];
    for (const base of WINDOWS.slice(0, 4))
      for (const [gx, gy] of pointsOf(base, 7)) {
        const h = groundLift(base, gx, gy);
        if (h <= 0) continue;
        slopes.push(
          Math.max(Math.abs(groundLift(base, gx + 1, gy) - h), Math.abs(groundLift(base, gx, gy + 1) - h)),
        );
      }
    slopes.sort((a, b) => a - b);
    expect(slopes[Math.floor(slopes.length / 2)]).toBeLessThan(1); // half the ground rises under a block a tile…
    expect(slopes.at(-1)).toBeLessThan(4); // …and no face is a wall
  });

  it('are alpine ranges, hills and plateaus, and the plateaus have level tops', () => {
    const forms = new Set();
    let tops = 0;
    for (const base of WINDOWS)
      for (const [gx, gy] of pointsOf(base)) {
        const s = shapeAt(base, gx, gy);
        if (s.form) forms.add(s.form);
        if (s.plateau < 1) continue;
        tops++;
        for (const [dx, dy] of [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ]) {
          // prettier-ignore
          const next = shapeAt(base, gx + dx, gy + dy);
          if (next.plateau >= 1) expect(Math.round(next.h)).toBe(Math.round(s.h));
        }
      }
    expect([...forms]).toEqual(expect.arrayContaining(['alpine', 'hills', 'plateau']));
    expect(tops).toBeGreaterThan(20);
  });

  it('raise now and then a volcano: a lone cone above the land round it, with a crater at the top', () => {
    const all = ['12,8/25,14/19,9/23,12', 'p5/planet', 'p11/planet'].flatMap((p) =>
      windowsOf(p, 1).flatMap((base) => volcanoesNear(base).map((v) => ({ base, v }))),
    );
    expect(all.length).toBeGreaterThan(2);
    for (const { base, v } of all.slice(0, 6)) {
      const at = (x) => groundLift(base, v.gx + x * v.r, v.gy);
      const rim = at(v.crater);
      expect(rim).toBeGreaterThan(at(0)); // the crater dips inside the rim…
      expect(shapeAt(base, v.gx, v.gy).crater).toBeGreaterThan(0.9);
      expect(rim).toBeGreaterThan(at(0.5)); // …and the cone falls away from it
      expect(at(0.5)).toBeGreaterThan(at(0.9));
      expect(v.h).toBeLessThanOrEqual(MOUNTAIN_HEIGHT);
      expect(deepAt(base, v.gx, v.gy)).toBeGreaterThan(v.r); // room for the whole cone on the range
    }
  });

  it('carry snow lower towards the poles', () => {
    expect(snowLine(0)).toBeGreaterThan(snowLine(0.5));
    expect(snowLine(0.5)).toBeGreaterThan(snowLine(1));
    expect(coldAt('road/planet', 13 * H)).toBeLessThan(0.1); // the middle row: the equator
    expect(coldAt('road/planet', 0)).toBeGreaterThan(0.9);
  });

  it('dress the streets: snow and ice only over the snow line, towns above 50 blocks only on level ground', () => {
    let snowy = 0;
    for (const base of WINDOWS.slice(0, 2)) {
      const g = getPlanetSea(base, W * W).planetG;
      const top = topRow(base);
      g.forEach((cell, c) => {
        if (cell.n !== NAMES.mtn || c % 7) return;
        const key = `${base}/${c % W},${Math.floor(c / W) + top}`;
        const look = streetLook(key, 'earthlike', NAMES.mtn);
        const street = mountainStreet(gen(0, key), key, look);
        const lift = streetLift(key);
        const line = snowLine(coldAt(base, (Math.floor(c / W) + top) * H + H / 2));
        street.forEach((s, i) => {
          if (s.label === 'snowfield' || s.label === 'ice cap') {
            snowy++;
            expect(lift[i]).toBeGreaterThan(line);
          }
          if (s.n === NAMES.bld && lift?.[i] > URBAN_MAX) expect(lift[i]).toBeLessThan(line);
        });
      });
    }
    expect(snowy).toBeGreaterThan(0);
  }, 30000);
});
