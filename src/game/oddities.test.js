import { describe, it, expect } from 'vitest';
import { gen, W, H } from './world.js';
import { ODD, habitatOf, bandWorldOf } from './oddities.js';
import { canEnter } from './realms.js';

const maps = (L, n = 200) => Array.from({ length: n }, (_, i) => gen(L, `odd${L}/${i}`));
const START = [
  [5, 'root', 12, 8],
  [4, '12,8', 25, 14],
  [3, '12,8/25,14', 19, 9],
  [2, '12,8/25,14/19,9', 23, 12],
];

describe('hidden realms, anomalies and megastructures (oddities.js)', () => {
  it('turns up on every space layer, hidden realms enterable, anomalies not', () => {
    for (const L of [2, 3, 4, 5]) {
      const odd = maps(L)
        .flat()
        .filter((c) => c.kind);
      expect(odd.some((c) => c.kind === 'secret')).toBe(true);
      expect(odd.some((c) => c.kind === 'anomaly')).toBe(true);
      for (const c of odd) expect(canEnter(c)).toBe(c.kind === 'secret' || c.kind === 'dyson');
    }
  });

  it('keeps clear of the middle of a map, so the starting path is as it was', () => {
    for (const [L, key, x, y] of START) expect(gen(L, key)[y * W + x].kind).toBeUndefined();
    for (const L of [2, 3, 4, 5])
      maps(L, 60).forEach((g) =>
        g.forEach((c, i) => {
          if (!c.kind || c.kind === 'band') return;
          expect(Math.hypot((i % W) + 0.5 - W / 2, Math.floor(i / W) + 0.5 - H / 2)).toBeGreaterThan(6);
        }),
      );
  });

  it('cages some stars in Dyson spheres and builds habitats and band worlds in star systems', () => {
    expect(
      maps(3)
        .flat()
        .some((c) => c.n === ODD.dyson),
    ).toBe(true);
    const systems = maps(2).flat();
    expect(systems.some((c) => c.n === ODD.habitat)).toBe(true);
    expect(systems.some((c) => c.n === ODD.band)).toBe(true);
  });

  it('makes habitats in three sizes, some twinned, and band worlds as wide as an orbit or close in', () => {
    const habitats = Array.from({ length: 200 }, (_, i) => habitatOf('s' + i, 3, 4));
    expect(new Set(habitats.map((h) => h.scale))).toEqual(new Set(['station', 'colony', 'giant']));
    expect(habitats.some((h) => h.twin)).toBe(true);
    habitats.forEach((h) => expect(h.length).toBeGreaterThan(h.radius * 2.9));
    const bands = Array.from({ length: 400 }, (_, i) => bandWorldOf('b' + i)).filter(Boolean);
    expect(new Set(bands.map((b) => b.kind))).toEqual(new Set(['inner', 'orbit']));
    expect(habitatOf('s1', 3, 4)).toEqual(habitatOf('s1', 3, 4)); // seeded: the same on every visit
  });
});
