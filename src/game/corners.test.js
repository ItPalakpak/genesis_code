// Wide street corners (Rex, 2026-12-29: buses and trucks turned awkwardly round the small ones), on real land.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { W, H, NAMES, rng } from './world.js';
import { ORIGINAL, buildView, neighbourStreets } from './realms.js';
import { KERB_W, crossingTiles, roadCorners, streetRoads } from './roads.js';
import { BIG_R, CORNER_R, WIDE_R } from './cornerShape.js';
import { VEHICLES, easeDrawn, makeTraffic, regionOf, stepTraffic, vehicleBoxes } from './traffic.js';
import { crowdSpots, makeCrowd, spotOf, stepCrowd } from './crowd.js';
import { lowObstacles, obstacles } from './obstacles.js';
import { findPath, nearestOpen, tileCost } from './paths.js';
import { streetSolids } from './solids.js';
import { streetStructures } from './structures.js';
import { elevatedBoxes, elevatedLines } from './elevated.js';
import { highwayBoxes, streetHighways } from './highways.js';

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

  it('mostly have the 12 m curve, with nothing built or standing on the road inside it', () => {
    let [wide, all] = [0, 0];
    for (const { view } of cells) {
      const corners = [...roadCorners(view.g, view.seed).values()];
      all += corners.length;
      const { boxes } = streetRoads(view.g, view.seed);
      const { structures } = streetStructures(view.g, view.seed, 1);
      for (const c of corners.filter((o) => o.r === BIG_R)) {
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
        const kerb = boxes.filter((b) => {
          const [u, v] = [(c.x - b.x) * c.dx, (c.y - b.z) * c.dy];
          const ring = Math.hypot(c.r - u, c.r - v);
          return b.yaw !== undefined && b.d === KERB_W && u > 0 && v > 0 && u < c.r && v < c.r && Math.abs(ring - c.r + KERB_W / 2) < 0.01; // prettier-ignore
        });
        expect(kerb.length).toBe(20);
      }
      for (const c of corners) expect([CORNER_R, WIDE_R, BIG_R]).toContain(c.r);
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
        const sweeps = new Map(); // vehicle → [tiles driven, angle turned] while turning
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
            const far = Math.hypot(v.drawn.x - was.x, v.drawn.y - was.y);
            if (turn > 0.002) {
              const [tiles, angle] = sweeps.get(v) ?? [0, 0];
              sweeps.set(v, [tiles + far, angle + turn]);
              expect(far / 0.05).toBeLessThan(5); // at no more than town speed, catching up included
            }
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
        const round = [...sweeps.values()].filter(([, angle]) => angle > 1.4);
        const radius = round.reduce((sum, [tiles, angle]) => sum + tiles / angle, 0) / round.length;
        expect(radius).toBeGreaterThan(3.5); // more than 10 m on average
        expect(over / checked).toBeLessThan(0.02);
        expect(people).toBeGreaterThan(5000);
        expect(inside).toBe(0);
      },
      60000,
    );
  });
});

describe('an L where two roads meet with crossings', () => {
  it('has the 12 m curve on its inside too, with its crossings set back like a big junction', () => {
    // Thuto Prime: a crossing whose other two arms are gone, at the corner point (3, 1)
    const path = [{ x: 12, y: 8 }, { x: 20, y: 13 }, { x: 21, y: 13 }, { x: 20, y: 13 }, { x: 32, y: 4, i: 8, j: 9 }]; // prettier-ignore
    const world = { root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {}, path };
    const view = buildView(world, ORIGINAL, path);
    const corner = [...roadCorners(view.g, view.seed).values()].find((c) => c.x === 3 && c.y === 1);
    expect(corner).toBeDefined();
    expect(corner.isBend).toBeUndefined(); // a real junction: lights and crossings
    expect(corner.r).toBe(BIG_R);
    expect(view.g.some((cell) => cell.big !== undefined)).toBe(true);
  });
});

describe('corners that meet their roads', () => {
  const viewOf = (step) => {
    const path = PLANET.concat(step);
    return buildView(
      { root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {}, path },
      ORIGINAL,
      path,
    );
  };

  it('stand only round roads that are still there, not round one taken back to its junction', () => {
    // the road north of this crossing ends in a field and is taken away: the main road just runs on
    const view = viewOf({ x: 20, y: 13, i: 2, j: 4 });
    expect([...roadCorners(view.g, view.seed).values()].filter((c) => c.r > CORNER_R)).toEqual([]);
  });

  it('meet a narrower arm at its own edge, with no strip of land between curve and road', () => {
    // the main road east of this crossing has 2 lanes, west of it 4, and the box is as wide as the wider
    const view = viewOf({ x: 32, y: 4, i: 10, j: 6 });
    const corner = [...roadCorners(view.g, view.seed).values()].find(
      (c) => c.x === 23 && c.dx === -1 && c.dy === 1,
    );
    expect(corner).toMatchObject({ y: 16, r: BIG_R });
    // and every big corner's tile has road beside it on both sides
    for (const c of roadCorners(view.g, view.seed).values()) {
      if (c.r !== BIG_R) continue;
      const [tx, ty] = [Math.floor(c.x - (c.dx + 1) / 2), Math.floor(c.y - (c.dy + 1) / 2)];
      expect(view.g[ty * W + tx + c.dx].n).toBe('road');
      expect(view.g[(ty + c.dy) * W + tx].n).toBe('road');
    }
  });
});

