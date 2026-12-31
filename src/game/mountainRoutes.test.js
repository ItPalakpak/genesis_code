import { describe, it, expect } from 'vitest';
import { W, H, NAMES } from './world.js';
import { ORIGINAL, buildView } from './realms.js';
import { groundLift, insideMountain, planetGround, FOOT } from './mountains.js';
import {
  planetClimbs,
  climbAt,
  onFootRoad,
  roadHeightAt,
  streetLift,
  ROAD_GRADE,
  BAND,
} from './mountainRoutes.js';

const START = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 23, y: 12 },
];
const VETO = '12,8/25,14/19,9/23,12'; // the starting planet: natural, with five mountain ranges
const BASES = [VETO, '12,8/25,14/19,9/11,6', 'road/planet'];
const PLANET_W = W * W;
const mod = (v, n) => ((v % n) + n) % n;

describe('climbs up a mountain', () => {
  for (const base of BASES)
    it(`wind from the foot road to near the top without a steep step or a break (${base})`, () => {
      const climbs = planetClimbs(base);
      expect(climbs.length).toBeGreaterThan(3);
      for (const { summit, tiles } of climbs) {
        const first = tiles[0];
        expect(first.from).toBe(0);
        expect(
          [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ].some(([dx, dy]) => onFootRoad(base, mod(first.gx + dx, PLANET_W), first.gy + dy)),
        ).toBe(true);
        expect(groundLift(base, tiles.at(-1).gx + 0.5, tiles.at(-1).gy + 0.5)).toBeGreaterThan(summit.h / 2);
        tiles.forEach((t, k) => {
          expect(Math.abs(t.to - t.from)).toBeLessThanOrEqual(ROAD_GRADE);
          if (t.into !== t.out) expect(t.to).toBe(t.from); // corners are level
          const middle = (t.from + t.to) / 2;
          expect(Math.abs(middle - groundLift(base, t.gx + 0.5, t.gy + 0.5))).toBeLessThanOrEqual(
            BAND + 1e-3,
          );
          if (!k) return;
          const before = tiles[k - 1];
          expect(before.to).toBe(t.from); // the surface runs on unbroken
          const dx = mod(t.gx - before.gx + 1, PLANET_W) - 1;
          expect(Math.abs(dx) + Math.abs(t.gy - before.gy)).toBe(1);
        });
      }
    });

  it('keep ground between the legs of a bend', () => {
    for (const base of BASES)
      for (const { tiles } of planetClimbs(base))
        tiles.forEach((t, k) => {
          for (const o of tiles.slice(k + 2)) {
            const dx = Math.abs(o.gx - t.gx);
            expect(Math.min(dx, PLANET_W - dx) + Math.abs(o.gy - t.gy)).toBeGreaterThan(1);
          }
        });
  });

  it('never share a tile, and are the same each time they are asked for', () => {
    for (const base of BASES) {
      const climbs = planetClimbs(base);
      const keys = climbs.flatMap((c) => c.tiles.map((t) => t.gx + ',' + t.gy));
      expect(new Set(keys).size).toBe(keys.length);
      expect(planetClimbs(base)).toEqual(climbs);
    }
  });
});

describe('trails on a natural mountain', () => {
  const world = { root: ORIGINAL, small: true, multiverses: [ORIGINAL], realms: {}, views: {}, path: START };
  const mountains = planetGround(VETO).flatMap((c, i) => (c.n === NAMES.mtn ? [i] : []));
  const views = mountains
    .filter((_, k) => k % 4 === 0)
    .map((i) => ({ x: i % W, y: Math.floor(i / W) }))
    .map((t) => ({ t, view: buildView(world, ORIGINAL, START.concat(t)) }));

  it('lie only on the foot road and the climbs: none goes straight up', () => {
    let trails = 0;
    for (const { t, view } of views) {
      const height = roadHeightAt(view.seed);
      view.g.forEach((cell, i) => {
        if (cell.n !== NAMES.road) return;
        trails++;
        const [x, y] = [i % W, Math.floor(i / W)];
        const [gx, gy] = [t.x * W + x, t.y * H + y];
        // (a trail on the level land before the mountain's winding foot runs on to the foot road)
        const isOff = insideMountain(VETO, gx, gy) < 0;
        expect(isOff || onFootRoad(VETO, gx, gy) || Boolean(climbAt(VETO, gx, gy))).toBe(true);
        const corners = height.corners(x, y);
        expect(Math.max(...corners) - Math.min(...corners)).toBeLessThanOrEqual(ROAD_GRADE);
      });
    }
    expect(trails).toBeGreaterThan(500);
  });

  it('join up all the way round the foot, across street edges', () => {
    // from any foot tile, walking along the foot road reaches every other foot tile of that range's outside edge
    const { x, y } = views[0].t;
    const start = [];
    for (let v = 0; v < H; v++)
      for (let u = 0; u < W; u++)
        if (onFootRoad(VETO, x * W + u, y * H + v)) start.push([x * W + u, y * H + v]);
    if (!start.length) return;
    const seen = new Set([start[0].join()]);
    const todo = [start[0]];
    while (todo.length) {
      const [gx, gy] = todo.pop();
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const next = [mod(gx + dx, PLANET_W), gy + dy];
        if (seen.has(next.join()) || !onFootRoad(VETO, ...next)) continue;
        seen.add(next.join());
        todo.push(next);
      }
    }
    expect(seen.size).toBeGreaterThan(100); // on past this street
    expect(start.filter((s) => seen.has(s.join())).length).toBe(start.length);
  });

  it('meet the foot road from the land outside: a trail that reaches a mountain does not stop short', () => {
    let met = 0;
    for (const { t } of views) {
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
      ]) {
        const nx = mod(t.x + dx, W),
          ny = t.y + dy;
        if (planetGround(VETO)[ny * W + nx].n === NAMES.mtn) continue;
        const beside = buildView(world, ORIGINAL, START.concat({ x: nx, y: ny }));
        const own = buildView(world, ORIGINAL, START.concat(t));
        for (let y = 0; y < H; y++) {
          const theirs = beside.g[y * W + (dx > 0 ? 0 : W - 1)];
          if (theirs.n !== NAMES.road) continue;
          met++;
          expect(own.g[y * W + (dx > 0 ? W - 1 : 0)].n).toBe(NAMES.road);
        }
      }
    }
    expect(met).toBeGreaterThan(0);
  });

  it('leaves streets with no mountain level', () => {
    expect(streetLift(VETO + '/0,0')).toBeNull();
    expect(insideMountain(VETO, 0, 0)).toBeLessThan(FOOT);
  });
});
