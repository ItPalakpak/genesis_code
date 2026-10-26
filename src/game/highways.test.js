import { describe, it, expect } from 'vitest';
import { gen, NAMES, W, streetFrame } from './world.js';
import { TRAIL, streetLook } from './streetLook.js';
import {
  streetHighways,
  interchangeLand,
  highwayBoxes,
  pathPoint,
  LEVEL,
  ZONE,
  HIGHWAY_FROM,
} from './highways.js';
import { makeHighwayTraffic, stepHighway, highwaySpot } from './highwayTraffic.js';

// A street with an interchange in it (ns highway at planet column 244, ew highway at planet row 292) and others.
const AT_CROSSING = 'road/planet/6,11';
const KEYS = [AT_CROSSING, 'road/planet/3,5', 'road/planet/12,9', 'road/planet/30,14'];
const hwOf = (key, civ = 1) => streetHighways(gen(0, key), key, civ);

describe('streetHighways', () => {
  it('builds nothing below Type I, on natural streets or on trails', () => {
    const g = gen(0, AT_CROSSING);
    expect(HIGHWAY_FROM).toBe(1);
    expect(streetHighways(g, AT_CROSSING, 0).lanes).toEqual([]);
    expect(streetHighways(g, AT_CROSSING, null).lanes).toEqual([]);
    const trails = g.map((c) => (c.n === NAMES.road ? { ...c, ...TRAIL } : c));
    expect(streetHighways(trails, AT_CROSSING, 2).lanes).toEqual([]);
  });

  it('runs north-south highways and east-west ones above them over main roads, one lane each way', () => {
    const hw = hwOf(AT_CROSSING);
    expect(hw.roads).toEqual(
      expect.arrayContaining([
        { axis: 'ns', road: 3, width: 4 },
        { axis: 'ew', road: 5, width: 4 },
      ]),
    );
    for (const lane of hw.lanes) {
      const ns = lane.dir[0] === 0;
      expect(lane.pts.every((p) => p.h === (ns ? LEVEL.ns : LEVEL.ew))).toBe(true);
      // right-hand traffic: southbound and westbound in the first lane, northbound and eastbound in the second
      const across = ns ? lane.pts[0].x - lane.road : lane.pts[0].y - lane.road;
      const second = ns ? lane.dir[1] < 0 : lane.dir[0] > 0;
      expect(across).toBe(second ? 2.5 : 1.5); // either side of the main road's centre line
    }
    expect(LEVEL.ew - LEVEL.ns).toBeGreaterThanOrEqual(1.8); // room for a truck between the two decks
  });

  it('gives each interchange eight ramps that leave and join the lanes level and in line', () => {
    const hw = hwOf(AT_CROSSING);
    expect(hw.crossings.length).toBeGreaterThan(0);
    const here = hw.ramps.filter((r) => r.crossing === hw.crossings[0]);
    expect(here).toHaveLength(8);
    for (const ramp of here) {
      const start = pathPoint(ramp, 0),
        end = pathPoint(ramp, ramp.length);
      expect(start.h).toBeCloseTo(LEVEL[ramp.dir[0] === 0 ? 'ns' : 'ew']);
      expect(end.h).toBeCloseTo(LEVEL[ramp.to[0] === 0 ? 'ns' : 'ew']);
      expect(Math.cos(start.yaw - Math.atan2(ramp.dir[1], ramp.dir[0]))).toBeCloseTo(1, 2);
      expect(Math.cos(end.yaw - Math.atan2(ramp.to[1], ramp.to[0]))).toBeCloseTo(1, 2);
    }
    const linked = hw.lanes.flatMap((l) => l.diverges);
    expect(linked.length).toBeGreaterThan(0);
    for (const { at, ramp } of linked) {
      const lane = hw.lanes.find((l) => l.diverges.some((d) => d.ramp === ramp));
      const p = pathPoint(lane, at),
        q = pathPoint(ramp, 0);
      expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeLessThan(1e-6);
    }
  });

  it('keeps ramps apart: two decks never meet unless one passes well over the other', () => {
    const hw = hwOf(AT_CROSSING);
    const samples = hw.ramps.map((r) => {
      const pts = [];
      for (let s = 1.5; s < r.length - 1.5; s += 0.25) pts.push(pathPoint(r, s));
      return pts;
    });
    for (let a = 0; a < samples.length; a++)
      for (let b = a + 1; b < samples.length; b++)
        for (const p of samples[a])
          for (const q of samples[b])
            if (Math.hypot(p.x - q.x, p.y - q.y) < 1) expect(Math.abs(p.h - q.h)).toBeGreaterThanOrEqual(1.5);
  });
});

