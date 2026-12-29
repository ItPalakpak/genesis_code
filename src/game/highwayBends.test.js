import { describe, expect, it } from 'vitest';
import { W, H, NAMES, isInTown, landCell, rng, streetFrame } from './world.js';
import { ORIGINAL, buildView, neighbourStreets } from './realms.js';
import { BENDS, bendIn } from './highwayBends.js';
import { LEVEL, highwayBoxes, planetCoastalNetwork, planetInterchanges, streetHighways } from './highways.js';
import {
  highwaySpot,
  linkHighways,
  mainLanesOf,
  makeHighwayTraffic,
  stepHighways,
} from './highwayTraffic.js';

const WRAP = W * W;
const mod = (v, n) => ((v % n) + n) % n;
const THUTO = [
  { x: 12, y: 8 },
  { x: 20, y: 13 },
  { x: 21, y: 13 },
  { x: 20, y: 13 },
]; // Type I
const cellOf = (x, y, i, j) => {
  const path = THUTO.concat({ x, y, i, j });
  const world = { root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {}, path };
  return { path, world, view: buildView(world, ORIGINAL, path) };
};
const netOf = (x, y) => {
  const { base } = streetFrame(cellOf(x, y, 5, 5).view.seed);
  return { base, net: planetCoastalNetwork(base, 1, false) };
};
const lineOf = (bend) => bend.pieces.flatMap((p) => p.samples);
// a point's place on the planet, whichever street's plan it comes from
const placeOf = (base, p) => {
  const gx = mod(p.gx, WRAP);
  return [landCell(base, Math.floor(gx / W)).col * W + (gx % W), p.gy];
};
const STREETS = [
  [16, 7],
  [25, 12],
  [30, 10],
];

describe('bendIn', () => {
  const always = () => true;
  const bend = (seed, extra = {}) =>
    bendIn({ axis: 'ew', centre: 100, at: 320, level: 8, seed, isOpen: always, isFree: always, ...extra });

  it('leaves the line and comes back to it within its slot, in wide curves without a kink', () => {
    let found = 0;
    for (const axis of ['ns', 'ew'])
      for (let n = 0; n < 60; n++) {
        const { slot, aside } = BENDS[axis];
        const b = bend(`s${n}`, { axis, at: slot });
        if (!b) continue;
        found++;
        const line = lineOf(b).map((p) =>
          axis === 'ns' ? { u: p.gy, v: p.gx, ...p } : { u: p.gx, v: p.gy, ...p },
        );
        expect(line[0]).toMatchObject({ u: b.start, v: 100 });
        expect(line.at(-1).u).toBeCloseTo(b.end);
        expect(line.at(-1).v).toBeCloseTo(100);
        expect(b.start).toBeGreaterThan(slot);
        expect(b.end).toBeLessThan(2 * slot);
        expect(Math.max(...line.map((p) => Math.abs(p.v - 100)))).toBeGreaterThanOrEqual(aside[0] - 0.01);
        for (let i = 1; i < line.length; i++)
          expect(line[i - 1].rx * line[i].rx + line[i - 1].ry * line[i].ry).toBeGreaterThan(0.9995);
      }
    expect(found).toBeGreaterThan(60);
  });

  it('is the same every time, and gives way to what is built rather than moving elsewhere', () => {
    const seed = Array.from({ length: 20 }, (_, n) => `t${n}`).find((s) => bend(s));
    expect(bend(seed)).toEqual(bend(seed));
    expect(bend(seed, { isFree: () => false })).toBeNull();
    expect(bend(seed, { isOpen: () => false })).toBeNull();
  });
});

