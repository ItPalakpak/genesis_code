// Winding country roads (ROAD-LANES.md, phase 2), on real land.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { H, NAMES, SPAN, W, armsAt, cellRow, gen, landCell, rng, windingRoads, windowBase } from './world.js';
import { ORIGINAL, buildView, cellView, neighbourStreets } from './realms.js';
import { PART, SQUARE, planSquare } from './roadPlan.js';
import { STUB } from './countryRoads.js';
import { COUNTRY_ROAD, isCut } from './countryLand.js';
import { airportAt } from './airports.js';
import { portAt } from './ports.js';
import { obstacles } from './obstacles.js';
import { solidsOf, streetSolids } from './solids.js';
import { streetPlants } from './space.js';
import { streetStructures } from './structures.js';
import { windingBoxes } from './windingBoxes.js';
import { VEHICLES, easeDrawn, makeTraffic, regionOf, stepTraffic } from './traffic.js';
import { curvePoint, isCurved, nearestOn } from './curvedLanes.js';

const STAR = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
];
const PLANETS = {
  dravedra: STAR.concat({ x: 25, y: 0 }),
  thuto: [
    { x: 12, y: 8 },
    { x: 20, y: 13 },
    { x: 21, y: 13 },
    { x: 20, y: 13 },
  ],
}; // both Type I
const mod = (v, n) => ((v % n) + n) % n;
const baseOf = (planet, x, y) => windowBase(PLANETS[planet].map((p) => `${p.x},${p.y}`).join('/'), { x, y });
const STREETS = [
  ['dravedra', 17, 4],
  ['thuto', 12, 5],
  ['dravedra', 20, 13],
  ['thuto', 34, 14],
  ['dravedra', 25, 13],
  ['thuto', 2, 7],
  ['dravedra', 29, 11],
  ['thuto', 25, 13],
  ['dravedra', 10, 3],
  ['dravedra', 32, 13],
  ['thuto', 29, 11],
  ['thuto', 16, 4],
  ['dravedra', 2, 6],
];
// The winding roads over street (x, y) or within `past` tiles of it, as its window counts tiles; x0, y0 its corner.
const roadsOf = (planet, x, y, past = 0) => {
  const base = baseOf(planet, x, y);
  const [x0, y0] = [mod(x * SPAN, W) * W, y * SPAN * H];
  const [w, h] = [SPAN * W, SPAN * H];
  const isBy = ([gx, gy]) => gx > x0 - past && gy > y0 - past && gx < x0 + w + past && gy < y0 + h + past;
  const roads = windingRoads(base, x0 - past, y0 - past, w + 2 * past, h + 2 * past);
  return { base, x0, y0, roads: roads.filter((r) => r.points.some(isBy)) };
};

