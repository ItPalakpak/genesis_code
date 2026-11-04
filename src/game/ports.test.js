import { describe, it, expect } from 'vitest';
import { W, H, NAMES, gen, streetFrame } from './world.js';
import {
  planetPorts,
  portAt,
  portLand,
  portPart,
  portLayout,
  portBoxes,
  portDepth,
  toPort,
  fromPort,
  isPortBasin,
  hasPorts,
} from './ports.js';
import { streetLook } from './streetLook.js';
import { streetSubway } from './subway.js';
import { elevatedLines } from './elevated.js';
import { SHIPS } from './shipTraffic.js';

const START = '12,8/25,14/19,9/23,12';
const PORTS = planetPorts(START);
// short ports, on the planets that have no room for a full one
const SHORT = Array.from({ length: 30 }, (_, i) => 'p' + i)
  .flatMap((k) => planetPorts(k).map((p) => ({ ...p, base: k })))
  .filter((p) => p.size === 'short');
const mod = (v, n) => ((v % n) + n) % n;
const look = streetLook('x', 'earthlike');
// the streets a port covers, with its yard (land) and basin (sea) apart
const streetsOf = (p) => {
  const keys = [];
  for (let px = Math.floor(p.gx / W); px < Math.ceil((p.gx + p.w) / W); px++)
    for (let py = Math.floor(p.gy / H); py < Math.ceil((p.gy + p.h) / H); py++)
      keys.push(`${START}/${mod(px, W)},${py}`);
  return keys;
};

describe('ports', () => {
  it('gives the starting planet a port facing each way of quay (east-west and north-south)', () => {
    expect(new Set(PORTS.map((p) => p.along))).toEqual(new Set(['ew', 'ns']));
    expect([null, 0, 1, 5].map(hasPorts)).toEqual([false, true, true, true]);
  });

  it('turns a frame point into the port frame and back', () => {
    for (const p of PORTS)
      for (const [a, d] of [
        [3.5, -2.25],
        [p.length - 1, 10.5],
      ]) {
        const { gx, gy } = fromPort(p, a, d);
        const back = toPort(p, gx, gy);
        expect(back.a).toBeCloseTo(a, 9);
        expect(back.d).toBeCloseTo(d, 9);
      }
  });

  it('lays the yard on land and open water in the basin, with breakwaters at both ends', () => {
    for (const p of PORTS) {
      const parts = new Set();
      for (const key of streetsOf(p)) {
        const { gx0, gy0 } = streetFrame(key);
        portLand(gen(0, key), key, 1, look).forEach((cell, i) => {
          const gx = gx0 + (i % W),
            gy = gy0 + Math.floor(i / W);
          if (portAt(START, gx, gy) !== p) return;
          const { a, d } = toPort(p, gx + 0.5, gy + 0.5);
          parts.add(cell.port);
          if (cell.port === 'harbour') {
            expect(d).toBeGreaterThan(0);
            expect(cell.n).toBe(NAMES.water);
          } else {
            expect(cell.n).toBe(NAMES.grass); // paving: no road, so traffic and markings leave it alone
            expect(cell.noPlant).toBe(true);
            if (cell.port === 'breakwater') expect(a < 2 || a > p.length - 2).toBe(true);
            else expect(d).toBeLessThan(0);
          }
        });
      }
      for (const part of ['quay', 'container yard', 'tank farm', 'ferry terminal', 'breakwater', 'harbour'])
        expect(parts.has(part)).toBe(true);
    }
  });

  it('fits each berth along the quay, one after another, long enough for every vessel it takes', () => {
    for (const p of [...PORTS, ...SHORT]) {
      const { berths } = portLayout(p);
      berths.forEach((b, i) => {
        expect(b.a[0]).toBeGreaterThanOrEqual(2);
        expect(b.a[1]).toBeLessThanOrEqual(p.length - 2);
        if (i) expect(b.a[0]).toBeGreaterThan(berths[i - 1].a[1]);
        expect(portPart(p, (b.a[0] + b.a[1]) / 2, 1)).toBe('harbour');
        for (const kind of b.visitors) expect(SHIPS[kind].len).toBeLessThanOrEqual(b.a[1] - b.a[0]);
      });
    }
  });

  it('marks its basin streets as open sea, and only those', () => {
    for (const p of PORTS) {
      const { gx, gy } = fromPort(p, p.length / 2, portDepth(p) / 2);
      expect(isPortBasin(START, Math.floor(gx / W), Math.floor(gy / H))).toBe(true);
      const land = fromPort(p, p.length / 2, -portDepth(p) / 2);
      expect(isPortBasin(START, Math.floor(land.gx / W), Math.floor(land.gy / H))).toBe(false);
    }
  });

  it('draws cranes, containers, tanks and a lighthouse, cut to each street and inside the port', () => {
    for (const p of PORTS) {
      let tall = 0;
      for (const key of streetsOf(p)) {
        const { gx0, gy0 } = streetFrame(key);
        for (const b of portBoxes(key, 1)) {
          expect(b.x - b.w / 2).toBeGreaterThanOrEqual(-1e-9);
          expect(b.x + b.w / 2).toBeLessThanOrEqual(W + 1e-9);
          expect(b.z - b.d / 2).toBeGreaterThanOrEqual(-1e-9);
          expect(b.z + b.d / 2).toBeLessThanOrEqual(H + 1e-9);
          expect(portAt(START, gx0 + Math.floor(b.x), gy0 + Math.floor(b.z))).toBe(p);
          if (b.h >= 5) tall++;
        }
      }
      expect(tall).toBeGreaterThan(10); // crane legs, tanks, the lighthouse
    }
    expect(portBoxes(streetsOf(PORTS[0])[0], null)).toEqual([]);
  });

  it('ends subway and elevated lines at the port fence', () => {
    for (const p of PORTS)
      for (const key of streetsOf(p)) {
        const { gx0, gy0 } = streetFrame(key);
        const g = portLand(gen(0, key), key, 1, look);
        for (const line of [...streetSubway(g, key, 1).lines, ...elevatedLines(g, key, 1)]) {
          for (
            let k = Math.max(0, Math.floor(line.startK));
            k < Math.min(line.length, Math.ceil(line.endK));
            k++
          ) {
            const [x, y] = line.axis === 'ns' ? [line.road, k] : [k, line.road];
            if (x < 0 || y < 0 || x >= W || y >= H) continue;
            expect(portAt(START, gx0 + x, gy0 + y)).toBe(null);
          }
        }
      }
  });

  it('gives planets with no room for a full port a short one: two berths, cranes, a ferry terminal, no tanks', () => {
    expect(SHORT.length).toBeGreaterThan(3);
    for (const p of SHORT) {
      expect(p.length).toBe(p.along === 'ew' ? 2 * W : 4 * H);
      const plan = portLayout(p);
      expect(plan.berths).toHaveLength(2);
      expect(plan.yard.tanks).toBe(null);
      const parts = new Set();
      for (let a = 0.5; a < p.length; a += 3)
        for (let d = -portDepth(p) + 0.5; d < portDepth(p); d += 3) parts.add(portPart(p, a, d));
      expect([...parts].sort()).toEqual([
        'breakwater',
        'container yard',
        'ferry terminal',
        'harbour',
        'quay',
      ]);
    }
  });
});
