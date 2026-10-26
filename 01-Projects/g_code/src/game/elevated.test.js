import { describe, it, expect } from 'vitest';
import { gen, NAMES, streetFrame } from './world.js';
import { TRAIL } from './streetLook.js';
import { roadKind } from './roads.js';
import { VEHICLES } from './traffic.js';
import { streetSubway, trainsAt } from './subway.js';
import {
  elevatedLines,
  elevatedBoxes,
  LEVELS,
  PYLON,
  ELEVATED_TRAIN,
  ELEVATED_TRAIN_LEN,
  BANDS,
} from './elevated.js';
import { LEVEL, DECK, FLYOVER } from './highways.js';
import { SKY_LEVEL, SKY_VEHICLES } from './skyTraffic.js';

const KEYS = ['road/planet/3,5', 'road/planet/12,9', 'road/planet/30,14', 'road/planet/7,20'];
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
