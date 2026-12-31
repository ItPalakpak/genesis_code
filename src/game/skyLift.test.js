import { describe, it, expect } from 'vitest';
import { W, H, windowBase, streetFrame, streetLayout } from './world.js';
import { OUTER_HALF } from './viewRange.js';
import { terrainHeightAt } from './mountains.js';
import { streetLook } from './streetLook.js';
import {
  skyIslands,
  dressSkyIsland,
  describeSkyIsland,
  planSkyLinks,
  skyFootprints,
  CELL,
} from './skyIslands.js';
import { plantLook } from './space.js';
import {
  liftPoint,
  liftRopeAt,
  liftCabinsAt,
  skyLiftBoxes,
  isOnLiftWay,
  groundReader,
  isInIsland,
  isUnderFootprint,
  liftFootprints,
  LIFT_CABIN,
  LIFT_ROPE,
  LIFT_STATION,
} from './skyLift.js';
import { ferryShipsAt, ferryFootprints, skyFerryBoxes, PORT, SEA_TOP } from './skyFerry.js';

// streets where islands get sky lifts, sky ferries over land and sky ferries landing on the sea
const STREETS = [
  ['12,8/25,14/19,9/23,12', 20, 13],
  ['p2', 12, 18],
  ['p89', 5, 6],
  ['12,8/25,14/19,9/11,6', 8, 22],
].map(([planet, x, y]) => `${windowBase(planet, { x, y })}/${x * 11 + 5},${y * 11 + 5}`);
const CIV = 3;
const ISLANDS = STREETS.flatMap((seed) => {
  const look = streetLook(seed, 'earthlike');
  const groundAt = terrainHeightAt(seed);
  const isles = skyIslands(seed, 'earthlike', groundAt);
  return isles.map((isle, index) => ({
    seed,
    look,
    isle,
    isles,
    dressed: dressSkyIsland(isle, look, CIV, { seed, groundAt, isles, index }),
  }));
});
const LIFTS = ISLANDS.filter((i) => i.dressed.lift);
const FERRIES = ISLANDS.filter((i) => i.dressed.ferry);
const isDrawn = (x, z) => Math.abs(x) < OUTER_HALF.x && Math.abs(z) < OUTER_HALF.z;
// what the planet's own layout has under a spot of the street
const layoutAt = (seed, x, z) => {
  const frame = streetFrame(seed);
  return streetLayout(frame, Math.floor(frame.gx0 + W / 2 + x), Math.floor(frame.gy0 + H / 2 + z));
};
const TIMES = Array.from({ length: 160 }, (_, k) => k * 3.7);

describe('ways between the sky islands and the ground', () => {
  it('link every island of a civilized world to the ground, by sky lift or, where no rope fits, by sky ferry', () => {
    expect(ISLANDS.length).toBeGreaterThan(8);
    for (const { dressed } of ISLANDS) expect(Boolean(dressed.lift) !== Boolean(dressed.ferry)).toBe(true);
    expect(LIFTS.length).toBeGreaterThan(2);
    expect(FERRIES.some((i) => i.dressed.ferry.mode === 'sea')).toBe(true);
    expect(FERRIES.some((i) => i.dressed.ferry.mode !== 'sea')).toBe(true);
  });

  it('leave a natural world without, and an island dressed without the street the same as before', () => {
    const { seed, look, isle, isles } = ISLANDS[0];
    const wild = dressSkyIsland(isle, look, null, { seed, groundAt: terrainHeightAt(seed), isles });
    expect(wild.lift ?? wild.ferry ?? null).toBe(null);
    const plain = dressSkyIsland(isle, look, CIV);
    expect(plain.lift ?? plain.ferry ?? null).toBe(null);
    expect(plain.land.cells.some((c) => c.use === 'lift')).toBe(false);
  });

  it('say so in the island viewer', () => {
    for (const { isle, dressed, look } of ISLANDS) {
      const line = describeSkyIsland(0, 1, isle, dressed, look);
      expect(line).toContain(dressed.lift ? 'sky lift' : 'airships');
    }
  });
});

