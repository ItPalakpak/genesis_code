import { describe, it, expect } from 'vitest';
import { W, H, NAMES } from './world.js';
import { ORIGINAL, buildView, neighbourStreets } from './realms.js';
import { getPlanetSea } from './coastalLine.js';
import {
  planetInterchanges,
  planetCoastalNetwork,
  streetHighways,
  highwayBoxes,
  LEVEL,
  REACH,
} from './highways.js';
import {
  makeHighwayTraffic,
  mainLanesOf,
  linkHighways,
  stepHighways,
  highwaySpot,
} from './highwayTraffic.js';
import { planetAirports, inApproach } from './airports.js';

const WRAP = W * W;
const mod = (v, n) => ((v % n) + n) % n;
const THURI = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 11, y: 6 },
];
const THURI_KEY = '12,8/25,14/19,9/11,6'; // Type I, with two highways that meet a mountain
const BASES = [THURI_KEY, 'p89/planet', 'p181/planet', 'p0/planet', 'p1/planet', 'p2/planet'];
const kindAt = (base, gx, gy) =>
  getPlanetSea(base, WRAP).planetG[Math.floor(gy / H) * W + Math.floor(mod(gx, WRAP) / W)]?.n;
// every point of a detour's centre line, half a tile apart, in order, with its heading
const lineOf = (d) => d.pieces.flatMap((p) => p.samples);
const gapsAtMountains = (base) => {
  const { stems } = planetCoastalNetwork(base, 1, false);
  return stems.filter(
    (s) =>
      s.terminatesEnd &&
      kindAt(
        base,
        s.axis === 'ns' ? s.centreGlobal : s.gEnd + 2,
        s.axis === 'ns' ? s.gEnd + 2 : s.centreGlobal,
      ) === NAMES.mtn,
  );
};

describe('highways at a mountain', () => {
  it('go round its foot and on along their own line: most of them', () => {
    let gaps = 0,
      round = 0;
    for (const base of BASES) {
      const { detours } = planetCoastalNetwork(base, 1, false);
      gaps += gapsAtMountains(base).length;
      round += detours.length;
    }
    expect(gaps).toBeGreaterThan(6);
    expect(round / gaps).toBeGreaterThan(0.6);
  });

  it('are one unbroken level line from stem to stem, turning only in smooth quarter curves', () => {
    for (const base of BASES)
      for (const d of planetCoastalNetwork(base, 1, false).detours) {
        const line = lineOf(d);
        const ns = d.from.axis === 'ns';
        const [first, last] = [line[0], line.at(-1)];
        expect(ns ? first.gx : first.gy).toBeCloseTo(d.from.centreGlobal, 5);
        expect(ns ? last.gx : last.gy).toBeCloseTo(d.to.centreGlobal, 5);
        const along = (p) => (ns ? p.gy : mod(p.gx, WRAP));
        expect(along(first)).toBeCloseTo(ns ? d.from.stemEnd : mod(d.from.stemEnd, WRAP), 5);
        expect(along(last)).toBeCloseTo(ns ? d.to.stemStart : mod(d.to.stemStart, WRAP), 5);
        for (let i = 1; i < line.length; i++) {
          const [a, b] = [line[i - 1], line[i]];
          expect(b.h).toBe(LEVEL[d.from.axis]);
          expect(Math.hypot(b.gx - a.gx, b.gy - a.gy)).toBeLessThan(1.01);
          expect(a.rx * b.rx + a.ry * b.ry).toBeGreaterThan(0.99); // no kinks
        }
      }
  });

  it('keep off the mountain, the sea, interchanges, airports and every other highway but to cross it', () => {
    for (const base of BASES) {
      const net = planetCoastalNetwork(base, 1, false);
      const stacks = planetInterchanges(base, 1);
      const near = (a, b) => Math.min(mod(a - b, WRAP), mod(b - a, WRAP));
      const points = (d) =>
        d.pieces.flatMap(({ kind, u, samples }) =>
          samples.map((p) => ({ ...p, runs: kind === 'curve' ? null : u[0] ? 'ew' : 'ns' })),
        );
      for (const d of net.detours)
        for (const p of points(d)) {
          for (const [dx, dy] of [
            [0, 0],
            [3, 0],
            [-3, 0],
            [0, 3],
            [0, -3],
          ])
            expect(net.isSeaAt(Math.floor(p.gx + dx), Math.floor(p.gy + dy))).toBe(false);
          for (const c of stacks)
            expect(Math.max(near(p.gx, c.cx), Math.abs(p.gy - c.cy))).toBeGreaterThan(REACH);
          for (const a of planetAirports(base)) {
            const inside = mod(p.gx - a.gx, WRAP) < a.w && p.gy >= a.gy && p.gy < a.gy + a.h;
            expect(inside).toBe(false);
          }
          expect(Boolean(inApproach(base, Math.floor(p.gx), Math.floor(p.gy)))).toBe(false);
          for (const s of net.stems) {
            if (s === d.from || s === d.to || s.grounded) continue;
            const ns = s.axis === 'ns';
            const along = ns ? p.gy : s.stemStart + mod(p.gx - s.stemStart, WRAP);
            if (along < s.stemStart || along > s.stemEnd) continue;
            const across = ns ? near(p.gx, s.centreGlobal) : Math.abs(p.gy - s.centreGlobal);
            // it may only pass one straight across, on the other level, as any two highways cross
            const crosses = p.runs === (ns ? 'ew' : 'ns') && LEVEL[s.axis] !== LEVEL[d.from.axis];
            if (!crosses) expect(across).toBeGreaterThan(5);
          }
        }
    }
  });
});

