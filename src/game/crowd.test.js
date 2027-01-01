import { describe, it, expect } from 'vitest';
import { gen, NAMES, W } from './world.js';
import { ORIGINAL, buildView } from './realms.js';
import { lowObstacles } from './obstacles.js';
import { streetThrough } from './testStreets.js';
import { TRAIL } from './streetLook.js';
import { makeCrowd, stepCrowd, spotOf, crowdSpots, turnCrowd } from './crowd.js';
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
        if (!p.crossing) continue;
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
    expect(crowdSpots(crowd)).toHaveLength(crowd.people.length);
  });
});

describe('turnCrowd', () => {
  // Rex (2026-12-31): some took an awkward sidestep, or a diagonal moonwalk. Walking more than 100° away from the way they face for
  // a fifth of a second or longer is a moonwalk; sliding round a corner or aside facing straight on was the sidestep.
  it('turns everyone to face the way they really walk: no moonwalks, no sidesteps', () => {
    const FRAME = 1 / 30;
    for (const key of KEYS.slice(0, 2)) {
      const crowd = makeCrowd(gen(0, key), key, 2);
      const backwards = new Map(); // person → frames in a row walking backwards
      let [walked, moonwalked, aslant] = [0, 0, 0];
      for (let t = 0; t < 60; t += FRAME) {
        const before = new Map(crowd.people.map((p) => [p, spotOf(crowd, p)]));
        stepCrowd(crowd, t, FRAME);
        turnCrowd(crowd, FRAME, 9);
        for (const p of crowd.people) {
          const [a, b] = [before.get(p), spotOf(crowd, p)];
          const speed = a && Math.hypot(b.x - a.x, b.y - a.y) / FRAME;
          if (!p.walking || !(speed > 0.3 && speed < 2.5)) {
            backwards.set(p, 0);
            continue;
          }
          walked++;
          const way = Math.atan2(b.y - a.y, b.x - a.x);
          const off = Math.abs(Math.atan2(Math.sin(p.face - way), Math.cos(p.face - way)));
          if (off > Math.PI / 2) aslant++;
          backwards.set(p, off > (100 / 180) * Math.PI ? backwards.get(p) + 1 : 0);
          if (backwards.get(p) >= 6) moonwalked++;
        }
      }
      expect(walked).toBeGreaterThan(10000);
      expect(moonwalked / walked).toBeLessThan(0.001); // facing only along the line, about 1 in 60
      expect(aslant / walked).toBeLessThan(0.005);
    }
  });
});

describe('pavement cut off by a canal', () => {
  it('gets nobody who could only cross the road there and back for ever', () => {
    // Thuri World 30,22 (Type I): beside its junction the pavement ends at a canal both ways
    const path = [
      [12, 8],
      [25, 14],
      [19, 9],
      [11, 6],
      [30, 22],
    ].map(([x, y]) => ({ x, y }));
    const world = { root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {}, path };
    const view = buildView(world, ORIGINAL, path);
    const crowd = makeCrowd(view.g, view.seed, 1, lowObstacles(view));
    const inARow = new Map(); // crossings by each person since they last walked along a pavement
    const last = new Map();
    let most = 0;
    for (let t = 0; t < 240; t += 0.1) {
      stepCrowd(crowd, t, 0.1);
      for (const p of crowd.people) {
        if (!p.crossing) inARow.set(p, 0);
        else if (p.crossing !== last.get(p)) inARow.set(p, (inARow.get(p) ?? 0) + 1);
        last.set(p, p.crossing);
        most = Math.max(most, inARow.get(p));
      }
    }
    expect(most).toBeLessThan(6);
  }, 20000);
});

describe('people keep apart', () => {
  it('never walk into each other or into story characters, and keep right when passing', () => {
    for (const key of KEYS) {
      const g = gen(0, key);
      const crowd = makeCrowd(g, key, 2);
      // two characters standing (at tile centres, as characters do) on the tiles the first sidewalks run through
      const lines = crowd.xs.slice(0, 2);
      const others = lines.map((l) => ({ x: Math.floor(l.at) + 0.5, y: 10.5 }));
      let closest = Infinity;
      for (let t = 0; t < 120; t += 0.1) {
        stepCrowd(crowd, t, 0.1, others);
        const spots = crowd.people.map((p) => spotOf(crowd, p));
        for (let i = 0; i < spots.length; i++) {
          for (let j = i + 1; j < spots.length; j++)
            closest = Math.min(closest, Math.hypot(spots[i].x - spots[j].x, spots[i].y - spots[j].y));
          for (const o of others)
            expect(Math.hypot(spots[i].x - o.x, spots[i].y - o.y)).toBeGreaterThanOrEqual(0.21);
        }
      }
      expect(closest).toBeGreaterThanOrEqual(0.14);
      // and nobody is kept waiting by others for long: no gridlock at corners or crossings
      expect(crowd.people.filter((p) => p.held > 40)).toEqual([]);
    }
  }, 20000); // three streets, two minutes each, every pair checked

  it('wait at the kerb while a vehicle stands on the crossing', () => {
    const key = KEYS[1];
    const g = gen(0, key);
    const crowd = makeCrowd(g, key, 2);
    // a vehicle filling every road tile
    const roads = g.flatMap((c, i) =>
      c.n === NAMES.road ? [{ x: (i % W) + 0.5, y: Math.floor(i / W) + 0.5, hx: 0.5, hy: 0.5 }] : [],
    );
    for (let t = 0; t < 120; t += 0.1) {
      stepCrowd(crowd, t, 0.1, [], roads);
      for (const p of crowd.people) {
        const s = spotOf(crowd, p);
        if (onMap(g, s)) expect(cellAt(g, s.x, s.y).n).not.toBe(NAMES.road);
      }
    }
  });
});
