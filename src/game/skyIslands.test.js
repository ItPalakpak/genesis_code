import { describe, it, expect } from 'vitest';
import { NAMES } from './world.js';
import { OUTER_HALF } from './viewRange.js';
import { islandDepth } from './islands.js';
import {
  skyIslands,
  islandShape,
  dressSkyIsland,
  describeSkyIsland,
  groundNear,
  CELL,
  WIDER,
  islandGround,
} from './skyIslands.js';
import { streetLook } from './streetLook.js';

const keys = Array.from({ length: 12 }, (_, i) => 's' + i);
const isles = keys.flatMap((k) => skyIslands(k, 'jungle'));
const isleOf = (k = 's1') => skyIslands(k, 'jungle')[0];

describe('skyIslands', () => {
  it('makes them 20 times wider than the old 15–30 block islands, but no deeper', () => {
    for (const isle of isles) {
      expect(isle.radius % WIDER).toBe(0);
      expect(isle.radius / WIDER).toBeGreaterThanOrEqual(15);
      expect(isle.radius / WIDER).toBeLessThanOrEqual(30);
      expect(isle.depth).toBe(islandDepth(isle.seed, isle.radius / WIDER));
      expect(isle.reach).toBeGreaterThan(isle.radius * 0.7);
    }
  });

  it('hangs past every drawn street, not far from the last, at least 60 from its neighbours, none overlapping', () => {
    for (const k of keys) {
      const list = skyIslands(k, 'jungle');
      expect(list.length).toBeGreaterThan(0);
      for (const isle of list) {
        const gap = Math.hypot(isle.x, isle.z) - isle.reach;
        const drawn = Math.max(OUTER_HALF.x, OUTER_HALF.z);
        expect(gap).toBeGreaterThan(drawn);
        expect(gap).toBeLessThanOrEqual(drawn + 55);
      }
      for (const [i, a] of list.entries())
        for (const b of list.slice(i + 1))
          expect(Math.hypot(a.x - b.x, a.z - b.z) - a.reach - b.reach).toBeGreaterThanOrEqual(60);
    }
  });

  it('floats at the old height with the point above the rooftops, and rises over mountains', () => {
    for (const isle of isles) {
      expect(isle.y).toBeGreaterThanOrEqual(48);
      expect(isle.y).toBeLessThanOrEqual(Math.max(96, isle.depth + 24) + 1);
      expect(isle.y - isle.depth).toBeGreaterThan(23.25); // the tallest building
    }
    const flat = skyIslands('s1', 'jungle');
    const peaks = skyIslands('s1', 'jungle', () => 140);
    peaks.forEach((isle, i) => {
      expect(isle.y - isle.depth).toBeGreaterThanOrEqual(140 + 12 - 0.5);
      expect([isle.x, isle.z]).toEqual([flat[i].x, flat[i].z]);
    });
  });

  it('is the same for the same street', () => {
    expect(skyIslands('same', 'ocean')).toEqual(skyIslands('same', 'ocean'));
  });
});

describe('islandShape', () => {
  it('is deepest inside and shallow at the rim, with every cell under its top', () => {
    const { cells, reach } = islandShape('x', 400, 40);
    const byDist = [...cells].sort((a, b) => Math.hypot(a.i, a.j) - Math.hypot(b.i, b.j));
    const avg = (list) => list.reduce((s, c) => s + c.bottom, 0) / list.length;
    expect(avg(byDist.slice(0, 50))).toBeLessThan(avg(byDist.slice(-50)));
    expect(Math.min(...cells.map((c) => c.bottom))).toBeGreaterThanOrEqual(-40 * 1.2 - 1);
    for (const c of cells) {
      expect(c.bottom).toBeLessThan(c.top);
      expect(Math.hypot(c.i, c.j) * CELL).toBeLessThanOrEqual(reach);
    }
  });
});

describe('groundNear', () => {
  it('is never lower than the ground, on hills and beside them, and level past the rim', () => {
    const { shape, reach } = isles.find((isle) => isle.shape.cells.some((c) => c.top > 2));
    const groundAt = groundNear(shape);
    for (const c of shape.cells)
      for (const off of [-CELL / 2 + 1, 0, CELL / 2 - 1])
        expect(groundAt(c.i * CELL + off, c.j * CELL - off)).toBeGreaterThanOrEqual(c.top);
    expect(groundAt(reach * 2, 0)).toBe(0);
  });
});

