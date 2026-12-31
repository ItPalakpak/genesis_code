// Main roads of 4 to 12 lanes (ROAD-LANES.md, phase 1), on real land.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HIGHWAY_EVERY,
  MAX_WIDTH,
  SPAN,
  W,
  H,
  cityStreetAt,
  isRoadOpen,
  medianOf,
  rng,
  roadAt,
  roadFloor,
  roadPos,
  roadWidthAt,
  windowBase,
} from './world.js';
import { ORIGINAL, buildView, neighbourStreets } from './realms.js';
import { streetRoads } from './roads.js';
import { VEHICLES, easeDrawn, makeTraffic, regionOf, stepTraffic } from './traffic.js';
import { makeCrowd, spotOf, stepCrowd } from './crowd.js';
import { lowObstacles } from './obstacles.js';
import { streetSolids } from './solids.js';

const STAR = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
];
const PLANET = '12,8/25,14/19,9/25,0'; // Type I, with cities a whole street large and two of them side by side
const CITY = [3, 9];
const AVENUE = { x: 4, y: 10, i: 1, j: 6 }; // one of twelve lanes, its crossings whole on the map
const HEART = { x: 3, y: 9, i: 7, j: 7 }; // where two roads of twelve lanes cross
const QUARTER = { x: 4, y: 9, i: 1, j: 7 }; // beside it
const EDGE = { x: 4, y: 10, i: 2, j: 10 }; // where drivers leave the map in the middle of a lane change
const cellAt = (step) => {
  const path = STAR.concat({ x: 25, y: 0 }, step);
  const world = { root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {}, path };
  const view = buildView(world, ORIGINAL, path);
  return { view, near: () => [1, 2].flatMap((ring) => neighbourStreets(world, ORIGINAL, path, ring)) };
};
// The main roads through a street: [{ axis, index, stretches: [{ m, width }] }], stretch m from crossing road m to the next.
const mainRoads = (x, y) => {
  const base = windowBase(PLANET, { x, y });
  const [x0, y0] = [((x * SPAN) % W) * W, y * SPAN * H];
  const out = [];
  for (const [axis, other, a0, along, c0, across] of [
    ['x', 'y', x0, W * SPAN, y0, H * SPAN],
    ['y', 'x', y0, H * SPAN, x0, W * SPAN],
  ])
    for (let i = Math.ceil(roadFloor(a0, axis) / 8) * 8; roadPos(i, axis) < a0 + along; i += 8) {
      const stretches = [];
      for (let m = roadFloor(c0, other); roadPos(m, other) < c0 + across; m++) {
        const middle = Math.floor((roadPos(m, other) + roadPos(m + 1, other)) / 2) + 1;
        stretches.push({ m, width: roadWidthAt(i, axis, middle, base) });
      }
      out.push({ axis, index: i, stretches, base });
    }
  return out;
};
const PLACES = [CITY, [4, 10], [25, 22], [13, 15], [32, 4], [20, 13], [12, 14], [2, 9]];

describe('how wide main roads are', () => {
  const roads = PLACES.flatMap(([x, y]) => mainRoads(x, y));

  it('from 4 lanes in the country to 12 in the heart of a city, never more', () => {
    const lanes = new Set(roads.flatMap((r) => r.stretches.map(({ width }) => width - medianOf(width))));
    expect([...lanes].sort((a, b) => a - b)).toEqual([4, 6, 8, 10, 12]);
    expect(MAX_WIDTH - medianOf(MAX_WIDTH)).toBe(12);
  });

  it('gain or lose one step at a time, and only where a road crosses on both sides', () => {
    let changes = 0;
    for (const { axis, index, stretches, base } of roads)
      stretches.slice(1).forEach(({ m, width }, k) => {
        const before = stretches[k].width;
        if (before === width) return;
        changes++;
        expect(Math.abs(width - before)).toBe(2);
        const other = axis === 'x' ? 'y' : 'x';
        expect(isRoadOpen(base, other, m, index - 1) && isRoadOpen(base, other, m, index)).toBe(true);
      });
    expect(changes).toBeGreaterThan(20);
  });

  it('have their plain width where two highways may meet out of town: ramps come down on it', () => {
    let met = 0;
    for (const { axis, index, stretches, base } of roads) {
      const [own, crossing] = axis === 'x' ? ['ns', 'ew'] : ['ew', 'ns'];
      if (index % HIGHWAY_EVERY[own]) continue;
      for (const { m } of stretches) {
        if (m % HIGHWAY_EVERY[crossing]) continue;
        const [gx, gy] = axis === 'x' ? [roadPos(index, 'x') + 1, roadPos(m, 'y') + 1] : [roadPos(m, 'x') + 1, roadPos(index, 'y') + 1]; // prettier-ignore
        if (cityStreetAt(base, gx, gy)) continue;
        met++;
        for (const by of [-30, -10, 10, 30])
          expect(roadWidthAt(index, axis, (axis === 'x' ? gy : gx) + by, base)).toBe(4);
      }
    }
    expect(met).toBeGreaterThan(1);
  });

  it('are the same from the street next door', () => {
    const [x, y] = CITY;
    const [here, beside] = [x, x + 1].map((sx) => windowBase(PLANET, { x: sx, y }));
    const edge = (x + 1) * SPAN * W;
    for (let gy = y * SPAN * H; gy < (y + 1) * SPAN * H; gy += 3)
      for (let gx = edge - 4 * W; gx < edge + 4 * W; gx += 2) {
        const at = (base) => [roadAt(gx % (W * W), 'x', gy, base), roadAt(gy, 'y', gx % (W * W), base)];
        expect(at(beside)).toEqual(at(here));
      }
  });
});

