import { describe, it, expect } from 'vitest';
import { KARDASHEV, civLevel, civLabel } from './civilization.js';
import { ORIGINAL } from './realms.js';

const tile = (i, k) => ({ x: (i * 7 + k * 3) % 40, y: (i * 5 + k) % 26 });
const pathOf = (i, depth) => Array.from({ length: depth }, (_, k) => tile(i, k));

describe('civilization levels', () => {
  it('names six levels, Type 0 to Type V', () => {
    expect(KARDASHEV.map((k) => k.type)).toEqual([
      'Type 0',
      'Type I',
      'Type II',
      'Type III',
      'Type IV',
      'Type V',
    ]);
    expect(civLabel(2)).toBe('Type II · stellar civilization');
  });

  it('is the same every time for the same realm', () => {
    expect(civLevel(ORIGINAL, pathOf(3, 4))).toBe(civLevel(ORIGINAL, pathOf(3, 4)));
  });

  it('never makes a realm less advanced than the realm around it, and a street matches its planet', () => {
    for (let i = 0; i < 400; i++)
      for (let depth = 1; depth <= 5; depth++)
        expect(civLevel(ORIGINAL, pathOf(i, depth))).toBeGreaterThanOrEqual(
          civLevel(ORIGINAL, pathOf(i, depth - 1)),
        );
    for (let i = 0; i < 200; i++)
      expect(civLevel(ORIGINAL, pathOf(i, 5))).toBe(civLevel(ORIGINAL, pathOf(i, 4)));
  });

  it('makes advanced civilizations rarer the further they reach', () => {
    const count = Array(6).fill(0);
    // planets across many multiverses (a multiverse's own roll is shared by everything in it)
    for (let i = 0; i < 3000; i++) count[civLevel('mv' + (i % 300), pathOf(i, 4))]++;
    expect(count[0]).toBeGreaterThan(count[1] / 2);
    expect(count[1]).toBeGreaterThan(count[2]);
    expect(count[2]).toBeGreaterThan(count[5]);
    expect(count.every((n) => n > 0)).toBe(true);
  });

  it('only lets a realm roll up to the level it can host on its own', () => {
    for (let i = 0; i < 500; i++) expect(civLevel(ORIGINAL, pathOf(i, 0))).not.toBe(1); // a multiverse is 0 or V
  });
});
