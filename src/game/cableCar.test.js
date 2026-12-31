import { describe, it, expect } from 'vitest';
import { W, H, streetFrame } from './world.js';
import { insideMountain, planetGround, FOOT } from './mountains.js';
import { climbAt, landAt, onFootRoad } from './mountainRoutes.js';
import {
  cableCarsNear,
  cableCarBoxes,
  cabinsAt,
  ropeAt,
  cableLand,
  CABIN,
  CLEAR,
  ROPE,
  STATION,
} from './cableCar.js';
import { NAMES } from './world.js';

const THURI = '12,8/25,14/19,9/11,6';
const BASES = [THURI, '12,8/25,14/19,9/23,12', 'road/planet', 'p89/planet', 'p2/planet'];
const linesOf = (base) => {
  const all = new Map();
  planetGround(base).forEach((cell, i) => {
    if (cell.n !== NAMES.mtn) return;
    for (const l of cableCarsNear(streetFrame(`${base}/${i % W},${Math.floor(i / W)}`))) all.set(l.id, l);
  });
  return [...all.values()];
};
const LINES = BASES.flatMap((base) => linesOf(base).map((line) => ({ base, line })));
const FIRST = LINES[0]; // a line to look at closely, on the first planet that has one
const tile = (line, along, across) =>
  line.axis === 'ns' ? [line.centre + across, along] : [along, line.centre + across];

describe('cable car lines', () => {
  it('go over the summits no road reaches', () => {
    // since slopes became as gentle as real ones, roads reach most summits; a few are still too steep for one
    expect(LINES.length).toBeGreaterThan(0);
    for (const { base, line } of LINES)
      expect(climbAt(base, ...tile(line, line.stations[1].at, 0))).toBeUndefined();
  });

  it('run from the foot road on one side to the foot road on the other, over a station at the top', () => {
    for (const { base, line } of LINES) {
      expect(onFootRoad(base, ...tile(line, line.from, 0))).toBe(true);
      expect(onFootRoad(base, ...tile(line, line.to - 1, 0))).toBe(true);
      expect(insideMountain(base, ...tile(line, line.from - 1, 0))).toBeLessThan(0);
      expect(insideMountain(base, ...tile(line, line.to, 0))).toBeLessThan(0);
      const kinds = line.stations.map((s) => s.kind);
      expect([kinds[0], kinds.at(-1)]).toEqual(['foot', 'foot']);
      expect(kinds.filter((k) => k === 'summit')).toHaveLength(1);
      line.stations
        .slice(1)
        .forEach((s, i) => expect(s.at - line.stations[i].at).toBeGreaterThan(2 * STATION.half + 2));
      expect(Math.max(...line.stations.slice(1).map((s, i) => s.at - line.stations[i].at))).toBeLessThan(75);
    }
  });

  it('keep every cabin clear of the ground all the way, on a rope that is never broken', () => {
    for (const { base, line } of LINES)
      for (let at = line.from + 0.5; at < line.to; at += 0.25) {
        const rope = ropeAt(line, at);
        expect(Math.abs(rope - ropeAt(line, at + 0.01))).toBeLessThan(0.08);
        const station = line.stations.find((s) => Math.abs(at - s.at) <= STATION.half);
        const beside = line.stations.some((s) => Math.abs(at - s.at) < STATION.half + 1);
        for (let across = -2; across <= 2; across++) {
          const land = landAt(base, ...tile(line, Math.floor(at), across));
          if (station) expect(station.floor).toBeGreaterThanOrEqual(land);
          else expect(rope - CABIN.hang).toBeGreaterThan(land + (beside ? 0 : 0.4));
        }
      }
    expect(CLEAR).toBeGreaterThan(CABIN.hang);
  });

  it('hang from towers on the ground, off every road, close enough together', () => {
    let towers = 0;
    for (const { base, line } of LINES) {
      line.supports.forEach((s, i) => {
        if (i) expect(s.at).toBeGreaterThan(line.supports[i - 1].at);
        if (i) expect(s.at - line.supports[i - 1].at).toBeLessThanOrEqual(18);
        if (!s.tower) return;
        towers++;
        expect(s.top - s.land).toBeGreaterThanOrEqual(4.5);
        expect(s.top - s.land).toBeLessThan(60);
        expect(climbAt(base, ...tile(line, Math.floor(s.at), 0))).toBeUndefined();
        expect(insideMountain(base, ...tile(line, Math.floor(s.at), 0))).toBeGreaterThanOrEqual(FOOT);
      });
    }
    expect(towers).toBeGreaterThan(LINES.length * 3);
  });
});

