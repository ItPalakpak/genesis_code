import { describe, it, expect } from 'vitest';
import { W, NAMES, windowBase, cellRow } from './world.js';
import { getPlanetSea } from './coastalLine.js';
import { PLANET_W } from './airports.js';
import { planetPorts, portLayout, portWaters, inWaters, fromPort } from './ports.js';
import { portTraffic, planetShips, shipParts, SHIP_KINDS } from './shipTraffic.js';
import { SHIPS, CYCLE } from './berths.js';

const START = '12,8/25,14/19,9/23,12';
const LAKES = [
  [3, 7],
  [22, 10],
].map(([x, y]) => windowBase(START, { x, y })); // real land, with a lake port each
const cases = [START, ...LAKES, ...Array.from({ length: 30 }, (_, i) => 'p' + i)].flatMap((k) =>
  planetPorts(k).map((p) => [k, p]),
);
// what moves in a port goes by its size and lie alone: one of each will do for that
const shapes = [...new Map(cases.map(([k, p]) => [p.size + p.along, [k, p]])).values()];
const mod = (v, n) => ((v % n) + n) % n;
const sample = (base, p, step = 1) => {
  const frames = [];
  for (let t = 0; t < CYCLE * 3; t += step) frames.push({ t, all: portTraffic(p, base, t) });
  return frames;
};
// a vessel's footprint corners in the port frame
const corners = (v, margin = 0) => {
  const { len, beam } = SHIPS[v.kind];
  const [c, s] = [Math.cos(v.heading), Math.sin(v.heading)];
  return [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ].map(([i, j]) => [
    v.a + (c * (len + margin) * i - s * (beam + margin) * j) / 2,
    v.d + (s * (len + margin) * i + c * (beam + margin) * j) / 2,
  ]);
};
const touching = (p, q, margin = 0.5) => {
  const [A, B] = [corners(p, margin), corners(q, margin)];
  for (const poly of [A, B])
    for (let i = 0; i < 4; i++) {
      const [[x1, y1], [x2, y2]] = [poly[i], poly[(i + 1) % 4]];
      const n = [y1 - y2, x2 - x1];
      const proj = (pts) => pts.map(([x, y]) => x * n[0] + y * n[1]);
      const [a, b] = [proj(A), proj(B)];
      if (Math.max(...a) < Math.min(...b) || Math.max(...b) < Math.min(...a)) return false;
    }
  return true;
};