describe('sky lifts', () => {
  it('have their top station on the island at its rim, reaching past it, and the bottom one on open level land', () => {
    for (const { isle, isles, seed, dressed } of LIFTS) {
      const { lift } = dressed;
      const { half, wide } = LIFT_STATION;
      // the top station's middle stands over the island, its outer end over the air
      expect(isInIsland(isle, ...liftPoint(lift, lift.length), isle.y, isle.y + 1)).toBe(true);
      expect(isInIsland(isle, ...liftPoint(lift, lift.length - half - 0.5), isle.y, isle.y + 1)).toBe(false);
      expect(lift.floors.high).toBeCloseTo(isle.y + 0.5 + 0.35);
      const read = groundReader(seed, CIV, terrainHeightAt(seed));
      for (let s = -half; s <= half; s += 1)
        for (let a = -wide; a <= wide; a += 1) {
          const [x, z] = liftPoint(lift, s, a);
          const g = read(x, z);
          expect(g.ok).toBe(true);
          if (isDrawn(x, z)) expect(g.building).toBe(false);
          expect(lift.floors.low - g.top).toBeLessThan(1);
          expect(isles.some((o) => isInIsland(o, x, z, lift.ground - 50, lift.ground + 10))).toBe(false);
        }
    }
  });

  it('are reached by a short road from one of the planet roads', () => {
    for (const { seed, dressed } of LIFTS) {
      const { road } = dressed.lift;
      expect(layoutAt(seed, ...road.to)).toBe('road');
      expect(Math.hypot(road.to[0] - road.from[0], road.to[1] - road.from[1])).toBeLessThanOrEqual(17);
    }
  });

  it('hang their ropes clear of the ground and of every island, no steeper than 2.6 blocks a tile', () => {
    for (const { seed, isles, dressed } of LIFTS) {
      const { lift } = dressed;
      const read = groundReader(seed, CIV, terrainHeightAt(seed));
      const span = lift.length - 2 * LIFT_STATION.half;
      expect((lift.high - lift.low) / span).toBeLessThanOrEqual(2.6 + 1e-9);
      expect((lift.high - lift.low) / span).toBeGreaterThanOrEqual(0.2 - 1e-9);
      for (let s = LIFT_STATION.half + 2; s < lift.length - LIFT_STATION.half; s += 0.5) {
        const floor = liftRopeAt(lift, s) - LIFT_CABIN.hang;
        for (const a of [-LIFT_ROPE, LIFT_ROPE]) {
          const [x, z] = liftPoint(lift, s, a);
          expect(floor).toBeGreaterThan(read(x, z).top);
          expect(isles.some((o) => isInIsland(o, x, z, floor, floor + LIFT_CABIN.hang))).toBe(false);
        }
      }
    }
  });

  it('run two cabins on their own ropes, one up as the other comes down, stopping at both stations', () => {
    for (const { dressed } of LIFTS) {
      const { lift } = dressed;
      const seen = { top: false, bottom: false };
      for (const t of TIMES) {
        const [a, b] = liftCabinsAt(lift, t);
        expect(a.across).toBe(-b.across);
        expect(a.s + b.s).toBeCloseTo(lift.length);
        for (const c of [a, b]) {
          expect(c.s).toBeGreaterThanOrEqual(-1e-9);
          expect(c.s).toBeLessThanOrEqual(lift.length + 1e-9);
          expect(c.y).toBeCloseTo(liftRopeAt(lift, c.s) - LIFT_CABIN.hang);
          if (c.stopped) {
            expect(Math.min(c.s, lift.length - c.s)).toBeLessThan(1e-6);
            seen[c.s < 1 ? 'bottom' : 'top'] = true;
          }
        }
      }
      expect(seen).toEqual({ top: true, bottom: true });
    }
  });

  it('keep the way from the road to the top station open: no building, tree or wood stands on it', () => {
    for (const { isle, dressed } of LIFTS) {
      const { lift, boxes, plants } = dressed;
      for (const p of plants) expect(isOnLiftWay(lift, p.x, p.z)).toBe(false);
      for (const b of boxes)
        if (b.part === 'building' || b.part === 'woods')
          expect(isOnLiftWay(lift, b.x, b.z, b.sx / 2 - 0.1, b.sz / 2 - 0.1)).toBe(false);
      expect(lift.way.cells.at(-1).use).toBe('lift');
      expect(isle.shape.cells.length).toBeGreaterThan(0);
    }
  });

  it('keep every tree and crystal clear of the top station and the sky port, crowns and all (Rex, 2026-12-31)', () => {
    for (const { isle, dressed } of [...LIFTS, ...FERRIES]) {
      const { top } = dressed.lift ? liftFootprints(dressed.lift) : ferryFootprints(dressed.ferry);
      const here = top.map((r) => ({ ...r, x: r.x - isle.x, z: r.z - isle.z }));
      for (const p of dressed.plants) {
        const crown = 0.85 * plantLook(p.kind, p.seed).scale * p.size;
        expect(isUnderFootprint(here, p.x, p.z, crown), `${p.kind} at ${p.x},${p.z}`).toBe(false);
      }
      for (const b of dressed.boxes)
        if (b.part === 'woods') expect(isUnderFootprint(here, b.x, b.z, b.sx / 2 - 0.1)).toBe(false);
    }
  });

  it('are planned once for the street, before its ground is drawn, and tell what they take of the ground', () => {
    const [{ seed, look, isles }] = LIFTS;
    const steps = planSkyLinks(seed, look, CIV, terrainHeightAt(seed));
    let done;
    while (!(done = steps.next()).done);
    const planned = done.value;
    expect(planned.isles.map((i) => i.seed)).toEqual(isles.map((i) => i.seed));
    expect(planSkyLinks(seed, look, CIV, terrainHeightAt(seed)).next().value).toBe(planned); // kept
    const rects = skyFootprints(planned);
    const lift = planned.plans.find((p) => p.lift).lift;
    expect(rects.length).toBeGreaterThan(0);
    expect(isUnderFootprint(rects, ...liftPoint(lift, 0))).toBe(true); // the bottom station
    expect(isUnderFootprint(rects, ...liftPoint(lift, 0, LIFT_STATION.wide + 6))).toBe(false);
    expect(isUnderFootprint(rects, ...liftPoint(lift, 0, LIFT_STATION.wide + 2), 2)).toBe(true); // a crown reaching in
  });

  it('give both stations, the ropes and the road as boxes', () => {
    for (const { dressed } of LIFTS) {
      const boxes = skyLiftBoxes(dressed.lift);
      expect(boxes.filter((b) => b.kind === 'rope').length).toBeGreaterThan(4);
      expect(boxes.filter((b) => b.kind === 'glass').length).toBe(4);
      for (const b of boxes)
        for (const v of [b.x, b.y, b.z, b.w, b.h, b.d]) expect(Number.isFinite(v)).toBe(true);
    }
  });
});

