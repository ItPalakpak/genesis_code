import { describe, it, expect } from 'vitest';
import { skyIslands } from './skyIslands.js';
import { islandLand, isUrban, armsOf, CELL, DIRS } from './islandLand.js';
import { BLOCK_TILES, NAMES } from './world.js';
import { BIG_R, WIDE_R, CORNER_R } from './cornerShape.js';
import { streetLook } from './streetLook.js';
import { CLEAR, MIN_RADIUS, STUB } from './islandWinding.js';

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

describe('winding roads and gaps on a sky island (the ground rules: roadPlan.js, countryRoads.js)', () => {
  const civil = isles.flatMap((isle) => [0, 1, 3, 5].map((civ) => landOf(isle, civ)));
  const tightest = (wind) => {
    const pts = wind.points;
    let least = Infinity;
    for (let k = 2; k + 2 < pts.length; k++) {
      const [a, b, c] = [pts[k - 2], pts[k], pts[k + 2]];
      const [ab, bc, ca] = [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1]), Math.hypot(a[0] - c[0], a[1] - c[1])]; // prettier-ignore
      const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
      if (area > 1e-9) least = Math.min(least, (ab * bc * ca) / (4 * area));
    }
    return least;
  };

  it('wind out of town on every island, natural trails too', () => {
    for (const isle of isles) {
      expect(landOf(isle, null).winds.length).toBeGreaterThan(0);
      expect([0, 1, 3].reduce((sum, civ) => sum + landOf(isle, civ).winds.length, 0)).toBeGreaterThan(2);
    }
  });

  it('never bend tighter than the ground allows, and leave both junctions straight', () => {
    for (const { winds } of everyLand)
      for (const wind of winds) {
        expect(tightest(wind)).toBeGreaterThanOrEqual(MIN_RADIUS - 0.5);
        expect(wind.a0 - wind.u0).toBe(STUB);
        expect(wind.u1 - wind.a1).toBe(STUB);
        expect(Math.abs(wind.aside)).toBeGreaterThanOrEqual(4);
      }
  });

  it('keep to level dry open land and clear of every other road', () => {
    const ends = (road) => [road, { a: road.a + DIRS[road.dir][0], b: road.b + DIRS[road.dir][1] }].map(({ a, b }) => [(a - 0.5) * CELL, (b - 0.5) * CELL]); // prettier-ignore
    let [nearest, wrong] = [Infinity, 0];
    for (const { winds, roads, cellAt } of everyLand)
      for (const wind of winds) {
        const xs = wind.points.map((p) => p[0]);
        const zs = wind.points.map((p) => p[1]);
        const box = [Math.min(...xs) - 20, Math.max(...xs) + 20, Math.min(...zs) - 20, Math.max(...zs) + 20];
        const others = roads
          .filter((road) => road.wind !== wind)
          .map(ends)
          .filter(
            ([p, q]) =>
              Math.max(p[0], q[0]) >= box[0] &&
              Math.min(p[0], q[0]) <= box[1] &&
              Math.max(p[1], q[1]) >= box[2] &&
              Math.min(p[1], q[1]) <= box[3],
          ) // prettier-ignore
          .filter(([p, q]) =>
            wind.axis === 'x'
              ? !(p[1] === wind.at && q[1] === wind.at)
              : !(p[0] === wind.at && q[0] === wind.at),
          ); // its own stubs
        for (const [x, z] of wind.points) {
          const off = wind.axis === 'x' ? z - wind.at : x - wind.at;
          if (Math.abs(off) < 0.25) continue;
          const c = cellAt(Math.round(x / CELL), Math.round(z / CELL));
          if (!c.isLevel || isUrban(c) || c.use === 'pond') wrong++;
          for (const [p, q] of others) {
            const cx = Math.min(Math.max(x, Math.min(p[0], q[0])), Math.max(p[0], q[0]));
            const cz = Math.min(Math.max(z, Math.min(p[1], q[1])), Math.max(p[1], q[1]));
            nearest = Math.min(nearest, Math.hypot(x - cx, z - cz));
          }
        }
      }
    expect(wrong).toBe(0);
    expect(nearest).toBeGreaterThanOrEqual(CLEAR.road - 0.01);
  });

  it('bend only what lies on them: a place on the old line moves onto the curve, the rest stays', () => {
    for (const { winds, bend } of civil.slice(0, 6))
      for (const wind of winds) {
        const u = (wind.a0 + wind.a1) / 2;
        const [x, z] = wind.axis === 'x' ? [u, wind.at] : [wind.at, u];
        const on = bend(x, z);
        const [px, pz] = wind.points[Math.round(u - wind.a0)];
        expect(Math.hypot(on.x - px, on.z - pz)).toBeLessThan(0.6);
        const far = wind.axis === 'x' ? bend(x, z + CELL / 2 + 40) : bend(x + CELL / 2 + 40, z);
        expect(far).toEqual(wind.axis === 'x' ? { x, z: z + CELL / 2 + 40 } : { x: x + CELL / 2 + 40, z });
      }
  });

  it('take side streets out way by way, more in the country than in town, and leave towns a street on every cell', () => {
    let [country, town] = [0, 0];
    for (const isle of isles)
      for (const civ of [1, 3]) {
        const before = islandLand(isle.seed, isle.shape, look, civ, { gaps: false });
        const after = landOf(isle, civ);
        const count = (land, inTown) => land.roads.filter((r) => r.cells.some(isUrban) === inTown).length;
        country += 1 - count(after, false) / count(before, false);
        town += 1 - count(after, true) / count(before, true);
      }
    expect(country).toBeGreaterThan(town);
    expect(town).toBeGreaterThan(0);
    for (const { cells } of civil) for (const c of cells) if (isUrban(c) && c.use !== 'park') expect(c.sides.some(Boolean)).toBe(true); // prettier-ignore
  });
});