describe('portTraffic', { timeout: 60_000 }, () => {
  it('tests full, short and lake ports', () => {
    expect(new Set(cases.map(([, p]) => p.size))).toEqual(new Set(['full', 'short', 'lake']));
    expect(shapes).toHaveLength(6);
  });

  it('brings the vessels of each berth in, moors them, and sends them out again', () => {
    expect(cases.length).toBeGreaterThan(0);
    for (const [base, p] of shapes) {
      const phases = new Set(),
        kinds = new Set();
      for (const { all } of sample(base, p, 2))
        for (const v of all) {
          phases.add(v.phase);
          kinds.add(v.kind);
        }
      const isLake = p.size === 'lake'; // no tugs there
      const own = ['arriving', 'berthing', 'leaving', 'moored', 'unberthing'];
      expect([...phases].sort()).toEqual([...own, ...(isLake ? [] : ['standing by', 'under way'])].sort());
      const visitors = portLayout(p).berths.flatMap((b) => b.visitors);
      expect([...kinds].sort()).toEqual([...new Set([...visitors, ...(isLake ? [] : ['tug'])])].sort()); // each berth's own, and the tugs
    }
  });

  it('never lets two vessels touch', () => {
    for (const [base, p] of shapes)
      for (const { t, all } of sample(base, p, 0.5))
        for (let i = 0; i < all.length; i++)
          for (let j = i + 1; j < all.length; j++) {
            // a tug noses right up to its ship, but never into it
            const isTug = all[i].kind === 'tug' || all[j].kind === 'tug';
            expect(touching(all[i], all[j], isTug ? 0 : 0.5), `t=${t}: ${all[i].kind}/${all[j].kind}`).toBe(
              false,
            );
          }
  });

  it('keeps every hull on the water: clear of the quay and breakwaters, inside the port waters', () => {
    for (const [base, p] of shapes) {
      const { breakwater, breakwaterLength } = portLayout(p);
      for (const { t, all } of sample(base, p, 2))
        for (const v of all)
          for (const [a, d] of corners(v)) {
            const where = `t=${t} ${v.kind} ${v.phase}`;
            expect(inWaters(p, a, d), where).toBe(true); // seaward of the quay, inside the port waters
            if (d < breakwaterLength) {
              if (v.kind === 'tug' && (a < 0 || a > p.length)) continue; // at home on a breakwater's outer side
              expect(a, where).toBeGreaterThan(breakwater);
              expect(a, where).toBeLessThan(p.length - breakwater);
            }
          }
    }
  });

  it('keeps the port waters open sea on the planet', () => {
    for (const [base, p] of cases) {
      const { planetG } = getPlanetSea(base, PLANET_W);
      const w = portWaters(p);
      for (let a = w.a0 + 1; a < w.a1; a += 10)
        for (let d = 1; d < w.d1; d += 10) {
          if (!inWaters(p, a, d)) continue;
          const { gx, gy } = fromPort(p, a, d);
          expect(planetG[cellRow(base, gy) * W + mod(Math.floor(gx / W), W)].n).toBe(NAMES.ocean);
        }
    }
  });

  it('lies alongside for minutes, then frees the berth for the next', () => {
    for (const [base, p] of shapes) {
      const moored = new Map();
      for (const { all } of sample(base, p, 1))
        for (const v of all.filter((q) => q.phase === 'moored' && q.kind !== 'tug'))
          moored.set(v.berth, (moored.get(v.berth) ?? 0) + 1);
      for (const seconds of moored.values()) expect(seconds / 3).toBeGreaterThan(240); // per 18-minute cycle
    }
  });

  it('moves smoothly from one moment to the next', () => {
    for (const [base, p] of shapes) {
      const frames = sample(base, p, 0.25);
      for (let i = 1; i < frames.length; i++)
        for (const v of frames[i].all.filter((q) => q.kind !== 'tug')) {
          const prev = frames[i - 1].all.find((q) => q.berth === v.berth && q.kind === v.kind);
          // a new vessel coming into sight far out (the last one just went out of sight on its own lane)
          if (!prev || (v.phase === 'arriving' && prev.phase === 'leaving')) continue;
          expect(Math.hypot(prev.a - v.a, prev.d - v.d)).toBeLessThan(2.4 * 0.25 + 1e-6);
        }
    }
  });

  it('turns ships and tugs smoothly, and never makes a tug jump', () => {
    for (const [base, p] of shapes) {
      const frames = sample(base, p, 0.5);
      for (let i = 1; i < frames.length; i++)
        for (const v of frames[i].all) {
          const prev = frames[i - 1].all.find(
            (q) => q.tug === v.tug && q.berth === v.berth && q.kind === v.kind,
          );
          if (!prev || (v.phase === 'arriving' && prev.phase === 'leaving')) continue;
          const by = Math.abs(
            Math.atan2(Math.sin(v.heading - prev.heading), Math.cos(v.heading - prev.heading)),
          );
          const where = `t=${frames[i].t} ${v.kind} ${v.tug ?? v.berth} ${prev.phase} > ${v.phase}`;
          if (v.kind !== 'tug') expect(by, where).toBeLessThan(0.05);
          expect(Math.hypot(prev.a - v.a, prev.d - v.d), where).toBeLessThan(1.6);
        }
    }
  });

  it('sends the tugs home between jobs, and each ship its two', () => {
    for (const [base, p] of shapes.filter(([, q]) => q.size !== 'lake')) {
      const phases = new Set();
      for (const { all } of sample(base, p, 2)) {
        const tugs = all.filter((v) => v.kind === 'tug');
        expect(tugs).toHaveLength(4);
        for (const v of tugs) phases.add(v.phase);
        for (const phase of ['berthing', 'unberthing']) {
          const ships = all.filter((v) => v.kind !== 'tug' && v.phase === phase);
          expect(tugs.filter((v) => v.phase === phase)).toHaveLength(2 * ships.length);
        }
      }
      expect(phases.has('moored')).toBe(true);
    }
  });

  it('places vessels on the planet with headings matching their port frame', () => {
    const ships = planetShips(START, 100);
    expect(ships.length).toBeGreaterThan(0);
    for (const s of ships) {
      expect(Number.isFinite(s.gx) && Number.isFinite(s.gy) && Number.isFinite(s.mapHeading)).toBe(true);
      expect(s.port).toBeTruthy();
    }
  });
});

describe('shipParts', () => {
  it('builds every vessel inside its own length and beam, its keel below the water', () => {
    for (const kind of SHIP_KINDS) {
      const { len, beam, draft } = SHIPS[kind];
      const parts = shipParts(kind);
      for (const p of parts) {
        expect(Math.abs(p.x) + p.l / 2).toBeLessThanOrEqual(len / 2 + 1e-6);
        expect(Math.abs(p.z) + p.w / 2).toBeLessThanOrEqual(beam / 2 + 0.3); // lifeboats and fenders stand proud
        expect(p.l * p.h * p.w).toBeGreaterThan(0);
      }
      expect(Math.min(...parts.map((p) => p.y - p.h / 2))).toBeCloseTo(-draft, 5);
    }
  });
});
