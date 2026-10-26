import { describe, it, expect } from 'vitest';
import { gen, NAMES, W, streetFrame } from './world.js';
import { roadKind } from './roads.js';
import { TRAIL } from './streetLook.js';
import {
  makeTraffic,
  stepTraffic,
  vehicleSpot,
  signalAt,
  junctionOffset,
  canWalk,
  CYCLE,
  VEHICLES,
} from './traffic.js';

const KEYS = ['road/planet/3,5', 'road/planet/12,9', 'road/planet/30,14'];
const cellAt = (g, x, y) => g[Math.floor(y) * W + Math.floor(x)];
const run = (traffic, seconds, people = [], from = 0) => {
  for (let t = from; t < from + seconds; t += 0.05) stepTraffic(traffic, t, 0.05, people);
};
// Gap between two vehicles on the same lane, bumper to bumper.
const bumperGap = (traffic, a, b) => {
  const length = traffic.lanes[a.lane].length;
  const d = Math.min((((b.p - a.p) % length) + length) % length, (((a.p - b.p) % length) + length) % length);
  return d - (a.len + b.len) / 2;
};

describe('signals', () => {
  it('never gives green to both roads of a junction, and runs a full cycle', () => {
    const seen = new Set();
    for (let t = 0; t < CYCLE; t += 0.25) {
      const s = signalAt(7, t);
      expect(s.ns === 'red' || s.ew === 'red').toBe(true);
      seen.add(s.ns).add(s.ew);
    }
    expect([...seen].sort()).toEqual(['amber', 'green', 'red']);
  });

  it('gives every tile of a junction the same offset', () => {
    // planet-wide junction tiles (4,4) (5,4) (4,5) (5,5) are one junction
    const offsets = [
      [4, 4],
      [5, 4],
      [4, 5],
      [5, 5],
    ].map(([x, y]) => junctionOffset('road/planet', x, y));
    expect(new Set(offsets).size).toBe(1);
  });

  it('lets people cross a road only while its traffic has red', () => {
    for (let t = 0; t < CYCLE; t += 1) {
      const s = signalAt(3, t);
      expect(canWalk(3, 'ns', t)).toBe(s.ns === 'red');
      expect(canWalk(3, 'ew', t)).toBe(s.ew === 'red');
    }
  });
});

describe('makeTraffic', () => {
  it('puts vehicles on drivable road tiles, the same every visit', () => {
    for (const key of KEYS) {
      const g = gen(0, key);
      const traffic = makeTraffic(g, key, 0);
      expect(traffic.vehicles.length).toBeGreaterThan(5);
      for (const v of traffic.vehicles) {
        const { x, y } = vehicleSpot(traffic, v);
        expect(cellAt(g, x, y).n).toBe(NAMES.road);
        expect(VEHICLES[v.type]).toBeDefined();
      }
      const again = makeTraffic(g, key, 0).vehicles.map(({ type, lane, p }) => ({ type, lane, p }));
      expect(again).toEqual(traffic.vehicles.map(({ type, lane, p }) => ({ type, lane, p })));
    }
  });

  it('drives on the right: northbound and eastbound traffic uses lane 1', () => {
    const key = KEYS[0];
    const { gx0, gy0 } = streetFrame(key);
    const traffic = makeTraffic(gen(0, key), key, 0);
    for (const v of traffic.vehicles) {
      const { x, y, dir } = vehicleSpot(traffic, v);
      const lane =
        dir[0] === 0 ? roadKind(gx0 + Math.floor(x), 0).lane : roadKind(0, gy0 + Math.floor(y)).lane;
      if (dir[1] === -1 || dir[0] === 1) expect(lane).toBe(1);
      else expect(lane).toBe(0);
    }
  });

  it('has no traffic on natural streets or trails', () => {
    const g = gen(0, KEYS[0]);
    expect(makeTraffic(g, KEYS[0], null).vehicles).toEqual([]);
    const trails = g.map((cell) => (cell.n === NAMES.road ? { ...cell, ...TRAIL } : cell));
    expect(makeTraffic(trails, KEYS[0], 0).vehicles).toEqual([]);
  });
});

