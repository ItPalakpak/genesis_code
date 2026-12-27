import { describe, it, expect } from 'vitest';
import { gen, NAMES, W } from './world.js';
import { streetThrough } from './testStreets.js';
import { TRAIL } from './streetLook.js';
import { streetStructures } from './structures.js';
import { LEVEL } from './highways.js';
import {
  makeSkyTraffic,
  stepSky,
  skySpot,
  SKY_LEVEL,
  SKY_FROM,
  SKY_PARTS,
  SKY_VEHICLES,
  SKY_COLOURS,
  FREE_FROM,
} from './skyTraffic.js';

// streets with main roads and side streets crossing (lanes run over every road); see testStreets.js
const KEYS = [streetThrough(0, 1), streetThrough(8, 8), streetThrough(2, 4)];

// A flying vehicle as a box: its spot (bottom height, heading) and size. Two boxes meet when their heights overlap
// and their footprints (rectangles turned to the heading) overlap: separating-axis test on the four edge directions.
const boxOf = (sky, v) => {
  const [len, height, width] = SKY_VEHICLES[v.type].size;
  return { ...skySpot(sky, v), len, height, width };
};
const corners = (b) => {
  const c = Math.cos(b.yaw),
    s = Math.sin(b.yaw);
  return [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ].map(([i, j]) => [
    b.x + (c * i * b.len) / 2 - (s * j * b.width) / 2,
    b.y + (s * i * b.len) / 2 + (c * j * b.width) / 2,
  ]);
};
function meet(a, b) {
  if (a.h + a.height <= b.h || b.h + b.height <= a.h) return false;
  const ca = corners(a),
    cb = corners(b);
  for (const yaw of [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2]) {
    const along = (p) => p[0] * Math.cos(yaw) + p[1] * Math.sin(yaw);
    const pa = ca.map(along),
      pb = cb.map(along);
    if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
  }
  return true;
}

describe('makeSkyTraffic', () => {
  it('flies only from Type II, never on natural streets or trails', () => {
    const g = gen(0, KEYS[0]);
    expect(SKY_FROM).toBe(2);
    expect(makeSkyTraffic(g, KEYS[0], 1).vehicles).toEqual([]);
    expect(makeSkyTraffic(g, KEYS[0], null).vehicles).toEqual([]);
    const trails = g.map((c) => (c.n === NAMES.road ? { ...c, ...TRAIL } : c));
    expect(makeSkyTraffic(trails, KEYS[0], 4).vehicles).toEqual([]);
    expect(makeSkyTraffic(g, KEYS[0], 2).vehicles.length).toBeGreaterThan(0);
  });

  it('adds a second, higher tier from Type III', () => {
    const g = gen(0, KEYS[0]);
    const tiers = (civ) => new Set(makeSkyTraffic(g, KEYS[0], civ).lanes.map((l) => l.tier)).size;
    expect(tiers(2)).toBe(1);
    expect(tiers(3)).toBe(2);
  });

  it('keeps every lane over a road, above the highways', () => {
    for (const key of KEYS) {
      const g = gen(0, key);
      const sky = makeSkyTraffic(g, key, 3);
      for (const lane of sky.lanes) {
        expect(lane.h).toBeGreaterThan(LEVEL.ew + 1);
        const [x, y] = lane.axis === 'ns' ? [Math.floor(lane.across), 3] : [3, Math.floor(lane.across)];
        expect([NAMES.road, NAMES.water]).toContain(g[y * W + x].n); // over the road (or where it runs as water)
      }
    }
    expect(SKY_LEVEL.ew - SKY_LEVEL.ns).toBeGreaterThanOrEqual(1.5); // crossing lanes pass a truck's height apart
  });

  it('lets about one in five fly free: each at its own height over the lanes, on headings of its own', () => {
    const all = KEYS.flatMap((key) => makeSkyTraffic(gen(0, key), key, 3).vehicles);
    const free = all.filter((v) => v.free);
    expect(free.length).toBeGreaterThan(0);
    expect(free.length).toBeLessThan(all.length / 3); // most still keep to the lanes
    for (const key of KEYS) {
      const sky = makeSkyTraffic(gen(0, key), key, 3);
      const heights = sky.vehicles.filter((v) => v.free).map((v) => v.h);
      expect(new Set(heights).size).toBe(heights.length);
      for (const h of heights) expect(h).toBeGreaterThanOrEqual(FREE_FROM);
    }
    const offRoad = free.filter((v) => Math.abs(Math.sin(2 * v.free.yaw)) > 0.1); // not along either axis
    expect(offRoad.length).toBeGreaterThan(0);
  });

  it('keeps the sky open: a few cars far apart at Type II, tidy streams from Type III', () => {
    const count = (civ) => {
      const skies = KEYS.map((key) => makeSkyTraffic(gen(0, key), key, civ));
      return skies.reduce((n, sky) => n + sky.vehicles.length, 0) / skies.length;
    };
    expect(count(2)).toBeLessThan(8); // on a street of 40 x 26 tiles
    expect(count(3)).toBeLessThan(25);
    expect(count(3)).toBeGreaterThan(count(2));
    for (const key of KEYS) {
      const sky = makeSkyTraffic(gen(0, key), key, 3);
      const lanes = sky.vehicles.filter((v) => !v.free);
      for (const v of lanes)
        for (const o of lanes)
          if (o !== v && o.lane === v.lane)
            expect(Math.abs(o.p - v.p) - (o.len + v.len) / 2).toBeGreaterThanOrEqual(6);
    }
  });

  it('has parts with known colours for every flying vehicle', () => {
    for (const type of Object.keys(SKY_VEHICLES))
      for (const part of SKY_PARTS[type]) expect(part[5] === 'body' || SKY_COLOURS[part[5]]).toBeTruthy();
  });
});

