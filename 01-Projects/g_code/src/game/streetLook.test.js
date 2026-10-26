import { describe, it, expect } from 'vitest';
import { gen, NAMES, W, H, streetFrame, roadLane, roadAt, ROAD_EVERY_X, ROAD_EVERY_Y } from './world.js';
import { streetLook, dressStreet, streetBoats, seaField, wildStreet } from './streetLook.js';
import { streetRoads } from './roads.js';
import { plainLook, streetLandscape } from './space.js';
import { PLANET_TYPES, planetCities } from './planetTypes.js';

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

describe('seamless streets', () => {
  const PLANET = 'seam/planet';
  const at = (px, py) => `${PLANET}/${px},${py}`;
  const column = (g, x) => Array.from({ length: H }, (_, y) => g[y * W + x].n);
  const row = (g, y) => g.slice(y * W, (y + 1) * W).map((c) => c.n);
  // Share of matching tiles, leaving out spots where both are road: roads match by rule, not by a smooth layout.
  const agree = (a, b) => {
    const kept = a.map((n, i) => [n, b[i]]).filter(([p, q]) => p !== NAMES.road || q !== NAMES.road);
    return kept.filter(([p, q]) => p === q).length / Math.max(1, kept.length);
  };

  it('places each street as a window onto its planet, and keeps its own layout without a plain tile', () => {
    expect(streetFrame(at(3, 5))).toEqual({ base: PLANET, gx0: 3 * W, gy0: 5 * H, wrap: W * W });
    expect(streetFrame('seam/planet/3,5@x').wrap).toBe(0);
  });

  it('joins neighbouring streets edge to edge: east-west, north-south and across the date line', () => {
    const m = { col: 0, row: 0, ew: 0, ns: 0, wrap: 0, otherCol: 0, otherRow: 0 };
    const runs = 10;
    for (let py = 2; py < 2 + runs * 2; py += 2) {
      const g = gen(0, at(7, py)),
        other = gen(0, at(20, py + 7));
      m.col += agree(column(g, 18), column(g, 19)) / runs; // two neighbouring columns inside one street
      m.row += agree(row(g, 11), row(g, 12)) / runs;
      m.ew += agree(column(g, W - 1), column(gen(0, at(8, py)), 0)) / runs;
      m.ns += agree(row(g, H - 1), row(gen(0, at(7, py + 1)), 0)) / runs;
      m.wrap += agree(column(gen(0, at(W - 1, py)), W - 1), column(gen(0, at(0, py)), 0)) / runs;
      m.otherCol += agree(column(g, W - 1), column(other, 0)) / runs; // unrelated streets side by side
      m.otherRow += agree(row(g, H - 1), row(other, 0)) / runs;
    }
    // a seam looks like any two neighbouring columns (or rows) of one street, and unlike unrelated streets
    for (const seam of [m.ew, m.wrap]) {
      expect(seam).toBeGreaterThan(m.col - 0.1);
      expect(seam).toBeGreaterThan(m.otherCol + 0.2);
    }
    expect(m.ns).toBeGreaterThan(m.row - 0.1);
    expect(m.ns).toBeGreaterThan(m.otherRow + 0.2);
  });

  it('runs roads straight on from one street into the next', () => {
    const a = gen(0, at(7, 4)),
      b = gen(0, at(8, 4));
    for (let y = 0; y < H; y++)
      if (a[y * W + W - 1].n === NAMES.road && a[y * W + W - 2].n === NAMES.road)
        expect(b[y * W].n).toBe(NAMES.road); // an east-west road carries on
  });

  it('carries a coastline across the edge between a sea street and its land neighbour', () => {
    const planet = gen(1, PLANET);
    const sea = seaField(planet);
    let checked = 0;
    for (let py = 1; py < H - 1 && checked < 6; py++)
      for (let px = 0; px < W - 1 && checked < 6; px++) {
        if (planet[py * W + px].n !== NAMES.ocean || planet[py * W + px + 1].n === NAMES.ocean) continue;
        const look = (tile) => streetLook(at(px, py), 'earthlike', tile);
        const left = dressStreet(gen(0, at(px, py)), at(px, py), look(NAMES.ocean), sea);
        const right = dressStreet(gen(0, at(px + 1, py)), at(px + 1, py), look(NAMES.sand), sea);
        expect(agree(column(left, W - 1), column(right, 0))).toBeGreaterThan(0.6);
        expect(share(left, NAMES.water)).toBeGreaterThan(share(right, NAMES.water));
        checked++;
      }
    expect(checked).toBeGreaterThan(0);
  });

  it('fills a street deep inside an ocean with sea, keeping a few islets', () => {
    const planet = gen(1, PLANET);
    const sea = seaField(planet);
    const deep = planet.findIndex((c, i) => {
      const x = i % W,
        y = (i - x) / W;
      if (y < 1 || y > H - 2 || x < 1 || x > W - 2) return false;
      return [-1, 0, 1].every((dy) =>
        [-1, 0, 1].every((dx) => planet[(y + dy) * W + x + dx].n === NAMES.ocean),
      );
    });
    expect(deep).toBeGreaterThanOrEqual(0);
    const key = at(deep % W, Math.floor(deep / W));
    const street = dressStreet(gen(0, key), key, streetLook(key, 'earthlike', NAMES.ocean), sea);
    expect(share(street, NAMES.water)).toBeGreaterThan(0.75);
  });
});

