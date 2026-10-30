import { describe, it, expect } from 'vitest';
import { gen, NAMES, W, streetFrame, roadStart } from './world.js';
import { streetThrough } from './testStreets.js';
import { roadKind, streetRoads } from './roads.js';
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
  VEHICLE_PARTS,
  PART_COLOURS,
} from './traffic.js';

// streets with main roads (0 and 8 each way), side streets and junctions on land; see testStreets.js
const KEYS = [streetThrough(0, 1), streetThrough(8, 8), streetThrough(2, 4)];
const cellAt = (g, x, y) => g[Math.floor(y) * W + Math.floor(x)];
const run = (traffic, seconds, people = [], from = 0) => {
  for (let t = from; t < from + seconds; t += 0.05) stepTraffic(traffic, t, 0.05, people);
};
// Gap between two vehicles on the same lane, bumper to bumper.
const bumperGap = (a, b) => Math.abs(b.p - a.p) - (a.len + b.len) / 2;
const onMap = (g, { x, y }) => x >= 0 && y >= 0 && x < W && y < g.length / W;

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
    // the four corner tiles where main road 0 across meets main road 0 down are one junction
    const x = roadStart(0, 'x'),
      y = roadStart(0, 'y');
    const offsets = [
      [x, y],
      [x + 3, y],
      [x, y + 3],
      [x + 3, y + 3],
    ].map(([gx, gy]) => junctionOffset('road/planet', gx, gy));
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

  it('drives on the right: northbound and eastbound traffic uses the east or south half of the road', () => {
    const key = KEYS[0];
    const { gx0, gy0 } = streetFrame(key);
    const traffic = makeTraffic(gen(0, key), key, 0);
    for (const v of traffic.vehicles) {
      const { x, y, dir } = vehicleSpot(traffic, v);
      const { lane, width } =
        dir[0] === 0 ? roadKind(gx0 + Math.floor(x), 0) : roadKind(0, gy0 + Math.floor(y));
      const secondHalf = lane >= width / 2;
      expect(secondHalf).toBe(dir[1] === -1 || dir[0] === 1);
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
          if (v.off) continue;
          const spot = vehicleSpot(traffic, v);
          if (onMap(g, spot)) expect(cellAt(g, spot.x, spot.y).n).toBe(NAMES.road);
          expect(v.v).toBeLessThanOrEqual(v.top + 1e-9);
          for (const o of traffic.vehicles)
            if (o !== v && !o.off && o.lane === v.lane) expect(bumperGap(v, o)).toBeGreaterThan(0);
        }
      }
      const moved = traffic.vehicles.filter((v, i) => {
        if (v.off) return true; // drove off the street
        const now = vehicleSpot(traffic, v);
        return Math.hypot(now.x - start[i].x, now.y - start[i].y) > 1;
      });
      expect(moved.length).toBeGreaterThan(traffic.vehicles.length / 2);
    }
  });

  it('never locks up: over five minutes every vehicle keeps driving, leaving and coming back', () => {
    for (const key of [...KEYS, 'x/7,7']) {
      const traffic = makeTraffic(gen(0, key), key, 0);
      const lastMoved = new Map();
      for (let t = 0; t < 300; t += 0.1) {
        stepTraffic(traffic, t, 0.1);
        for (const v of traffic.vehicles) if (v.off || v.v > 0.1) lastMoved.set(v, t);
      }
      for (const v of traffic.vehicles) expect(lastMoved.get(v)).toBeGreaterThan(240);
      expect(traffic.vehicles.filter((v) => !v.off).length).toBeGreaterThan(traffic.vehicles.length / 2);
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
    const lane = traffic.lanes.findIndex(
      (l) => l.junctions.some((j) => j.start >= 7) && l.open.every(Boolean),
    );
    expect(lane).toBeGreaterThanOrEqual(0);
    const j = traffic.lanes[lane].junctions.find((j) => j.start >= 7);
    const car = traffic.vehicles.find((v) => v.type === 'car') ?? traffic.vehicles[0];
    traffic.vehicles = [
      Object.assign(car, {
        lane,
        p: j.start - 6,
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

describe('vehicle parts', () => {
  it('give every vehicle type boxes that fit its size, with a body and known colours', () => {
    for (const [type, { size }] of Object.entries(VEHICLES)) {
      const parts = VEHICLE_PARTS[type];
      expect(parts.some((part) => part[5] === 'body')).toBe(true);
      for (const [forward, up, len, h, width, look] of parts) {
        expect(look === 'body' || PART_COLOURS[look]).toBeTruthy();
        expect(Math.abs(forward) + len / 2).toBeLessThanOrEqual(size[0] / 2 + 0.02);
        expect(width).toBeLessThanOrEqual(size[2] * 1.05);
        expect(up + h).toBeLessThanOrEqual(Math.max(size[1], 0.65) + 1e-9);
      }
    }
  });
});

describe('live traffic lights', () => {
  it('list three bulbs per light in place of bulb boxes, each light tied to its road and junction', () => {
    const key = KEYS[0];
    const g = gen(0, key);
    const still = streetRoads(g, key);
    const live = streetRoads(g, key, { live: true });
    expect(still.lights).toEqual([]);
    expect(live.lights.length).toBeGreaterThan(0);
    expect(still.boxes.length - live.boxes.length).toBe(live.lights.length * 3);
    for (const light of live.lights) {
      expect(['ns', 'ew']).toContain(light.axis);
      expect(light.offset).toBeGreaterThanOrEqual(0);
      expect(light.offset).toBeLessThan(CYCLE);
      expect(light.bulbs).toHaveLength(3);
    }
  });
});

describe('main roads', () => {
  it('carry two lanes each way, side by side, and both get traffic', () => {
    for (const key of KEYS.slice(0, 2)) {
      // the first two streets have a main road; the third only side streets
      const traffic = makeTraffic(gen(0, key), key, 0);
      const pairs = [];
      traffic.lanes.forEach((a, i) =>
        traffic.lanes.forEach((b, j) => {
          if (j > i && a.axis === b.axis && a.dir === b.dir && Math.abs(a.tile - b.tile) === 1)
            pairs.push([i, j]);
        }),
      );
      expect(pairs.length).toBeGreaterThan(0);
      const used = new Set();
      for (let t = 0; t < 30; t += 0.1) {
        stepTraffic(traffic, t, 0.1);
        for (const v of traffic.vehicles) if (!v.off) used.add(v.lane);
      }
      expect(pairs.some(([i, j]) => used.has(i) && used.has(j))).toBe(true);
    }
  });
});
