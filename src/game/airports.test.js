import { describe, it, expect } from 'vitest';
import { W, H, NAMES, roadStart, MAIN_WIDTH, planetCityClusters, gen, streetFrame } from './world.js';
import { EVERY } from './highways.js';
import { getPlanetSea } from './coastalLine.js';
import { streetSubway } from './subway.js';
import { elevatedLines } from './elevated.js';
import {
  planetAirports,
  airportAt,
  airportLand,
  airportPart,
  airportBoxes,
  LAYOUT,
  AIRPORT,
  APPROACH,
  hasAirports,
  RUNWAY,
  PLANET_W,
} from './airports.js';
import { planetPorts, portAt } from './ports.js';

const KEYS = Array.from({ length: 40 }, (_, i) => 'p' + i);
const START = '12,8/25,14/19,9/23,12'; // the planet the game starts on
const PLANET_H = H * H; // of a small planet, one cell to a tile
const mod = (v, n) => ((v % n) + n) % n;
const frameRow = (key) => streetFrame(key).gy0;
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

describe('the entrance road', () => {
  it('meets the south side of the car park on a real road, over buildable land', () => {
    let seen = 0;
    for (const key of KEYS.concat(START))
      for (const a of planetAirports(key)) {
        seen++;
        const e = a.entrance;
        const u = mod(e.gx - a.gx, PLANET_W);
        expect(u).toBeGreaterThanOrEqual(LAYOUT.parking.u[0]);
        expect(u + e.width).toBeLessThanOrEqual(LAYOUT.parking.u[1]);
        expect(e.row).toBeGreaterThanOrEqual(a.gy + a.h);
        expect(roadStart(e.index, 'x') % PLANET_W).toBeLessThanOrEqual(e.gx);
        const { planetG } = getPlanetSea(key, PLANET_W);
        for (const { px, py } of planetTiles({
          gx: e.gx,
          gy: a.gy + a.h,
          w: e.width,
          h: e.row - a.gy - a.h + 1,
        }))
          expect([NAMES.ocean, NAMES.mtn]).not.toContain(planetG[py * W + px].n);
      }
    expect(seen).toBeGreaterThan(0);
  });
});

