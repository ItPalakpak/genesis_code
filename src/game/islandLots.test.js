import { describe, it, expect } from 'vitest';
import { skyIslands, dressSkyIsland } from './skyIslands.js';
import { islandLand, isUrban, CELL } from './islandLand.js';
import { buildingBoxes, cellLots, edgesOf, isOffCorners, styleOf, yardOf, TALLEST } from './islandLots.js';
import { streetLook } from './streetLook.js';
import { NAMES } from './world.js';

const look = streetLook('d', 'earthlike', NAMES.hills);
const isles = ['s1', 's2', 's3'].map((k) => skyIslands(k, 'jungle')[0]);
const style = styleOf('temperate');
const towns = isles.flatMap((isle) =>
  [0, 1, 2, 3, 4, 5].flatMap((civ) =>
    islandLand(isle.seed, isle.shape, look, civ)
      .cells.filter(isUrban)
      .map((cell) => ({ seed: isle.seed, civ, cell, lots: cellLots(isle.seed, cell) })),
  ),
);
const overlap = (a, b) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 1e-6 && Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 1e-6;

describe('lots on a sky island', () => {
  it('lie behind the pavement of a road, inside their cell, clear of one another and of the yard', () => {
    for (const { cell, lots } of towns) {
      const [n, e, s, w] = edgesOf(cell);
      const yard = yardOf(cell);
      const open = yard && { x: (yard.x0 + yard.x1) / 2, z: (yard.z0 + yard.z1) / 2, w: yard.x1 - yard.x0, d: yard.z1 - yard.z0 }; // prettier-ignore
      lots.forEach((lot, i) => {
        expect(cell.sides[lot.side]).toBeGreaterThan(0);
        expect(lot.x - lot.w / 2).toBeGreaterThanOrEqual(w - CELL / 2 - 1e-6);
        expect(lot.x + lot.w / 2).toBeLessThanOrEqual(CELL / 2 - e + 1e-6);
        expect(lot.z - lot.d / 2).toBeGreaterThanOrEqual(n - CELL / 2 - 1e-6);
        expect(lot.z + lot.d / 2).toBeLessThanOrEqual(CELL / 2 - s + 1e-6);
        expect(isOffCorners(cell, { ...lot, sx: lot.w, sz: lot.d })).toBe(true); // nor on the pavement round a corner
        for (const other of lots.slice(i + 1)) expect(overlap(lot, other)).toBe(false);
        if (open) expect(overlap(lot, open)).toBe(false);
      });
    }
  });

  it('carry buildings no taller than the ground allows: 7 times their width, 23.25 blocks', () => {
    for (const { seed, civ, cell, lots } of towns)
      for (const lot of lots) {
        const boxes = buildingBoxes(seed, lot, cell, civ, style);
        const top = Math.max(...boxes.map((b) => b.y + b.sy / 2));
        const narrow = Math.min(...boxes.filter((b) => b.part === 'building').slice(0, 2).map((b) => Math.min(b.sx, b.sz))); // prettier-ignore
        expect(top / narrow).toBeLessThanOrEqual(7);
        expect(top).toBeLessThanOrEqual(TALLEST[civ] + 1);
        expect(top).toBeLessThanOrEqual(24);
      }
  });
});

describe('the dressed island', () => {
  it('keeps everything built away from the rim', () => {
    for (const isle of isles)
      for (const civ of [null, 0, 3, 5]) {
        const { boxes, flats } = dressSkyIsland(isle, look, civ);
        const cells = new Map(isle.shape.cells.map((c) => [c.i + ',' + c.j, c]));
        const onLevel = ({ x, z }) => cells.get(Math.round(x / CELL) + ',' + Math.round(z / CELL))?.top === 0;
        expect(flats.length).toBeGreaterThan(0);
        const cornersOf = ({ x, z, sx, sz, points }) =>
          points ?? [-1, 1].flatMap((u) => [-1, 1].map((v) => [x + (u * sx) / 2, z + (v * sz) / 2]));
        // one check for them all: an island has tens of thousands of corners
        expect(flats.filter((f) => !cornersOf(f).every(([x, z]) => onLevel({ x, z })))).toEqual([]);
        for (const b of boxes) if (b.part === 'building') expect(onLevel(b)).toBe(true);
      }
  });

  it('puts camps, ruins and grazing herds on natural islands only', () => {
    const wild = isles.map((isle) => dressSkyIsland(isle, look, null));
    expect(wild.some((d) => d.parts.camps > 0)).toBe(true);
    expect(wild.some((d) => d.parts.ruins > 0)).toBe(true);
    expect(wild.every((d) => d.herds.length > 0)).toBe(true);
    const { parts, herds } = dressSkyIsland(isles[0], look, 2);
    expect([parts.camps, parts.ruins, herds.length]).toEqual([0, 0, 0]);
  });

  it('builds in the colours of its planet', () => {
    const wallsOf = (type) => new Set(dressSkyIsland(isles[0], streetLook('d', type), 3).boxes.filter((b) => b.part === 'building').map((b) => b.colour)); // prettier-ignore
    const [desert, crystal] = ['desert', 'crystal'].map(wallsOf);
    expect([...desert].some((c) => crystal.has(c))).toBe(false);
  });
});
