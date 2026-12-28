import { describe, it, expect } from 'vitest';
import { W } from './world.js';
import { ORIGINAL, buildView, realmKey } from './realms.js';
import { streetStructures } from './structures.js';
import { streetSubway, subwayBoxes, dugTiles, FLOORS } from './subway.js';
import { foundationBoxes } from './foundations.js';
import { GROUND } from './space.js';

const PLANET = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 25, y: 0 },
]; // Type I
const laid = (x, y, civ = 2) => {
  const path = PLANET.concat({ x, y });
  const realms = { [realmKey(ORIGINAL, PLANET)]: { civ } };
  const { g, seed } = buildView(
    { root: ORIGINAL, multiverses: [ORIGINAL], realms, views: {}, path },
    ORIGINAL,
    path,
  );
  const { structures } = streetStructures(g, seed, civ);
  return { structures, subway: streetSubway(g, seed, civ), rows: g.length / W };
};
const block = (top, size = 3) => ({
  rect: { x: 4, y: 4, w: size, h: size },
  cubes: Array.from({ length: size * size * top }, (_, i) => ({
    x: 4.5 + (i % size),
    z: 4.5 + (Math.floor(i / size) % size),
    y: Math.floor(i / size / size),
    s: 1,
  })),
});
const bottom = (boxes) => Math.min(...boxes.map((b) => b.y));

describe('foundations', () => {
  it('go deeper the taller the building: strips, a raft, then piles', () => {
    const [low, middling, tall] = [2, 6, 12].map((top) => foundationBoxes([block(top)], { ground: GROUND }));
    expect(low).toHaveLength(4);
    expect(middling).toHaveLength(1);
    expect(tall.length).toBeGreaterThan(9);
    expect(bottom(low)).toBeGreaterThan(bottom(middling));
    expect(bottom(middling)).toBeGreaterThan(bottom(tall));
  });

  it('rise with the ground on a mountain', () => {
    const lift = new Float32Array(W * 26).fill(5);
    const at = (options) => foundationBoxes([block(6)], { ground: GROUND, ...options })[0].y;
    expect(at({ lift })).toBeCloseTo(at({}) + 5);
  });

  it('stay under their building and never cut into the subway, on real streets', () => {
    let nearStations = 0;
    // where buildings stand over a station: since roads have gaps (2026-12-28) many streets are open country
    for (const [x, y] of [
      [15, 7],
      [33, 10],
      [3, 11],
      [36, 12],
      [3, 5],
    ]) {
      const { structures, subway, rows } = laid(x, y);
      const dug = dugTiles(subway, rows);
      const boxes = foundationBoxes(structures, { ground: GROUND, dug });
      expect(boxes.length).toBeGreaterThan(0);
      for (const b of boxes) expect(b.y + b.h).toBeLessThanOrEqual(GROUND + 1e-6);
      // the upright room each part takes: stairs and handrails are turned and tilted
      const drawn = subwayBoxes(subway, GROUND)
        .map((b) => {
          const [cos, sin] = [Math.abs(Math.cos(b.yaw ?? 0)), Math.abs(Math.sin(b.yaw ?? 0))];
          const rise = (Math.abs(Math.sin(b.pitch ?? 0)) * b.w) / 2;
          return {
            ...b,
            w: b.w * cos + b.d * sin,
            d: b.w * sin + b.d * cos,
            y: b.y - rise,
            h: b.h + 2 * rise,
          };
        })
        .filter((b) => b.y < GROUND - 0.5);
      const meet = (a, b) =>
        Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.01 &&
        Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 0.01 &&
        a.y < b.y + b.h - 0.01 &&
        b.y < a.y + a.h - 0.01;
      const hits = boxes.filter((b) => drawn.some((d) => meet(b, d)));
      expect(hits, `street ${x},${y}`).toEqual([]);
      // nor into the empty room of a tunnel, which has no box of its own
      const deep = boxes.filter((b) => b.y < FLOORS.ns + 1.5);
      for (const b of deep) expect(dug.has(Math.floor(b.z) * W + Math.floor(b.x))).toBe(false);
      nearStations += structures.filter(({ rect }) =>
        [...dug.keys()].some(
          (i) =>
            i % W >= rect.x &&
            i % W < rect.x + rect.w &&
            Math.floor(i / W) >= rect.y &&
            Math.floor(i / W) < rect.y + rect.h,
        ),
      ).length;
    }
    expect(nearStations).toBeGreaterThan(0); // some really stand over a station
  }, 30000);
});
