import { describe, it, expect } from 'vitest';
import { gen, NAMES, W, streetFrame, landCell, cellRow, roadFloor } from './world.js';
import { ORIGINAL, buildView } from './realms.js';
import { grownPlants } from './solids.js';
import {
  lotRects,
  buildingLots,
  streetStructures,
  STRUCTURE_TYPES,
  parkFeatures,
  featureCubes,
  structureTypesFor,
  ADVANCED_TYPES,
  buildStructure,
  fitsLot,
} from './structures.js';
import { SLENDER, SPAN, storeysFor } from './engineering.js';
import { standing } from './testStructures.js';
import { hasPattern } from './pixelPatterns.js';

const streets = Array.from({ length: 12 }, (_, i) => 'struct' + i);

describe('lots', () => {
  it('cuts every building tile into exactly one rectangle of building tiles, at most 5 a side', () => {
    for (const key of streets) {
      const g = gen(0, key);
      const covered = new Map();
      for (const rect of lotRects(g)) {
        expect(rect.w).toBeLessThanOrEqual(5);
        expect(rect.h).toBeLessThanOrEqual(5);
        for (let y = rect.y; y < rect.y + rect.h; y++)
          for (let x = rect.x; x < rect.x + rect.w; x++) {
            expect(g[y * W + x].n).toBe(NAMES.bld);
            covered.set(y * W + x, (covered.get(y * W + x) ?? 0) + 1);
          }
      }
      const blds = g.flatMap((c, i) => (c.n === NAMES.bld ? [i] : []));
      expect([...covered.keys()].sort((a, b) => a - b)).toEqual(blds);
      expect([...covered.values()].every((n) => n === 1)).toBe(true);
    }
  });

  it('groups only touching tiles into one lot', () => {
    const g = gen(0, streets[0]);
    for (const lot of buildingLots(g))
      if (lot.length > 1)
        for (const i of lot)
          expect(
            lot.some(
              (j) =>
                j !== i &&
                Math.abs((j % W) - (i % W)) + Math.abs(Math.floor(j / W) - Math.floor(i / W)) === 1,
            ),
          ).toBe(true);
  });
});

