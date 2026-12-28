// The land of a street: 11 × 11 cells of 40 × 26 tiles, laid out planet-wide (world.js SPAN).
import { describe, it, expect } from 'vitest';
import {
  W,
  H,
  NAMES,
  SPAN,
  MIDDLE,
  gen,
  streetFrame,
  mapTileAt,
  topRow,
  planetCityClusters,
} from './world.js';
import { ORIGINAL, buildView, homeStep, placeKey, parseKey, seedKey } from './realms.js';
import { streetHighways, planetInterchanges } from './highways.js';
import { planetAirports } from './airports.js';
import { getPlanetSea } from './coastalLine.js';

const world = { root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {} };
const pathOf = (...steps) => steps.map(([x, y]) => ({ x, y }));
const STAR = pathOf([12, 8], [25, 14], [19, 9]);
const TOWNS = STAR.concat({ x: 25, y: 0 }); // Type I
const WILDS = STAR.concat({ x: 23, y: 12 }); // natural
const viewAt = (planet, x, y, i, j) => buildView(world, ORIGINAL, planet.concat({ x, y, i, j }));
const baseOf = (view) => streetFrame(view.seed).base;

describe('the land of a street', () => {
  it('is between one and two square kilometres', () => {
    const km2 = (SPAN * W * 3 * (SPAN * H * 3)) / 1e6;
    expect(km2).toBeGreaterThan(1);
    expect(km2).toBeLessThan(2);
  });

  it('has the kind of land its tile shows on the planet in its middle, and mostly round it', () => {
    const planet = seedKey({}, ORIGINAL, WILDS);
    const { planetG } = getPlanetSea(planet, W * W);
    for (let k = 0; k < 30; k++) {
      const [x, y] = [(k * 7) % W, 3 + ((k * 5) % 20)];
      const base = baseOf(viewAt(WILDS, x, y));
      const land = getPlanetSea(base, W * W).planetG;
      const cells = land.filter((_, i) => {
        const tile = mapTileAt(base, (i % W) * W, (Math.floor(i / W) + topRow(base)) * H);
        return tile.x === x && tile.y === y;
      });
      expect(cells).toHaveLength(SPAN * SPAN);
      const shown = planetG[y * W + x].n;
      expect(viewAt(WILDS, x, y).look.sea === true).toBe(shown === NAMES.ocean);
      if (shown === NAMES.ocean) expect(cells.filter((c) => c.n === shown).length).toBeGreaterThan(SPAN * 4);
    }
  }, 30000); // builds 60 streets

  it('runs on across the edge into the next street, the same from both sides', () => {
    let [same, all] = [0, 0];
    for (const [planet, x, y] of [
      [TOWNS, 12, 13],
      [TOWNS, 27, 9],
      [WILDS, 20, 10],
      [WILDS, 8, 7],
    ])
      for (const j of [1, 6, 9]) {
        const [mine, theirs] = [viewAt(planet, x, y, SPAN, j), viewAt(planet, x + 1, y, 0, j)];
        expect(mine.name).toBe(theirs.name); // it is the next street's land
        mine.g.forEach((cell, i) => {
          all++;
          same += cell.n === theirs.g[i].n;
        });
      }
    expect(same / all).toBeGreaterThan(0.99);
  }, 30000);

  it('goes round the globe, and stops at the poles', () => {
    expect(homeStep({ x: 39, y: 5, i: SPAN, j: 0 })).toEqual({ x: 0, y: 5, i: 0, j: 0 });
    expect(homeStep({ x: 0, y: 5, i: -1, j: MIDDLE })).toEqual({ x: 39, y: 5, i: SPAN - 1, j: MIDDLE });
    expect(homeStep({ x: 3, y: 4, i: MIDDLE, j: MIDDLE })).toEqual({ x: 3, y: 4 });
  });

  it('keeps the street name everywhere, its people in the middle, and a key for every cell', () => {
    const middle = viewAt(TOWNS, 12, 13);
    const corner = viewAt(TOWNS, 12, 13, 0, 0);
    expect(corner.name).toBe(middle.name);
    expect(corner.fac.map((f) => f.n)).toEqual(middle.fac.map((f) => f.n));
    expect(corner.npcs[0].name).not.toBe(middle.npcs[0].name);
    const key = placeKey(ORIGINAL, TOWNS.concat({ x: 12, y: 13, i: 0, j: 3 }));
    expect(key).toBe('12,8/25,14/19,9/25,0/12,13~0,3');
    expect(parseKey(key).path.at(-1)).toEqual({ x: 12, y: 13, i: 0, j: 3 });
    expect(placeKey(ORIGINAL, TOWNS.concat({ x: 12, y: 13 }))).toBe('12,8/25,14/19,9/25,0/12,13'); // as in old saves
  });
});

describe('what is built on the wide land', () => {
  // streets of one Type I planet
  const streets = Array.from({ length: 24 }, (_, k) => viewAt(TOWNS, (k * 7) % W, 3 + ((k * 5) % 20)));

  it('has cities, airports and interchanges, each planned the same by the streets round it', () => {
    let [cities, airports, crossings] = [0, 0, 0];
    for (const view of streets) {
      const base = baseOf(view);
      const at = streetFrame(view.seed);
      const home = mapTileAt(base, at.gx0, at.gy0);
      const isMine = (gx, gy) => {
        const t = mapTileAt(base, gx, gy);
        return t.x === home.x && t.y === home.y;
      };
      cities += planetCityClusters(gen(1, base), base, 1).length;
      const own = planetAirports(base).filter((a) => isMine(a.gx + a.w / 2, a.gy + a.h / 2));
      airports += own.length;
      expect(own.length).toBeLessThanOrEqual(1);
      crossings += planetInterchanges(base, 1).filter((c) => isMine(c.cx, c.cy)).length;
      const nextDoor = baseOf(viewAt(TOWNS, (home.x + 1) % W, home.y));
      for (const a of own)
        expect(planetAirports(nextDoor).some((b) => b.gx === a.gx && b.gy === a.gy)).toBe(true);
    }
    expect(cities).toBeGreaterThan(24);
    expect(airports).toBeGreaterThan(0);
    expect(crossings).toBeGreaterThan(0);
  }, 30000); // plans the land round 25 streets

  it('is ready in good time, also in the mountains', () => {
    for (const view of streets) streetHighways(view.g, view.seed, 1);
    const from = performance.now();
    viewAt(TOWNS, 15, 17); // a street whose range took 15 s to plan as one piece
    expect(performance.now() - from).toBeLessThan(5000);
  });
});
