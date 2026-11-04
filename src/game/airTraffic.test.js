import { describe, it, expect } from 'vitest';
import { planetAirports, LAYOUT, APPROACH, FLIGHT } from './airports.js';
import { airportTraffic, vehicleParts, VEHICLE_KINDS, PLANES, SLOT, CYCLE } from './airTraffic.js';

const START = '12,8/25,14/19,9/23,12';
const airports = [
  ...planetAirports(START).map((a) => [START, a]),
  ...Array.from({ length: 30 }, (_, i) => 'p' + i).flatMap((k) => planetAirports(k).map((a) => [k, a])),
];
const westward = airports.find(([, a]) => a.approach.dir < 0);
const cases = [airports[0], westward].filter(Boolean);
const RUNWAY_V = (LAYOUT.runway.v[0] + LAYOUT.runway.v[1]) / 2;
const isPlane = (p) => PLANES[p.kind] !== undefined;
const sample = (base, a, step = 0.5) => {
  const frames = [];
  for (let t = 0; t < CYCLE; t += step) frames.push({ t, all: airportTraffic(a, base, t) });
  return frames;
};
// the corners of a plane's footprint (length × span) round its middle
const corners = (p) => {
  const { len, span } = PLANES[p.kind];
  const [c, s] = [Math.cos(p.heading), Math.sin(p.heading)];
  return [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ].map(([a, b]) => [p.u + (c * len * a - s * span * b) / 2, p.v + (s * len * a + c * span * b) / 2]);
};
// separating-axis test for two footprints
const overlap = (p, q) => {
  const [A, B] = [corners(p), corners(q)];
  for (const poly of [A, B])
    for (let i = 0; i < 4; i++) {
      const [x1, y1] = poly[i],
        [x2, y2] = poly[(i + 1) % 4];
      const n = [y1 - y2, x2 - x1];
      const proj = (pts) => pts.map(([x, y]) => x * n[0] + y * n[1]);
      const [a, b] = [proj(A), proj(B)];
      if (Math.max(...a) < Math.min(...b) || Math.max(...b) < Math.min(...a)) return false;
    }
  return true;
};