describe('winding roads', () => {
  const all = STREETS.map(([planet, x, y]) => ({ planet, x, y, ...roadsOf(planet, x, y) }));
  const each = all.flatMap(({ base, roads }) => roads.map((road) => ({ base, road })));

  it('run through the country in long curves, some of four lanes', () => {
    expect(each.length).toBeGreaterThan(70);
    expect(each.filter(({ road }) => road.width === 4).length).toBeGreaterThan(5);
    expect(each.filter(({ road }) => road.width === 2).length).toBeGreaterThan(40);
    let bent = 0;
    for (const { road } of each) {
      const headings = road.points
        .slice(1)
        .map(([x, y], k) => Math.atan2(y - road.points[k][1], x - road.points[k][0]));
      const turns = headings
        .slice(4)
        .map((a, k) => Math.abs(Math.atan2(Math.sin(a - headings[k]), Math.cos(a - headings[k]))));
      expect(Math.max(...turns)).toBeLessThan(4 / 15); // no tighter than 15 tiles, 45 m
      if (Math.max(...turns) > 4 / 200) bent++;
    }
    expect(bent / each.length).toBeGreaterThan(0.9);
  });

  it('lead from one junction to another, and leave both straight', () => {
    for (const { base, road } of each) {
      const [i, j] = road.square.map((s) => s * SQUARE);
      for (const [end, k] of road.ends.map((e, n) => [e, n])) {
        const arms = armsAt(base, i + end.x, j + end.y);
        expect(arms[end.dx ? (end.dx > 0 ? 'e' : 'w') : end.dy > 0 ? 's' : 'n']).toBe(true);
        expect(Object.values(arms).filter(Boolean).length).toBeGreaterThan(1);
        const [a, b] = k ? [road.points.at(-1), road.points.at(-2)] : road.points;
        expect((b[0] - a[0]) * end.dx + (b[1] - a[1]) * end.dy).toBeGreaterThan(
          0.99 * Math.hypot(b[0] - a[0], b[1] - a[1]),
        );
      }
    }
  });

  it('keep off the sea, the mountains and each other', () => {
    for (const { base, road } of each) {
      const land = gen(1, base);
      for (const [gx, gy] of road.points) {
        const row = cellRow(base, gy);
        if (row < 0 || row * W >= land.length) continue;
        expect([NAMES.ocean, NAMES.mtn]).not.toContain(land[row * W + mod(Math.floor(gx / W), W)].n);
      }
    }
    for (const { roads } of all)
      for (const [k, a] of roads.entries())
        for (const b of roads.slice(k + 1))
          for (const p of a.points)
            for (const q of b.points)
              if (Math.abs(p[0] - q[0]) < 6) expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeGreaterThan(6);
  });

  it('are the same from the street next door', () => {
    const named = ({ base, roads }) =>
      new Map(
        roads.map((road) => {
          const [gx, gy] = road.points[0];
          const { col } = landCell(base, mod(Math.floor(gx / W), W));
          const line = road.points.map(([px, py]) => [(px - gx).toFixed(3), (py - gy).toFixed(3)].join());
          return [`${col}:${mod(gx, W)},${gy}`, [road.width, isCut(base, 1, road), ...line].join(' ')];
        }),
      );
    const isShared =
      (x0, y0, dx) =>
      ([gx, gy]) =>
        dx
          ? Math.abs(gx - x0 - SPAN * W) < 60 && gy > y0 && gy < y0 + SPAN * H
          : Math.abs(gy - y0 - SPAN * H) < 60 && gx > x0 && gx < x0 + SPAN * W;
    let shared = 0;
    for (const [planet, x, y] of STREETS)
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
      ]) {
        const here = roadsOf(planet, x, y, 80);
        const there = named(roadsOf(planet, x + dx, y + dy, 80));
        const near = {
          ...here,
          roads: here.roads.filter((r) => r.points.some(isShared(here.x0, here.y0, dx))),
        };
        for (const [place, road] of named(near)) {
          shared++;
          expect(there.get(place)).toBe(road);
        }
      }
    expect(shared).toBeGreaterThan(40);
  }, 60_000);
});

