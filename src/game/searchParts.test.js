import { describe, it, expect } from 'vitest';
import { W, H, NAMES } from './world.js';
import { ORIGINAL, realmKey, buildView } from './realms.js';
import { civLevel } from './civilization.js';
import { partSteps, streetBuilt, tally } from './searchParts.js';
import { streetStructures } from './structures.js';
import { streetRoads } from './roads.js';

const START = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 23, y: 12 },
];
const PLANET = START.slice(0, 3).concat({ x: 25, y: 0 }); // Type I
const STREET = PLANET.concat({ x: 12, y: 13 }); // with an interchange and a subway
const realmParts = (view, key, civ) => {
  const { add, list } = tally();
  for (const step of partSteps(view, key, civ, streetBuilt(view, civ))) step(add);
  return list();
};
const at = (path, civ) => {
  const realms = civ === undefined ? {} : { [realmKey(ORIGINAL, path)]: { civ } };
  const world = { root: ORIGINAL, small: true, multiverses: [ORIGINAL], realms, views: {}, path };
  const view = buildView(world, ORIGINAL, path);
  const level = civLevel(ORIGINAL, path, realms);
  return { view, level, parts: realmParts(view, realmKey(ORIGINAL, path), level) };
};
const named = (parts) => new Map(parts.map((p) => [p.name, p]));

describe('everything in a realm, by kind', () => {
  it('counts every tile of the ground once', () => {
    const { view, parts } = at(PLANET);
    const byName = named(parts);
    const hills = view.g.filter((c) => (c.label || c.n) === NAMES.hills);
    expect(byName.get('Hills').count).toBe(hills.length);
  });

  it('lists a city street down to its fountains, lamps, crossings and signs', () => {
    const { view, level, parts } = at(STREET);
    const byName = named(parts);
    for (const name of [
      'Fountain',
      'Street lamp',
      'Zebra crossing',
      'Sidewalk',
      'Junction',
      'Highway ramp',
      'Palm tree',
      'Canal',
    ])
      expect(byName.has(name), name).toBe(true);
    // lamps and benches stand only in a town's parks (urbanParks.js), which a small planet of the old kind has none of
    for (const name of ['Bench', 'Park lamp']) expect(byName.has(name), name).toBe(false);
    expect([...byName.keys()].some((n) => n.startsWith('Highway sign'))).toBe(true);
    expect([...byName.keys()].some((n) => /Line \d+$/.test(n))).toBe(true);
    const lamps = streetRoads(view.g, view.seed).parts.filter((p) => p.name === 'Street lamp');
    expect(byName.get('Street lamp').count).toBe(lamps.length);
    const kinds = new Set(streetStructures(view.g, view.seed, level).structures.map((s) => s.kind));
    const buildings = parts.filter((p) => p.also === 'building' && p.name !== 'Building');
    expect(buildings.length).toBe(kinds.size); // every kind of building standing there
  });

  it('gives each a tile on the map, or none when it hangs in the sky, and a count', () => {
    for (const path of [[], START.slice(0, 1), START.slice(0, 2), START.slice(0, 3), START, PLANET, STREET])
      for (const p of at(path).parts) {
        expect(p.count, p.name).toBeGreaterThan(0);
        expect(p.name).not.toMatch(/undefined|null/);
        if (!p.tile) continue;
        expect(Number.isInteger(p.tile.x) && p.tile.x >= 0 && p.tile.x < W, p.name).toBe(true);
        expect(Number.isInteger(p.tile.y) && p.tile.y >= 0 && p.tile.y < H, p.name).toBe(true);
      }
  });

  it('finds what the most advanced civilizations build on every layer', () => {
    const wanted = [
      [[], ['Lattice link', 'Wormhole', 'Bubble universe']],
      [START.slice(0, 1), ['Star-gate', 'Quasar']],
      [START.slice(0, 2), ['Ringworld', 'Star in a Dyson sphere', 'Star fleet']],
      [START.slice(0, 3), ['Dyson swarm', 'Dyson sphere', 'Space station', 'Comet']],
      [START, ['Flagship', 'Escort warship', 'Space elevator', 'Hovering city', 'Satellite', 'City']],
    ];
    for (const [path, names] of wanted) {
      const byName = named(at(path, 5).parts);
      for (const name of names) expect(byName.has(name), name).toBe(true);
    }
  });

  it('lists nothing built in a natural realm', () => {
    const names = [...named(at(START, 'natural').parts).keys()];
    expect(names).not.toContain('City');
    expect(names).not.toContain('Satellite');
  });
});
