import { describe, it, expect } from 'vitest';
import { gen, NAMES, W } from './world.js';
import { planetCities } from './planetTypes.js';
import { civSites, civOrbiters, orbitalRing, hoverCities, warships } from './planetCiv.js';

const KEY = 'civ/planet';
const g = gen(1, KEY);

describe('planet civilization sites', () => {
  it('builds nothing before Type I, then more bases and spaceports the more advanced', () => {
    expect(civSites(g, KEY, 0)).toEqual({ bases: [], ports: [] });
    const one = civSites(g, KEY, 1),
      three = civSites(g, KEY, 3);
    expect(one.bases.length).toBeGreaterThan(0);
    expect(one.ports.length).toBeGreaterThan(0);
    expect(three.bases.length).toBeGreaterThan(one.bases.length);
    expect(three.ports.length).toBeGreaterThan(one.ports.length);
  });

  it('puts bases on hills or forest and spaceports on coasts or open land, never on a city or each other', () => {
    const city = planetCities(g, KEY, 3);
    const { bases, ports } = civSites(g, KEY, 3, city);
    for (const b of bases) expect([NAMES.hills, NAMES.forest]).toContain(g[b.y * W + b.x].n);
    for (const p of ports) expect([NAMES.sand, NAMES.forest, NAMES.hills]).toContain(g[p.y * W + p.x].n);
    const tiles = [...city, ...bases, ...ports].map((t) => t.y * W + t.x);
    expect(new Set(tiles).size).toBe(tiles.length);
  });

  it('is the same every visit', () => {
    expect(civSites(g, KEY, 2)).toEqual(civSites(g, KEY, 2));
  });
});

describe('planet civilization in the sky', () => {
  it('puts satellites and a habitat wheel up from Type I and stations from Type II, outside the atmosphere', () => {
    expect(civOrbiters(KEY, 0)).toEqual([]);
    expect(
      civOrbiters(KEY, 1)
        .filter((o) => o.kind !== 'satellite')
        .map((o) => o.kind),
    ).toEqual(['habitat']);
    expect(civOrbiters(KEY, 2).some((o) => o.kind === 'station')).toBe(true);
    for (const o of civOrbiters(KEY, 4)) expect(o.radius).toBeGreaterThan(1.3);
  });

  it('builds the orbital ring and hovering cities from Type II, warships from Type III', () => {
    expect(orbitalRing(KEY, 1)).toBeNull();
    expect(orbitalRing(KEY, 2).elevators).toHaveLength(4);
    expect(orbitalRing(KEY, 3).elevators).toHaveLength(6);
    expect(hoverCities(KEY, 1)).toEqual([]);
    expect(hoverCities(KEY, 2)).toHaveLength(2);
    expect(warships(KEY, 2)).toEqual([]);
    expect(warships(KEY, 3)).toHaveLength(1);
    expect(warships(KEY, 3)[0].length).toBeGreaterThanOrEqual(2); // as long as the planet is wide (2 radii)
    expect(warships(KEY, 5).length).toBeGreaterThan(warships(KEY, 4).length);
  });
});
