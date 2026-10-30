import { describe, it, expect } from 'vitest';
import { gen, NAMES, W } from './world.js';
import { streetThrough } from './testStreets.js';
import { TRAIL } from './streetLook.js';
import { makeCrowd, stepCrowd, spotOf, crowdSpots } from './crowd.js';
import { signalAt } from './traffic.js';
import { junctionOffset } from './roads.js';

// streets with main roads (0 and 8 each way), side streets and junctions on land; see testStreets.js
const KEYS = [streetThrough(0, 1), streetThrough(8, 8), streetThrough(2, 4)];
const cellAt = (g, x, y) => g[Math.floor(y) * W + Math.floor(x)];
const onMap = (g, { x, y }) => x >= 0 && y >= 0 && x < W && y < g.length / W;

describe('makeCrowd', () => {
  it('puts more passers-by on more advanced streets, all on sidewalks, the same every visit', () => {
    for (const key of KEYS) {
      const g = gen(0, key);
      const counts = [0, 1, 2].map((civ) => makeCrowd(g, key, civ).people.length);
      expect(counts[0]).toBeGreaterThan(10);
      expect(counts[0]).toBeLessThan(counts[1]);
      expect(counts[1]).toBeLessThan(counts[2]);
      const crowd = makeCrowd(g, key, 1);
      for (const p of crowd.people) {
        const cell = cellAt(g, spotOf(crowd, p).x, spotOf(crowd, p).y);
        expect([NAMES.road, NAMES.water]).not.toContain(cell.n);
      }
      expect(makeCrowd(g, key, 1).people.map((p) => p.pos)).toEqual(crowd.people.map((p) => p.pos));
    }
  });

  it('has nobody on natural streets or trails', () => {
    const g = gen(0, KEYS[0]);
    expect(makeCrowd(g, KEYS[0], null).people).toEqual([]);
    const trails = g.map((cell) => (cell.n === NAMES.road ? { ...cell, ...TRAIL } : cell));
    expect(makeCrowd(trails, KEYS[0], 0).people).toEqual([]);
  });
});

describe('stepCrowd', () => {
  it('keeps people walking, off the water, and on the road only at crossings', () => {
    for (const key of KEYS) {
      const g = gen(0, key);
      const crowd = makeCrowd(g, key, 1);
      let crossings = 0;
      for (let t = 0; t < 120; t += 0.1) {
        stepCrowd(crowd, t, 0.1);
        for (const p of crowd.people) {
          if (p.off) continue;
          const spot = spotOf(crowd, p);
          if (!onMap(g, spot)) continue;
          const cell = cellAt(g, spot.x, spot.y);
          expect(cell.n).not.toBe(NAMES.water);
          if (cell.n === NAMES.road) {
            expect(p.crossing).not.toBeNull();
            crossings++;
          }
        }
      }
      expect(crossings).toBeGreaterThan(0);
      expect(crowd.people.filter((p) => !p.off).length).toBeGreaterThan(crowd.people.length / 2);
    }
  });

  it('only steps off the kerb while the traffic crossed has red', () => {
    const key = KEYS[1];
    const g = gen(0, key);
    const crowd = makeCrowd(g, key, 2);
    const wasOnRoad = new Set();
    for (let t = 0; t < 120; t += 0.1) {
      stepCrowd(crowd, t, 0.1);
      for (const p of crowd.people) {
        if (p.off || !p.crossing) continue;
        const spot = spotOf(crowd, p);
        const onRoad = onMap(g, spot) && cellAt(g, spot.x, spot.y).n === NAMES.road;
        if (onRoad && !wasOnRoad.has(p)) {
          // just stepped onto the road: the road's own traffic must have red
          const { road, axis, line } = p.crossing;
          const [gx, gy] = p.vertical
            ? [crowd.gx0 + line, crowd.gy0 + road]
            : [crowd.gx0 + road, crowd.gy0 + line];
          expect(signalAt(junctionOffset(crowd.base, gx, gy), t)[axis]).toBe('red');
        }
        if (onRoad) wasOnRoad.add(p);
        else wasOnRoad.delete(p);
      }
    }
  });

  it('lists everyone on the street for the drivers', () => {
    const key = KEYS[0];
    const crowd = makeCrowd(gen(0, key), key, 0);
    expect(crowdSpots(crowd)).toHaveLength(crowd.people.filter((p) => !p.off).length);
  });
});
