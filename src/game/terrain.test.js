// The ground of real streets, built as the game builds them (buildView), on planets picked for what they have.
import { describe, it, expect } from 'vitest';
import { W, H, NAMES, liquidOf, cityStreetAt, MIDDLE, SPAN } from './world.js';
import { buildView, addRealm, seedKey, ORIGINAL } from './realms.js';
import { streetLift } from './mountainRoutes.js';
import { planetType, planetCityClusters } from './planetTypes.js';

const pathOf = (key) =>
  key.split('/').map((s) => ({ x: Number(s.split(',')[0]), y: Number(s.split(',')[1]) }));
const fresh = () => ({ small: true, realms: {}, views: {} });
const street = (key, world = fresh()) => buildView(world, ORIGINAL, pathOf(key));
const isSea = (view, cell) => cell.n === NAMES.water && cell.label === view.look.seaLabel;

const SHORES = '31,6/30,8/23,10/15,9'; // an earthlike planet
const WILD = '6,6/10,9/31,25/32,8'; // a natural one with mountains
const FLOODED = '17,10/2,25/17,4/27,7'; // an ocean world with 48 city tiles
const WOODS = '39,13/19,8/13,4/21,16'; // tropical and temperate woods side by side

describe('coastlines', () => {
  it('run on across the seam between a sea street and the land next door', () => {
    const world = fresh();
    const planet = buildView(world, ORIGINAL, pathOf(SHORES));
    let seams = 0;
    for (let y = 4; y < H - 4 && seams < 12; y++)
      for (let x = 0; x < W - 1 && seams < 12; x++) {
        const [a, b] = [planet.g[y * W + x], planet.g[y * W + x + 1]];
        if ((a.n === NAMES.ocean) === (b.n === NAMES.ocean)) continue;
        const [left, right] = [x, x + 1].map((px) => street(`${SHORES}/${px},${y}`, world));
        if ([left, right].some((v) => v.g.some((c) => c.tex || c.private))) continue; // a port is built, not natural
        seams++;
        let cut = 0;
        for (let k = 0; k < H; k++)
          if (isSea(left, left.g[k * W + W - 1]) !== isSea(right, right.g[k * W])) cut++;
        expect(cut, `${x},${y}`).toBeLessThanOrEqual(3); // a coast crossing the seam at a slant steps a tile or so
      }
    expect(seams).toBe(12);
  }, 20000);
});

describe('a road cut by the coast', () => {
  it('leaves beach only by the shore, not a strip of sand along its whole length', () => {
    const view = street('12,8/25,14/19,9/23,12/20,13'); // the starting planet: two trails run down to the sea here
    const beach = (x, y) => view.g[y * W + x]?.label === 'beach';
    let longest = 0;
    for (let y = 0; y < H; y++)
      for (let x = 0, run = 0; x < W; x++) {
        run = beach(x, y) ? run + 1 : 0;
        longest = Math.max(longest, run);
      }
    expect(longest).toBeGreaterThan(0);
    expect(longest).toBeLessThan(10);
  });
});

describe('mountain streets on a natural planet', () => {
  it('hold no ponds on their slopes', () => {
    const view = street(`${WILD}/38,20`);
    const lift = streetLift(view.seed);
    expect(lift).not.toBeNull();
    expect(view.g.filter((c, i) => lift[i] && liquidOf(c))).toEqual([]);
  });
});

describe('cities on an ocean world', () => {
  it('have their wide roads where the planet shows the cities, never under the sea', () => {
    const key = seedKey({}, ORIGINAL, pathOf(FLOODED));
    expect(planetType(key)).toBe('ocean');
    const { g } = buildView(fresh(), ORIGINAL, pathOf(FLOODED));
    const shown = new Set(planetCityClusters(g, key, 1).flatMap((c) => c.tiles.map((t) => t.y * W + t.x)));
    expect(shown.size).toBeGreaterThan(5);
    g.forEach((cell, i) => {
      const wide = cityStreetAt(key, (i % W) * W, Math.floor(i / W) * H);
      expect(wide, `tile ${i} ${cell.n}`).toBe(shown.has(i));
    });
  });
});

describe('the land between two biomes', () => {
  it('mixes across the seam instead of changing along a straight line', () => {
    const world = fresh();
    const [a, b] = ['28,3', '29,3'].map((t) => street(`${WOODS}/${t}`, world));
    expect(a.look.biome).not.toBe(b.look.biome);
    const parks = (view, look) =>
      view.g.filter((c) => c.n === NAMES.grass && !c.crop && look.park.includes(c.c)).length;
    expect(parks(a, a.look)).toBeGreaterThan(parks(a, b.look)); // each keeps its own colours…
    expect(parks(b, b.look)).toBeGreaterThan(parks(b, a.look));
    expect(parks(a, b.look) + parks(b, a.look)).toBeGreaterThan(0); // …but they reach into each other
  });
});

describe('arriving people', () => {
  it('each start on a tile of their own', () => {
    for (const key of ['10,13/7,15/21,10/28,19/37,20', `${SHORES}/22,21`, SHORES]) {
      const view = street(key);
      const here = view.npcs.filter((c) => !c.away).map((c) => c.x + ',' + c.y);
      expect(new Set(here).size, key).toBe(here.length);
    }
  });
});

describe('a realm added on a planet tile', () => {
  const planet = pathOf(SHORES);
  const added = (kind) => {
    const world = { realms: {}, views: {} };
    const { g } = buildView(world, ORIGINAL, planet);
    const i = g.findIndex((c, k) => c.n === NAMES.forest && k > 5 * W);
    const tile = { x: i % W, y: Math.floor(i / W) };
    addRealm(world, ORIGINAL, planet, tile, { name: 'New land', kind });
    return (di = 0, dj = 0) =>
      buildView(world, ORIGINAL, planet.concat({ ...tile, i: MIDDLE + di, j: MIDDLE + dj }));
  };

  it('is the kind of land it was made as', () => {
    const sea = added('ocean')();
    expect(sea.look.sea).toBe(true);
    expect(sea.g.some((c) => c.label === sea.look.seaLabel)).toBe(true);
    expect(added('ice')().look.biome).toBe('snowy');
    expect(added('mtn')().look.biome).toBe('alpine');
  });

  it('has a shore where it meets the land round it', () => {
    const at = added('ocean');
    expect(added('sand')().look.biome).toBe('beach');
    // out from the middle of an added sea to the land round it: open water, then a shore, then land
    const wet = Array.from({ length: SPAN }, (_, k) => at(0, k)).map(
      (v) => v.g.filter((c) => c.label === v.look.seaLabel).length / v.g.length,
    );
    expect(wet[0]).toBeGreaterThan(0.7);
    expect(Math.min(...wet)).toBeLessThan(0.2);
    expect(wet.some((share) => share > 0.05 && share < 0.95)).toBe(true);
  });
});
