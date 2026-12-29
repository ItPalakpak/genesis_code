// Elevated highways of 4 to 12 lanes (ROAD-LANES.md, phase 3), on real land.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { W, H, NAMES, rng } from './world.js';
import { ORIGINAL, buildView, neighbourStreets } from './realms.js';
import { LANE_TAPER, deckHalf, deckHalfAt, deckLanes, laneOf } from './highwayLanes.js';
import { LANES, MAIN_HALF } from './interchange.js';
import { LEVEL, highwayBoxes, streetHighways } from './highways.js';
import {
  highwaySpot,
  linkHighways,
  mainLanesOf,
  makeHighwayTraffic,
  stepHighways,
} from './highwayTraffic.js';
import { VEHICLES, makeTraffic, regionOf, stepTraffic } from './traffic.js';
import { elevatedBoxes, elevatedLines, stationBuildingBoxes } from './elevated.js';
import { streetStructures } from './structures.js';

const STAR = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
];
const PLANETS = {
  dravedra: STAR.concat({ x: 19, y: 9 }, { x: 25, y: 0 }),
  thuto: [
    { x: 12, y: 8 },
    { x: 20, y: 13 },
    { x: 21, y: 13 },
    { x: 20, y: 13 },
  ],
}; // both Type I
const HEART = ['thuto', 26, 6, 6, 10]; // twelve lanes north-south, through the heart of a city three map tiles long
const NARROWS = ['thuto', 26, 5, 6, 5]; // where they gather, a lane at a time
const CROSSED = ['dravedra', 3, 10, 9, 6]; // the busiest
const RAMPS = ['dravedra', 24, 20, 2, 9]; // ways on and off beside a wide deck
const SUBURB = ['dravedra', 32, 4, 3, 0]; // six lanes
const COUNTRY = ['thuto', 20, 7, 0, 9];
const PLACES = [HEART, NARROWS, CROSSED, RAMPS, SUBURB, COUNTRY];

// The cells round a place: [{ dx, dy, view, hw }], itself first.
const known = new Map();
const cellsAt = (place, rings = [1, 2]) => {
  const id = place + ':' + rings;
  if (!known.has(id)) {
    const [planet, x, y, i, j] = place;
    const path = PLANETS[planet].concat({ x, y, i, j });
    const world = { root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {}, path };
    const view = buildView(world, ORIGINAL, path);
    const near = rings.flatMap((ring) => neighbourStreets(world, ORIGINAL, path, ring));
    const cells = [{ dx: 0, dy: 0, view }, ...near].map(({ dx, dy, view: v }) => ({ dx, dy, view: v, hw: streetHighways(v.g, v.seed, 1) })); // prettier-ignore
    known.set(id, cells);
  }
  return known.get(id);
};
const alongOf = (p, dir) => p.x * dir[0] + p.y * dir[1];
// How many lanes a way has at `along` (its own way's sense), in one cell.
const lanesAt = (hw, { road, dir }, along) =>
  hw.lanes.filter(
    (l) =>
      l.road === road && l.dir.join() === dir.join() && alongOf(l.pts[0], dir) <= along && alongOf(l.pts[1], dir) >= along,
  ).length; // prettier-ignore

describe('deckLanes', () => {
  const lanesOf = (isPlain) => deckLanes({ axis: 'ns', line: 100, base: 'road/planet', isPlain });

  it('keep the plain two lanes a way where something needs a plain deck', () => {
    expect(lanesOf(() => true).spansIn(0, 500)).toEqual([]);
    expect(lanesOf(() => true).range(0, 500)).toEqual({ most: 2, least: 2 });
  });

  it('count a span inside another as the next lane out, and widen the deck by a lane over a taper', () => {
    const spans = [
      [0, 100],
      [0, 100],
      [30, 70],
    ];
    expect(spans.map((_, i) => laneOf(spans, i))).toEqual([2, 3, 4]);
    expect(deckHalfAt([], 5)).toBe(MAIN_HALF.plain);
    expect(deckHalfAt([[0, 100]], 50)).toBeCloseTo(MAIN_HALF.zone);
    expect(deckHalfAt(spans, 50)).toBeCloseTo(deckHalf(5));
    expect(deckHalfAt(spans, 30 + LANE_TAPER / 2)).toBeCloseTo((deckHalf(4) + deckHalf(5)) / 2);
  });
});