describe('a street with a highway detour', () => {
  const net = planetCoastalNetwork(THURI_KEY, 1, false);
  const world = { root: ORIGINAL, small: true, multiverses: [ORIGINAL], realms: {}, views: {}, path: THURI };
  const curve = net.detours[0].pieces.find((p) => p.kind === 'curve');
  const mid = curve.samples[Math.floor(curve.samples.length / 2)];
  const path = THURI.concat({ x: Math.floor(mod(mid.gx, WRAP) / W), y: Math.floor(mid.gy / H) });
  const view = buildView(world, ORIGINAL, path);
  const hw = streetHighways(view.g, view.seed, 1);

  it('has its deck, four lanes and no building under it', () => {
    expect(hw.coastalCurves.length).toBeGreaterThan(0);
    expect(hw.ramps.filter((r) => r.inCoastalCurve).length).toBeGreaterThanOrEqual(4);
    const { boxes } = highwayBoxes(hw, view.g, view.seed, 2);
    for (const b of boxes.filter((x) => x.kind === 'deck')) {
      const [x, y] = [Math.floor(b.x), Math.floor(b.z)];
      if (x >= 0 && y >= 0 && x < W && y < H) expect(view.g[y * W + x].n).not.toBe(NAMES.bld);
    }
  });

  it('carries cars round: they drive the whole curve, never jump and never lock up', () => {
    const near = [1, 2].flatMap((r) => neighbourStreets(world, ORIGINAL, path, r));
    const sims = [{ dx: 0, dy: 0, tr: makeHighwayTraffic(hw, view.seed) }];
    for (const n of near) {
      const other = streetHighways(n.view.g, n.view.seed, 1);
      if (other.lanes.length || other.ramps.length)
        sims.push({ dx: n.dx, dy: n.dy, tr: makeHighwayTraffic(mainLanesOf(other), n.view.seed) });
    }
    const road = linkHighways(sims);
    const all = () => road.sims.flatMap((s) => s.tr.vehicles.map((v) => [v, s]));
    const was = new Map();
    const curved = new Set();
    let still = 0;
    for (let t = 0; t < 180; t += 0.1) {
      stepHighways(road, 0.1);
      for (const [v, s] of all()) {
        if (v.off) {
          was.delete(v);
          continue;
        }
        const p = highwaySpot(v);
        const at = [p.x + s.dx * W, p.y + s.dy * H];
        const before = was.get(v);
        if (before) {
          expect(Math.hypot(at[0] - before[0], at[1] - before[1])).toBeLessThan(1.6);
          if (t > 60 && before[2] > 600) still++;
        }
        const moved = !before || Math.hypot(at[0] - before[0], at[1] - before[1]) > 1e-3;
        was.set(v, [...at, moved ? 0 : before[2] + 1]);
        if (v.path.inCoastalCurve) curved.add(v);
      }
    }
    expect(curved.size).toBeGreaterThan(5);
    expect(still).toBe(0); // nobody stands for a minute
  }, 30000);
});
