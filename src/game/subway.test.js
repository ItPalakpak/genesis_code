import { describe, it, expect } from 'vitest';
import { gen, NAMES, W, H, roadIndexOf, streetFrame } from './world.js';
import { streetThrough as keyAt, southOf } from './testStreets.js';
import { TRAIL, streetLook, dressStreet, seaField } from './streetLook.js';
import {
  streetSubway,
  subwayBoxes,
  inSection,
  trainsAt,
  trackAt,
  FLOORS,
  TUNNEL,
  STATION,
  TRAIN_LEN,
  DWELL,
  SUBWAY_PERIOD,
} from './subway.js';

// north-south lines run under even roads, east-west ones under roads 1, 4, 7 … (subway.js hasLine)
// keyAt(2, 3) replaced keyAt(2, 4) on 2026-11-02: that street sits on a mountain tile, where no lines run any more
const KEYS = [keyAt(0, 1), keyAt(2, 1), keyAt(2, 3), keyAt(12, 4)];
const INLAND = KEYS[3]; // its lines run the whole street, clear of any coast
const subwayOf = (key, civ = 0) => streetSubway(gen(0, key), key, civ);

describe('streetSubway', () => {
  it('runs lines under roads only, north-south and east-west at different depths below the ground', () => {
    const axes = new Set();
    for (const key of KEYS) {
      const g = gen(0, key);
      for (const line of subwayOf(key).lines) {
        axes.add(line.axis);
        expect(line.floor + TUNNEL.slab * 2 + TUNNEL.interior).toBeLessThanOrEqual(0);
        // the road above the line: a road tile in its first lane wherever the line crosses the map
        const [x, y] = line.axis === 'ns' ? [line.road, 3] : [3, line.road];
        if (x >= 0 && y >= 0 && x < W && y < g.length / W)
          expect([NAMES.road, NAMES.water]).toContain(g[y * W + x].n);
      }
    }
    expect([...axes].sort()).toEqual(['ew', 'ns']);
    const ns = FLOORS.ns,
      ew = FLOORS.ew + TUNNEL.slab * 2 + TUNNEL.interior;
    expect(ew).toBeLessThanOrEqual(ns); // the east-west tunnel's roof is under the north-south floor
  });

  it('puts a line under every second north-south road, so it carries on into the next street', () => {
    const a = subwayOf(KEYS[1]).lines.filter((l) => l.axis === 'ns');
    const b = subwayOf(southOf(KEYS[1])).lines.filter((l) => l.axis === 'ns'); // the street to the south
    expect(a.map((l) => l.road)).toEqual(b.map((l) => l.road));
    expect(a.map((l) => l.colour)).toEqual(b.map((l) => l.colour));
    expect(a.length).toBeGreaterThan(0);
    const { gx0 } = streetFrame(KEYS[1]);
    for (const l of a) expect(roadIndexOf(gx0 + l.road, 'x') % 2).toBe(0);
  });

  it('opens stations only on park or coast beside the line, stairs first on each side', () => {
    let openings = 0;
    for (const key of KEYS) {
      const g = gen(0, key);
      for (const line of subwayOf(key).lines)
        for (const s of line.stations) {
          const sides = new Map();
          for (const o of s.openings) {
            openings++;
            expect([NAMES.grass, NAMES.sand]).toContain(g[o.y * W + o.x].n);
            const across = line.axis === 'ns' ? o.x : o.y,
              along = line.axis === 'ns' ? o.y : o.x;
            expect([line.road - 1, line.road + line.width]).toContain(across);
            expect(Math.abs(along - s.centre)).toBeLessThanOrEqual(STATION.half);
            if (!sides.has(o.side)) {
              sides.set(o.side, true);
              expect(o.kind).toBe('stairs');
            } else expect(o.kind).toBe('skylight');
          }
        }
    }
    expect(openings).toBeGreaterThan(0);
  });

  it('has no subway on natural streets or trails', () => {
    const g = gen(0, KEYS[0]);
    expect(streetSubway(g, KEYS[0], null).lines).toEqual([]);
    const trails = g.map((cell) => (cell.n === NAMES.road ? { ...cell, ...TRAIL } : cell));
    expect(streetSubway(trails, KEYS[0], 0).lines).toEqual([]);
  });
});

