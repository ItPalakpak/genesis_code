import { describe, it, expect } from 'vitest';
import { skyIslands } from './skyIslands.js';
import { islandLand, isUrban, armsOf, CELL, DIRS } from './islandLand.js';
import { BLOCK_TILES, NAMES } from './world.js';
import { BIG_R, WIDE_R, CORNER_R } from './cornerShape.js';
import { streetLook } from './streetLook.js';

const look = streetLook('d', 'earthlike', NAMES.hills);
const isles = ['s1', 's2', 's3', 's4', 's5'].map((k) => skyIslands(k, 'jungle')[0]);
const landOf = (isle, civ, of = look) => islandLand(isle.seed, isle.shape, of, civ);
const count = (land, ...uses) => land.cells.filter((c) => uses.includes(c.use)).length;
const everyLand = isles.flatMap((isle) => [null, 0, 1, 2, 3, 4, 5].map((civ) => landOf(isle, civ)));

describe('roads on a sky island', () => {
  it('run over level dry land only, a whole cell away from the rim', () => {
    for (const { roads } of everyLand)
      for (const { cells } of roads)
        for (const c of cells) {
          expect(c.top).toBe(0);
          expect(c.isRim).toBe(false);
          expect(c.use).not.toBe('pond');
        }
  });

  it('never stop short: every end meets another road', () => {
    for (const { nodes } of everyLand)
      for (const node of nodes.values()) expect(armsOf(node).length).toBeGreaterThanOrEqual(2);
  });

  it('all lead to one another', () => {
    for (const { roads, nodes } of everyLand) {
      if (!roads.length) continue;
      const start = nodes.keys().next().value;
      const seen = new Set([start]);
      const open = [start];
      while (open.length) {
        const { a, b, arms } = nodes.get(open.pop());
        for (const dir of armsOf({ arms })) {
          const next = a + DIRS[dir][0] + ',' + (b + DIRS[dir][1]);
          if (!seen.has(next)) open.push(next);
          seen.add(next);
        }
      }
      expect(seen.size).toBe(nodes.size);
    }
  });

  it('keep the shortest block of the ground, and its road widths', () => {
    expect(CELL).toBe(Math.min(...BLOCK_TILES));
    for (const { roads } of everyLand)
      for (const { width, cells } of roads)
        expect(cells.some((c) => c.use === 'city') ? [4, 6] : [2, 4]).toContain(width);
  });
});

describe('corners on a sky island', () => {
  const civil = isles.flatMap((isle) => [0, 1, 3, 5].map((civ) => landOf(isle, civ)));

  it("are the ground's: 12 m at all corners of a junction, or 6 m, and a bend turns round one middle, 12 m where it has the room", () => {
    const seen = { [BIG_R]: 0, [WIDE_R]: 0, [CORNER_R]: 0 };
    const bends = { [BIG_R]: 0, [CORNER_R]: 0 };
    for (const { nodes } of civil)
      for (const node of nodes.values()) {
        const arms = armsOf(node);
        node.corners.forEach((r, dir) =>
          expect(r > 0).toBe(arms.includes(dir) && arms.includes((dir + 1) % 4)),
        );
        const sizes = [...new Set(node.corners.filter(Boolean))];
        expect(sizes.length).toBeLessThanOrEqual(1);
        if (!sizes.length) continue; // straight on
        expect(arms.length < 3 ? [BIG_R, CORNER_R] : [BIG_R, WIDE_R]).toContain(sizes[0]);
        (arms.length < 3 ? bends : seen)[sizes[0]]++;
      }
    expect(seen[BIG_R]).toBeGreaterThan(seen[WIDE_R]); // most have the room
    expect(Math.min(seen[BIG_R], seen[WIDE_R])).toBeGreaterThan(0);
    expect(bends[BIG_R]).toBeGreaterThan(bends[CORNER_R]); // most bends have the 12 m curve too
  });

  it('are known to the cells they are cut from', () => {
    for (const { nodes, cells } of civil) {
      const sum = (list) => list.reduce((s, { corners }) => s + corners.reduce((a, b) => a + b, 0), 0);
      expect(sum(cells)).toBe(sum([...nodes.values()]));
    }
  });
});

describe('land use on a sky island', () => {
  it('leaves a natural island without towns or farms', () => {
    for (const isle of isles)
      expect(count(landOf(isle, null), 'city', 'town', 'suburb', 'park', 'field')).toBe(0);
  });

  it('gives every town, suburb and field a road, on level land', () => {
    for (const { cells } of everyLand)
      for (const c of cells)
        if (['city', 'town', 'suburb', 'field'].includes(c.use)) {
          expect(c.sides.some(Boolean)).toBe(true);
          expect(c.isLevel).toBe(true);
        }
  });

  it('keeps ponds to 1-2% of every island, as on the ground, and none in a desert', () => {
    const share = (isle, of) => {
      const land = landOf(isle, null, of);
      return count(land, 'pond') / land.cells.length;
    };
    for (const isle of isles) {
      for (const of of [look, streetLook('d', 'volcanic')]) {
        expect(share(isle, of)).toBeGreaterThan(0.01);
        expect(share(isle, of)).toBeLessThan(0.02);
      }
      expect(share(isle, streetLook('d', 'desert'))).toBe(0);
    }
  });

  it('grows with the civilization, but even Type V leaves most of the island green', () => {
    for (const isle of isles) {
      const share = [0, 1, 3, 5].map((civ) => {
        const { cells } = landOf(isle, civ);
        return cells.filter(isUrban).length / cells.length;
      });
      expect(share[1]).toBeGreaterThan(share[0]);
      expect(share[3]).toBeGreaterThan(share[1]);
      expect(share[3]).toBeLessThan(0.45);
    }
  });

  it('has a city core inside suburbs, towns, farms and wild land', () => {
    const land = landOf(isles[0], 3);
    for (const use of ['city', 'suburb', 'town', 'field', 'woods', 'meadow'])
      expect(count(land, use)).toBeGreaterThan(0);
  });

  it('covers a temperate island with woods, and joins every small town to the road network', () => {
    const wild = landOf(isles[0], null);
    expect(count(wild, 'woods') / wild.cells.length).toBeGreaterThan(0.15);
    for (const civ of [0, 1, 3, 5])
      expect(isles.filter((isle) => count(landOf(isle, civ), 'town') > 0).length).toBe(isles.length);
  });

  it('farms what the biome grows, and nothing on burnt land', () => {
    expect(count(landOf(isles[0], 2, streetLook('d', 'volcanic')), 'field')).toBe(0);
  });
});