describe('planSquare with winding roads', () => {
  // a stand-in for the land: some ways find room for a curve, some do not
  const plans = Array.from({ length: 120 }, (_, n) => {
    const r = rng(n);
    const sea = r() < 0.5 ? Math.floor(r() * SQUARE) : SQUARE; // no land past this road
    return planSquare({
      seed: `winding${n}`,
      inTown: (axis, road, m) =>
        n % 3 === 0 && (axis === 'x' ? road : m) < 4 && (axis === 'x' ? m : road) < 4,
      isKept: (axis, road) => n % 4 === 0 && axis === 'y' && road === 4,
      isShut: (axis, road, m) => n % 3 > 0 && (axis === 'x' ? m + 1 : road) > sea,
      isRim: (i, j) => n % 3 === 0 || j <= sea,
      wind: ({ ends }) => (r() < 0.7 ? { points: [], width: r() < 0.5 ? 4 : 2, ends } : null),
    });
  });
  // every junction → the junctions its roads lead to
  const graphOf = (plan) => {
    const ways = new Map();
    const at = (x, y) => `${x},${y}`;
    const join = (a, b) => {
      for (const [n, o] of [
        [a, b],
        [b, a],
      ])
        ways.set(n, [...(ways.get(n) ?? []), o]);
    };
    for (let road = 1; road < SQUARE; road++)
      for (let m = 0; m < SQUARE; m++) {
        if (plan.x[road * SQUARE + m] === PART.whole) join(at(road, m), at(road, m + 1));
        if (plan.y[road * SQUARE + m] === PART.whole) join(at(m, road), at(m + 1, road));
      }
    for (const { ends } of plan.curves) join(...ends.map((e) => at(e.x, e.y)));
    return ways;
  };
  const isInner = (n) => n.split(',').every((v) => v > 0 && v < SQUARE);

  it('leaves no dead end in the country', () => {
    let curves = 0;
    for (const [n, plan] of plans.entries()) {
      curves += plan.curves.length;
      if (n % 4 === 0) continue; // a road that has to stay may end at the sea
      for (const [node, next] of graphOf(plan))
        if (isInner(node)) expect(next.length, `${n}: ${node}`).toBeGreaterThan(1);
    }
    expect(curves).toBeGreaterThan(150);
  });

  it('leaves nothing cut off from the main roads', () => {
    for (const plan of plans) {
      const ways = graphOf(plan);
      const open = [...ways.keys()].filter((n) => !isInner(n));
      const seen = new Set();
      while (open.length) {
        const n = open.pop();
        if (seen.has(n)) continue;
        seen.add(n);
        open.push(...(ways.get(n) ?? []));
      }
      expect(seen.size).toBe(ways.size);
    }
  });

  it('starts every curve on the straight part of its own road', () => {
    for (const plan of plans)
      for (const { ends, width } of plan.curves)
        for (const { x, y, dx, dy } of ends) {
          const [list, road, m, bit] = dx ? [plan.y, y, dx > 0 ? x : x - 1, dx > 0 ? PART.start : PART.end] : [plan.x, x, dy > 0 ? y : y - 1, dy > 0 ? PART.start : PART.end]; // prettier-ignore
          expect(list[road * SQUARE + m] & bit).toBe(bit);
          expect(Boolean(list[road * SQUARE + m] & PART.wide) || width === 2).toBe(true);
        }
  });
});

