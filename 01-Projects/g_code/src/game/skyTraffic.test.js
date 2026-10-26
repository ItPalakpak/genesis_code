import { describe, it, expect } from 'vitest';
import { gen, NAMES, W } from './world.js';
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
} from './skyTraffic.js';

const KEYS = ['road/planet/6,11', 'road/planet/3,5', 'road/planet/12,9'];

describe('makeSkyTraffic', () => {
  it('flies only from Type II, never on natural streets or trails', () => {
    const g = gen(0, KEYS[0]);
    expect(SKY_FROM).toBe(2);
    expect(makeSkyTraffic(g, KEYS[0], 1).vehicles).toEqual([]);
    expect(makeSkyTraffic(g, KEYS[0], null).vehicles).toEqual([]);
    const trails = g.map((c) => (c.n === NAMES.road ? { ...c, ...TRAIL } : c));
    expect(makeSkyTraffic(trails, KEYS[0], 4).vehicles).toEqual([]);
    expect(makeSkyTraffic(g, KEYS[0], 2).vehicles.length).toBeGreaterThan(5);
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

  it('has parts with known colours for every flying vehicle', () => {
    for (const type of Object.keys(SKY_VEHICLES))
      for (const part of SKY_PARTS[type]) expect(part[5] === 'body' || SKY_COLOURS[part[5]]).toBeTruthy();
  });
});

describe('stepSky', () => {
  it('keeps gaps, turns at crossings and settles at the new lane height', () => {
    const g = gen(0, KEYS[0]);
    const sky = makeSkyTraffic(g, KEYS[0], 2);
    const startAxis = new Map(sky.vehicles.map((v) => [v, sky.lanes[v.lane].axis]));
    let turned = 0;
    for (let t = 0; t < 60; t += 0.1) {
      stepSky(sky, 0.1);
      for (const v of sky.vehicles) {
        if (v.off) continue;
        if (sky.lanes[v.lane].axis !== startAxis.get(v)) turned++;
        expect(Number.isFinite(skySpot(sky, v).h)).toBe(true);
        for (const o of sky.vehicles)
          if (o !== v && !o.off && o.lane === v.lane)
            expect(Math.abs(o.p - v.p)).toBeGreaterThan((v.len + o.len) / 2);
      }
    }
    expect(turned).toBeGreaterThan(0);
    // anyone who has kept to one lane for 2 s (a climb takes under 1.4 s) flies at that lane's height
    const changed = new Map(sky.vehicles.map((v) => [v, { lane: v.lane, at: 0 }]));
    for (let t = 0; t < 10; t += 0.1) {
      stepSky(sky, 0.1);
      for (const v of sky.vehicles) {
        const c = changed.get(v);
        if (v.off || c.lane !== v.lane) changed.set(v, { lane: v.lane, at: t });
        else if (t - c.at > 2) expect(v.h).toBeCloseTo(sky.lanes[v.lane].h, 5);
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