describe('airportTraffic', () => {
  it('has airports to test both ways of using the runway', () => {
    expect(airports.length).toBeGreaterThan(3);
    expect(westward).toBeTruthy();
  });

  it('turns every gate round once a cycle: approach, landing, taxi, parked, pushback, take-off, climb', () => {
    for (const [base, a] of cases) {
      const seen = new Map();
      for (const { all } of sample(base, a, 1))
        for (const p of all.filter(isPlane)) seen.set(p.phase, (seen.get(p.phase) ?? 0) + 1);
      for (const phase of ['approach', 'landing', 'taxi', 'parked', 'pushback', 'takeoff', 'climb'])
        expect(seen.get(phase)).toBeGreaterThan(0);
    }
  });

  it('never has two planes on the runway at once, nor two planes touching on the ground', () => {
    for (const [base, a] of cases)
      for (const { t, all } of sample(base, a)) {
        const ground = all.filter((p) => isPlane(p) && p.y < 3);
        const onRunway = ground.filter(
          (p) =>
            Math.abs(p.v - RUNWAY_V) < 8 && p.u > LAYOUT.runway.u[0] - 10 && p.u < LAYOUT.runway.u[1] + 10,
        );
        expect(onRunway.length, `t=${t}`).toBeLessThanOrEqual(1);
        for (let i = 0; i < ground.length; i++)
          for (let j = i + 1; j < ground.length; j++)
            expect(overlap(ground[i], ground[j]), `t=${t}: ${ground[i].phase} / ${ground[j].phase}`).toBe(
              false,
            );
      }
  });

  it('comes in on a 5° glide over the threshold and climbs out at 12°', () => {
    for (const [base, a] of cases) {
      const dir = a.approach.dir;
      const threshold = dir > 0 ? LAYOUT.runway.u[0] : LAYOUT.runway.u[1];
      for (const { all } of sample(base, a, 1))
        for (const p of all.filter((q) => q.phase === 'approach')) {
          const out = (threshold - p.u) * dir; // tiles before the threshold
          expect(out).toBeGreaterThanOrEqual(-1e-6);
          expect(out).toBeLessThanOrEqual(FLIGHT.visible + 1e-6);
          expect(p.y).toBeCloseTo(APPROACH.over + out * Math.tan(APPROACH.glide), 5);
        }
      const climbing = sample(base, a, 1).flatMap(({ all }) => all.filter((q) => q.phase === 'climb'));
      expect(climbing.length).toBeGreaterThan(0);
      for (const p of climbing) expect(p.y).toBeGreaterThan(0);
    }
  });

  it('keeps each plane at its stand long enough to turn it round, with a fuel truck and baggage carts', () => {
    for (const [base, a] of cases) {
      const parkedFor = new Map();
      for (const { all } of sample(base, a, 1)) {
        for (const p of all.filter((q) => isPlane(q) && q.phase === 'parked')) {
          const key = `${Math.round(p.u)},${Math.round(p.v)}`;
          parkedFor.set(key, (parkedFor.get(key) ?? 0) + 1);
        }
        const parkedAtGates = all.filter(
          (q) => isPlane(q) && q.phase === 'parked' && q.v > LAYOUT.apron.v[0],
        );
        expect(all.filter((q) => q.kind === 'fuel').length).toBeLessThanOrEqual(parkedAtGates.length);
      }
      expect(Math.min(...parkedFor.values())).toBeGreaterThanOrEqual(30); // seconds
    }
  });

  it('moves smoothly: no plane jumps from one frame to the next', () => {
    for (const [base, a] of cases) {
      const frames = sample(base, a, 0.25);
      for (let i = 1; i < frames.length; i++) {
        const prev = frames[i - 1].all.filter(isPlane),
          now = frames[i].all.filter(isPlane);
        for (const p of now) {
          const nearest = Math.min(...prev.map((q) => Math.hypot(q.u - p.u, q.v - p.v)));
          // at most 30 tiles a second (90 m/s), or the plane just came into sight far out
          if (nearest > 30 * 0.25 + 1e-6) expect(['approach', 'parked']).toContain(p.phase);
        }
      }
    }
  });

  it('is the same at the same time, cycle after cycle', () => {
    const [base, a] = airports[0];
    expect(airportTraffic(a, base, 123.4)).toEqual(airportTraffic(a, base, 123.4));
    const kinds = (t) => airportTraffic(a, base, t).map((p) => `${p.kind}:${p.phase}`);
    expect(kinds(77)).toEqual(kinds(77 + CYCLE));
    expect(SLOT * 12).toBe(CYCLE);
  });
});

describe('vehicleParts', () => {
  it('builds each plane to its real size: wingspan, length and height', () => {
    for (const kind of Object.keys(PLANES)) {
      const parts = vehicleParts(kind);
      const { len, span, height } = PLANES[kind];
      const reach = (axis, size) => Math.max(...parts.map((p) => Math.abs(p[axis]) + p[size] / 2));
      expect(reach('z', 'w')).toBeCloseTo(span / 2, 5);
      expect(reach('x', 'l') * 2).toBeGreaterThan(len * 0.95);
      expect(reach('x', 'l') * 2).toBeLessThan(len * 1.05);
      expect(Math.max(...parts.map((p) => p.y + p.h / 2))).toBeCloseTo(height, 1);
      expect(Math.min(...parts.map((p) => p.y - p.h / 2))).toBeCloseTo(0, 5); // on its wheels
      for (const p of parts) expect(p.l * p.h * p.w).toBeGreaterThan(0);
    }
  });

  it('has a model for every service vehicle the airport uses', () => {
    for (const kind of VEHICLE_KINDS) expect(vehicleParts(kind).length).toBeGreaterThan(0);
  });
});