describe('how wide highways are', { timeout: 30_000 }, () => {
  it('from 4 lanes in the country to 12 in the heart of a city, never more', () => {
    const widest = (place) => Math.max(...cellsAt(place).flatMap(({ hw }) => hw.lanes.map((l) => LANES.indexOf(l.which) + 1))); // prettier-ignore
    expect(widest(COUNTRY)).toBe(2);
    expect(widest(SUBURB)).toBe(3);
    expect(widest(HEART)).toBe(6);
    const seen = new Set();
    for (const { hw } of PLACES.flatMap((place) => cellsAt(place)))
      for (const lane of hw.lanes)
        for (const p of lane.pts) seen.add(lanesAt(hw, lane, alongOf(p, lane.dir)));
    expect([...seen].sort()).toEqual([2, 3, 4, 5, 6]);
  });

  it('gain or lose one lane a way at a time, never across an edge of a cell', () => {
    let changes = 0;
    for (const { hw } of PLACES.flatMap((place) => cellsAt(place)))
      for (const { axis, spans, kMin, kMax, isBeside } of hw.roads) {
        if (isBeside) continue;
        const tapers = [...new Set(spans.flatMap(([a, b]) => [a, b - LANE_TAPER]))].filter(
          (k) => k > kMin && k < kMax,
        );
        expect(tapers.length).toBeLessThanOrEqual(1); // prettier-ignore
        for (const at of tapers) {
          changes++;
          expect(at + LANE_TAPER).toBeLessThan(axis === 'ns' ? H : W);
          const [before, after] = [at - 0.01, at + LANE_TAPER + 0.01].map((k) => deckHalfAt(spans, k));
          expect(Math.abs(after - before)).toBeGreaterThan(0.85);
          expect(Math.abs(after - before)).toBeLessThan(1.01);
        }
      }
    expect(changes).toBeGreaterThan(5);
  });

  it('go on in the next cell as wide as they came, each lane in its own line', () => {
    let wide = 0;
    for (const place of [HEART, NARROWS, CROSSED, RAMPS, SUBURB]) {
      const cells = new Map(cellsAt(place).map((c) => [c.dx + ',' + c.dy, c]));
      for (const { dx, dy, hw } of cells.values())
        for (const lane of hw.lanes) {
          const [ux, uy] = lane.dir;
          const end = lane.pts[1];
          if (alongOf(end, lane.dir) < (ux + uy > 0 ? (ux ? W : H) : 0) - 0.01) continue; // it ends in this cell
          const next = cells.get(dx + ux + ',' + (dy + uy));
          if (!next) continue;
          const goesOn = next.hw.lanes.some(
            (l) =>
              l.which === lane.which &&
              l.dir.join() === lane.dir.join() &&
              Math.hypot(l.pts[0].x + ux * W - end.x, l.pts[0].y + uy * H - end.y) < 0.1,
          );
          expect(goesOn, `${lane.id} of ${place} ${dx},${dy}`).toBe(true);
          if (LANES.indexOf(lane.which) > 1) wide++;
        }
    }
    expect(wide).toBeGreaterThan(100);
  });
});

// Whether two boxes ({ x, y, z, w, h, d, yaw }) run into each other by more than a hair.
const HAIR = 0.03;
const meets = (a, b) => {
  if (a.y + a.h <= b.y + HAIR || b.y + b.h <= a.y + HAIR) return false;
  const [ya, yb] = [a.yaw ?? 0, b.yaw ?? 0];
  return [ya, ya + Math.PI / 2, yb, yb + Math.PI / 2].every((yaw) => {
    const [ux, uy] = [Math.cos(yaw), Math.sin(yaw)];
    const reach = (o, y) =>
      (Math.abs(o.w * (Math.cos(y) * ux + Math.sin(y) * uy)) +
        Math.abs(o.d * (Math.cos(y) * uy - Math.sin(y) * ux))) /
      2;
    return Math.abs((b.x - a.x) * ux + (b.z - a.z) * uy) < reach(a, ya) + reach(b, yb) - HAIR; // prettier-ignore
  });
};

