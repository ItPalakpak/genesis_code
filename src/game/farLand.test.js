import { describe, it, expect } from 'vitest';
import { W, H, NAMES, streetFrame, roadPos, MAX_WIDTH, roadIndexOf } from './world.js';
import { getPlanetSea } from './coastalLine.js';
import { GROUND } from './space.js';
import { streetLook } from './streetLook.js';
import { farLand, farKeep, FAR_STREETS } from './farLand.js';
import { OUTER } from './viewRange.js';

const KEY = 'road/planet/10,12'; // half land, half sea round it
const drawn = (rings = 2) => {
  const present = new Set();
  for (let dy = -rings; dy <= rings; dy++)
    for (let dx = -rings; dx <= rings; dx++) present.add(dx + ',' + dy);
  return present;
};
const streetOf = (x, z) => `${Math.floor(x / W)},${Math.floor(z / H)}`;

describe('farLand', () => {
  const boxes = farLand(KEY, streetLook(KEY), 1, drawn());
  const land = boxes.filter((b) => b.kind === 'farland');
  const groundAt = (x, z) => land.find((b) => Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.d / 2);

  it('covers every street round the drawn ones out past the fog but mountains, and never a drawn street', () => {
    const covered = new Set(land.map((b) => streetOf(b.x, b.z)));
    const f = streetFrame(KEY);
    const { planetG } = getPlanetSea(f.base, f.wrap);
    const rising = (dx, dy) => {
      const [px, py] = [(((f.gx0 / W + dx) % W) + W) % W, f.gy0 / H + dy];
      const n = py >= 0 && py < H ? planetG[py * W + px].n : null;
      return n === NAMES.mtn; // the horizon terrain is the ground there
    };
    for (let dy = -FAR_STREETS.y; dy <= FAR_STREETS.y; dy++)
      for (let dx = -FAR_STREETS.x; dx <= FAR_STREETS.x; dx++)
        expect(covered.has(`${dx},${dy}`)).toBe(!drawn().has(`${dx},${dy}`) && !rising(dx, dy));
    for (const b of boxes) expect(drawn().has(streetOf(b.x, b.z))).toBe(false);
    // the land reaches further than the fog's far end (140) plus the camera's farthest pull-back (90)
    expect(FAR_STREETS.x * W).toBeGreaterThan(230);
    expect(FAR_STREETS.y * H).toBeGreaterThan(230);
  });

  it('fills missing near streets too (past a pole), so nothing ends at the drawn edge', () => {
    const polar = 'road/planet/10,0';
    const present = new Set([...drawn()].filter((k) => Number(k.split(',')[1]) >= 0)); // no streets north of row 0
    const north = farLand(polar, streetLook(polar), 1, present).filter((b) => b.kind === 'farland');
    expect(north.some((b) => streetOf(b.x, b.z) === '0,-1')).toBe(true);
  });

  it('lays roads only on flat dry ground, in line with the planet-wide road grid', () => {
    const roads = boxes.filter((b) => b.kind === 'farroad');
    expect(roads.length).toBeGreaterThan(0);
    const { gx0, gy0 } = streetFrame(KEY);
    for (const r of roads) {
      expect(r.y).toBe(GROUND);
      // along x or along z: whichever way its middle lies on that of a road of the grid (main roads are wider in towns)
      const isMiddle = (v, axis) => roadPos(roadIndexOf(v - 1, axis), axis) + 1 === v;
      const ns = isMiddle(gx0 + r.x, 'x') && (r.d > r.w || !isMiddle(gy0 + r.z, 'y'));
      for (const t of [0.05, 0.5, 0.95]) {
        const [x, z] = ns ? [r.x, r.z - r.d / 2 + t * r.d] : [r.x - r.w / 2 + t * r.w, r.z];
        expect(groundAt(x, z).h).toBe(GROUND);
      }
      if (!ns) expect(isMiddle(gy0 + r.z, 'y')).toBe(true);
      expect(ns ? r.w : r.d).toBeLessThanOrEqual(MAX_WIDTH);
    }
  });

  it('carries highways and elevated lines on, and leaves a natural world bare', () => {
    expect(boxes.some((b) => b.kind === 'fardeck')).toBe(true);
    expect(boxes.some((b) => b.kind === 'farbeam')).toBe(true);
    const natural = farLand(KEY, streetLook(KEY), null, drawn());
    expect(natural.every((b) => b.kind === 'farland')).toBe(true);
  });
});

describe('farKeep', () => {
  // buildings in the outermost street to the east, on its inner side (towards us), its middle and its outer side
  const share = (x) => {
    let kept = 0;
    for (let i = 0; i < 400; i++) kept += farKeep(OUTER.x, 0, { x, y: i % 20, w: 2, h: 3 }, 'key' + i);
    return kept / 400;
  };

  it('keeps nearly every building at the inner edge of the outermost streets, fewer outwards, almost none at its outer edge', () => {
    const [inner, middle, outer] = [share(0), share(18), share(37)];
    expect(inner).toBeGreaterThan(0.8);
    expect(middle).toBeLessThan(inner);
    expect(middle).toBeGreaterThan(outer);
    expect(outer).toBeLessThan(0.05);
  });

  it('keeps every building of the streets before those', () => {
    for (let x = 0; x < W; x += 4)
      expect(farKeep(1 - OUTER.x, OUTER.y - 1, { x, y: 10, w: 2, h: 3 }, 'key' + x)).toBe(true);
  });

  it('keeps or drops a building the same way every visit', () => {
    const rect = { x: 12, y: 4, w: 5, h: 3 };
    expect(farKeep(OUTER.x, 1, rect, 'a/b/1,2')).toBe(farKeep(OUTER.x, 1, rect, 'a/b/1,2'));
  });
});