describe('streetStructures', () => {
  it('is the same every visit', () => {
    const g = gen(0, streets[1]);
    expect(streetStructures(g, streets[1])).toEqual(streetStructures(g, streets[1]));
  });

  it('mixes many kinds on one street instead of repeating a few', () => {
    for (const key of streets) {
      const { structures } = streetStructures(gen(0, key), key);
      if (structures.length < 15) continue;
      expect(new Set(structures.map((s) => s.kind)).size).toBeGreaterThanOrEqual(10);
    }
  });

  it('uses every structure type across a handful of streets', () => {
    const seen = new Set();
    for (const key of streets)
      for (const s of streetStructures(gen(0, key), key).structures) seen.add(s.kind);
    expect([...seen].sort()).toEqual([...STRUCTURE_TYPES].sort());
  });

  it('builds from drawable cubes that stand on or above the ground, near their own rectangle', () => {
    for (const key of streets.slice(0, 4))
      for (const { rect, cubes } of streetStructures(gen(0, key), key).structures) {
        expect(cubes.length).toBeGreaterThan(0);
        for (const c of cubes) {
          expect(hasPattern(c.mat)).toBe(true);
          expect(c.c).toMatch(/^#[0-9a-f]{6}$/i);
          expect([1, 0.5, 0.25]).toContain(c.s);
          expect(c.y).toBeGreaterThanOrEqual(0);
          expect(c.x).toBeGreaterThan(rect.x - 1);
          expect(c.x).toBeLessThan(rect.x + rect.w + 1);
          expect(c.z).toBeGreaterThan(rect.y - 1);
          expect(c.z).toBeLessThan(rect.y + rect.h + 1);
        }
      }
  }, 20000); // builds many full streets

  it('records how high a character stands on each built tile', () => {
    const key = streets[2];
    const g = gen(0, key);
    const { tops } = streetStructures(g, key);
    expect(tops.size).toBeGreaterThan(0);
    for (const [i, top] of tops) {
      expect(g[i].n).toBe(NAMES.bld);
      expect(top).toBeGreaterThan(0);
    }
  });
});

describe('park features', () => {
  it('puts fountains only on park tiles without a plant, and no lamps or benches out of a town park', () => {
    const kinds = new Set();
    for (const key of streets) {
      const g = gen(0, key);
      const planted = new Set(g.flatMap((c, i) => (c.n === NAMES.grass && i % 2 ? [i] : [])));
      for (const f of parkFeatures(g, key, planted)) {
        const i = f.y * W + f.x;
        expect(g[i].n).toBe(NAMES.grass);
        expect(planted.has(i)).toBe(false);
        kinds.add(f.kind);
      }
    }
    expect([...kinds].sort()).toEqual(['fountain']);
  });

  it('puts 1 to 3 fountains in a street block, also across cells and in open country', () => {
    const planet = [{ x: 12, y: 8 }, { x: 25, y: 14 }, { x: 19, y: 9 }, { x: 25, y: 0 }]; // prettier-ignore
    const world = { realms: {}, views: {}, small: false, multiverses: [ORIGINAL] };
    const blocks = new Map();
    for (let i = 2; i < 9; i++)
      for (let j = 2; j < 9; j++) {
        const view = buildView(world, ORIGINAL, planet.concat({ x: 20, y: 13, i, j }));
        const { taken } = grownPlants(view, view.look, new Set());
        const { base, gx0, gy0 } = streetFrame(view.seed);
        const { col } = landCell(base, cellRow(base, gy0) * W + gx0 / W);
        for (const f of parkFeatures(view.g, view.seed, taken)) {
          if (f.kind !== 'fountain') continue;
          const block = roadFloor(col * W + f.x, 'x') + ',' + roadFloor(gy0 + f.y, 'y');
          blocks.set(block, (blocks.get(block) ?? 0) + 1);
        }
      }
    expect(blocks.size).toBeGreaterThan(20);
    expect(Math.max(...blocks.values())).toBeLessThanOrEqual(3);
  }, 60000);

  it('builds each feature inside its tile from drawable quarter blocks, fountains with water', () => {
    for (const kind of ['fountain', 'lamp', 'bench']) {
      const cubes = featureCubes({ x: 3, y: 4, kind }, '#123456');
      expect(cubes.length).toBeGreaterThan(0);
      for (const c of cubes) {
        expect(hasPattern(c.mat)).toBe(true);
        expect(c.s).toBe(0.25);
        expect(c.x).toBeGreaterThan(3);
        expect(c.x).toBeLessThan(4);
        expect(c.z).toBeGreaterThan(4);
        expect(c.z).toBeLessThan(5);
      }
    }
    const water = featureCubes({ x: 3, y: 4, kind: 'fountain' }, '#123456').filter(
      (c) => c.mat === NAMES.water,
    );
    expect(water.length).toBeGreaterThan(0);
    expect(water.every((c) => c.c === '#123456')).toBe(true);
  });
});

describe('structures by civilization level', () => {
  it('builds advanced kinds only from Type II, and drops old-fashioned ones from Type III', () => {
    expect(structureTypesFor(1).some((k) => ADVANCED_TYPES.includes(k))).toBe(false);
    expect(structureTypesFor(2)).toEqual(expect.arrayContaining(ADVANCED_TYPES));
    expect(structureTypesFor(2)).toContain('windmill');
    expect(structureTypesFor(3)).not.toContain('windmill');
    expect(structureTypesFor(3)).toContain('tower');
  });

  it('puts advanced structures in Type II streets, nowhere in Type I streets', () => {
    let advanced = 0;
    for (const key of streets) {
      const g = gen(0, key);
      for (const s of streetStructures(g, key, 1).structures) expect(ADVANCED_TYPES).not.toContain(s.kind);
      advanced += streetStructures(g, key, 2).structures.filter((s) =>
        ADVANCED_TYPES.includes(s.kind),
      ).length;
    }
    expect(advanced).toBeGreaterThan(0);
  });

  it('builds every advanced kind from drawable cubes, and moves along the lot', () => {
    const seen = new Set();
    for (const key of streets) {
      const g = gen(0, key);
      const { structures } = streetStructures(g, key, 3);
      for (const s of structures) {
        seen.add(s.kind);
        for (const c of s.cubes) expect(hasPattern(c.mat)).toBe(true);
        for (const m of s.movers) {
          const points = m.path === 'line' ? [m.from, m.to] : [m.centre];
          for (const [x, , z] of points) {
            expect(x).toBeGreaterThanOrEqual(s.rect.x - 1);
            expect(x).toBeLessThanOrEqual(s.rect.x + s.rect.w + 1);
            expect(z).toBeGreaterThanOrEqual(s.rect.y - 1);
            expect(z).toBeLessThanOrEqual(s.rect.y + s.rect.h + 1);
          }
        }
      }
    }
    expect([...seen]).toEqual(expect.arrayContaining(ADVANCED_TYPES));
  });
});

describe('engineering', () => {
  const sides = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]; // a lot's sides, with and without pavement
  const lots = sides.flatMap((w) => sides.map((h) => ({ x: 10, y: 10, w, h })));
  const site = { front: 's', cap: Infinity };
  // the rolls that vary a type's height and shape
  const every = (kind, check) => {
    for (const lot of lots.filter((l) => fitsLot(kind, l)))
      for (const roll of ['a', 'b', 'c']) check(buildStructure(kind, lot, roll, site), lot, roll);
  };

  it.each([...STRUCTURE_TYPES, ...ADVANCED_TYPES])(
    'a %s stands up on every lot it fits',
    (kind) => {
      every(kind, ({ cubes }, { w, h }, roll) => {
        const at = `${kind} on ${w} × ${h}, ${roll}`;
        const { width, top, loose, reach } = standing(cubes);
        expect(top / width, at + ': too tall for its width').toBeLessThanOrEqual(SLENDER.tube + 1e-6);
        expect(loose, at + ': parts joined to nothing').toBe(0);
        expect(reach, at + ': parts too far from a support').toBeLessThanOrEqual(SPAN);
      });
    },
    20000,
  );

  it('finds what cannot stand: a gap, a corner touch, a long arm', () => {
    const cube = (x, y, z = 0) => ({ x, y, z, s: 1 });
    expect(standing([cube(0, 0), cube(0, 2)]).loose).toBe(1);
    expect(standing([cube(0, 0), cube(1, 1, 1)]).loose).toBe(1);
    expect(standing([0, 1, 2, 3].map((x) => cube(x, 1)).concat(cube(0, 0))).reach).toBe(3);
  });

  it('gives a wider building more storeys, and always one', () => {
    expect(storeysFor('frame', 9, 1)).toBe(5);
    expect(storeysFor('frame', 9, 2)).toBe(9); // as many as wanted
    expect(storeysFor('frame', 9, 1, 1.5)).toBe(3); // the roof counts
    expect(storeysFor('tube', 9, 5, 0, 4.2)).toBe(4); // under a highway deck
    expect(storeysFor('masonry', 3, 0.1)).toBe(1);
  });

  it('stays on its lot at head height, and never reaches far over the pavement', () => {
    for (const kind of [...STRUCTURE_TYPES, ...ADVANCED_TYPES])
      every(kind, ({ cubes }, lot) => {
        const out = ({ x, z, s }) =>
          Math.max(lot.x - x, x - lot.x - lot.w, lot.y - z, z - lot.y - lot.h) + s / 2;
        const furthest = (list) => Math.max(0, ...list.map(out));
        expect(furthest(cubes.filter((c) => c.y < 1)), kind).toBeLessThanOrEqual(1e-3);
        expect(furthest(cubes), kind).toBeLessThanOrEqual(0.25 + 1e-3);
      });
  }, 20000);

  it('keeps under a highway deck, and leaves the lot open where nothing fits', () => {
    const key = streets[3];
    const under = (headroom) => {
      const g = gen(0, key).map((c) => ({ ...c, headroom }));
      return streetStructures(g, key, 2).structures;
    };
    const low = under(3);
    expect(low.length).toBeGreaterThan(0);
    for (const { cubes } of low) for (const c of cubes) expect(c.y + c.s).toBeLessThanOrEqual(2.5);
    expect(under(0.6)).toEqual([]);
  });
});
