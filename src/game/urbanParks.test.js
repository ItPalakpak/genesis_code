// Parks in the open middles of town blocks (urbanParks.js), and lamps and benches only along their walkways.
import { describe, expect, it } from 'vitest';
import { W, H, NAMES, isByRoad, streetFrame, windingAt, TOWN_ALONG_ROAD } from './world.js';
import { ORIGINAL, buildView } from './realms.js';
import { parkFeatures, streetStructures } from './structures.js';
import { grownPlants } from './solids.js';
import {
  addParks,
  parksIn,
  parkSummary,
  pieceCubes,
  streetParkPieces,
  PIECES,
  PARK_LEAST,
} from './urbanParks.js';
import { rng } from './world.js';

const PLANET = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 25, y: 0 },
]; // Type I
const world = { realms: {}, views: {}, small: false, multiverses: [ORIGINAL] };
const view = (x, y, i, j) => buildView(world, ORIGINAL, PLANET.concat({ x, y, i, j }));
// the middle of a town, and some of its country round it
const TOWN = [3, 4, 5, 6, 7].flatMap((i) => [2, 3, 4, 5, 6].map((j) => view(31, 15, i, j)));
const COUNTRY = [0, 10].flatMap((i) => [0, 10].map((j) => view(31, 15, i, j)));
const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