describe('cabins', () => {
  it('go round, stop at every station both ways, and never jump or meet', () => {
    for (const { line } of LINES) {
      const n = cabinsAt(line, 0).length;
      expect(n).toBeGreaterThan(1);
      const stops = new Set();
      let before = cabinsAt(line, 0);
      for (let t = 0.2; t <= line.round.time; t += 0.2) {
        const now = cabinsAt(line, t);
        now.forEach((c, k) => {
          expect(Math.hypot(c.along - before[k].along, c.across - before[k].across)).toBeLessThan(0.6);
          expect(Math.abs(c.across)).toBeLessThanOrEqual(ROPE + 1e-9);
          if (c.stopped && !k)
            stops.add(
              line.stations.findIndex((s) => Math.abs(s.at - c.along) < 1e-6) + ':' + Math.sign(c.across),
            );
          for (const o of now.slice(k + 1))
            if (Math.sign(o.across) === Math.sign(c.across))
              expect(Math.hypot(o.along - c.along, o.across - c.across)).toBeGreaterThan(CABIN.len + 0.2);
        });
        before = now;
      }
      expect(stops.size).toBe(2 * line.stations.length);
    }
  }, 20000);
});

describe('the land under a cable car', () => {
  it('has no buildings and grows no trees; other streets keep theirs', () => {
    const { base, line } = FIRST;
    const [gx, gy] = tile(line, Math.floor(line.stations[1].at), 0);
    const seed = `${base}/${Math.floor((((gx % 1600) + 1600) % 1600) / W)},${Math.floor(gy / H)}`;
    const g = new Array(W * H).fill({ n: NAMES.bld, c: '#fff' });
    const out = cableLand(g, seed, { park: ['#0f0'] });
    const cleared = out.filter((c) => c.n === NAMES.grass);
    expect(cleared.length).toBeGreaterThan(50);
    expect(cleared.every((c) => c.noTree)).toBe(true);
    expect(cleared.length).toBeLessThan(W * H * 0.6);
    expect(cableLand(g, `${THURI}/0,0`, { park: ['#0f0'] })).toBe(g);
  });
});

describe('cable car boxes', () => {
  const { base, line } = FIRST;
  const seeds = [];
  for (let at = line.from; at < line.to; at += H)
    for (const across of [-3, 0, 3]) {
      // a tower's legs and a station's sides reach across the line, onto the next street when it runs by an edge
      const [gx, gy] = tile(line, Math.min(at, line.to - 1), across);
      seeds.push(`${base}/${Math.floor((((gx % 1600) + 1600) % 1600) / W)},${Math.floor(gy / H)}`);
    }

  it('draw stations, towers and ropes across street edges, each part once', () => {
    const boxes = [...new Set(seeds)].flatMap((s) => {
      const f = streetFrame(s);
      return cableCarBoxes(s, 1, 2).map((b) => ({ ...b, x: b.x + f.gx0, z: b.z + f.gy0 }));
    });
    const count = (kind) => boxes.filter((b) => b.kind === kind).length;
    expect(count('tower')).toBe(line.supports.filter((s) => s.tower).length * 5);
    expect(count('station')).toBeGreaterThanOrEqual(line.stations.length * 8);
    const ropes = boxes.filter((b) => b.kind === 'rope');
    const along = ropes.reduce((n, b) => n + b.w * Math.cos(b.pitch), 0) / 2;
    expect(along).toBeCloseTo(line.stations.at(-1).at - line.stations[0].at, -1);
    expect(new Set(boxes.map((b) => [b.x, b.y, b.z, b.w, b.h, b.d, b.c].join())).size).toBe(boxes.length);
  });

  it('are not built on natural planets', () => {
    expect(cableCarBoxes(seeds[0], null, 2)).toEqual([]);
  });
});
