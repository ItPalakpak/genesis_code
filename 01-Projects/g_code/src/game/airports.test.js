import { describe, it, expect } from 'vitest';
import { W, H, NAMES, roadStart, MAIN_WIDTH, planetCityClusters } from './world.js';
import { EVERY } from './highways.js';
import { getPlanetSea } from './coastalLine.js';
import { planetAirports, airportAt, AIRPORT, RUNWAY, PLANET_W, PLANET_H } from './airports.js';
import { planetPorts, portAt } from './ports.js';

const KEYS = Array.from({ length: 40 }, (_, i) => 'p' + i);
const START = '12,8/25,14/19,9/23,12'; // the planet the game starts on
const mod = (v, n) => ((v % n) + n) % n;
const planetTiles = (r) => {
  const out = [];
  for (let py = Math.floor(r.gy / H); py <= Math.floor((r.gy + r.h - 1) / H); py++)
    for (let px = Math.floor(r.gx / W); px <= Math.floor((r.gx + r.w - 1) / W); px++)
      out.push({ px: mod(px, W), py });
  return out;
};
const highwayRows = [0, 1, 2, 3, 4, 5, 6, 7]
  .map((k) => roadStart(k * EVERY.ew, 'y'))
  .filter((s) => s < PLANET_H);
const highwayCols = [0, 1, 2, 3].map((k) => roadStart(k * EVERY.ns, 'x'));

describe('planetAirports', () => {
  it('finds airports on about half the planets, and two on the starting one', () => {
    const counts = KEYS.map((k) => planetAirports(k).length);
    expect(counts.filter(Boolean).length).toBeGreaterThan(KEYS.length * 0.3);
    expect(Math.max(...counts)).toBeLessThanOrEqual(2);
    expect(planetAirports(START)).toHaveLength(2);
  });

  it('puts the runway inside the fence, on flat dry or reclaimed land beside a city but not in it', () => {
    for (const key of KEYS)
      for (const a of planetAirports(key)) {
        const { planetG } = getPlanetSea(key, PLANET_W);
        const city = new Set(
          planetCityClusters(planetG, key, 1).flatMap((c) => c.tiles.map((t) => t.y * W + t.x)),
        );
        expect(a.runway.length).toBe(RUNWAY.length);
        expect(a.runway.gx).toBeGreaterThanOrEqual(a.gx);
        expect(a.runway.gx + a.runway.length).toBeLessThanOrEqual(a.gx + AIRPORT.w);
        expect(a.runway.gy + a.runway.width).toBeLessThanOrEqual(a.gy + AIRPORT.h);
        expect(a.gy).toBeGreaterThanOrEqual(0);
        expect(a.gy + a.h).toBeLessThanOrEqual(PLANET_H);
        const tiles = planetTiles(a);
        let sea = 0;
        for (const { px, py } of tiles) {
          const n = planetG[py * W + px].n;
          expect([NAMES.sand, NAMES.forest, NAMES.hills, NAMES.ocean]).toContain(n);
          expect(city.has(py * W + px)).toBe(false);
          if (n === NAMES.ocean) sea++;
        }
        expect(sea).toBeLessThanOrEqual(tiles.length * 0.3);
      }
  });

  it('keeps clear of every highway deck', () => {
    for (const key of KEYS)
      for (const a of planetAirports(key)) {
        for (const s of highwayRows) expect(s + MAIN_WIDTH <= a.gy - 8 || s >= a.gy + a.h + 8).toBe(true);
        for (const s of highwayCols) {
          const fromStart = mod(s - a.gx, PLANET_W); // the highway's place east of the fence's west edge
          expect(fromStart >= a.w + 35 && fromStart + MAIN_WIDTH <= PLANET_W - 35).toBe(true);
        }
      }
  });

  it('answers which airport a tile belongs to, across the east-west wrap too', () => {
    const [a] = planetAirports(START);
    expect(airportAt(START, a.gx + 5, a.gy + 5)).toBe(a);
    expect(airportAt(START, a.gx + a.w + PLANET_W - 1, a.gy)).toBe(a);
    expect(airportAt(START, a.gx - 1, a.gy)).toBe(null);
    expect(planetAirports(START)).toBe(planetAirports(START)); // cached: every street asks
  });
});

describe('planetPorts', () => {
  it('finds ports on many planets, on land with open sea two streets out, beside a city', () => {
    let found = 0;
    for (const key of KEYS) {
      const { planetG } = getPlanetSea(key, PLANET_W);
      const at = (px, py) => planetG[py * W + mod(px, W)];
      for (const p of planetPorts(key)) {
        found++;
        const step = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[p.facing];
        const land = planetTiles(p).filter(({ px, py }) => at(px, py).n !== NAMES.ocean);
        expect(land.length).toBe(planetTiles(p).length / 2); // half yard, half basin
        for (const { px, py } of land) {
          expect([NAMES.sand, NAMES.forest, NAMES.hills]).toContain(at(px, py).n);
          for (const k of [1, 2]) {
            const sea = at(px + step[0] * k, py + step[1] * k);
            expect(sea.n).toBe(NAMES.ocean);
            expect(sea.liquid).toBeUndefined(); // water, not lava, acid or ice
          }
        }
        for (const s of highwayRows) expect(s + MAIN_WIDTH <= p.gy - 8 || s >= p.gy + p.h + 8).toBe(true);
        for (const a of planetAirports(key)) expect(airportAt(key, p.gx, p.gy) === a).toBe(false);
      }
    }
    expect(found).toBeGreaterThan(KEYS.length * 0.3);
    expect(planetPorts(START).length).toBeGreaterThan(0);
  });

  it('puts the quay on the edge between the yard and the basin', () => {
    for (const p of planetPorts(START)) {
      if (p.along === 'ew') expect([p.gy + H]).toContain(p.quay);
      else expect([p.gx + W]).toContain(p.quay);
      expect(portAt(START, p.gx + 1, p.gy + 1)).toBe(p);
      expect(p.length).toBe(p.along === 'ew' ? p.w : p.h);
    }
  });
});