describe('the land by a winding road', { timeout: 60_000 }, () => {
  // cells the roads run through: [planet, x, y, how many of the street's roads to follow]
  const cellsBy = (planet, x, y) => {
    const world = {
      root: ORIGINAL,
      multiverses: [ORIGINAL],
      realms: {},
      views: {},
      path: PLANETS[planet].concat({ x, y }),
    };
    const { base, x0, y0, roads } = roadsOf(planet, x, y);
    const cells = new Map();
    const at = (gx, gy) => {
      const [i, j] = [Math.floor((gx - x0) / W), Math.floor((gy - y0) / H)];
      if (i < 0 || j < 0 || i >= SPAN || j >= SPAN) return null;
      const id = `${i},${j}`;
      if (!cells.has(id)) cells.set(id, cellView(world, ORIGINAL, PLANETS[planet].concat({ x, y, i, j })));
      const view = cells.get(id);
      return { view, cell: view.g[(Math.floor(gy) - y0 - j * H) * W + Math.floor(gx) - x0 - i * W] };
    };
    return { base, roads: roads.filter((r) => !isCut(base, 1, r)).slice(0, 6), at, cells };
  };
  const places = [STREETS[0], STREETS[3], STREETS[5], STREETS[8]].map((s) => cellsBy(...s));

  it('is road all the way, from the junction at one end to that at the other', () => {
    let seen = 0;
    for (const { roads, at } of places)
      for (const { points, ends } of roads) {
        for (const p of points.slice(1, -1)) {
          const found = at(...p);
          if (!found) continue;
          seen++;
          expect(found.cell).toMatchObject({ n: NAMES.road, winding: true, label: COUNTRY_ROAD });
        }
        for (const [n, { dx, dy }] of ends.entries()) {
          const [x, y] = n ? points.at(-1) : points[0];
          for (let k = 1; k < STUB; k++) {
            const found = at(x - dx * k - (dx ? 0.01 : 0), y - dy * k - (dy ? 0.01 : 0));
            if (found) expect(found.cell.n).toBe(NAMES.road);
          }
        }
      }
    expect(seen).toBeGreaterThan(400);
  });

  it('has nothing built or growing on it, and no fence across it', () => {
    let plants = 0;
    for (const { base, roads, at, cells } of places) {
      for (const { points } of roads)
        for (const p of points) if (at(...p)) expect(airportAt(base, ...p) ?? portAt(base, ...p)).toBeNull();
      for (const view of cells.values()) {
        const strips = windingBoxes(view.g, view.seed, { isPainted: false });
        const isOn = (x, z, room) =>
          strips.some((b) => {
            const [u, v] = [
              (x - b.x) * Math.cos(b.yaw) + (z - b.z) * Math.sin(b.yaw),
              (z - b.z) * Math.cos(b.yaw) - (x - b.x) * Math.sin(b.yaw),
            ];
            return Math.abs(u) < b.w / 2 + room && Math.abs(v) < b.d / 2 + room;
          });
        for (const { cubes } of streetStructures(view.g, view.seed, 1).structures)
          for (const c of cubes) expect(isOn(c.x, c.z, c.s / 2)).toBe(false);
        for (const p of streetPlants(view.g, view.seed, view.look)) {
          plants++;
          expect(isOn(p.x + 0.5, p.y + 0.5, 0.3)).toBe(false);
        }
        view.g.forEach(
          (cell, i) => cell.crop && expect(isOn((i % W) + 0.5, Math.floor(i / W) + 0.5, 0.2)).toBe(false),
        );
      }
    }
    expect(plants).toBeGreaterThan(1000);
  });

  it('can be walked on and over, from the lawn on one side to the other', () => {
    let over = 0;
    for (const { cells } of places)
      for (const view of [...cells.values()].slice(0, 3)) {
        streetSolids(view, 1);
        const solids = solidsOf(view);
        const all = obstacles(view);
        view.g.forEach((cell, i) => {
          if (!cell.winding) return;
          expect(all.has(i)).toBe(false);
          expect(solids.spot(i)).toBeTruthy();
          const x = i % W;
          if (x < W - 1 && !all.has(i + 1) && [NAMES.grass, NAMES.road].includes(view.g[i + 1].n)) {
            over++;
            expect(solids.canPass(i, i + 1)).toBe(true);
          }
        });
      }
    expect(over).toBeGreaterThan(100);
  });
});

// Whether two vehicles as drawn, { x, y, yaw, len, width }, overlap: turned boxes, by their four axes.
function isTouching(a, b) {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  if (Math.hypot(dx, dy) > (a.len + b.len) / 2 + 1) return false;
  return [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2].every((axis) => {
    const [cx, cy] = [Math.cos(axis), Math.sin(axis)];
    const reach = ({ yaw, len, width }) =>
      (Math.abs(Math.cos(yaw) * cx + Math.sin(yaw) * cy) * len +
        Math.abs(-Math.sin(yaw) * cx + Math.cos(yaw) * cy) * width) /
      2;
    return Math.abs(dx * cx + dy * cy) < reach(a) + reach(b);
  });
}