describe('a wide deck', { timeout: 30_000 }, () => {
  it.each([[HEART], [CROSSED], [RAMPS], [SUBURB]])(
    'runs into no building, train, station, ramp or other deck (%o)',
    (place) => {
      let lanes = 0;
      for (const { view, hw } of cellsAt(place).slice(0, 9)) {
        const { boxes } = highwayBoxes(hw, view.g, view.seed, 0, { past: 0 });
        const solid = boxes.filter((b) => ['deck', 'pylon', 'parapet', 'barrier', 'wall'].includes(b.kind));
        const lines = elevatedLines(view.g, view.seed, 1);
        const rails = [...elevatedBoxes(lines, 0), ...stationBuildingBoxes(lines, 0)];
        const lots = streetStructures(view.g, view.seed, 1).structures.flatMap(({ cubes }) =>
          cubes.map((q) => ({ ...q, w: q.s, h: q.s, d: q.s })),
        );
        for (const other of [...rails, ...lots]) {
          const hit = solid.find((b) => meets(b, other));
          expect(hit?.kind, `at ${other.x},${other.z} of ${view.seed}`).toBeUndefined();
        }
        // and a truck has its room on every lane, all the way
        const inWay = [...solid, ...rails, ...lots];
        const [, height, width] = VEHICLES.truck.size;
        for (const lane of hw.lanes) {
          const level = LEVEL[lane.dir[0] ? 'ew' : 'ns'];
          if (!hw.roads.some((r) => r.road === lane.road) || Math.abs(lane.pts[0].h - level) > 0.01) continue;
          const [a, b] = lane.pts;
          const [w, d] = lane.dir[0] ? [Math.abs(b.x - a.x), width] : [width, Math.abs(b.y - a.y)];
          const room = { x: (a.x + b.x) / 2, z: (a.y + b.y) / 2, y: level, w, d, h: height };
          expect(inWay.find((o) => meets(room, o))?.kind, `${lane.id} of ${view.seed}`).toBeUndefined();
          if (LANES.indexOf(lane.which) > 1) lanes++;
        }
      }
      expect(lanes).toBeGreaterThan(3);
    },
  );

  it('stands on the middle of the road below, thicker on an island', () => {
    let [slim, thick] = [0, 0];
    for (const { view, hw } of cellsAt(HEART).slice(0, 9)) {
      const middles = hw.roads.map((r) => [r.axis === 'ns' ? 'x' : 'z', r.centre]);
      for (const b of highwayBoxes(hw, view.g, view.seed, 0, { past: 0 }).boxes) {
        if (b.kind !== 'pylon' || b.y !== 0 || b.x < 0 || b.z < 0 || b.x >= W || b.z >= H) continue;
        const cell = view.g[Math.floor(b.z) * W + Math.floor(b.x)];
        if (cell.n !== NAMES.road) continue;
        expect(middles.some(([axis, at]) => Math.abs(b[axis] - at) < 0.01)).toBe(true);
        const wide = Math.min(b.w, b.d);
        if (wide > 0.2) expect(cell.isMedian).toBe(true);
        wide > 0.2 ? thick++ : slim++;
      }
    }
    expect(thick).toBeGreaterThan(10);
    expect(slim).toBeLessThan(thick);
  });
});

