import { describe, it, expect } from 'vitest';
import { W, H, NAMES, gen, streetFrame, windowBase, rowCount, topRow } from './world.js';
import {
  planetPorts,
  portAt,
  portLand,
  portPart,
  portLayout,
  portBoxes,
  portFittings,
  portDepth,
  toPort,
  fromPort,
  isPortBasin,
  hasPorts,
} from './ports.js';
import { streetLook } from './streetLook.js';
import { streetSubway } from './subway.js';
import { elevatedLines } from './elevated.js';
import { SHIPS } from './berths.js';
import { isOpenSea, watersOf } from './seas.js';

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

// Real land: the start planet has two seas and three lakes, p3 a lake of 6 map tiles beside its seas.
describe('seas and lakes', () => {
  const PLACES = [[START, 20, 12], [START, 20, 19], [START, 3, 7], [START, 22, 10], [START, 7, 22], ['p3', 19, 2], ['p3', 38, 5]]; // prettier-ignore
  const windows = PLACES.map(([planet, x, y]) => windowBase(planet, { x, y }));
  const ports = windows.flatMap((base) => planetPorts(base).map((p) => ({ ...p, base })));
  const onLake = ports.filter((p) => p.size === 'lake');
  // the land cells just off a port's quay
  const offQuay = (p) =>
    Array.from({ length: Math.round(p.length / (p.along === 'ew' ? W : H)) }, (_, i) => {
      const { gx, gy } = fromPort(p, (i + 0.5) * (p.along === 'ew' ? W : H), 1);
      return (Math.floor(gy / H) - topRow(p.base)) * W + mod(Math.floor(gx / W), W);
    });

  it('tells bodies of water apart: joined round the globe, never corner to corner', () => {
    const at = (x, y) => y * W + x;
    const wet = new Set([at(0, 3), at(W - 1, 3), at(5, 5), at(6, 6), at(6, 7)]);
    expect(watersOf((i) => wet.has(i)).map((body) => body.length)).toEqual([2, 1, 2]);
  });

  it('builds sea ports on the sea alone, and only small ones on lakes', () => {
    expect(new Set(ports.map((p) => p.size))).toEqual(new Set(['full', 'short', 'lake']));
    for (const p of ports)
      for (const i of offQuay(p)) expect(isOpenSea(p.base, i), `${p.base} ${p.size}`).toBe(p.size !== 'lake');
  });

  it('says the same of a cell from every street', () => {
    const [here, beside] = [
      [20, 12],
      [21, 12],
    ].map(([x, y]) => windowBase(START, { x, y }));
    expect(rowCount(here)).toBe(rowCount(beside));
    // the columns both windows show: 20 to either side of their middles, 225 and 236
    for (let col = 217; col < 245; col++)
      for (let row = 0; row < rowCount(here); row++) {
        const i = row * W + (col % W);
        expect(isOpenSea(beside, i)).toBe(isOpenSea(here, i));
      }
  });

  it('gives a lake port one ferry berth and a terminal: no cranes, containers or tanks', () => {
    expect(new Set(onLake.map((p) => p.along))).toEqual(new Set(['ew', 'ns']));
    for (const p of onLake) {
      const { berths, cranes, yard } = portLayout(p);
      expect(p.length).toBeLessThan(2 * W);
      expect([berths.length, berths[0].kind, cranes, yard.container, yard.tanks]).toEqual([1, 'ferry', [], null, null]); // prettier-ignore
      for (const b of portFittings(p, p.base)) {
        expect(b.y + b.h).toBeLessThan(7); // the lighthouse is the tallest
        expect(b.la).toBeGreaterThan(0);
        expect(b.a - b.la / 2).toBeGreaterThanOrEqual(0);
        expect(b.a + b.la / 2).toBeLessThanOrEqual(p.length);
      }
    }
  });
});