describe('parks in towns', () => {
  it('lie in the open middles of town blocks, with walkways, a plaza, lakes, fountains and playgrounds', () => {
    const seen = new Map();
    for (const v of TOWN) for (const { X0, Y0, park } of parksIn(v.seed)) seen.set(X0 + ',' + Y0, park);
    const parks = [...seen.values()];
    expect(parks.length).toBeGreaterThan(3);
    for (const park of parks) {
      expect(Math.min(park.rect.w, park.rect.h)).toBeGreaterThanOrEqual(PARK_LEAST);
      expect(park.parts).toContain('walkways');
      expect(park.lines.length).toBeGreaterThan(0);
    }
    const has = (what) => parks.filter((p) => p.parts.includes(what)).length;
    for (const what of ['lake', 'fountain', 'playground', 'wood', 'benches', 'lamps'])
      expect(has(what), what).toBeGreaterThan(0);
    expect(new Set(parks.map((p) => p.style)).size).toBeGreaterThan(1); // not all of one design
    const tiles = TOWN.flatMap((v) => v.g.filter((c) => c.park));
    for (const kind of ['path', 'plaza', 'lake', 'grove', 'bed', 'play', 'lawn'])
      expect(
        tiles.some((c) => c.park === kind),
        kind,
      ).toBe(true);
    expect(tiles.filter((c) => c.park === 'lake').every((c) => c.n === NAMES.water)).toBe(true);
    expect(parkSummary(TOWN[12].seed).parks).toBeGreaterThanOrEqual(0);
  });

  it('are the same park from every cell they reach into', () => {
    const designs = new Map();
    for (const v of TOWN)
      for (const { X0, Y0, park } of parksIn(v.seed)) {
        const id = X0 + ',' + Y0;
        const shape = JSON.stringify([park.rect, park.style, [...park.tiles], park.pieces, [...park.things]]);
        if (designs.has(id)) expect(shape).toBe(designs.get(id));
        designs.set(id, shape);
      }
  });

  it('lead out to the roads round them where they can', () => {
    const outs = TOWN.flatMap((v) =>
      v.g.flatMap((c, i) => {
        if (c.park !== 'path') return [];
        const [x, y] = [i % W, Math.floor(i / W)];
        return DIRS.some(([dx, dy]) => v.g[(y + dy) * W + x + dx]?.n === NAMES.road) ? [i] : [];
      }),
    );
    expect(outs.length).toBeGreaterThan(2);
  });

  it('keep lamps and benches to their walkways, benches facing them, and none anywhere else', () => {
    let count = 0;
    for (const v of [...TOWN, ...COUNTRY]) {
      const { taken } = grownPlants(v, v.look, new Set());
      for (const f of parkFeatures(v.g, v.seed, taken)) {
        if (f.kind !== 'lamp' && f.kind !== 'bench') continue;
        count++;
        const cell = v.g[f.y * W + f.x];
        expect(cell.park).toBe('lawn');
        expect(cell.parkThing.kind).toBe(f.kind);
        const isWalk = (x, y) => ['path', 'plaza', 'lake'].includes(v.g[y * W + x]?.park); // or by a lake, facing it
        const near = [];
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) near.push(isWalk(f.x + dx, f.y + dy));
        const atEdge = f.x < 3 || f.y < 3 || f.x >= W - 3 || f.y >= H - 3;
        expect(near.some(Boolean) || atEdge, `${f.kind} at ${f.x},${f.y}`).toBe(true);
        if (f.kind === 'bench' && !atEdge) {
          // the way its seat faces leads to the walkway: north, west, south or east
          const [fx, fy] = [
            [0, -1],
            [-1, 0],
            [0, 1],
            [1, 0],
          ][f.turn];
          // (or the water, by a lake)
          const sees = (x, y) => isWalk(x, y) || v.g[y * W + x]?.park === 'lake';
          const ahead = [1, 2].some((k) => sees(f.x + fx * k, f.y + fy * k) || sees(f.x + fx * k - fy, f.y + fy * k - fx) || sees(f.x + fx * k + fy, f.y + fy * k + fx)); // prettier-ignore
          expect(ahead, `bench at ${f.x},${f.y} turned ${f.turn}`).toBe(true);
        }
      }
      // out in the country: no park, so no lamp or bench
      if (COUNTRY.includes(v)) expect(v.g.some((c) => c.parkThing)).toBe(false);
    }
    expect(count).toBeGreaterThan(20);
  });

  it('build their fountain, playground and gazebo inside their own tiles, in one cell', () => {
    const pieces = TOWN.flatMap((v) => streetParkPieces(v.g, v.seed));
    expect(new Set(pieces.map((p) => p.kind))).toContain('bigFountain');
    for (const { rect, cubes } of pieces) {
      expect(rect.x + rect.w).toBeLessThanOrEqual(W);
      expect(rect.y + rect.h).toBeLessThanOrEqual(H);
      for (const c of cubes) {
        expect(c.x - c.s / 2).toBeGreaterThanOrEqual(rect.x - 1e-6);
        expect(c.x + c.s / 2).toBeLessThanOrEqual(rect.x + rect.w + 1e-6);
        expect(c.z - c.s / 2).toBeGreaterThanOrEqual(rect.y - 1e-6);
        expect(c.z + c.s / 2).toBeLessThanOrEqual(rect.y + rect.h + 1e-6);
        expect(c.y).toBeGreaterThanOrEqual(0);
      }
    }
    for (const kind of Object.keys(PIECES)) {
      const [w, h] = PIECES[kind].size;
      const cubes = pieceCubes(kind, 3, 4, w, h, rng(7));
      expect(cubes.length, kind).toBeGreaterThan(10);
      for (const c of cubes) {
        expect(c.x - c.s / 2).toBeGreaterThanOrEqual(3 - 1e-6);
        expect(c.x + c.s / 2).toBeLessThanOrEqual(3 + w + 1e-6);
        expect(c.z - c.s / 2).toBeGreaterThanOrEqual(4 - 1e-6);
        expect(c.z + c.s / 2).toBeLessThanOrEqual(4 + h + 1e-6);
      }
    }
    // they come with the street's structures, so they are drawn, solid and found by search
    const v = TOWN.find((t) => t.g.some((c) => c.parkPiece));
    const kinds = streetStructures(v.g, v.seed, 1).structures.map((s) => s.kind);
    expect(kinds.some((k) => PIECES[k])).toBe(true);
  });

  it('leave no building without a road: every one stands within reach of one', () => {
    let count = 0;
    for (const v of [...TOWN, ...COUNTRY]) {
      const { base, gx0, gy0 } = streetFrame(v.seed);
      v.g.forEach((c, i) => {
        if (c.n !== NAMES.bld) return;
        count++;
        const [gx, gy] = [gx0 + (i % W), gy0 + Math.floor(i / W)];
        // a grid road within reach, or a winding road (no grid knows of it)
        expect(
          isByRoad(base, gx, gy, TOWN_ALONG_ROAD) || Boolean(windingAt(base, gx, gy)),
          `${gx},${gy}`,
        ).toBe(true);
      });
    }
    expect(count).toBeGreaterThan(500);
  });

  it('are not laid on a natural world', () => {
    const v = TOWN[12];
    expect(addParks(v.g, v.seed, v.look, null)).toBe(v.g);
  });
});