describe('stepSky', () => {
  it('keeps gaps, turns at crossings and settles at the new lane height', () => {
    const g = gen(0, KEYS[0]);
    const sky = makeSkyTraffic(g, KEYS[0], 2);
    const inLanes = sky.vehicles.filter((v) => !v.free);
    const startAxis = new Map(inLanes.map((v) => [v, sky.lanes[v.lane].axis]));
    let turned = 0;
    for (let t = 0; t < 60; t += 0.1) {
      stepSky(sky, 0.1);
      for (const v of inLanes) {
        if (v.off) continue;
        if (sky.lanes[v.lane].axis !== startAxis.get(v)) turned++;
        expect(Number.isFinite(skySpot(sky, v).h)).toBe(true);
        for (const o of inLanes)
          if (o !== v && !o.off && o.lane === v.lane)
            expect(Math.abs(o.p - v.p)).toBeGreaterThan((v.len + o.len) / 2);
      }
    }
    expect(turned).toBeGreaterThan(0);
    // anyone who has kept to one lane for 2 s (a climb takes under 1.4 s) flies at that lane's height
    const changed = new Map(inLanes.map((v) => [v, { lane: v.lane, at: 0 }]));
    for (let t = 0; t < 10; t += 0.1) {
      stepSky(sky, 0.1);
      for (const v of inLanes) {
        const c = changed.get(v);
        if (v.off || c.lane !== v.lane) changed.set(v, { lane: v.lane, at: t });
        else if (t - c.at > 2) expect(v.h).toBeCloseTo(sky.lanes[v.lane].h, 5);
      }
    }
  });

  it('never lets two flying vehicles touch, in the lanes, turning between heights or flying free', () => {
    for (const key of KEYS)
      for (const civ of [2, 3]) {
        const sky = makeSkyTraffic(gen(0, key), key, civ);
        for (let t = 0; t < 60; t += 0.1) {
          stepSky(sky, 0.1);
          const flying = sky.vehicles.filter((v) => !v.off).map((v) => boxOf(sky, v));
          for (let i = 0; i < flying.length; i++)
            for (let j = i + 1; j < flying.length; j++) {
              const [a, b] = [flying[i], flying[j]];
              if (Math.abs(a.x - b.x) > 4 || Math.abs(a.y - b.y) > 4 || Math.abs(a.h - b.h) > 1) continue; // far apart
              if (meet(a, b)) expect.unreachable(`vehicles touch at t=${t.toFixed(1)}`);
            }
        }
      }
  });

  it('flies above the tallest buildings only over roads, never over a lot', () => {
    for (const key of KEYS) {
      const g = gen(0, key);
      const tallest = Math.max(
        0,
        ...streetStructures(g, key, 3).structures.flatMap((s) => s.cubes.map((c) => c.y + c.s)),
      );
      const sky = makeSkyTraffic(g, key, 3);
      for (let t = 0; t < 20; t += 0.5) {
        stepSky(sky, 0.5);
        for (const v of sky.vehicles) {
          if (v.off) continue;
          const { x, y, h } = skySpot(sky, v);
          const cell =
            x >= 0 && y >= 0 && x < W && y < g.length / W ? g[Math.floor(y) * W + Math.floor(x)] : null;
          if (cell && cell.n === NAMES.bld) expect(h).toBeGreaterThan(tallest);
        }
      }
    }
  });
});