describe('traffic on a wide highway', { timeout: 60_000 }, () => {
  beforeEach(() => vi.spyOn(Math, 'random').mockImplementation(rng(1)));
  afterEach(() => vi.restoreAllMocks());

  const drive = (place) => {
    const cells = cellsAt(place);
    const { view } = cells[0];
    const sims = cells.map(({ dx, dy, view: v, hw }) => ({ dx, dy, tr: makeHighwayTraffic(mainLanesOf(hw), v.seed) })); // prettier-ignore
    const near = cells.slice(1).map(({ dx, dy, view: v }) => ({ dx, dy, view: v }));
    return { net: linkHighways(sims), traffic: makeTraffic(view.g, view.seed, 1, regionOf(view, near, 2)) };
  };
  const spotIn = (v, { dx, dy }) => {
    const p = highwaySpot(v);
    const [w, h, d] = VEHICLES[v.type].size;
    return { v, x: p.x + dx * W, z: p.y + dy * H, y: p.h, w, h, d, yaw: p.yaw };
  };

  it.each([[NARROWS], [CROSSED], [RAMPS]])(
    'changes lane without touching anyone or jumping (%o)',
    (place) => {
      const { net, traffic } = drive(place);
      const last = new Map();
      let changes = 0;
      for (let t = 0, step = 0; t < 60; t += 0.1, step++) {
        stepTraffic(traffic, t, 0.1);
        stepHighways(net, 0.1, traffic);
        const out = net.sims.flatMap((sim) =>
          sim.tr.vehicles.filter((v) => !v.off).map((v) => spotIn(v, sim)),
        );
        for (const o of out) {
          const was = last.get(o.v);
          if (o.v.aside && !was?.aside) changes++;
          if (o.v.aside && was) expect(Math.hypot(o.x - was.x, o.z - was.z)).toBeLessThan(0.9);
          last.set(o.v, { ...o, aside: o.v.aside });
        }
        if (step % 3) continue;
        out.sort((a, b) => a.x - b.x);
        out.forEach((a, i) => {
          for (let j = i + 1; j < out.length && out[j].x - a.x < 5; j++)
            if (Math.abs(out[j].z - a.z) < 5) expect(meets(a, out[j])).toBe(false);
        });
      }
      expect(changes).toBeGreaterThan(30);
    },
  );

  it('uses the outermost lanes too', () => {
    const { net, traffic } = drive(HEART);
    const used = new Map(LANES.map((which) => [which, new Set()]));
    for (let t = 0; t < 90; t += 0.1) {
      stepTraffic(traffic, t, 0.1);
      stepHighways(net, 0.1, traffic);
      for (const { tr } of net.sims)
        for (const v of tr.vehicles) if (!v.off && v.path.kind === 'main') used.get(v.path.which)?.add(v);
    }
    for (const which of LANES) expect(used.get(which).size, which).toBeGreaterThan(20);
  });

  it('gets drivers from the inner lanes out to an exit in time', () => {
    const { net, traffic } = drive(RAMPS);
    const from = new Map(); // driver → the lane furthest in they were seen on
    let left = 0;
    for (let t = 0; t < 180; t += 0.1) {
      stepTraffic(traffic, t, 0.1);
      stepHighways(net, 0.1, traffic);
      for (const { tr } of net.sims)
        for (const v of tr.vehicles) {
          const lane = v.off ? -1 : LANES.indexOf(v.path.which);
          if (lane >= 0) from.set(v, { least: Math.min(lane, from.get(v)?.least ?? lane), last: lane });
          else {
            const was = from.get(v);
            if (was && v.path?.part === 'access' && v.path.ground && was.last > was.least) left++;
            if (v.off || v.path?.part === 'access') from.delete(v);
          }
        }
    }
    expect(left).toBeGreaterThan(3);
  });

  it.each([[NARROWS], [CROSSED], [RAMPS], [SUBURB]])('leaves nobody standing for good in four minutes (%o)', (place) => {
    const { net, traffic } = drive(place);
    const moved = new Map();
    let longest = 0;
    for (let t = 0; t < 240; t += 0.1) {
      stepTraffic(traffic, t, 0.1);
      stepHighways(net, 0.1, traffic);
      for (const { tr } of net.sims)
        for (const v of tr.vehicles) {
          if (v.off || v.v > 0.01 || !moved.has(v)) moved.set(v, t);
          longest = Math.max(longest, t - moved.get(v));
        }
    }
    expect(longest).toBeLessThan(90);
  }); // prettier-ignore
});
