import { describe, it, expect } from 'vitest';
import { gen, NAMES, W, MIDDLE, liquidOf } from './world.js';
import { PLANET_TYPES, planetType, tintPlanet } from './planetTypes.js';
import { ORIGINAL, buildView } from './realms.js';
import { onWater } from './figure.js';
import { tileCost } from './paths.js';
import { clearSpot, obstacles } from './obstacles.js';
import { stepMotion } from './behaviour.js';
import { makeStreet, lookInto } from './street.js';
import { streetBoats, streetLook, openSeaStreet } from './streetLook.js';

// the first planet of each type in the starting star system (any tile of a system map can be entered as a planet)
const SYS = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
];
const planetKey = (tile) =>
  SYS.concat(tile)
    .map((t) => t.x + ',' + t.y)
    .join('/');
const PLANETS = {};
for (let i = 0; i < W * 26 && Object.keys(PLANETS).length < 4; i++) {
  const tile = { x: i % W, y: Math.floor(i / W) };
  const type = planetType(planetKey(tile));
  if (['volcanic', 'toxic', 'ice', 'earthlike'].includes(type)) PLANETS[type] ??= tile;
}
const world = () => ({ root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {}, path: [] });
const view = (path) => buildView(world(), ORIGINAL, path);
// every street on the planet's coast and sea tiles that has liquid in it
const wetStreets = (type) => {
  const planet = SYS.concat(PLANETS[type]);
  const g = view(planet).g;
  const tiles = g
    .map((c, i) => ({ c, x: i % W, y: Math.floor(i / W) }))
    .filter(({ c }) => c.n === NAMES.sand || c.n === NAMES.ocean)
    .slice(0, 6);
  return tiles.map(({ x, y }) => view(planet.concat({ x, y }))).filter((v) => v.g.some((c) => liquidOf(c)));
};
const SWIMMER = { swim: true }; // stepMotion only asks whether someone swims

describe('planet liquids', () => {
  it('fill seas with water, lava, acid or ice by planet type', () => {
    expect(Object.keys(PLANETS).sort()).toEqual(['earthlike', 'ice', 'toxic', 'volcanic']);
    expect(PLANET_TYPES.volcanic.liquid).toBe('lava');
    expect(PLANET_TYPES.toxic.liquid).toBe('acid');
    expect(PLANET_TYPES.ice.liquid).toBe('ice');
    for (const type of ['earthlike', 'desert', 'jungle', 'ocean', 'crystal'])
      expect(PLANET_TYPES[type].liquid).toBeUndefined();
  });

  it('tag every ocean tile of a lava, acid or ice planet, so nobody rows across it', () => {
    const g = gen(1, 'planet-liquids');
    for (const [type, liquid] of [
      ['volcanic', 'lava'],
      ['toxic', 'acid'],
      ['ice', 'ice'],
    ])
      for (const cell of tintPlanet(g, type).filter((c) => c.n === NAMES.ocean)) {
        expect(liquidOf(cell)).toBe(liquid);
        expect(onWater(cell)).toBe(false);
      }
    for (const cell of tintPlanet(g, 'earthlike').filter((c) => c.n === NAMES.ocean))
      expect(onWater(cell)).toBe(true);
  });
});

describe('liquids on streets', () => {
  it('keep everyone out of lava and acid: no boats, no wading, nobody starts in it', () => {
    for (const type of ['volcanic', 'toxic']) {
      const streets = wetStreets(type);
      expect(streets.length).toBeGreaterThan(0);
      for (const v of streets) {
        const solid = obstacles(v);
        v.g.forEach((cell, i) => {
          if (cell.n !== NAMES.water) return;
          expect(liquidOf(cell)).toBe(PLANET_TYPES[type].liquid);
          expect(onWater(cell)).toBe(false);
          expect(solid.has(i)).toBe(true);
          expect(tileCost(v, i, 'walk')).toBe(Infinity);
          expect(tileCost(v, i, 'fly')).toBe(1); // flyers still cross
        });
        for (const npc of v.npcs) expect(liquidOf(v.g[npc.y * W + npc.x])).toBeNull();
        expect(streetBoats(v.g, v.seed, v.look)).toEqual([]);
      }
    }
  });

  it('let people walk on a frozen sea, drawn in ice, without a boat', () => {
    const streets = wetStreets('ice');
    expect(streets.length).toBeGreaterThan(0);
    for (const v of streets)
      v.g.forEach((cell, i) => {
        if (cell.n !== NAMES.water) return;
        expect(liquidOf(cell)).toBe('ice');
        expect(cell.c).toBe(v.look.peakColour);
        expect(tileCost(v, i, 'walk')).toBe(1);
        expect(stepMotion(SWIMMER, v.g[0], cell, 'walk')).toBe('walk');
      });
  });

  it('still float boats and swimmers on water', () => {
    const streets = wetStreets('earthlike');
    expect(streets.length).toBeGreaterThan(0);
    const water = streets
      .flatMap((v) => v.g.map((cell, i) => ({ v, cell, i })))
      .filter(({ cell }) => cell.n === NAMES.water);
    expect(water.length).toBeGreaterThan(0);
    for (const { v, cell, i } of water) {
      expect(onWater(cell)).toBe(true);
      expect(tileCost(v, i, 'walk')).toBeGreaterThan(1);
      expect(tileCost(v, i, 'walk')).toBeLessThan(Infinity);
    }
  });

  it('move someone standing in lava to the nearest safe tile', () => {
    const v = wetStreets('volcanic')[0];
    const i = v.g.findIndex((c) => liquidOf(c) === 'lava');
    const spot = clearSpot(v, i % W, Math.floor(i / W));
    expect(liquidOf(v.g[spot.y * W + spot.x])).toBeNull();
  });

  it('give an open lava or acid sea islets of cooled rock to stand on, and none on water', () => {
    for (const type of ['volcanic', 'toxic']) {
      const g = openSeaStreet('lava-sea', streetLook('lava-sea', type, NAMES.ocean, 'open'));
      expect(g.filter((c) => c.label === 'rock islet').length).toBeGreaterThan(20);
    }
    const water = openSeaStreet('lava-sea', streetLook('lava-sea', 'earthlike', NAMES.ocean, 'open'));
    expect(water.some((c) => c.label === 'rock islet')).toBe(false);
  });

  it('give everyone a save puts in lava a safe tile, as soon as their land is looked at', () => {
    const key = wetStreets('volcanic')[0].npcs[0].id.split('#')[0];
    const path = key.split('/').map((t) => ({ x: +t.split(',')[0], y: +t.split(',')[1] }));
    const street = makeStreet({ ...world(), views: {} }, ORIGINAL, path);
    const { g, origin } = street.cellAt(MIDDLE, MIDDLE);
    const lava = g.findIndex((c) => liquidOf(c) === 'lava');
    expect(lava).toBeGreaterThan(-1);
    for (const c of street.npcs)
      Object.assign(c, { x: origin[0] + (lava % W), y: origin[1] + Math.floor(lava / W) });
    lookInto(street, {});
    expect(street.npcs.every((c) => c.awake)).toBe(true);
    for (const c of street.npcs) expect(liquidOf(street.ground.cell(c.x, c.y))).toBeNull();
    expect(new Set(street.npcs.map((c) => c.x + ',' + c.y)).size).toBe(street.npcs.length);
  });
});
