import { describe, it, expect } from 'vitest';
import { gen, NAMES, W, H, streetFrame } from './world.js';
import { streetThrough as keyAt } from './testStreets.js';
import { TRAIL, streetLook, dressStreet, seaField } from './streetLook.js';
import { roadKind } from './roads.js';
import { VEHICLES } from './traffic.js';
import { streetSubway, trainsAt } from './subway.js';
import { streetStructures } from './structures.js';
import {
  elevatedLines,
  elevatedBoxes,
  stationBuildingBoxes,
  stationFootprints,
  PLATFORM,
  LEVELS,
  PYLON,
  ELEVATED_TRAIN,
  ELEVATED_TRAIN_LEN,
  BANDS,
  STATION_HALF,
} from './elevated.js';
import { ORIGINAL, realmKey, buildView } from './realms.js';
import { LEVEL, DECK, FLYOVER } from './highways.js';
import { SKY_LEVEL, SKY_VEHICLES } from './skyTraffic.js';

// monorails run over north-south roads 8, 24, 40 …, suspended lines over east-west roads 4, 20, 36 … (ELEVATED_AT)
const KEYS = [keyAt(8, 4), keyAt(8, 1), keyAt(24, 4), keyAt(40, 4)];
const GROUND = 2;
const LAMP_TOP = 2.6; // street lamps and their arms end below this (7.8 m above the street)
const HEAD_CLEAR = 2.3; // 6.9 m: well over trucks (3.5 m) and traffic lights (4.4 m)

describe('elevatedLines', () => {
  it('builds monorails over north-south roads and suspended trains over east-west ones, only from Type I', () => {
    const kinds = new Set();
    for (const key of KEYS) {
      const g = gen(0, key);
      expect(elevatedLines(g, key, 0)).toEqual([]);
      expect(elevatedLines(g, key, null)).toEqual([]);
      for (const line of elevatedLines(g, key, 1)) {
        kinds.add(line.kind);
        expect(line.kind).toBe(line.axis === 'ns' ? 'monorail' : 'hanging');
      }
    }
    expect([...kinds].sort()).toEqual(['hanging', 'monorail']);
    const trails = gen(0, KEYS[0]).map((c) => (c.n === NAMES.road ? { ...c, ...TRAIL } : c));
    expect(elevatedLines(trails, KEYS[0], 3)).toEqual([]);
  });

  it('never shares a road with a subway line', () => {
    for (const key of KEYS) {
      const g = gen(0, key);
      const under = streetSubway(g, key, 1).lines.map((l) => `${l.axis}:${l.road}`);
      for (const line of elevatedLines(g, key, 1)) expect(under).not.toContain(`${line.axis}:${line.road}`);
    }
  });

  it('stands pylons only between the lanes, never in a junction or on a crossing', () => {
    expect(PYLON / 2 + VEHICLES.bus.size[2] / 2).toBeLessThanOrEqual(0.5); // a bus each side still fits
    for (const key of KEYS) {
      const { gx0, gy0 } = streetFrame(key);
      for (const line of elevatedLines(gen(0, key), key, 1)) {
        expect(line.pylons.length).toBeGreaterThan(0);
        for (const k of line.pylons)
          for (const j of [k - 1, k, k + 1]) {
            const kind =
              line.axis === 'ns' ? roadKind(gx0 + line.road, gy0 + j) : roadKind(gx0 + j, gy0 + line.road);
            expect(kind?.dir).not.toBe('junction');
          }
      }
    }
  });
});