describe('a street with roads of twelve lanes', { timeout: 30_000 }, () => {
  beforeEach(() => vi.spyOn(Math, 'random').mockImplementation(rng(1)));
  afterEach(() => vi.restoreAllMocks());

  it('has an island between the two ways where nobody drives', () => {
    const { view, near } = cellAt(HEART);
    const islands = view.g.filter((cell) => cell.isMedian);
    expect(islands.length).toBeGreaterThan(40);
    expect(streetRoads(view.g, view.seed).parts.some((p) => p.name === 'Traffic island')).toBe(true);
    const traffic = makeTraffic(view.g, view.seed, 1, regionOf(view, near(), 2));
    expect(Math.max(...traffic.lanes.map((l) => l.sameWay.length))).toBeGreaterThanOrEqual(6);
    const { g, cols } = traffic.map;
    for (const lane of traffic.lanes)
      lane.open.forEach((isOpen, k) => {
        const along = lane.dir > 0 ? k : lane.length - 1 - k;
        const cell = lane.axis === 'ns' ? g[along * cols + lane.tile] : g[lane.tile * cols + along];
        if (isOpen) expect(cell.isMedian).toBeUndefined();
      });
  });

  it.each([
    [HEART, 10],
    [QUARTER, 10],
    [EDGE, 2],
  ])('lets drivers change lane without touching anyone or jumping (%o)', (step, least) => {
    const { view, near } = cellAt(step);
    const traffic = makeTraffic(view.g, view.seed, 1, regionOf(view, near(), 2));
    const last = new Map();
    let changes = 0;
    for (let t = 0; t < 40; t += 0.1) {
      stepTraffic(traffic, t, 0.1);
      easeDrawn(traffic, 0.1);
      const out = traffic.vehicles.filter((v) => v.drawn && !v.off && !v.parked);
      for (const v of out) {
        const was = last.get(v);
        if (was && v.aside && !was.aside) changes++;
        if (was && v.aside) expect(Math.hypot(v.drawn.x - was.x, v.drawn.y - was.y)).toBeLessThan(0.8);
        last.set(v, { x: v.drawn.x, y: v.drawn.y, aside: v.aside });
      }
      // whoever is between two lanes has them both to themself
      for (const v of out.filter((o) => o.aside)) {
        const { axis } = traffic.lanes[v.lane];
        const [len, , width] = VEHICLES[v.type].size;
        for (const o of out) {
          if (o === v || traffic.lanes[o.lane].axis !== axis || o.aside) continue;
          const [olen, , owidth] = VEHICLES[o.type].size;
          const [dx, dy] = [Math.abs(o.drawn.x - v.drawn.x), Math.abs(o.drawn.y - v.drawn.y)];
          const [along, across] = axis === 'ns' ? [dy, dx] : [dx, dy];
          expect(along < (len + olen) / 2 && across < (width + owidth) / 2).toBe(false);
        }
      }
    }
    expect(changes).toBeGreaterThan(least);
  });

  it('is crossed in two goes: people get over, wait on the island, and stay on the stripes', () => {
    const { view } = cellAt(AVENUE);
    streetSolids(view, 1);
    const crowd = makeCrowd(view.g, view.seed, 1, lowObstacles(view));
    const last = new Map();
    let [waited, onStripes] = [0, 0];
    for (let t = 0; t < 120; t += 0.1) {
      stepCrowd(crowd, t, 0.1);
      for (const p of crowd.people) {
        const at = spotOf(crowd, p);
        const was = last.get(p);
        if (was) expect(Math.hypot(at.x - was.x, at.y - was.y)).toBeLessThan(0.6);
        last.set(p, at);
        const cell = view.g[Math.floor(at.y) * W + Math.floor(at.x)];
        if (at.x < 0 || at.y < 0 || at.x >= W || at.y >= H || cell.big === undefined) continue;
        // stepping off a crossing onto the kerb, a person's middle may be a hair over the tile before it
        const KERB_HAIR = 0.06;
        const isOff = (dx, dy) =>
          view.g[Math.floor(at.y + dy) * W + Math.floor(at.x + dx)]?.big === undefined;
        if ([[KERB_HAIR, 0], [-KERB_HAIR, 0], [0, KERB_HAIR], [0, -KERB_HAIR]].some(([dx, dy]) => isOff(dx, dy))) continue; // prettier-ignore
        expect(cell.big).toBe(2);
        onStripes++;
        if (cell.isMedian && !p.walking) waited++;
      }
    }
    expect(onStripes).toBeGreaterThan(500);
    expect(waited).toBeGreaterThan(20);
  });
});
