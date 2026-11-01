import { describe, it, expect } from 'vitest';
import { gen, NAMES, P } from './world.js';
import { PLANET_TYPES, PLANET_TYPE_NAMES, planetType, tintPlanet, oceanTileMode } from './planetTypes.js';
import { ORIGINAL, buildView } from './realms.js';
import { withPeaks } from './space.js';

const PLANET_TILES = [NAMES.ocean, NAMES.sand, NAMES.forest, NAMES.hills, NAMES.mtn, NAMES.ice];
const hex = /^#[0-9a-f]{6}$/i;

describe('planet types', () => {
  it('each give a colour for every planet tile, an air, clouds and a sky', () => {
    for (const type of Object.values(PLANET_TYPES)) {
      for (const n of PLANET_TILES) {
        expect(type.colours[n].length).toBeGreaterThan(0);
        for (const c of type.colours[n]) expect(c).toMatch(hex);
      }
      expect(type.air).toMatch(hex);
      expect(type.sky).toMatch(hex);
      expect(type.clouds[0]).toMatch(hex);
      expect(type.clouds[1]).toBeGreaterThan(0);
    }
  });

  it('picks every type across many planets, earthlike most often', () => {
    const count = Object.fromEntries(PLANET_TYPE_NAMES.map((n) => [n, 0]));
    for (let i = 0; i < 2000; i++) count[planetType('p' + i)]++;
    for (const n of PLANET_TYPE_NAMES) expect(count[n]).toBeGreaterThan(0);
    for (const n of PLANET_TYPE_NAMES)
      if (n !== 'earthlike') expect(count.earthlike).toBeGreaterThan(count[n]);
    expect(planetType('same')).toBe(planetType('same'));
  });
});

describe('tintPlanet', () => {
  const g = gen(1, 'planet-test');

  it('leaves an earthlike planet exactly as generated', () => {
    expect(tintPlanet(g, 'earthlike')).toEqual(g);
  });

  it('recolours every tile from the type palette and labels a volcanic ocean as a lava sea', () => {
    const t = tintPlanet(g, 'volcanic');
    t.forEach((cell, i) => {
      expect(cell.n).toBe(g[i].n);
      expect(PLANET_TYPES.volcanic.colours[cell.n]).toContain(cell.c);
    });
    const sea = t.find((c) => c.n === NAMES.ocean);
    expect(sea.label).toBe('lava sea');
  });

  it('floods an ocean world: no coast-turned-forest left, mountains stay as islands', () => {
    const t = tintPlanet(g, 'ocean');
    const share = (cells, n) => cells.filter((c) => c.n === n).length / cells.length;
    expect(share(t, NAMES.ocean)).toBeGreaterThan(share(g, NAMES.ocean));
    expect(share(t, NAMES.forest)).toBe(0);
    expect(share(t, NAMES.mtn)).toBe(share(g, NAMES.mtn));
  });

  it('leaves tiles of other kinds alone', () => {
    const odd = [
      { c: '#123456', n: 'erased', erased: true },
      { c: P.planet[0], n: NAMES.planet },
    ];
    expect(tintPlanet(odd, 'toxic')).toEqual(odd);
  });

  it('is what buildView gives a planet', () => {
    const world = { root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {}, path: [] };
    const path = [
      { x: 12, y: 8 },
      { x: 25, y: 14 },
      { x: 19, y: 9 },
      { x: 23, y: 12 },
    ];
    const view = buildView(world, ORIGINAL, path);
    const key = '12,8/25,14/19,9/23,12';
    expect(view.g).toEqual(withPeaks(tintPlanet(gen(1, key), planetType(key)), key));
  });
});

describe('oceanTileMode', () => {
  const g = gen(1, 'planet-ocean-mode');

  it('identifies land tiles as land', () => {
    const landIdx = g.findIndex((c) => c.n !== NAMES.ocean);
    expect(landIdx).toBeGreaterThanOrEqual(0);
    expect(oceanTileMode(g, landIdx % 40, Math.floor(landIdx / 40), 'test', 1)).toBe('land');
  });

  it('classifies ocean tiles on natural worlds only as open or abyss', () => {
    const modes = new Set();
    g.forEach((c, i) => {
      if (c.n === NAMES.ocean) {
        modes.add(oceanTileMode(g, i % 40, Math.floor(i / 40), 'test', 0));
      }
    });
    expect(modes.has('open')).toBe(true);
    for (const m of modes) expect(['open', 'abyss']).toContain(m);
    expect(modes.has('floating')).toBe(false);
    expect(modes.has('underwater')).toBe(false);
  });

  it('spawns floating cities for Type I and underwater cities for Type II+', () => {
    const modes1 = new Set();
    const modes2 = new Set();
    g.forEach((c, i) => {
      if (c.n === NAMES.ocean) {
        modes1.add(oceanTileMode(g, i % 40, Math.floor(i / 40), 'test', 1));
        modes2.add(oceanTileMode(g, i % 40, Math.floor(i / 40), 'test', 2));
      }
    });
    expect(modes1.has('floating')).toBe(true);
    expect(modes1.has('underwater')).toBe(false);
    expect(modes2.has('underwater')).toBe(true);
  });
});