describe('sky ferries', () => {
  it('have a pad on an open cell of the island beside a road, and one on the ground or, at sea, afloat', () => {
    for (const { seed, isle, dressed } of FERRIES) {
      const { ferry } = dressed;
      expect(ferry.port.cell.use).toBe('lift');
      expect(ferry.port.cell.sides[ferry.port.side]).toBeGreaterThan(0);
      expect(ferry.top.y).toBeCloseTo(isle.y + 0.5 + 0.3);
      const read = groundReader(seed, CIV, terrainHeightAt(seed));
      for (let s = -PORT.half; s <= PORT.half; s += 1)
        for (let a = -PORT.wide; a <= PORT.wide; a += 1) {
          const [x, z] = [
            ferry.bottom.x + ferry.along[0] * s - ferry.along[1] * a,
            ferry.bottom.z + ferry.along[1] * s + ferry.along[0] * a,
          ];
          const g = read(x, z);
          if (ferry.mode === 'sea') expect(g.wet).toBe(true);
          else {
            expect(g.ok).toBe(true);
            if (isDrawn(x, z)) expect(g.building).toBe(false);
          }
        }
      if (ferry.mode === 'sea') expect(ferry.ground).toBe(SEA_TOP);
      if (ferry.mode === 'far' || ferry.mode === 'town')
        expect(layoutAt(seed, ...ferry.road.to)).toBe('road');
    }
  });

  it('fly two airships to and fro, docking at both pads, never inside an island or the ground', () => {
    for (const { seed, isles, dressed } of FERRIES) {
      const { ferry } = dressed;
      const read = groundReader(seed, CIV, terrainHeightAt(seed));
      const docked = { top: 0, bottom: 0 };
      for (const t of TIMES) {
        const ships = ferryShipsAt(ferry, t);
        expect(ships).toHaveLength(2);
        expect(
          Math.hypot(ships[0].x - ships[1].x, ships[0].y - ships[1].y, ships[0].z - ships[1].z),
        ).toBeGreaterThan(4);
        for (const ship of ships) {
          if (ship.docked) {
            const pad = Math.abs(ship.y - ferry.top.y) < 1e-6 ? 'top' : 'bottom';
            expect(ship.y).toBeCloseTo(ferry[pad].y);
            docked[pad]++;
          }
          // over an island it is above its ground; elsewhere above the land or the sea
          const over = isles.find((o) => isInIsland(o, ship.x, ship.z, -1e9, 1e9));
          if (over) {
            const c = over.cellsAt.get(
              Math.round((ship.x - over.x) / CELL) + ',' + Math.round((ship.z - over.z) / CELL),
            );
            expect(ship.y >= over.y + c.top + 0.5 - 1e-6 || ship.y + 5 < over.y + c.bottom).toBe(true);
          } else
            expect(ship.y).toBeGreaterThanOrEqual(Math.min(read(ship.x, ship.z).top, ferry.bottom.y) - 1e-6);
        }
      }
      expect(docked.top).toBeGreaterThan(0);
      expect(docked.bottom).toBeGreaterThan(0);
    }
  });

  it('keep the island port open and give both ports as boxes', () => {
    for (const { dressed } of FERRIES) {
      const { ferry, plants } = dressed;
      const { cell } = ferry.port;
      for (const p of plants)
        expect(Math.abs(p.x - cell.i * CELL) < CELL / 2 && Math.abs(p.z - cell.j * CELL) < CELL / 2).toBe(
          false,
        );
      const boxes = skyFerryBoxes(ferry);
      expect(boxes.filter((b) => b.kind === 'tower')).toHaveLength(4); // a mast at each berth of both pads
      for (const b of boxes)
        for (const v of [b.x, b.y, b.z, b.w, b.h, b.d]) expect(Number.isFinite(v)).toBe(true);
    }
  });
});