describe('interchangeLand', () => {
  it('turns every building lot round an interchange into park, and leaves the rest of the street alone', () => {
    for (const key of KEYS) {
      const g = gen(0, key);
      const look = streetLook(key);
      const land = interchangeLand(g, key, look);
      const hw = hwOf(key);
      const { gx0, gy0 } = streetFrame(key);
      land.forEach((cell, i) => {
        const x = i % W,
          y = (i - x) / W;
        const near = hw.crossings.some(
          (c) => Math.abs(x + 0.5 - c.x) <= ZONE && Math.abs(y + 0.5 - c.y) <= ZONE,
        );
        if (near) expect(cell.n).not.toBe(NAMES.bld);
        else expect(cell).toBe(g[i]);
        expect(gx0 + gy0).toBeGreaterThanOrEqual(0);
      });
    }
  });
});

describe('highwayBoxes', () => {
  it('builds solid decks and pylons, never a ramp pylon on a road below', () => {
    const g = interchangeLand(gen(0, AT_CROSSING), AT_CROSSING, streetLook(AT_CROSSING));
    const hw = streetHighways(g, AT_CROSSING, 1);
    const boxes = highwayBoxes(hw, g, AT_CROSSING, 2);
    expect(boxes.length).toBeGreaterThan(100);
    const mainCentres = hw.roads.map((r) => ({ ...r, at: r.road + r.width / 2 }));
    for (const b of boxes) {
      for (const v of [b.w, b.h, b.d]) expect(v).toBeGreaterThan(0);
      expect(b.c).toMatch(/^#[0-9a-f]{6}$/i);
      if (b.kind !== 'pylon' || b.y !== 0) continue;
      const onMain = mainCentres.some((r) => Math.abs((r.axis === 'ns' ? b.x : b.z) - r.at) < 1e-9);
      const tx = Math.floor(b.x),
        ty = Math.floor(b.z);
      if (!onMain && tx >= 0 && ty >= 0 && tx < W && ty < g.length / W)
        expect(g[ty * W + tx].n).not.toBe(NAMES.road);
    }
  });
});

describe('highway traffic', () => {
  const setup = () => {
    const g = interchangeLand(gen(0, AT_CROSSING), AT_CROSSING, streetLook(AT_CROSSING));
    const hw = streetHighways(g, AT_CROSSING, 1);
    return makeHighwayTraffic(hw, AT_CROSSING);
  };

  it('keeps a gap on every lane and ramp, and drives at highway speed', () => {
    const tr = setup();
    expect(tr.vehicles.length).toBeGreaterThan(5);
    expect(tr.vehicles.some((v) => v.type === 'bicycle')).toBe(false);
    for (let t = 0; t < 120; t += 0.1) {
      stepHighway(tr, 0.1);
      for (const v of tr.vehicles) {
        if (v.off) continue;
        expect(Number.isFinite(highwaySpot(v).h)).toBe(true);
        expect(v.v).toBeLessThanOrEqual(Math.max(v.top, v.path.speed) + 1e-9);
        for (const o of tr.vehicles)
          if (o !== v && !o.off && o.path === v.path)
            expect(Math.abs(o.s - v.s)).toBeGreaterThan((v.len + o.len) / 2);
      }
    }
  });

  it('takes ramps and joins the other highway', () => {
    const tr = setup();
    const onRamp = new Set(),
      switched = new Set();
    const startAxis = new Map(tr.vehicles.map((v) => [v, v.path.dir[0] === 0]));
    for (let t = 0; t < 120; t += 0.1) {
      stepHighway(tr, 0.1);
      for (const v of tr.vehicles) {
        if (v.off) continue;
        if (v.path.kind === 'ramp') onRamp.add(v);
        else if ((v.path.dir[0] === 0) !== startAxis.get(v) && onRamp.has(v)) switched.add(v);
      }
    }
    expect(onRamp.size).toBeGreaterThan(0);
    expect(switched.size).toBeGreaterThan(0);
  });
});

describe('highway traffic over five minutes', () => {
  it('never locks up: every vehicle keeps moving, leaving and coming back', () => {
    const g = interchangeLand(gen(0, AT_CROSSING), AT_CROSSING, streetLook(AT_CROSSING));
    const tr = makeHighwayTraffic(streetHighways(g, AT_CROSSING, 1), AT_CROSSING);
    const last = new Map();
    for (let t = 0; t < 300; t += 0.1) {
      stepHighway(tr, 0.1);
      for (const v of tr.vehicles) if (v.off || v.v > 0.1) last.set(v, t);
    }
    for (const v of tr.vehicles) expect(last.get(v)).toBeGreaterThan(240);
  });
});