describe('traffic on winding roads', { timeout: 60_000 }, () => {
  beforeEach(() => vi.spyOn(Math, 'random').mockImplementation(rng(1)));
  afterEach(() => vi.restoreAllMocks());
  const trafficAt = (planet, step) => {
    const path = PLANETS[planet].concat(step);
    const world = { root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {}, path };
    const view = buildView(world, ORIGINAL, path);
    const near = [1, 2].flatMap((ring) => neighbourStreets(world, ORIGINAL, path, ring));
    return { view, traffic: makeTraffic(view.g, view.seed, 1, regionOf(view, near, 2)) };
  };
  const PLACES = [
    ['thuto', { x: 25, y: 13, i: 8, j: 5 }],
    ['dravedra', { x: 2, y: 6, i: 0, j: 4 }],
    ['thuto', { x: 16, y: 4, i: 9, j: 5 }],
  ];

  it.each(PLACES)('follows the curve from junction to junction and never touches (%s %o)', (planet, step) => {
    const { traffic } = trafficAt(planet, step);
    const { g, cols } = traffic.map;
    const last = new Map();
    const standing = new Map();
    let [onCurve, joined, left] = [0, 0, 0];
    for (let t = 0; t < 300; t += 0.1) {
      stepTraffic(traffic, t, 0.1);
      easeDrawn(traffic, 0.1);
      const out = traffic.vehicles.filter((v) => !v.off && !v.parked && v.drawn);
      for (const v of last.keys()) if (v.off || v.parked) last.delete(v); // it comes back somewhere else
      const bodies = [];
      for (const v of out) {
        const lane = traffic.lanes[v.lane];
        const was = last.get(v);
        last.set(v, { isCurved: isCurved(lane), x: v.drawn.x, y: v.drawn.y });
        standing.set(v, v.v < 0.05 ? (standing.get(v) ?? 0) + 0.1 : 0);
        if (was && !was.isCurved && isCurved(lane)) joined++;
        if (was?.isCurved && !isCurved(lane)) left++;
        const [len, , width] = VEHICLES[v.type].size;
        const isJoining = lane.on?.some(({ at }) => Math.abs(at - v.p) < 6); // where the straight road meets the curve
        if (isCurved(lane) || isJoining) bodies.push({ ...v.drawn, len, width });
        if (!isCurved(lane)) continue;
        onCurve++;
        const spot = curvePoint(lane, v.p);
        expect(Math.hypot(v.drawn.x - spot.x, v.drawn.y - spot.y)).toBeLessThan(0.3);
        if (v.p > 1 && v.p < lane.length - 1) {
          expect(nearestOn(lane, v.drawn.x, v.drawn.y).off).toBeLessThan(0.8);
          const cell = g[Math.floor(v.drawn.y) * cols + Math.floor(v.drawn.x)];
          if (cell) expect(cell.n).toBe(NAMES.road);
        }
        if (was) expect(Math.hypot(v.drawn.x - was.x, v.drawn.y - was.y)).toBeLessThan(0.8); // never a jump
      }
      for (const [k, a] of bodies.entries())
        for (const b of bodies.slice(k + 1)) expect(isTouching(a, b)).toBe(false);
    }
    expect(onCurve).toBeGreaterThan(3000);
    expect(joined).toBeGreaterThan(20);
    expect(left).toBeGreaterThan(20);
    for (const [v, seconds] of standing)
      if (last.has(v) && !v.off && !v.parked) expect(seconds).toBeLessThan(150);
  });

  it('stops for someone out on the curve', () => {
    const { traffic } = trafficAt(...PLACES[2]);
    const lane = traffic.lanes.filter(isCurved).sort((a, b) => b.length - a.length)[0];
    const at = curvePoint(lane, lane.length / 2);
    const [ox, oy] = traffic.origin;
    let closest = Infinity;
    let waited = 0;
    for (let t = 0; t < 120; t += 0.1) {
      stepTraffic(traffic, t, 0.1, t < 1 ? [] : [{ x: at.x - ox, y: at.y - oy }]);
      if (t < 5) continue; // whoever was too near to stop is past
      for (const v of traffic.vehicles) {
        if (v.off || v.parked || traffic.lanes[v.lane] !== lane) continue;
        const front = lane.length / 2 - v.p - v.len / 2;
        if (front < -v.len) continue; // past them already
        closest = Math.min(closest, front);
        if (v.v < 0.05 && front < 2) waited++;
      }
    }
    expect(closest).toBeGreaterThan(0.2);
    expect(waited).toBeGreaterThan(10);
  });
});

describe('open country', () => {
  it('has few right-angled bends left', () => {
    let [bends, roads] = [0, 0];
    for (const [planet, x, y] of STREETS) {
      const { base, roads: here } = roadsOf(planet, x, y);
      roads += here.length;
      const squares = new Set(here.map((r) => r.square.join()));
      for (const [i, j] of [...squares].map((s) => s.split(',').map(Number)))
        for (let a = 1; a < SQUARE; a++)
          for (let b = 1; b < SQUARE; b++) {
            const { n, s, w, e } = armsAt(base, i * SQUARE + a, j * SQUARE + b);
            if (n === s || w === e) continue;
            bends++;
          }
    }
    expect(roads).toBeGreaterThan(70);
    expect(bends / roads).toBeLessThan(1.2); // most of them in towns
  });
});