describe('road widths', () => {
  // Lengths of the runs of consecutive numbers in a sorted list: [4, 5, 14, 15] → [2, 2].
  const runLengths = (list) => {
    const out = [];
    list.forEach((v, i) => (i && v === list[i - 1] + 1 ? out[out.length - 1]++ : out.push(1)));
    return out;
  };

  it('runs main roads four tiles wide and side streets two, across and down, the same in every street', () => {
    for (const key of ['seam/planet/3,5', 'seam/planet/17,20', 'seam/planet/39,0']) {
      const g = gen(0, key);
      const { gx0, gy0 } = streetFrame(key);
      const isRoad = (x, y) => g[y * W + x].n === NAMES.road;
      const roadCols = [...Array(W).keys()].filter((x) => [...Array(H).keys()].every((y) => isRoad(x, y)));
      const roadRows = [...Array(H).keys()].filter((y) => [...Array(W).keys()].every((x) => isRoad(x, y)));
      expect(roadCols.length).toBeGreaterThan(0);
      expect(roadRows.length).toBeGreaterThan(0);
      // a run cut by the street's edge may show only one lane
      const inside = (list, size) =>
        runLengths(list).filter(
          (n, i, all) => (i > 0 || list[0] > 0) && (i < all.length - 1 || list[list.length - 1] < size - 1),
        );
      for (const width of inside(roadCols, W).concat(inside(roadRows, H))) expect([2, 4]).toContain(width);
      for (const x of roadCols) {
        const road = roadAt(gx0 + x, ROAD_EVERY_X);
        expect(road.width).toBe(road.index % 2 === 0 ? 4 : 2); // every second road is a main road
      }
      for (const x of roadCols) expect(roadLane(gx0 + x, ROAD_EVERY_X)).toBeGreaterThanOrEqual(0);
      for (const y of roadRows) expect(roadLane(gy0 + y, ROAD_EVERY_Y)).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('streets on natural planets', () => {
  it('grow building lots back into wild land and turn roads into unmarked trails', () => {
    const key = 'wild/planet/4,6';
    const look = streetLook(key, 'earthlike', NAMES.hills);
    const wild = wildStreet(dressStreet(gen(0, key), key, look), look);
    expect(wild.some((c) => c.n === NAMES.bld)).toBe(false);
    const roads = wild.filter((c) => c.n === NAMES.road);
    expect(roads.length).toBeGreaterThan(0);
    expect(roads.every((c) => c.label === 'trail')).toBe(true);
    expect(streetRoads(wild, key).boxes).toEqual([]);
  });

  it('builds no cities on a planet with no civilization', () => {
    expect(planetCities(gen(1, 'wild/planet'), 'wild/planet', null)).toEqual([]);
  });
});