describe('dressSkyIsland', () => {
  const look = streetLook('d', 'earthlike');
  const dress = (civ, isle = isleOf()) => dressSkyIsland(isle, look, civ);
  const tallest = (d) => Math.max(...d.boxes.filter((b) => b.name !== NAMES.mtn).map((b) => b.y + b.sy / 2));

  it('leaves a natural island wild: woods and meadow, no buildings, farms or tracks', () => {
    const { parts, boxes } = dress(null);
    expect(parts.buildings).toBe(0);
    expect(parts.field).toBe(0);
    expect(parts.city + parts.town).toBe(0);
    expect(parts.woods).toBeGreaterThan(0);
    expect(boxes.some((b) => b.name === NAMES.road)).toBe(false);
  });

  it('farms a Type 0 island round a village, and builds a town on Type I', () => {
    const zero = dress(0);
    expect(zero.parts.field).toBeGreaterThan(0);
    expect(zero.parts.town).toBeGreaterThan(0);
    expect(zero.parts.city).toBe(0);
    const one = dress(1);
    expect(one.parts.town).toBeGreaterThan(zero.parts.town);
    expect(one.parts.city).toBe(0);
  });

  it('raises a city from Type II, bigger and taller the higher the civilization', () => {
    const two = dress(2),
      three = dress(3),
      five = dress(5);
    expect(two.parts.city).toBeGreaterThan(0);
    expect(three.parts.city).toBeGreaterThan(two.parts.city);
    expect(five.parts.city).toBeGreaterThanOrEqual(three.parts.city);
    expect(tallest(three)).toBeGreaterThan(tallest(two));
    expect(tallest(two)).toBeGreaterThan(tallest(dress(1)));
  });

  it("wears the planet's rock underneath and grows only dead trees on burnt land, as the ground does", () => {
    const toxic = streetLook('d', 'toxic');
    const { boxes } = dressSkyIsland(isleOf(), toxic, null);
    expect(boxes.filter((b) => b.name === NAMES.mtn).every((b) => b.colour === toxic.rock)).toBe(true);
    const volcanic = dressSkyIsland(isleOf(), streetLook('d', 'volcanic'), null);
    expect(new Set(volcanic.plants.map((p) => p.kind))).toEqual(new Set(['deadtree']));
    expect(volcanic.parts.woods).toBe(0);
  });

  it('stays light enough to draw: a few boxes per cell and a capped number of real trees', () => {
    const isle = isleOf();
    for (const civ of [null, 0, 2, 5]) {
      const d = dress(civ, isle);
      expect(d.boxes.length).toBeLessThan(isle.shape.cells.length * 8);
      expect(d.plants.length).toBeLessThanOrEqual(3500);
    }
  });
});

describe('describeSkyIsland', () => {
  const look = streetLook('d', 'earthlike');
  it('names the island by number, size and what is on it', () => {
    const isle = isleOf();
    const city = describeSkyIsland(1, 3, isle, dressSkyIsland(isle, look, 3), look);
    expect(city).toMatch(
      new RegExp(`^Sky island 2 of 3: a (vast|huge|giant) ${look.biome} island with a city`),
    );
    const wild = describeSkyIsland(0, 3, isle, dressSkyIsland(isle, look, null), look);
    expect(wild).not.toMatch(/city|town|village|farmland/);
    expect(wild).toMatch(/woods/);
  });

  it('calls an island bare when nothing is on it', () => {
    const parts = { city: 0, town: 0, field: 0, woods: 0, pond: 0, buildings: 0, crops: new Set() };
    const line = describeSkyIsland(0, 1, { radius: 300 }, { parts }, { biome: 'volcanic' });
    expect(line).toBe('Sky island 1 of 1: a bare vast volcanic island');
  });
});

describe('walking on a sky island', () => {
  const ground = [
    { i: 0, j: 0, top: 2 },
    { i: 1, j: 0, top: 4 },
    { i: 0, j: 1, top: 2 },
    { i: 1, j: 1, top: 2 },
  ];
  const boxes = [
    { x: 0, y: 5, z: 0, sx: 4, sy: 6, sz: 4, part: 'building' },
    { x: 16, y: 4.5, z: 16, sx: 16, sy: 1, sz: 16, part: 'ground' },
  ];
  const plants = [{ x: 20, z: 20 }];
  const walk = islandGround({ ground, boxes, plants });

  it("stands on each cell's top at its middle, smooth between cells, nowhere off the edge", () => {
    expect(walk.landAt(16, 16)).toBe(2);
    expect(walk.landAt(16, 0)).toBe(4);
    const between = walk.landAt(8, 0); // the edge between a top of 2 and one of 4
    expect(between).toBeGreaterThan(2);
    expect(between).toBeLessThan(4);
    expect(walk.landAt(40, 40)).toBeNull();
  });

  it("stands on a building's roof, not on the ground's own box", () => {
    expect(walk.surfaceAt(0, 0)).toBe(8);
    expect(walk.surfaceAt(16, 16)).toBe(2);
  });

  it("knows where the trees' trunks are", () => {
    expect(walk.trunkAt(20.2, 20, 0.1)).toBe(true);
    expect(walk.trunkAt(21, 20, 0.1)).toBe(false);
  });
});
