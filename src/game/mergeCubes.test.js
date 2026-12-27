import { describe, it, expect } from 'vitest';
import { joinBoxes, mergeCubes } from './mergeCubes.js';
import { STRUCTURE_TYPES, ADVANCED_TYPES, streetStructures } from './structures.js';
import { streetThrough } from './testStreets.js';
import { gen } from './world.js';

const cube = (x, y, z, extra = {}) => ({
  x: x + 0.5,
  y,
  z: z + 0.5,
  s: 1,
  mat: 'stone',
  c: '#888888',
  ...extra,
});
const block = (w, h, d, keep = () => true) => {
  const cubes = [];
  for (let x = 0; x < w; x++)
    for (let y = 0; y < h; y++) for (let z = 0; z < d; z++) if (keep(x, y, z)) cubes.push(cube(x, y, z));
  return cubes;
};
const holds = (b, x, y, z) =>
  Math.abs(x - b.x) < b.w / 2 && y > b.y && y < b.y + b.h && Math.abs(z - b.z) < b.d / 2;

describe('mergeCubes', () => {
  it('makes one box of a solid block, and of a hollow one', () => {
    const shell = (x, y, z) => x === 0 || x === 3 || y === 0 || y === 4 || z === 0 || z === 2;
    for (const cubes of [block(4, 5, 3), block(4, 5, 3, shell)])
      expect(mergeCubes(cubes)).toEqual([
        { x: 2, y: 0, z: 1.5, w: 4, h: 5, d: 3, s: 1, mat: 'stone', c: '#888888' },
      ]);
  });

  it('leaves a hole that can be seen into', () => {
    const open = block(3, 3, 3, (x, y, z) => x !== 1 || z !== 1); // a chimney: open above and below
    const boxes = mergeCubes(open);
    expect(boxes.some((b) => holds(b, 1.5, 1.5, 1.5))).toBe(false);
    expect(boxes.reduce((sum, b) => sum + b.w * b.h * b.d, 0)).toBe(24);
  });

  it('keeps colours, materials, sizes and grids apart', () => {
    const cubes = [
      cube(0, 0, 0),
      cube(1, 0, 0, { c: '#ff0000' }),
      cube(2, 0, 0, { mat: 'gold' }),
      cube(0, 1.5, 0),
      cube(0, 1, 0, { s: 0.5 }),
    ];
    expect(mergeCubes(cubes)).toHaveLength(5);
    expect(mergeCubes([])).toEqual([]);
  });

  it('covers every cube of real streets, adds nothing in sight, and needs far fewer boxes', () => {
    const seen = new Set();
    for (const [i, civ] of [
      [1, 1],
      [2, 2],
      [3, 3],
    ]) {
      const key = streetThrough(i, i);
      let [cubeCount, boxCount] = [0, 0];
      for (const { kind, cubes } of streetStructures(gen(0, key), key, civ).structures) {
        seen.add(kind);
        const boxes = mergeCubes(cubes);
        cubeCount += cubes.length;
        boxCount += boxes.length;
        for (const c of cubes) {
          const home = boxes.filter(
            (b) => b.mat === c.mat && b.c === c.c && holds(b, c.x, c.y + c.s / 2, c.z),
          );
          expect(home.length, kind).toBeGreaterThan(0);
        }
        const edge = (list, pick, way) => Math[way](...list.map(pick));
        expect(edge(boxes, (b) => b.x + b.w / 2, 'max')).toBeCloseTo(
          edge(cubes, (c) => c.x + c.s / 2, 'max'),
          5,
        );
        expect(edge(boxes, (b) => b.y + b.h, 'max')).toBeCloseTo(
          edge(cubes, (c) => c.y + c.s, 'max'),
          5,
        );
        expect(edge(boxes, (b) => b.z - b.d / 2, 'min')).toBeCloseTo(
          edge(cubes, (c) => c.z - c.s / 2, 'min'),
          5,
        );
      }
      expect(boxCount).toBeLessThan(cubeCount / 5);
    }
    expect(seen.size).toBeGreaterThan((STRUCTURE_TYPES.length + ADVANCED_TYPES.length) / 2);
  });
});

describe('joinBoxes', () => {
  const piece = (x, z, extra = {}) => ({ x, y: 0, z, w: 1, h: 0.1, d: 1, look: 'road', ...extra });

  it('makes one box of a paved rectangle, and keeps a gap open', () => {
    const paved = [0, 1, 2].flatMap((x) => [0, 1].map((z) => piece(x, z)));
    expect(joinBoxes(paved)).toEqual([piece(0, 0, { w: 3, d: 2 })]);
    expect(joinBoxes([piece(0, 0), piece(2, 0)])).toHaveLength(2);
    expect(joinBoxes([])).toEqual([]);
  });

  it('keeps an L-shaped corner, other looks, heights and widths apart', () => {
    const corner = joinBoxes([piece(0, 0), piece(1, 0), piece(0, 1)]);
    expect(corner.reduce((sum, b) => sum + b.w * b.d, 0)).toBe(3);
    const others = [
      piece(0, 0),
      piece(1, 0, { look: 'kerb' }),
      piece(2, 0, { h: 0.2 }),
      piece(3, 0, { d: 2 }),
    ];
    expect(joinBoxes(others)).toHaveLength(4);
  });

  it('joins overlapping pieces without changing the ones it was given', () => {
    const given = [piece(0, 0), piece(0.5, 0)];
    expect(joinBoxes(given)).toEqual([piece(0, 0, { w: 1.5 })]);
    expect(given[0].w).toBe(1);
  });
});