describe('elevatedBoxes', () => {
  it('keeps everything but the pylons above the lamps, trucks and traffic lights', () => {
    expect(GROUND + LAMP_TOP).toBeGreaterThan(GROUND + VEHICLES.truck.size[1]);
    for (const key of KEYS) {
      const lines = elevatedLines(gen(0, key), key, 2);
      const boxes = elevatedBoxes(lines, GROUND);
      expect(boxes.length).toBeGreaterThan(0);
      for (const b of boxes) {
        for (const v of [b.w, b.h, b.d]) expect(v).toBeGreaterThan(0);
        expect(b.c).toMatch(/^#[0-9a-f]{6}$/i);
        const pylon = b.y === 0;
        // cross-heads sit on pylons, which keep clear of lamps and lights; they only need to clear the traffic
        const head = Math.min(b.w, b.d) === 0.3;
        if (pylon) expect(Math.min(b.w, b.d)).toBeLessThanOrEqual(PYLON);
        else if (head) expect(b.y).toBeGreaterThanOrEqual(GROUND + HEAD_CLEAR);
        else expect(b.y).toBeGreaterThanOrEqual(GROUND + LAMP_TOP - 1e-9);
      }
      for (const line of lines) {
        // the cars clear the lamps too: a monorail rides above its beams, a suspended train hangs below
        expect(GROUND + LEVELS[line.kind].floor).toBeGreaterThanOrEqual(GROUND + LAMP_TOP);
        if (line.kind === 'hanging')
          expect(LEVELS.hanging.floor + ELEVATED_TRAIN.height).toBeLessThanOrEqual(LEVELS.hanging.beam);
      }
    }
  });
});

describe('elevated trains', () => {
  it('run the shared timetable without two trains overlapping on one track', () => {
    const line = elevatedLines(gen(0, KEYS[0]), KEYS[0], 1)[0];
    for (let t = 0; t < 60; t += 0.5)
      for (const dir of [1, -1]) {
        const mine = trainsAt(line, t)
          .filter((tr) => tr.dir === dir)
          .map((tr) => tr.centre);
        for (let i = 1; i < mine.length; i++)
          expect(Math.abs(mine[i] - mine[i - 1])).toBeGreaterThan(ELEVATED_TRAIN_LEN);
      }
  });
});

describe('layers that cross', () => {
  it('keep their own height bands: monorail, suspended railway, both highways, flyovers, sky lanes', () => {
    const truck = VEHICLES.truck.size[1];
    const train = (kind) => [BANDS[kind][0], BANDS[kind][1]];
    const deck = (axis) => [LEVEL[axis] - DECK.slab, LEVEL[axis] + truck]; // a deck with a truck on it
    const fly = (axis) => [FLYOVER[axis] - DECK.slab, FLYOVER[axis] + truck];
    const sky = (axis) => [SKY_LEVEL[axis], SKY_LEVEL[axis] + SKY_VEHICLES.skybus.size[1]];
    const apart = ([a0, a1], [b0, b1]) => a1 < b0 || b1 < a0;
    // pairs that meet over a junction: a north-south thing crossing an east-west one
    const crossings = [
      [train('monorail'), train('hanging')],
      [train('monorail'), deck('ew')],
      [deck('ns'), train('hanging')],
      [deck('ns'), deck('ew')],
      [sky('ns'), deck('ew')],
      [sky('ns'), sky('ew')],
      [sky('ns'), train('hanging')],
      [deck('ns'), sky('ew')],
      // the interchange's flyovers: over both decks and each other, under the sky lanes
      [fly('ns'), fly('ew')],
      [fly('ew'), deck('ew')],
      [fly('ns'), deck('ew')],
      [sky('ns'), fly('ns')],
    ];
    for (const [a, b] of crossings) expect(apart(a, b)).toBe(true);
    // a suspended car hangs clear under its own beam
    expect(LEVELS.hanging.floor + ELEVATED_TRAIN.height).toBeLessThanOrEqual(LEVELS.hanging.beam);
  });
});

describe('ground-to-station buildings and coastal setbacks', () => {
  it('builds ground-to-platform transit buildings for elevated stations and reserves their lots from random structures', () => {
    let totalStationsWithWings = 0;
    for (const key of KEYS) {
      const g = gen(0, key);
      const lines = elevatedLines(g, key, 1);
      const bBoxes = stationBuildingBoxes(lines, GROUND);
      const footprints = stationFootprints(g, key, 1);
      if (lines.some((l) => l.stations.length > 0)) {
        expect(footprints.size).toBeGreaterThan(0);
        expect(bBoxes.length).toBeGreaterThan(0);
        expect(bBoxes.some((b) => Math.abs(b.y - GROUND) < 1e-6)).toBe(true);
      }
      for (const line of lines) {
        const expectedRoofTop = GROUND + LEVELS[line.kind].floor + PLATFORM.roof;
        for (const s of line.stations) {
          if (!s.wings?.length) continue;
          totalStationsWithWings++;
          const reachesRoof = bBoxes.some(
            (b) => b.kind === 'roof' && Math.abs(b.y + b.h - (expectedRoofTop + 0.08)) < 0.15,
          );
          expect(reachesRoof).toBe(true);
        }
      }
      // Random buildings never spawn on tiles reserved by station buildings
      const { structures } = streetStructures(g, key, 1);
      for (const st of structures) {
        for (let y = st.rect.y; y < st.rect.y + st.rect.h; y++) {
          for (let x = st.rect.x; x < st.rect.x + st.rect.w; x++) {
            expect(footprints.has(y * W + x)).toBe(false);
          }
        }
      }
    }
    expect(totalStationsWithWings).toBeGreaterThan(0);
  });

  it('sets coastal monorails and skytrains back cleanly onto dry land away from sea water', () => {
    const planetKey = 'road/planet';
    const planet = gen(1, planetKey);
    const sea = seaField(planet);
    let checked = 0;
    for (let py = 1; py < H - 1 && checked < 6; py++) {
      for (let px = 0; px < W - 1 && checked < 6; px++) {
        if (planet[py * W + px].n === NAMES.ocean) continue;
        const nearOcean =
          planet[py * W + px + 1]?.n === NAMES.ocean ||
          planet[(py + 1) * W + px]?.n === NAMES.ocean ||
          (px > 0 && planet[py * W + px - 1]?.n === NAMES.ocean) ||
          planet[(py - 1) * W + px]?.n === NAMES.ocean;
        if (!nearOcean) continue;
        const key = `${planetKey}/${px},${py}`;
        const look = streetLook(key, 'earthlike', planet[py * W + px].n);
        const dressed = dressStreet(gen(0, key), key, look, sea);
        const lines = elevatedLines(dressed, key, 1);
        for (const line of lines) {
          for (const k of line.pylons) {
            const tx = line.axis === 'ns' ? line.road : k;
            const ty = line.axis === 'ns' ? k : line.road;
            if (tx >= 0 && tx < W && ty >= 0 && ty < H) {
              expect(dressed[ty * W + tx].n).toBe(NAMES.road);
            }
          }
        }
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('trains and their beams', () => {
  it('never runs a train where the line has no beam, even where the road under it is cut by a beach', () => {
    // the starting planet at Type I: on these streets the road stops at a beach or a trimmed verge
    const planet = [
      { x: 12, y: 8 },
      { x: 25, y: 14 },
      { x: 19, y: 9 },
      { x: 23, y: 12 },
    ];
    const world = {
      root: ORIGINAL,
      small: true,
      multiverses: [ORIGINAL],
      realms: { [realmKey(ORIGINAL, planet)]: { civ: 1 } },
      views: {},
    };
    let checked = 0;
    for (const x of [5, 7, 23, 27]) {
      const view = buildView(world, ORIGINAL, planet.concat({ x, y: 21 }));
      for (const line of elevatedLines(view.g, view.seed, 1)) {
        const first = line.planetStations?.[0] - STATION_HALF - 0.35 - line.first;
        const last = line.planetStations?.at(-1) + STATION_HALF + 0.35 - line.first;
        for (let t = 0; t < 300; t += 1.5)
          for (const train of trainsAt(line, t)) {
            if (train.centre < first || train.centre > last) continue; // hidden past the terminals
            if (train.centre < 0 || train.centre > line.length) continue; // the next street's
            expect(train.centre).toBeGreaterThanOrEqual(line.startK - 0.01);
            expect(train.centre).toBeLessThanOrEqual(line.endK + 0.01);
            checked++;
          }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
