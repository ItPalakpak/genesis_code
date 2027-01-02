import { describe, it, expect } from 'vitest';
import { DESIGNED_TYPES } from './designs.js';
import { STRUCTURE_TYPES, buildStructure, fitsLot, structureTypesFor } from './structures.js';

// What a design looks like, in a few numbers: its cubes, its height, its colours.
const signature = ({ cubes }) =>
  [
    cubes.length,
    Math.max(...cubes.map((c) => c.y + c.s)),
    [...new Set(cubes.map((c) => c.c))].sort().join(),
  ].join('|');

describe('designed buildings', () => {
  it('are street structure types every civilization builds', () => {
    for (const kind of DESIGNED_TYPES) {
      expect(STRUCTURE_TYPES).toContain(kind);
      for (const civ of [0, 1, 2, 3, 5]) expect(structureTypesFor(civ)).toContain(kind);
    }
  });

  it('are never the same twice: each lot gets a design of its own', () => {
    const lot = { x: 2, y: 3, w: 4, h: 3.5 };
    for (const kind of DESIGNED_TYPES) {
      if (!fitsLot(kind, lot)) continue;
      const seen = new Set();
      for (let k = 0; k < 40; k++)
        seen.add(signature(buildStructure(kind, lot, `design:${k}`, { front: 's' })));
      expect(seen.size, kind).toBeGreaterThan(25);
    }
  });

  it('run from a low hall to a skyscraper well over 30 storeys', () => {
    const lot = { x: 0, y: 0, w: 5, h: 5 };
    const tops = [];
    for (let k = 0; k < 60; k++)
      tops.push(
        Math.max(
          ...buildStructure('officeTower', lot, `tall:${k}`, { front: 'n' }).cubes.map((c) => c.y + c.s),
        ),
      );
    expect(Math.max(...tops)).toBeGreaterThan(30);
    expect(Math.min(...tops)).toBeLessThan(20);
  });
});
