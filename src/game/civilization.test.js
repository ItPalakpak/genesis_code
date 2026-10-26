import { describe, it, expect } from 'vitest';
import { KARDASHEV, NATURAL, civLevel, civLabel, civAbout } from './civilization.js';
import { ORIGINAL } from './realms.js';

const tile = (i, k) => ({ x: (i * 7 + k * 3) % 40, y: (i * 5 + k) % 26 });
const pathOf = (i, depth) => Array.from({ length: depth }, (_, k) => tile(i, k));
// planets across many multiverses (a multiverse's own roll is shared by everything in it)
const planetLevels = (n) => Array.from({ length: n }, (_, i) => civLevel('mv' + (i % 300), pathOf(i, 4)));

describe('civilization levels', () => {
  it('names six levels, Type 0 to Type V, and describes each and the natural state', () => {
    expect(KARDASHEV.map((k) => k.type)).toEqual([
      'Type 0',
      'Type I',
      'Type II',
      'Type III',
      'Type IV',
      'Type V',
    ]);
    expect(civLabel(2)).toBe('Type II · stellar civilization');
    expect(civLabel(null)).toBe('No civilization · natural');
    for (const level of [0, 1, 2, 3, 4, 5]) expect(civAbout(level).length).toBeGreaterThan(30);
    expect(civAbout(null)).toBe(NATURAL.about);
  });

  it('is the same every time for the same realm', () => {
    expect(civLevel(ORIGINAL, pathOf(3, 4))).toBe(civLevel(ORIGINAL, pathOf(3, 4)));
  });

  it('leaves many realms natural, with no civilization at all', () => {
    const levels = planetLevels(3000);
    const natural = levels.filter((l) => l === null).length / levels.length;
    expect(natural).toBeGreaterThan(0.2);
    expect(natural).toBeLessThan(0.6);
  });

  it('is natural only where everything round it is natural; otherwise at least as advanced as its parent', () => {
    for (let i = 0; i < 400; i++)
      for (let depth = 1; depth <= 5; depth++) {
        const root = 'mv' + (i % 50);
        const parent = civLevel(root, pathOf(i, depth - 1)),
          child = civLevel(root, pathOf(i, depth));
        if (parent !== null) expect(child).toBeGreaterThanOrEqual(parent);
      }
    for (let i = 0; i < 200; i++)
      expect(civLevel('mv' + i, pathOf(i, 5))).toBe(civLevel('mv' + i, pathOf(i, 4)));
  });

  it('makes advanced civilizations rarer the further they reach', () => {
    const count = Array(6).fill(0);
    for (const level of planetLevels(3000)) if (level !== null) count[level]++;
    expect(count[1]).toBeGreaterThan(count[2]);
    expect(count[2]).toBeGreaterThan(count[5]);
    expect(count.every((n) => n > 0)).toBe(true);
  });

  it('only lets a realm roll up to the level it can host on its own', () => {
    for (let i = 0; i < 500; i++) expect([null, 5]).toContain(civLevel('mv' + i, [])); // a multiverse is natural or Type V
  });
});