describe('planetAirports', () => {
  it('finds airports on about a third of the planets, and one on the starting one', () => {
    const counts = KEYS.map((k) => planetAirports(k).length);
    expect(counts.filter(Boolean).length).toBeGreaterThan(KEYS.length * 0.25);
    expect(Math.max(...counts)).toBeLessThanOrEqual(2);
    expect(planetAirports(START)).toHaveLength(1);
  });

  it('lands planes from the side with room for a 5° approach, over a corridor clear of cities and mountains', () => {
    for (const key of KEYS)
      for (const a of planetAirports(key)) {
        const c = a.approach;
        const { planetG } = getPlanetSea(key, PLANET_W);
        const city = new Set(
          planetCityClusters(planetG, key, 1).flatMap((t) => t.tiles.map((q) => q.y * W + q.x)),
        );
        expect(Math.abs(c.dir)).toBe(1);
        expect(c.gx1 - c.gx0).toBe(APPROACH.length - 30); // from the fence out to 245 past the threshold
        for (const { px, py } of planetTiles({ gx: c.gx0, gy: c.gy0, w: c.gx1 - c.gx0, h: c.gy1 - c.gy0 })) {
          expect(city.has(py * W + px)).toBe(false);
          expect(planetG[py * W + px].n).not.toBe(NAMES.mtn);
        }
        // no highway within 120 tiles of the fence on the approach side
        const edge = c.dir > 0 ? a.gx : a.gx + a.w;
        for (const s0 of highwayCols)
          for (const s of [s0 - PLANET_W, s0, s0 + PLANET_W]) {
            const gap = c.dir > 0 ? edge - (s + MAIN_WIDTH) : s - edge;
            if (gap >= 0) expect(gap).toBeGreaterThanOrEqual(APPROACH.highway);
          }
        // 5 blocks over the threshold, 3 over the tallest building at the corridor's far end
        expect(APPROACH.over + APPROACH.length * Math.tan(APPROACH.glide)).toBeGreaterThan(23.25 + 3);
      }
  });

  it('builds airports on Type 0 and Type I planets only', () => {
    expect([null, 0, 1, 2, 3, 4, 5].map(hasAirports)).toEqual([
      false,
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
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
  it('finds ports on some planets, on land with open sea two streets out, beside a city', () => {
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
    expect(found).toBeGreaterThanOrEqual(2); // about 1 planet in 8: long straight coasts with open sea round them are rare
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

describe('airportLand', () => {
  const [a] = planetAirports(START);
  // the street holding the runway's middle, and one away from any airport
  const px = Math.floor((a.runway.gx + RUNWAY.length / 2) / W),
    py = Math.floor(a.runway.gy / H);
  const KEY = `${START}/${px},${py}`;

  it('lays the runway, taxiway and airfield over a street inside the fence, with nothing growing there', () => {
    const g = airportLand(gen(0, KEY), KEY, 1);
    const parts = new Set(g.map((c) => c.airport).filter(Boolean));
    expect(parts.has('runway')).toBe(true);
    for (const c of g.filter((q) => q.airport)) {
      expect(c.n).toBe(NAMES.grass); // not a road: traffic, markings and the crowd leave it alone
      expect(c.noPlant && c.noTree && c.noFeature).toBe(true);
    }
    // the runway is a straight band 15 tiles deep, the same in every column
    for (let x = 0; x < W; x++) {
      const rows = g
        .map((c, i) => (i % W === x && c.airport === 'runway' ? Math.floor(i / W) : null))
        .filter((v) => v !== null);
      expect(rows).toHaveLength(Math.min(RUNWAY.width, frameRow(KEY) + H - a.runway.gy));
      expect(rows[0] + frameRow(KEY)).toBe(Math.max(a.runway.gy, frameRow(KEY)));
    }
  });

  it('has the same plan in every street: a tile is the same part whichever street asks', () => {
    for (const [u, v, part] of [
      [LAYOUT.runway.u[0] + 5, LAYOUT.runway.v[0] + 1, 'runway'],
      [LAYOUT.apron.u[0] + 3, LAYOUT.apron.v[0] + 3, 'apron'],
      [LAYOUT.terminal.u[0] + 3, LAYOUT.terminal.v[0] + 3, 'terminal'],
      [2, 2, 'airfield'],
    ])
      expect(airportPart(u, v)).toBe(part);
  });

  it('leaves natural planets and streets away from airports as they were', () => {
    const g = gen(0, KEY);
    expect(airportLand(g, KEY, null)).toBe(g);
    const far = `${START}/${(px + 20) % W},${py}`;
    const h = gen(0, far);
    if (!planetAirports(START).some((q) => airportAt(START, ((px + 20) % W) * W + 1, py * H + 1) === q))
      expect(airportLand(h, far, 1)).toBe(h);
  });
});

describe('rail lines at an airport', () => {
  it('end at the fence: no subway or elevated line runs across the airfield', () => {
    const [a] = planetAirports(START);
    let streets = 0;
    for (let px = Math.floor(a.gx / W) - 1; px <= Math.floor((a.gx + a.w) / W) + 1; px++)
      for (let py = Math.floor(a.gy / H) - 1; py <= Math.floor((a.gy + a.h) / H) + 1; py++) {
        const key = `${START}/${mod(px, W)},${py}`;
        const g = airportLand(gen(0, key), key, 1);
        const { gx0, gy0 } = streetFrame(key);
        for (const line of [...streetSubway(g, key, 1).lines, ...elevatedLines(g, key, 1)]) {
          streets++;
          const from = Math.max(0, Math.floor(line.startK ?? 0)),
            to = Math.min(line.length ?? W, Math.ceil(line.endK ?? W));
          for (let k = from; k < to; k++) {
            const [x, y] = line.axis === 'ns' ? [line.road, k] : [k, line.road];
            if (x < 0 || y < 0 || x >= W || y >= H) continue;
            expect(airportAt(START, gx0 + x, gy0 + y)).toBe(null);
          }
        }
      }
    expect(streets).toBeGreaterThan(0);
  });
});

describe('airportBoxes', () => {
  const [a] = planetAirports(START);
  const streetsOver = () => {
    const keys = [];
    for (let px = Math.floor(a.gx / W); px <= Math.floor((a.gx + a.w - 1) / W); px++)
      for (let py = Math.floor(a.gy / H); py <= Math.floor((a.gy + a.h - 1) / H); py++)
        keys.push(`${START}/${mod(px, W)},${py}`);
    return keys;
  };

  it('cuts every box at the street edges, so neighbours never draw the same piece twice', () => {
    let total = 0;
    for (const key of streetsOver()) {
      const boxes = airportBoxes(key, 1);
      total += boxes.length;
      for (const b of boxes) {
        expect(b.x - b.w / 2).toBeGreaterThanOrEqual(-1e-9);
        expect(b.x + b.w / 2).toBeLessThanOrEqual(W + 1e-9);
        expect(b.z - b.d / 2).toBeGreaterThanOrEqual(-1e-9);
        expect(b.z + b.d / 2).toBeLessThanOrEqual(H + 1e-9);
        expect(b.w * b.d * b.h).toBeGreaterThan(0);
      }
    }
    expect(total).toBeGreaterThan(500);
  });

  it('puts the terminal, tower and hangars on their footprints and the paint on paved ground', () => {
    for (const key of streetsOver()) {
      const g = airportLand(gen(0, key), key, 1);
      for (const b of airportBoxes(key, 1)) {
        const cell = g[Math.floor(b.z) * W + Math.floor(b.x)];
        expect(cell.airport).toBeTruthy(); // only inside the fence
        if (b.mat === 'plain' && b.h < 0.02 && b.c !== '#f2f2ee') continue; // yellow paint may reach the grass edge
        if (b.h >= 4) expect(['terminal', 'tower', 'hangar', 'fuel']).toContain(cell.airport);
      }
    }
  });

  it('draws nothing on a natural planet', () => {
    expect(airportBoxes(streetsOver()[0], null)).toEqual([]);
  });
});

describe('the approach corridor', () => {
  it('has no buildings left under it in the streets it crosses', () => {
    const [a] = planetAirports(START);
    const c = a.approach;
    let cleared = 0;
    for (let px = Math.floor(c.gx0 / W); px <= Math.floor((c.gx1 - 1) / W); px++)
      for (let py = Math.floor(c.gy0 / H); py <= Math.floor((c.gy1 - 1) / H); py++) {
        const key = `${START}/${mod(px, W)},${py}`;
        const { gx0, gy0 } = streetFrame(key);
        const g = airportLand(gen(0, key), key, 1);
        g.forEach((cell, i) => {
          const gx = gx0 + (i % W),
            gy = gy0 + Math.floor(i / W);
          if (gy < c.gy0 || gy >= c.gy1 || mod(gx - c.gx0, PLANET_W) >= c.gx1 - c.gx0) return;
          expect(cell.n).not.toBe(NAMES.bld);
          if (cell.label === 'approach zone') cleared++;
        });
      }
    expect(cleared).toBeGreaterThan(0);
  });
});