describe('trainsAt', () => {
  const line = subwayOf(INLAND).lines.find((l) => l.axis === 'ns'); // a looping line, not a coastal shuttle

  it('runs trains on the right-hand track, never two overlapping on one track', () => {
    for (let t = 0; t < 60; t += 0.5) {
      const trains = trainsAt(line, t);
      for (const dir of [1, -1]) {
        const mine = trains.filter((tr) => tr.dir === dir).map((tr) => tr.centre);
        for (let i = 1; i < mine.length; i++)
          expect(Math.abs(mine[i] - mine[i - 1])).toBeGreaterThan(TRAIN_LEN);
      }
    }
    const centre = line.road + line.width / 2;
    expect(trackAt(line, 1)).toBe(centre - 0.5); // southbound on the west side of the middle
    expect(trackAt(line, -1)).toBe(centre + 0.5);
  });

  it('waits at a station, then moves smoothly to the next without jumping', () => {
    let waited = 0;
    let last = null;
    for (let t = 0; t < SUBWAY_PERIOD * 3; t += 0.05) {
      const train = trainsAt(line, t).find((tr) => tr.dir === 1 && tr.planet >= -1000);
      const pos = trainsAt(line, t)
        .filter((tr) => tr.dir === 1)
        .map((tr) => tr.planet);
      if (last) {
        const step = Math.min(...pos.map((p) => Math.min(...last.map((q) => Math.abs(p - q)))));
        expect(step).toBeLessThan(0.5); // under 10 tiles a second: about 100 km/h at most
      }
      last = pos;
      if (!train.moving) waited += 0.05;
    }
    expect(waited).toBeGreaterThan(DWELL * 3 - 0.5);
  });

  it('gives neighbouring streets the same trains (planet-wide timetable)', () => {
    const north = subwayOf(INLAND).lines.find((l) => l.axis === 'ns');
    const south = subwayOf(southOf(INLAND)).lines.find((l) => l.axis === 'ns');
    const planets = (l) =>
      trainsAt(l, 17.3)
        .map((tr) => `${tr.dir}:${tr.planet.toFixed(3)}`)
        .sort();
    const shared = planets(north).filter((p) => planets(south).includes(p));
    expect(shared.length).toBeGreaterThan(0);
  });
});

describe('subway at the coast', () => {
  // Streets on road/planet next to an ocean tile (from row 8: the polar coasts have no lines), dressed as in the game.
  const planet = gen(1, 'road/planet');
  const sea = seaField(planet);
  const coastal = [];
  for (let py = 8; py < H - 1 && coastal.length < 16; py++)
    for (let px = 0; px < W - 1 && coastal.length < 16; px++) {
      if (planet[py * W + px].n === NAMES.ocean) continue;
      const near = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].some(([dx, dy]) => planet[(py + dy) * W + px + dx]?.n === NAMES.ocean);
      if (!near) continue;
      const key = `road/planet/${px},${py}`;
      const look = streetLook(key, 'earthlike', planet[py * W + px].n);
      coastal.push({ key, g: dressStreet(gen(0, key), key, look, sea) });
    }
  const isSea = (cell) => cell?.n === NAMES.water && cell.label && cell.label !== 'canal';

  it('runs tunnels only under the dry road, ending at a terminal before the sea like the elevated lines', () => {
    let shuttles = 0;
    for (const { key, g } of coastal)
      for (const line of streetSubway(g, key, 1).lines) {
        if (line.isShuttle) shuttles++;
        for (let k = Math.ceil(line.startK); k < Math.floor(line.endK); k++)
          for (let a = line.road; a < line.road + line.width; a++) {
            const [x, y] = line.axis === 'ns' ? [a, k] : [k, a];
            if (x >= 0 && y >= 0 && x < W && y < H) expect(isSea(g[y * W + x])).toBe(false);
          }
      }
    expect(shuttles).toBeGreaterThan(0);
  });

  it('turns shuttle trains back at the terminals, never past them', () => {
    for (const { key, g } of coastal)
      for (const line of streetSubway(g, key, 1).lines.filter((l) => l.isShuttle)) {
        const [first, last] = [line.planetStations[0], line.planetStations.at(-1)];
        for (let t = 0; t < SUBWAY_PERIOD * 8; t += 0.5)
          for (const train of trainsAt(line, t)) {
            expect(train.planet).toBeGreaterThanOrEqual(first - 1e-9);
            expect(train.planet).toBeLessThanOrEqual(last + 1e-9);
          }
      }
  });
});

describe('subwayBoxes', () => {
  it('builds tunnels and stations under the ground, and stairs or glass only on opened tiles', () => {
    for (const key of KEYS) {
      const subway = subwayOf(key);
      const boxes = subwayBoxes(subway, 2);
      expect(boxes.length).toBeGreaterThan(0);
      for (const b of boxes) {
        for (const v of [b.w, b.h, b.d]) expect(v).toBeGreaterThan(0);
        expect(b.c).toMatch(/^#[0-9a-f]{6}$/i);
        if (['stairs', 'glass', 'metal', 'sign'].includes(b.kind)) continue;
        expect(b.y + b.h).toBeLessThanOrEqual(1e-9); // everything else stays under the street
      }
      for (const b of boxes.filter((b) => b.kind === 'glass' || b.kind === 'stairs'))
        expect(subway.openings.has(Math.floor(b.z) * W + Math.floor(b.x))).toBe(true);
    }
  });

  it('never digs an east-west shaft through a north-south tunnel or station', () => {
    for (const key of KEYS) {
      const { lines } = subwayOf(key);
      for (const ew of lines.filter((l) => l.axis === 'ew'))
        for (const s of ew.stations)
          for (const o of s.openings)
            for (const ns of lines.filter((l) => l.axis === 'ns'))
              expect(inSection(ns, o.y, o.x)).toBe(false);
    }
  });
});
