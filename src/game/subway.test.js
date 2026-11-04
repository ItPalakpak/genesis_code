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
  entranceFlights,
  STAIR_ANGLE,
  HALL,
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

  it('opens stations only on park or coast beside the line: a 4-tile entrance at one end, skylights mid-way', () => {
    let entrances = 0,
      skylights = 0;
    for (const key of KEYS) {
      const g = gen(0, key);
      for (const line of subwayOf(key).lines)
        for (const s of line.stations) {
          for (const o of s.openings) {
            expect([NAMES.grass, NAMES.sand]).toContain(g[o.y * W + o.x].n);
            const across = line.axis === 'ns' ? o.x : o.y,
              along = line.axis === 'ns' ? o.y : o.x;
            expect([line.road - 1, line.road + line.width]).toContain(across);
            expect(Math.abs(along + 0.5 - s.centre)).toBeLessThan(STATION.half);
            if (o.kind === 'skylight') {
              skylights++;
              expect(Math.abs(along - s.centre)).toBeLessThanOrEqual(2);
              // never over the stairs coming down
              for (const e of s.entrances.filter((q) => q.side === o.side))
                expect(e.below).not.toContain(along);
            } else expect(o.kind).toBe('stairs');
          }
          expect(new Set(s.entrances.map((e) => e.side)).size).toBe(s.entrances.length); // one a side at most
          for (const e of s.entrances) {
            entrances++;
            const tiles = [...e.tiles].sort((a, b) => a - b);
            expect(tiles).toHaveLength(4);
            expect(tiles[3] - tiles[0]).toBe(3);
            // inside the station, its lower flight too
            expect(Math.max(...tiles.map((k) => Math.abs(k + 0.5 - s.centre)))).toBeLessThan(STATION.half);
            for (const k of e.below) expect(Math.abs(k + 0.5 - s.centre)).toBeLessThan(STATION.half);
            // on this street, where its station box is drawn
            const length = line.axis === 'ns' ? g.length / W : W;
            for (const k of [...e.tiles, ...e.below]) expect(k >= 0 && k < length).toBe(true);
          }
        }
    }
    expect(entrances).toBeGreaterThan(0);
    expect(skylights).toBeGreaterThan(0);
  });

  it('starts some entrances inside buildings: those tiles stay closed, the rest open onto park or coast', () => {
    let indoor = 0;
    for (const key of KEYS) {
      const g = gen(0, key);
      for (const line of subwayOf(key).lines)
        for (const s of line.stations)
          for (const e of s.entrances)
            e.tiles.forEach((k, i) => {
              const [x, y] = line.axis === 'ns' ? [e.across, k] : [k, e.across];
              const opened = s.openings.some((o) => o.x === x && o.y === y);
              expect(opened).toBe(!e.indoor[i]);
              if (e.indoor[i]) {
                indoor++;
                expect(g[y * W + x].n).toBe(NAMES.bld);
              } else expect([NAMES.grass, NAMES.sand]).toContain(g[y * W + x].n);
            });
    }
    expect(indoor).toBeGreaterThan(0);
  });

  it('slopes every flight at 30°, from the street to the ticket hall and from the hall to the platform', () => {
    for (const axis of ['ns', 'ew']) {
      const [upper, lower] = entranceFlights(FLOORS[axis], 2);
      for (const f of [upper, lower]) {
        const angle = (Math.atan2(f.y0 - f.y1, f.t1 - f.t0) * 180) / Math.PI;
        expect(angle).toBeCloseTo(STAIR_ANGLE, 6);
        expect(STAIR_ANGLE).toBeLessThanOrEqual(35); // the steepest real fixed stairs; old ones were ~75°
      }
      expect(upper.y0).toBe(2);
      expect(upper.y1).toBe(HALL.floor);
      expect(lower.y0).toBe(HALL.floor);
      expect(lower.y1).toBeCloseTo(FLOORS[axis] + TUNNEL.slab + STATION.platformUp, 9);
      expect(upper.t1).toBeLessThanOrEqual(lower.t0); // the street stairs end in the entrance's 4 tiles
      expect(lower.t1).toBeLessThan(STATION.half); // and the lower flight on the platform
    }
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
  it('keeps everything under the street except at entrances, where they rise above it', () => {
    let above = 0;
    for (const key of KEYS) {
      const subway = subwayOf(key);
      const boxes = subwayBoxes(subway, 2);
      expect(boxes.length).toBeGreaterThan(0);
      // the tiles an entrance stands on, and the sidewalk edge in front of an indoor one's sign
      const near = new Set([...subway.openings]);
      for (const line of subway.lines)
        for (const s of line.stations)
          for (const e of s.entrances)
            for (const k of e.tiles)
              for (const a of [e.across, e.across - e.side])
                near.add(line.axis === 'ns' ? k * W + a : a * W + k);
      for (const b of boxes) {
        for (const v of [b.w, b.h, b.d]) expect(v).toBeGreaterThan(0);
        expect(b.c).toMatch(/^#[0-9a-f]{6}$/i);
        if (b.y + b.h <= 2 + 1e-9) continue; // under the street (2 = its surface here)
        above++;
        expect(near.has(Math.floor(b.z) * W + Math.floor(b.x))).toBe(true);
        expect(b.y + b.h).toBeLessThan(2 + 1.4); // canopy and sign post stay low
      }
      // the ticket halls stay inside the ground, under the street's surface
      for (const b of boxes.filter((q) => q.kind === 'hall' || q.kind === 'roof'))
        expect(b.y + b.h).toBeLessThanOrEqual(HALL.floor + HALL.height + HALL.slab + 1e-9);
    }
    expect(above).toBeGreaterThan(0);
  });

  it('tilts handrails and escalators at the stairs 30°', () => {
    const boxes = KEYS.flatMap((key) => subwayBoxes(subwayOf(key), 2));
    const tilted = boxes.filter((b) => b.pitch !== undefined);
    expect(tilted.some((b) => b.kind === 'escalator')).toBe(true);
    for (const b of tilted) expect((-b.pitch * 180) / Math.PI).toBeCloseTo(STAIR_ANGLE, 6);
  });

  it('never digs an east-west shaft through a north-south tunnel or station', () => {
    for (const key of KEYS) {
      const { lines } = subwayOf(key);
      for (const ew of lines.filter((l) => l.axis === 'ew'))
        for (const s of ew.stations) {
          for (const o of s.openings)
            for (const ns of lines.filter((l) => l.axis === 'ns'))
              expect(inSection(ns, o.y, o.x)).toBe(false);
          for (const e of s.entrances)
            for (const k of e.below)
              for (const ns of lines.filter((l) => l.axis === 'ns'))
                expect(inSection(ns, e.across, k)).toBe(false);
        }
    }
  });
});