describe('highways in open country', () => {
  it('bend often, clear of towns, sea, mountains and interchanges, in one line with the highway', () => {
    let bends = 0;
    for (const [x, y] of STREETS) {
      const { base, net } = netOf(x, y);
      const stacks = planetInterchanges(base, 1);
      bends += net.bends.length;
      for (const b of net.bends) {
        const ns = b.from.axis === 'ns';
        const line = lineOf(b);
        expect(ns ? line[0].gy : mod(line[0].gx, WRAP)).toBeCloseTo(
          ns ? b.from.stemEnd : mod(b.from.stemEnd, WRAP),
        );
        const last = line.at(-1);
        expect(ns ? last.gy : mod(last.gx, WRAP)).toBeCloseTo(
          ns ? b.to.stemStart : mod(b.to.stemStart, WRAP),
        );
        for (const p of line) {
          expect(p.h).toBe(LEVEL[b.from.axis]);
          expect(isInTown(base, Math.floor(p.gx), Math.floor(p.gy))).toBe(false);
          expect(net.isSeaAt(Math.floor(p.gx), Math.floor(p.gy))).toBe(false);
          for (const c of stacks) {
            const far = Math.min(mod(p.gx - c.cx, WRAP), mod(c.cx - p.gx, WRAP));
            expect(Math.max(far, Math.abs(p.gy - c.cy))).toBeGreaterThan(30);
          }
        }
      }
    }
    expect(bends).toBeGreaterThan(12);
  }, 20_000); // plans many streets' land

  it('bend in the same places from the street next door', () => {
    let [same, seen] = [0, 0];
    for (const [x, y] of [...STREETS, [20, 9], [12, 12], [34, 12], [8, 10]]) {
      const [a, b] = [netOf(x, y), netOf(x + 1, y)];
      const edge = (x + 1) * W * 11;
      const list = ({ base, net }) =>
        new Map(
          net.bends.map((q) => [
            placeOf(base, lineOf(q)[0]).map(Math.round).join(),
            lineOf(q).map((p) => placeOf(base, p)),
          ]),
        );
      const [here, there] = [list(a), list(b)];
      for (const [id, line] of here) {
        if (!line.some(([gx, gy]) => Math.abs(gx - edge) < 120 && gy > y * H * 11 && gy < (y + 1) * H * 11))
          continue;
        seen++;
        same += there.has(id);
      }
    }
    expect(seen).toBeGreaterThan(1);
    expect(same).toBe(seen);
  }, 20000); // plans fourteen streets' land

  it('carry cars round without a jump or a jam, on piers that stand in no road, over no building', () => {
    const { path, world, view } = cellOf(30, 10, 8, 6);
    const hw = streetHighways(view.g, view.seed, 1);
    expect(hw.coastalCurves.length).toBeGreaterThan(0);
    const cellAt = (b) => {
      const [x, y] = [Math.floor(b.x), Math.floor(b.z)];
      return x >= 0 && y >= 0 && x < W && y < H ? view.g[y * W + x].n : null;
    };
    const { boxes } = highwayBoxes(hw, view.g, view.seed, 2);
    for (const b of boxes) {
      if (b.kind === 'deck') expect(cellAt(b)).not.toBe(NAMES.bld);
      if (b.kind === 'pylon') expect(cellAt(b)).not.toBe(NAMES.road);
    }
    const near = [1, 2].flatMap((ring) => neighbourStreets(world, ORIGINAL, path, ring));
    const random = Math.random;
    Math.random = rng(1);
    const sims = [{ dx: 0, dy: 0, tr: makeHighwayTraffic(hw, view.seed) }];
    for (const n of near)
      sims.push({
        dx: n.dx,
        dy: n.dy,
        tr: makeHighwayTraffic(mainLanesOf(streetHighways(n.view.g, n.view.seed, 1)), n.view.seed),
      });
    const road = linkHighways(sims);
    const was = new Map();
    const curved = new Set();
    for (let t = 0; t < 90; t += 0.1) {
      stepHighways(road, 0.1);
      for (const s of road.sims)
        for (const v of s.tr.vehicles) {
          if (v.off) {
            was.delete(v);
            continue;
          }
          const p = highwaySpot(v);
          const at = [p.x + s.dx * W, p.y + s.dy * H];
          const before = was.get(v);
          const moved = before ? Math.hypot(at[0] - before[0], at[1] - before[1]) : 1;
          expect(moved).toBeLessThan(1.6);
          const stood = moved > 1e-3 ? 0 : before[2] + 0.1;
          expect(stood).toBeLessThan(30);
          was.set(v, [...at, stood]);
          if (v.path.inCoastalCurve) curved.add(v);
        }
    }
    Math.random = random;
    expect(curved.size).toBeGreaterThan(10);
  }, 60000);
});