describe('piers', () => {
  it('stand on no crossing, nor in the way of who turns there', () => {
    let big = 0;
    for (const step of [CITY, TOWN, { x: 32, y: 4, i: 5, j: 0 }, { x: 31, y: 15, i: 5, j: 7 }]) {
      const { view } = cellAt(step);
      const rail = elevatedBoxes(elevatedLines(view.g, view.seed, 1), 0);
      const { boxes } = highwayBoxes(streetHighways(view.g, view.seed, 1), view.g, view.seed, 0, { past: 0 });
      for (const b of [...rail, ...boxes].filter((o) => o.kind === 'pylon' && o.y < 1 && o.h > 1)) {
        if (b.x < 0 || b.z < 0 || b.x >= W || b.z >= H) continue;
        const cell = view.g[Math.floor(b.z) * W + Math.floor(b.x)];
        expect(cell.big === undefined || cell.big > 2).toBe(true);
      }
      big += view.g.filter((cell) => cell.big !== undefined).length;
    }
    expect(big).toBeGreaterThan(50);
  });
});

describe('people at a big junction', () => {
  it('cross on the stripes only, never through its middle, and never jump', () => {
    let crossed = 0;
    for (const step of [CITY, TOWN, { x: 32, y: 4, i: 5, j: 0 }, { x: 32, y: 4, i: 9, j: 9 }]) {
      const { view } = cellAt(step);
      streetSolids(view, 1);
      const crowd = makeCrowd(view.g, view.seed, 1, lowObstacles(view));
      expect(crowd.people.length).toBeGreaterThan(20);
      const last = new Map();
      for (let t = 0; t < 60; t += 0.1) {
        stepCrowd(crowd, t, 0.1);
        for (const p of crowd.people) {
          const at = spotOf(crowd, p);
          const was = last.get(p);
          if (was) expect(Math.hypot(at.x - was.x, at.y - was.y)).toBeLessThan(0.6);
          last.set(p, at);
          if (at.x < 0 || at.y < 0 || at.x >= W || at.y >= H) continue; // on the next street's land
          const { big } = view.g[Math.floor(at.y) * W + Math.floor(at.x)] ?? {};
          if (big === undefined) continue;
          expect(big).toBe(2);
          crossed++;
        }
      }
    }
    expect(crossed).toBeGreaterThan(500);
  }, 20_000); // four cells' land
});

// Rex (2027-01-02): walkers only on the sidewalks and the pedestrian crossings, never in the middle of a junction. These streets have a
// junction where a road narrows, a big junction whose two crossings lie a tile apart, a city road with a gap and one that turns into a
// country road: everywhere people once stepped onto bare road.
const ODD = [
  { x: 32, y: 4, i: 10, j: 6 },
  { x: 20, y: 13, i: 6, j: 6 },
  { x: 20, y: 13, i: 4, j: 0 },
  { x: 20, y: 13, i: 2, j: 9 },
  CITY,
];
describe('walkers on a street', () => {
  it('set foot on the road only on a zebra crossing or the refuge half-way over one', () => {
    let crossed = 0;
    for (const step of ODD) {
      const { view } = cellAt(step);
      streetSolids(view, 1);
      const { tiles } = crossingTiles(view.g, view.seed);
      for (const civ of [0, 2]) {
        const crowd = makeCrowd(view.g, view.seed, civ, lowObstacles(view));
        for (let t = 0; t < 60; t += 0.1) {
          stepCrowd(crowd, t, 0.1);
          for (const p of crowd.people) {
            const at = spotOf(crowd, p);
            if (at.x < 0 || at.y < 0 || at.x >= W || at.y >= H) continue; // on the next street's land
            const i = Math.floor(at.y) * W + Math.floor(at.x);
            const cell = view.g[i];
            if (cell.n !== NAMES.road || cell.label === 'car park') continue;
            expect(tiles.has(i)).toBe(true);
            crossed++;
          }
        }
      }
    }
    expect(crossed).toBeGreaterThan(500);
  }, 30_000);

  it('the story characters too: their ways go over crossings, never through a junction, and seldom across the road elsewhere', () => {
    let [ways, over, across] = [0, 0, 0];
    for (const step of [...ODD, TOWN]) {
      const { view } = cellAt(step);
      streetSolids(view, 1);
      const { tiles, middles, lanes } = crossingTiles(view.g, view.seed);
      const open = view.g
        .map((cell, i) => i)
        .filter((i) => view.g[i].n !== NAMES.road && tileCost(view, i) < Infinity);
      const r = rng(7);
      for (let k = 0; k < 60; k++) {
        const [a, b] = [0, 1].map(() => open[Math.floor(r() * open.length)]);
        let at = { x: a % W, y: Math.floor(a / W) };
        const route = findPath(view, at, { x: b % W, y: Math.floor(b / W) });
        if (!route) continue;
        ways++;
        for (const next of route) {
          const i = next.y * W + next.x;
          expect(middles.has(i)).toBe(false);
          if (tiles.has(i)) over++;
          // onto a lane or across it (along the road's edge, past a building right at the kerb, is another matter)
          if (lanes.has(i) && (lanes.get(i) === 'ns' ? next.x !== at.x : next.y !== at.y)) across++;
          at = next;
        }
      }
      for (const i of middles) expect(tileCost(view, i)).toBe(Infinity);
      for (const i of lanes.keys())
        expect(nearestOpen(view, i % W, Math.floor(i / W))).not.toEqual({ x: i % W, y: Math.floor(i / W) }); // nobody goes to stand there
    }
    expect(ways).toBeGreaterThan(200);
    expect(over).toBeGreaterThan(100); // they do cross
    expect(across).toBeLessThan(over / 2);
  }, 30_000);
});
