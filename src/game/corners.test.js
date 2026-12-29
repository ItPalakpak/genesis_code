// Wide street corners (Rex, 2026-12-29: buses and trucks turned awkwardly round the small ones), on real land.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { W, H, rng } from './world.js';
import { ORIGINAL, buildView, neighbourStreets } from './realms.js';
import { CORNER_R, KERB_W, WIDE_R, roadCorners, streetRoads } from './roads.js';
import { VEHICLES, easeDrawn, makeTraffic, regionOf, stepTraffic, vehicleBoxes } from './traffic.js';
import { crowdSpots, makeCrowd, spotOf, stepCrowd } from './crowd.js';
import { lowObstacles, obstacles } from './obstacles.js';
import { streetSolids } from './solids.js';
import { streetStructures } from './structures.js';

const PLANET = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 25, y: 0 },
]; // Type I
const cellAt = (step) => {
  const path = PLANET.concat(step);
  const world = { root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {}, path };
  const view = buildView(world, ORIGINAL, path);
  return { view, near: () => [1, 2].flatMap((ring) => neighbourStreets(world, ORIGINAL, path, ring)) };
};
const CITY = { x: 13, y: 15, i: 3, j: 6 };
const TOWN = { x: 32, y: 4, i: 8, j: 9 };
// how far inside the kerb of corner c the spot is: more than 0 is up on the pavement
const pastKerb = (c, x, y) => {
  const [u, v] = [(c.x - x) * c.dx, (c.y - y) * c.dy];
  return u > 0 && v > 0 && u < c.r && v < c.r ? c.r - Math.hypot(c.r - u, c.r - v) : 0;
};

describe('street corners', () => {
  const cells = [CITY, TOWN, { x: 32, y: 4, i: 5, j: 0 }, { x: 20, y: 13, i: 10, j: 4 }].map(cellAt);

  it('mostly have the wide curve, with nothing built or standing on the road inside it', () => {
    let [wide, all] = [0, 0];
    for (const { view } of cells) {
      const corners = [...roadCorners(view.g, view.seed).values()];
      all += corners.length;
      const { boxes } = streetRoads(view.g, view.seed);
      const { structures } = streetStructures(view.g, view.seed, 1);
      for (const c of corners.filter((o) => o.r === WIDE_R)) {
        wide++;
        const tile = Math.floor(c.y - c.dy / 2) * W + Math.floor(c.x - c.dx / 2);
        expect(obstacles(view).has(tile)).toBe(true); // characters keep off it
        const onRoad = (x, y) => {
          const [u, v] = [(c.x - x) * c.dx, (c.y - y) * c.dy];
          return u > 0 && v > 0 && u < c.r && v < c.r && Math.hypot(c.r - u, c.r - v) > c.r - 0.01;
        };
        for (const b of boxes.filter((o) => o.h > 0.3)) expect(onRoad(b.x, b.z)).toBe(false); // poles, lights
        for (const { cubes } of structures)
          for (const q of cubes) expect(pastKerb({ ...c, r: c.r }, q.x, q.z) > 0 && pastKerb(c, q.x, q.z) < KERB_W && q.y < 1).toBe(false); // prettier-ignore
        const kerb = boxes.filter((b) => b.yaw !== undefined && b.d === KERB_W && Math.hypot(b.x - c.x, b.z - c.y) < 2.5 && (c.x - b.x) * c.dx > 0 && (c.y - b.z) * c.dy > 0); // prettier-ignore
        expect(kerb.length).toBe(10);
      }
      for (const c of corners) expect([CORNER_R, WIDE_R]).toContain(c.r);
    }
    expect(all).toBeGreaterThan(8);
    expect(wide / all).toBeGreaterThan(0.6);
  });

  describe('with traffic', () => {
    beforeEach(() => vi.spyOn(Math, 'random').mockImplementation(rng(1)));
    afterEach(() => vi.restoreAllMocks());

    it.each([
      ['city', CITY],
      ['town', TOWN],
    ])(
      'let long vehicles come round in one sweep off the pavement, while people walk round the kerb (%s)',
      (_, step) => {
        const { view, near: beside } = cellAt(step);
        const near = beside();
        streetSolids(view, 1);
        const traffic = makeTraffic(view.g, view.seed, 1, regionOf(view, near, 2));
        const crowd = makeCrowd(view.g, view.seed, 1, lowObstacles(view));
        const corners = [{ dx: 0, dy: 0, view }, ...near].flatMap(({ dx, dy, view: v }) =>
          [...roadCorners(v.g, v.seed).values()].map((c) => ({
            ...c,
            x: c.x + (dx + 2) * W,
            y: c.y + (dy + 2) * H,
          })),
        );
        const before = new Map();
        const turned = new Map();
        let [checked, over, inside, people] = [0, 0, 0, 0];
        for (let t = 0, n = 0; t < 75; t += 0.05, n++) {
          stepCrowd(crowd, t, 0.05, [], vehicleBoxes(traffic));
          const spots = crowdSpots(crowd);
          stepTraffic(traffic, t, 0.05, spots);
          easeDrawn(traffic, 0.05);
          for (const v of traffic.vehicles) {
            const was = before.get(v);
            before.set(v, v.drawn);
            if (!v.drawn || !was || v.len < 2.5 || Math.hypot(v.drawn.x - was.x, v.drawn.y - was.y) > 1)
              continue;
            const by = v.drawn.yaw - was.yaw;
            const turn = Math.abs(Math.atan2(Math.sin(by), Math.cos(by)));
            expect(turn / 0.05).toBeLessThan(2.3); // never round on the spot: 90° takes most of a second or more
            turned.set(v, (turned.get(v) ?? 0) + turn);
            if (turn < 0.01 || n % 3) continue;
            checked++;
            const [cos, sin] = [Math.cos(v.drawn.yaw), Math.sin(v.drawn.yaw)];
            const [len, , width] = VEHICLES[v.type].size;
            const isOver = [-1, -0.5, 0, 0.5, 1].some((a) =>
              [-1, 1].some((b) => {
                const x = v.drawn.x + (cos * a * len) / 2 - (sin * b * width) / 2;
                const y = v.drawn.y + (sin * a * len) / 2 + (cos * b * width) / 2;
                return corners.some((c) => pastKerb(c, x, y) > 0.2);
              }),
            );
            over += isOver;
          }
          if (n % 5) continue;
          for (const p of crowd.people) {
            if (p.off) continue;
            const { x, y } = spotOf(crowd, p);
            people++;
            inside += traffic.vehicles.some((v) => {
              if (!v.drawn) return false;
              const [len, , width] = VEHICLES[v.type].size;
              const [dx, dy] = [x + 2 * W - v.drawn.x, y + 2 * H - v.drawn.y];
              const [cos, sin] = [Math.cos(v.drawn.yaw), Math.sin(v.drawn.yaw)];
              return Math.abs(dx * cos + dy * sin) < len / 2 && Math.abs(dy * cos - dx * sin) < width / 2;
            });
          }
        }
        expect([...turned.values()].filter((a) => a > 1.4).length).toBeGreaterThan(1); // some came right round
        expect(over / checked).toBeLessThan(0.05);
        expect(people).toBeGreaterThan(5000);
        expect(inside).toBe(0);
      },
      60000,
    );
  });
});