describe('stepTraffic', () => {
  it('keeps vehicles moving, on the road and never overlapping', () => {
    for (const key of KEYS) {
      const g = gen(0, key);
      const traffic = makeTraffic(g, key, 0);
      const start = traffic.vehicles.map((v) => vehicleSpot(traffic, v));
      for (let second = 0; second < 60; second++) {
        run(traffic, 1, [], second);
        for (const v of traffic.vehicles) {
          const { x, y } = vehicleSpot(traffic, v);
          expect(cellAt(g, x, y).n).toBe(NAMES.road);
          expect(v.v).toBeLessThanOrEqual(v.top + 1e-9);
          for (const o of traffic.vehicles)
            if (o !== v && o.lane === v.lane) expect(bumperGap(traffic, v, o)).toBeGreaterThan(0);
        }
      }
      const moved = traffic.vehicles.filter((v, i) => {
        const now = vehicleSpot(traffic, v);
        return Math.hypot(now.x - start[i].x, now.y - start[i].y) > 1;
      });
      expect(moved.length).toBeGreaterThan(traffic.vehicles.length / 2);
    }
  });

  it('turns some vehicles onto crossing roads', () => {
    const key = KEYS[1];
    const traffic = makeTraffic(gen(0, key), key, 0);
    const axisOf = (v) => traffic.lanes[v.lane].axis;
    const before = traffic.vehicles.map(axisOf);
    run(traffic, 90);
    expect(traffic.vehicles.some((v, i) => axisOf(v) !== before[i])).toBe(true);
  });

  it('stops for a red light before the junction, then goes on green', () => {
    const key = KEYS[0];
    const traffic = makeTraffic(gen(0, key), key, 0);
    const lane = traffic.lanes.findIndex((l) => l.junctions.length && l.open.every(Boolean));
    expect(lane).toBeGreaterThanOrEqual(0);
    const j = traffic.lanes[lane].junctions[0];
    const car = traffic.vehicles.find((v) => v.type === 'car') ?? traffic.vehicles[0];
    traffic.vehicles = [
      Object.assign(car, {
        lane,
        p: (j.start - 6 + 100 * traffic.lanes[lane].length) % traffic.lanes[lane].length,
        v: 0,
        plan: null,
      }),
    ];
    const axis = traffic.lanes[lane].axis;
    // start at the moment this road turns red (just after its amber) and give it the whole red phase
    let t0 = 0;
    while (signalAt(j.offset, t0)[axis] !== 'amber') t0 += 0.05;
    while (signalAt(j.offset, t0)[axis] === 'amber') t0 += 0.05;
    run(traffic, 8, [], t0);
    const front = car.p + car.len / 2;
    expect(front).toBeLessThanOrEqual(j.start + 1e-6);
    expect(car.v).toBeLessThan(0.05);
    let t = t0 + 8;
    while (signalAt(j.offset, t)[axis] !== 'green') t += 0.05;
    run(traffic, 2, [], t);
    expect(car.v).toBeGreaterThan(1);
  });

  it('stops for a person standing in its lane', () => {
    const key = KEYS[0];
    const traffic = makeTraffic(gen(0, key), key, 0);
    const lane = traffic.lanes.findIndex((l) => l.open.every(Boolean));
    const l = traffic.lanes[lane];
    const car = traffic.vehicles[0];
    traffic.vehicles = [Object.assign(car, { lane, p: 1, v: 0, plan: null })];
    l.junctions = []; // no lights in the way, only the person
    const along = l.dir > 0 ? 10.5 : l.length - 10.5;
    const person = l.axis === 'ns' ? { x: l.tile + 0.5, y: along } : { x: along, y: l.tile + 0.5 };
    run(traffic, 15, [person]);
    expect(car.p + car.len / 2).toBeLessThanOrEqual(10 + 1e-6);
    expect(car.v).toBeLessThan(0.05);
  });
});
