import { describe, it, expect } from 'vitest';
import { gen, NAMES, W, H } from './world.js';
import { streetLook, dressStreet, streetBoats } from './streetLook.js';
import { plainLook, streetLandscape } from './space.js';
import { PLANET_TYPES } from './planetTypes.js';

const KEY = 'st/look';
const g = gen(0, KEY);
const share = (cells, n) => cells.filter((c) => c.n === n).length / cells.length;

describe('streetLook', () => {
  it('follows the tile on an earthlike planet', () => {
    expect(streetLook(KEY, 'earthlike', NAMES.ice).biome).toBe('snowy');
    expect(streetLook(KEY, 'earthlike', NAMES.mtn).biome).toBe('alpine');
    expect(streetLook(KEY, 'earthlike', NAMES.ocean).biome).toBe('beach');
    expect(['temperate', 'tropical']).toContain(streetLook(KEY, 'earthlike', NAMES.forest).biome);
    expect(streetLook(KEY, 'earthlike', NAMES.ocean).sea).toBe(true);
    expect(streetLook(KEY, 'earthlike', NAMES.sand).shore).toMatch(/^[wens]$/);
  });

  it("follows a typed planet's biome and colours, whatever the tile", () => {
    const lava = streetLook(KEY, 'volcanic', NAMES.forest);
    expect(lava.biome).toBe('volcanic');
    expect(lava.trees).toEqual([]);
    expect(lava.water).toBe(PLANET_TYPES.volcanic.colours[NAMES.ocean][0]);
    expect(lava.sky).toBe(parseInt(PLANET_TYPES.volcanic.sky.slice(1), 16));
    expect(streetLook(KEY, 'desert', NAMES.hills).biome).toBe('desert');
    expect(streetLook(KEY, 'crystal', NAMES.hills).biome).toBe('crystal');
  });

  it('falls back to the plain biome with no planet to ask', () => {
    expect(streetLook(KEY).biome).toBe(plainLook(KEY).biome);
  });
});

describe('dressStreet', () => {
  it('turns a street on an ocean tile into mostly open sea, keeping some islets and piers', () => {
    const look = streetLook(KEY, 'earthlike', NAMES.ocean);
    const sea = dressStreet(g, KEY, look);
    expect(share(sea, NAMES.water)).toBeGreaterThan(0.5);
    expect(sea.filter((c) => c.label === 'open sea').length).toBeGreaterThan(0);
    expect(share(sea, NAMES.bld) + share(sea, NAMES.grass)).toBeGreaterThan(0);
    expect(sea).toHaveLength(W * H);
  });

  it('labels a lava world sea as a lava sea', () => {
    const sea = dressStreet(g, KEY, streetLook(KEY, 'volcanic', NAMES.ocean));
    expect(sea.some((c) => c.label === 'lava sea')).toBe(true);
  });

  it('brings the sea in on one side only for a shore street', () => {
    const look = { ...streetLook(KEY, 'earthlike', NAMES.sand), shore: 'w' };
    const shore = dressStreet(g, KEY, look);
    const seaAt = (x0, x1) =>
      shore.filter((c, i) => i % W >= x0 && i % W < x1 && c.label === look.seaLabel).length;
    expect(seaAt(0, 5)).toBeGreaterThan(0);
    expect(seaAt(W - 10, W)).toBe(0);
  });

  it('leaves an inland earthlike street the same apart from its parks', () => {
    const look = streetLook(KEY, 'earthlike', NAMES.hills);
    dressStreet(g, KEY, look).forEach((c, i) => {
      expect(c.n).toBe(g[i].n);
      if (c.n !== NAMES.grass) expect(c).toEqual(g[i]);
    });
  });

  it('colours canals in the planet liquid on a typed world', () => {
    const look = streetLook(KEY, 'toxic', NAMES.hills);
    const canals = dressStreet(g, KEY, look).filter((c) => c.n === NAMES.water);
    expect(canals.length).toBeGreaterThan(0);
    expect(canals.every((c) => c.c === look.water)).toBe(true);
  });
});

describe('sea surroundings', () => {
  it('puts boats only on open water, and only on sea or shore streets', () => {
    const look = streetLook(KEY, 'earthlike', NAMES.ocean);
    const sea = dressStreet(g, KEY, look);
    for (const b of streetBoats(sea, KEY, look)) expect(sea[b.y * W + b.x].label).toBe('open sea');
    const inland = streetLook(KEY, 'earthlike', NAMES.hills);
    expect(streetBoats(dressStreet(g, KEY, inland), KEY, inland)).toEqual([]);
  });

  it('surrounds a sea street with water instead of hills', () => {
    const sea = streetLandscape(KEY, undefined, streetLook(KEY, 'earthlike', NAMES.ocean));
    const land = streetLandscape(KEY, undefined, streetLook(KEY, 'earthlike', NAMES.hills));
    expect(share(sea, NAMES.water)).toBeGreaterThan(0.6);
    expect(share(land, NAMES.water)).toBeLessThan(share(sea, NAMES.water));
  });
});
