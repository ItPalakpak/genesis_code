// Ramps between the elevated highways and the ground roads, on real land.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { W, H, P, SPAN, NAMES, cellRow, isInTown, landCell, rng, windowBase } from './world.js';
import { ORIGINAL, buildView, neighbourStreets, seedKey } from './realms.js';
import { accessRamps } from './highwayAccess.js';
import { LANE, RAMP_ANGLE } from './interchange.js';
import {
  LEVEL,
  crossingKey,
  highwayBoxes,
  planetCoastalNetwork,
  rampsBeside,
  streetHighways,
} from './highways.js';
import {
  highwaySpot,
  linkHighways,
  mainLanesOf,
  makeHighwayTraffic,
  stepHighways,
} from './highwayTraffic.js';
import { VEHICLES, makeTraffic, regionOf, stepTraffic, streetSpot, vehicleBoxes } from './traffic.js';
import { crowdSpots, makeCrowd, spotOf, stepCrowd } from './crowd.js';
import { lowObstacles, obstacles } from './obstacles.js';
import { streetSolids } from './solids.js';
import { streetStructures } from './structures.js';
import { streetSubway } from './subway.js';

const WRAP = W * W;
const mod = (v, n) => ((v % n) + n) % n;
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
const netOf = (planet, x, y) => {
  const base = windowBase(seedKey({}, ORIGINAL, PLANETS[planet]), { x, y });
  return { base, net: planetCoastalNetwork(base, 1, false) };
};
// The accesses on a street: { access, i, j (the cell its crossing is in), isTown }.
const accessesIn = (planet, x, y) => {
  const { base, net } = netOf(planet, x, y);
  return net.accesses
    .map((access) => {
      const ns = access.stem.axis === 'ns';
      const [gx, gy] = [ns ? access.stem.centreGlobal : access.at, ns ? access.at : access.stem.centreGlobal];
      const { col, row } = landCell(base, cellRow(base, gy) * W + Math.floor(mod(gx, WRAP) / W));
      const place = `${access.stem.axis}:${col * W + mod(gx, W)},${gy}`;
      return { access, col, row, place, isTown: isInTown(base, Math.floor(mod(gx, WRAP)), Math.floor(gy)) };
    })
    .filter(({ col, row }) => Math.floor(col / SPAN) === x && Math.floor(row / SPAN) === y)
    .map((a) => ({ ...a, i: a.col % SPAN, j: a.row % SPAN }));
};
const viewAt = (planet, x, y, { i, j }) => {
  const path = PLANETS[planet].concat({ x, y, i, j });
  const world = { root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {}, path };
  return { path, world, view: buildView(world, ORIGINAL, path) };
};
const isAccess = (path) => path?.part === 'access';

describe('accessRamps', () => {
  it('lead from the outer lane to the ground and back, in one smooth curve, no steeper than other ramps', () => {
    for (const level of Object.values(LEVEL))
      for (const [aside, lane] of [
        [3.2, 1.5],
        [4.2, 2.5],
      ]) {
        const { down, up } = accessRamps({ level, aside, lane });
        expect(down[0]).toMatchObject({ w: LANE.outer, h: level });
        expect(down.at(-1).u).toBeCloseTo(0);
        expect(down.at(-1).w).toBeCloseTo(lane);
        expect(down.at(-1).h).toBe(0);
        expect(up[0]).toMatchObject({ u: 0, w: lane, h: 0 });
        expect(up.at(-1).w).toBeCloseTo(LANE.outer);
        expect(up.at(-1).h).toBeCloseTo(level);
        for (const pts of [down, up])
          for (let i = 1; i < pts.length; i++) {
            const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]];
            const along = Math.hypot(b.u - a.u, b.w - a.w);
            expect(Math.abs(b.h - a.h) / along).toBeLessThan(Math.tan(RAMP_ANGLE) + 0.02);
            if (!c) continue;
            const turn = Math.atan2(c.w - b.w, c.u - b.u) - Math.atan2(b.w - a.w, b.u - a.u);
            expect(Math.abs(turn)).toBeLessThan(0.12); // 7° in half a tile
          }
      }
  });
});

describe('accesses along the highways', () => {
  it('are there in towns and in the country, each with a way down and up for both directions', () => {
    const all = [
      ['dravedra', 20, 13],
      ['dravedra', 32, 4],
      ['thuto', 32, 4],
      ['thuto', 16, 7],
    ].flatMap(([planet, x, y]) => {
      const { base, net } = netOf(planet, x, y);
      return net.accesses.map(({ stem, at, ramps }) => {
        const [gx, gy] = stem.axis === 'ns' ? [stem.centreGlobal, at] : [at, stem.centreGlobal];
        expect(ramps.map((r) => `${r.way}${r.kind}`).sort()).toEqual(['-1down', '-1up', '1down', '1up']);
        return isInTown(base, Math.floor(mod(gx, WRAP)), Math.floor(gy));
      });
    });
    expect(all.filter((isTown) => isTown).length).toBeGreaterThan(10);
    expect(all.filter((isTown) => !isTown).length).toBeGreaterThan(10);
  }, 30000); // plans four streets' land

  // (where the next street plans an interchange or a highway's end otherwise, it has other accesses there too)
  it('are in the same places from the street next door, but for a few', () => {
    let [seen, same] = [0, 0];
    for (const [planet, x, y] of [
      ['dravedra', 32, 4],
      ['dravedra', 13, 15],
      ['thuto', 32, 4],
      ['thuto', 16, 7],
      ['dravedra', 20, 13],
      ['dravedra', 12, 10],
      ['thuto', 25, 12],
      ['thuto', 8, 8],
      ['dravedra', 2, 7],
      ['thuto', 24, 14],
      ['dravedra', 26, 10],
      ['thuto', 12, 5],
    ]) {
      const { base, net } = netOf(planet, x + 1, y);
      const there = new Set(
        net.accesses.map(({ stem, at }) => {
          const [gx, gy] = stem.axis === 'ns' ? [stem.centreGlobal, at] : [at, stem.centreGlobal];
          const { col } = landCell(base, cellRow(base, gy) * W + Math.floor(mod(gx, WRAP) / W));
          return `${stem.axis}:${col * W + mod(gx, W)},${gy}`;
        }),
      );
      for (const { place, i } of accessesIn(planet, x, y)) {
        if (i < SPAN - 3) continue; // near the edge they share
        seen++;
        same += there.has(place);
      }
    }
    expect(seen).toBeGreaterThan(4);
    expect(same / seen).toBeGreaterThanOrEqual(0.9);
  }, 30000); // plans two dozen streets' land
});

// A city, a town and the country, with north-south and east-west highways.
const PLACES = [
  ['dravedra', 13, 15, 0],
  ['thuto', 25, 12, 0],
  ['thuto', 32, 4, 2],
];

describe('the land and the decks at an access', () => {
  it.each(PLACES)(
    'stay clear of buildings and subway stairs (%s %i,%i #%i)',
    (planet, x, y, n) => {
      const { view, path, world } = viewAt(planet, x, y, accessesIn(planet, x, y)[n]);
      const cells = [{ dx: 0, dy: 0, view }, ...neighbourStreets(world, ORIGINAL, path, 1)];
      let decks = 0;
      for (const { view: v } of cells) {
        const hw = streetHighways(v.g, v.seed, 1);
        const { boxes } = highwayBoxes(hw, v.g, v.seed, 0, { past: 0 });
        const solid = boxes.filter(
          (b) => ['deck', 'pylon', 'parapet'].includes(b.kind) && b.yaw !== undefined,
        );
        decks += solid.length;
        const stairs = streetSubway(v.g, v.seed, 1).openings;
        for (const p of hw.ramps.filter(isAccess).flatMap((r) => r.pts)) {
          const [tx, ty] = [Math.floor(p.x), Math.floor(p.y)];
          if (tx < 0 || ty < 0 || tx >= W || ty >= H) continue;
          expect(v.g[ty * W + tx].n).not.toBe(NAMES.bld);
          if (p.h < 2) expect(stairs.has(ty * W + tx)).toBe(false);
        }
        for (const { cubes } of streetStructures(v.g, v.seed, 1).structures)
          for (const q of cubes)
            for (const b of solid) {
              if (Math.abs(q.x - b.x) > 4 || Math.abs(q.z - b.z) > 4) continue;
              const [cos, sin] = [Math.cos(b.yaw), Math.sin(b.yaw)];
              const [u, s] = [(q.x - b.x) * cos + (q.z - b.z) * sin, (q.z - b.z) * cos - (q.x - b.x) * sin];
              const isIn =
                Math.abs(u) < b.w / 2 && Math.abs(s) < b.d / 2 && q.y < b.y + b.h && q.y + q.s > b.y;
              if (isIn) expect.unreachable(`a building in a ${b.kind} at ${q.x},${q.z} of ${v.seed}`);
            }
      }
      expect(decks).toBeGreaterThan(100);
    },
    30000,
  );
});

// Ways where the highway runs along the edge between two cells: each draws its deck (Rex, 2026-12-29: a wall across the ramp's mouth).
describe('a ramp joins up', () => {
  it.each([...PLACES, ['dravedra', 32, 4, 3], ['dravedra', 32, 4, 2], ['thuto', 32, 4, 0]])(
    'with an open way all along it, from the road to the deck (%s %i,%i #%i)',
    (planet, x, y, n) => {
      const place = accessesIn(planet, x, y)[n];
      const { view, path, world } = viewAt(planet, x, y, place);
      const cells = [
        { dx: 0, dy: 0, view },
        ...[1, 2].flatMap((r) => neighbourStreets(world, ORIGINAL, path, r)),
      ];
      const ramps = new Map();
      const drawn = cells.flatMap(({ dx, dy, view: v }) => {
        const hw = streetHighways(v.g, v.seed, 1);
        for (const r of hw.ramps.filter((o) => isAccess(o) && o.id.includes(`:access:${place.access.at}:`)))
          ramps.set(r.id, r.pts.map((p) => ({ x: p.x + dx * W, y: p.y + dy * H, h: p.h }))); // prettier-ignore
        // as the game does: each ramp by the cell its foot is on
        const isOthers = (c) => c.x < 0 || c.y < 0 || c.x >= W || c.y >= H;
        const skip = new Set(
          [...hw.crossings, ...hw.coastalNodes].filter(isOthers).map((c) => crossingKey(v.seed, c)),
        );
        const { boxes } = highwayBoxes(hw, v.g, v.seed, 0, { past: 0, skip });
        return boxes.map((b) => ({ ...b, x: b.x + dx * W, z: b.z + dy * H }));
      });
      expect(ramps.size).toBe(4);
      const covers = (b, px, py) => {
        const [cos, sin] = [Math.cos(b.yaw ?? 0), Math.sin(b.yaw ?? 0)];
        const [u, v] = [(px - b.x) * cos + (py - b.z) * sin, (py - b.z) * cos - (px - b.x) * sin];
        return Math.abs(u) <= b.w / 2 + 0.03 && Math.abs(v) <= b.d / 2;
      };
      const SOLID = new Set(['parapet', 'barrier', 'wall', 'pole', 'gantry', 'noise', 'pylon']);
      for (const [id, pts] of ramps)
        for (let i = 1; i < pts.length; i++) {
          const [a, b] = [pts[i - 1], pts[i]];
          const long = Math.hypot(b.x - a.x, b.y - a.y);
          const near = drawn.filter((o) => Math.abs(o.x - b.x) < 4 && Math.abs(o.z - b.y) < 4);
          for (const share of [0, 0.2, 0.4, 0.6, 0.8])
            // a wall is thin: step closer than one is thick
            for (const off of [-0.4, -0.2, 0, 0.2, 0.4]) {
              const h = a.h + (b.h - a.h) * share;
              const px = a.x + (b.x - a.x) * share - ((b.y - a.y) / long) * off;
              const py = a.y + (b.y - a.y) * share + ((b.x - a.x) / long) * off;
              const wall = near.find(
                (o) => SOLID.has(o.kind) && o.y + o.h > h + 0.12 && o.y < h + 1.15 && covers(o, px, py),
              );
              expect(wall?.kind, `${id} at ${i} of ${pts.length}`).toBeUndefined();
              const isPaved =
                b.h < 0.1 ||
                near.some((o) => o.kind === 'asphalt' && Math.abs(o.y + o.h - h) < 0.25 && covers(o, px, py));
              expect(isPaved, `${id} at ${i} of ${pts.length}`).toBe(true);
            }
        }
    },
    20000,
  );
});

// Rex (2026-12-31, a screenshot): where a ramp came down onto the road below, its end stood a step over the road, in another grey, cut
// straight across the lane.
describe('a ramp meets the road below', () => {
  const PAINT = 0.01; // the road's painted lines are this high (roads.js)
  const covers = (b, px, py) => {
    const [cos, sin] = [Math.cos(b.yaw ?? 0), Math.sin(b.yaw ?? 0)];
    const [u, v] = [(px - b.x) * cos + (py - b.z) * sin, (py - b.z) * cos - (px - b.x) * sin];
    return Math.abs(u) <= b.w / 2 && Math.abs(v) <= b.d / 2 ? u : null;
  };
  // both ends of a piece's middle line
  const endsOf = (b) =>
    [-1, 1].map((i) => [
      b.x + ((i * b.w) / 2) * Math.cos(b.yaw ?? 0),
      b.z + ((i * b.w) / 2) * Math.sin(b.yaw ?? 0),
    ]);
  it.each(PLACES)('level with it, in its grey, and ending inside it (%s %i,%i #%i)', (planet, x, y, n) => {
    const { view } = viewAt(planet, x, y, accessesIn(planet, x, y)[n]);
    const hw = streetHighways(view.g, view.seed, 1);
    const { boxes } = highwayBoxes(hw, view.g, view.seed, 0, { past: 0 });
    const slabs = boxes.filter((b) => b.kind === 'asphalt' && b.y === 0); // a slip road on the ground
    const isRoad = (px, py) =>
      px >= 0 && py >= 0 && px < W && py < H && view.g[Math.floor(py) * W + Math.floor(px)].n === NAMES.road;
    let met = 0;
    for (const ramp of hw.ramps.filter(isAccess)) {
      const onRoad = ramp.pts.filter((p) => p.h < 0.04 && isRoad(p.x, p.y));
      if (!onRoad.length) continue;
      met++;
      for (const p of onRoad)
        for (const b of slabs) {
          const u = covers(b, p.x, p.y);
          if (u === null) continue;
          expect(b.c).toBe(P.road[0]);
          expect(b.h + Math.tan(b.pitch ?? 0) * u).toBeLessThan(PAINT); // under the paint, so the lines show
        }
      // a piece wholly over the road closes its end, rather than a cut across the lane
      const closes = onRoad.some((p) =>
        slabs.some((b) => covers(b, p.x, p.y) !== null && endsOf(b).every(([ex, ey]) => isRoad(ex, ey))),
      );
      expect(closes, ramp.id).toBe(true);
    }
    expect(met).toBeGreaterThan(1);
  });
});

// Two bodies seen from above, with their height bands, overlapping by more than a hair.
const bodyOf = (at, yaw, type, h) => {
  const [len, height, width] = VEHICLES[type].size;
  return { x: at.x, y: at.y, yaw, hl: len / 2, hw: width / 2, h0: h, h1: h + height };
};
const overlap = (a, b) =>
  a.h1 > b.h0 &&
  b.h1 > a.h0 &&
  [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2].every((yaw) => {
    const [ux, uy] = [Math.cos(yaw), Math.sin(yaw)];
    const reach = (r) =>
      Math.abs(r.hl * (Math.cos(r.yaw) * ux + Math.sin(r.yaw) * uy)) +
      Math.abs(r.hw * (Math.cos(r.yaw) * uy - Math.sin(r.yaw) * ux));
    return Math.abs((b.x - a.x) * ux + (b.y - a.y) * uy) < reach(a) + reach(b) - 0.02;
  });

describe('traffic at an access', () => {
  beforeEach(() => vi.spyOn(Math, 'random').mockImplementation(rng(1)));
  afterEach(() => vi.restoreAllMocks());

  const drive = (planet, x, y, n) => {
    const { view, path, world } = viewAt(planet, x, y, accessesIn(planet, x, y)[n]);
    const near = [1, 2].flatMap((ring) => neighbourStreets(world, ORIGINAL, path, ring));
    const traffic = makeTraffic(view.g, view.seed, 1, regionOf(view, near, 2));
    const sim = (dx, dy, hw, seed) => ({ dx, dy, tr: makeHighwayTraffic(hw, seed) });
    const net = linkHighways([
      sim(0, 0, streetHighways(view.g, view.seed, 1), view.seed),
      ...near.map((o) => sim(o.dx, o.dy, mainLanesOf(streetHighways(o.view.g, o.view.seed, 1)), o.view.seed)),
    ]);
    return { traffic, net, view };
  };

  it.each(PLACES)(
    'goes up and down without touching, locking up or stopping the road (%s %i,%i #%i)',
    (planet, x, y, n) => {
      const { traffic, net } = drive(planet, x, y, n);
      const count = { up: 0, down: 0 };
      const was = new Map();
      const moved = new Map();
      const END = 150;
      for (let t = 0, step = 0; t < END; t += 0.1, step++) {
        stepTraffic(traffic, t, 0.1);
        stepHighways(net, 0.1, traffic);
        const [ramps, all] = [[], []];
        for (const v of traffic.vehicles) if (v.off || v.parked || v.v > 0.01) moved.set(v, t);
        for (const { dx, dy, tr } of net.sims)
          for (const v of tr.vehicles) {
            const on = !v.off && isAccess(v.path) ? (v.path.ground ? 'down' : 'up') : null;
            if (on === 'up' && was.get(v) !== 'up') count.up++;
            if (v.off && was.get(v) === 'down') count.down++;
            was.set(v, on);
            if (v.off || v.v > 0.01 || !moved.has(v)) moved.set(v, t);
            if (v.off || step % 5) continue;
            const p = highwaySpot(v);
            const body = bodyOf({ x: p.x + dx * W, y: p.y + dy * H }, p.yaw, v.type, p.h);
            all.push(body);
            if (on) ramps.push(body);
          }
        if (step % 5) continue;
        for (const v of traffic.vehicles) {
          if (v.off || v.parked) continue;
          const s = streetSpot(traffic, v);
          all.push(bodyOf(s, Math.atan2(s.dir[1], s.dir[0]), v.type, 0));
        }
        for (const a of ramps)
          for (const b of all)
            if (a !== b && Math.abs(a.x - b.x) < 6 && Math.abs(a.y - b.y) < 6)
              expect(overlap(a, b)).toBe(false);
      }
      expect(count.up).toBeGreaterThan(3);
      expect(count.down).toBeGreaterThan(3);
      const cars = [...traffic.vehicles, ...net.sims.flatMap((s) => s.tr.vehicles)];
      expect(Math.max(...cars.map((v) => END - (moved.get(v) ?? 0)))).toBeLessThan(90);
    },
    60000,
  );

  // Rex, 2026-12-29: always four, two on each side, starting on the right and facing the way the traffic drives
  it.each(PLACES)(
    'has two ramps on each side, on the right of the way they are for, linked to its lanes above and below (%s %i,%i #%i)',
    (planet, x, y, n) => {
      const { traffic, net } = drive(planet, x, y, n);
      const { access } = accessesIn(planet, x, y)[n];
      const id = `:access:${access.at}:`;
      const ramps = net.sims.flatMap(({ dx, dy, tr }) =>
        (tr.ramps ?? [])
          .filter((ramp) => ramp.id.includes(id) && ramp.id.startsWith(access.stem.id + ':'))
          .map((ramp) => ({ ramp, dx, dy, tr })),
      );
      expect(ramps.map(({ ramp }) => ramp.id.split(id)[1]).sort()).toEqual([
        '-1:down',
        '-1:up',
        '1:down',
        '1:up',
      ]);
      const sides = [];
      for (const { ramp, dx, dy } of ramps) {
        const [ux, uy] = ramp.dir;
        const right = [-uy, ux];
        // every bit of it leads on the way its traffic drives
        for (let i = 1; i < ramp.pts.length; i++) {
          const [a, b] = [ramp.pts[i - 1], ramp.pts[i]];
          expect((b.x - a.x) * ux + (b.y - a.y) * uy).toBeGreaterThan(0);
        }
        // above: the outermost lane that drives the same way, which the ramp lies to the right of
        const isDown = Boolean(ramp.ground);
        const lanes = net.sims.flatMap((s) => s.tr.hw.lanes.map((lane) => ({ lane, s })));
        const above = isDown
          ? lanes.find(({ lane }) => lane.diverges.some((d) => d.ramp.id === ramp.id))?.lane
          : (ramp.merge ?? ramp.onto)?.lane;
        expect(above).toMatchObject({ dir: ramp.dir });
        const alongIt = (p, sim) => (p.x + sim.dx * W) * ux + (p.y + sim.dy * H) * uy;
        const joint = alongIt(isDown ? ramp.pts[0] : ramp.pts.at(-1), { dx, dy });
        const home = net.sims.find((s) => s.tr.hw.lanes.includes(above));
        const there = home.tr.hw.lanes.filter(
          (l) =>
            l.road === above.road &&
            l.dir.join() === above.dir.join() &&
            alongIt(l.pts[0], home) <= joint + 0.01 &&
            alongIt(l.pts.at(-1), home) >= joint - 0.01,
        );
        expect(LANE[above.which]).toBe(Math.max(...there.map((l) => LANE[l.which])));
        const [top, middle] = [
          isDown ? ramp.pts[0] : ramp.pts.at(-1),
          ramp.pts[Math.floor(ramp.pts.length / 2)],
        ];
        expect((middle.x - top.x) * right[0] + (middle.y - top.y) * right[1]).toBeGreaterThan(1);
        sides.push(right.join());
        // below: the ground lane that drives the same way
        const link = ramp.ground ?? ramp.fromGround;
        const [ox, oy] = [dx * W + traffic.origin[0], dy * H + traffic.origin[1]];
        const across = link.across + (link.axis === 'ns' ? ox : oy);
        const below = traffic.lanes.find((l) => l.axis === link.axis && l.tile === Math.floor(across));
        expect(below.dir).toBe(ux + uy);
      }
      expect(sides.sort()[0]).toBe(sides[1]);
      expect(sides[2]).toBe(sides[3]);
      expect(sides[1]).not.toBe(sides[2]);
    },
    20000,
  );

  it.each(PLACES)(
    'has the passers-by walk round behind the ramps, and no character on them (%s %i,%i #%i)',
    (planet, x, y, n) => {
      const { traffic, net, view } = drive(planet, x, y, n);
      streetSolids(view, 1);
      const crowd = makeCrowd(view.g, view.seed, 1, lowObstacles(view));
      const low = rampsBeside(view.seed, H, 1).flatMap((r) => r.pts.filter((p) => p.h < 0.75));
      const closed = obstacles(view);
      for (const p of low) {
        if (p.x < 0 || p.y < 0 || p.x >= W || p.y >= H) continue;
        const i = Math.floor(p.y) * W + Math.floor(p.x);
        if (view.g[i].n !== NAMES.road) expect(closed.has(i)).toBe(true);
      }
      const round = new Set();
      for (let t = 0, step = 0; t < 60; t += 0.1, step++) {
        stepCrowd(crowd, t, 0.1, [], vehicleBoxes(traffic));
        stepTraffic(traffic, t, 0.1, crowdSpots(crowd));
        stepHighways(net, 0.1, traffic);
        if (step % 4) continue;
        for (const p of crowd.people) {
          const at = spotOf(crowd, p);
          for (const q of low) expect(Math.hypot(q.x - at.x, q.y - at.y)).toBeGreaterThan(0.6); // half a ramp
          const line = (p.vertical ? crowd.xs : crowd.ys)[p.line];
          if (Math.abs((p.vertical ? at.x : at.y) - line.at) > 1) round.add(p.id);
        }
      }
      expect(round.size).toBeGreaterThan(2);
    },
    30000,
  );

  it('runs each highway in one street only, also one along the edge between two', () => {
    const { net } = drive('thuto', 32, 4, 2);
    const lanes = net.sims.flatMap(({ dx, dy, tr }) =>
      tr.hw.lanes.map((l) => {
        const at = l.dir[0]
          ? `ew:${(l.pts[0].y + dy * H).toFixed(1)}:${dx}`
          : `ns:${(l.pts[0].x + dx * W).toFixed(1)}:${dy}`;
        return `${at}:${l.pts[0].h}:${Math.min(l.pts[0].x, l.pts[1].x).toFixed(1)}:${Math.min(l.pts[0].y, l.pts[1].y) % H}`;
      }),
    );
    const across = lanes.map((id) => id.split(':').slice(0, 5).join(':'));
    expect(across.length).toBeGreaterThan(8);
    expect(new Set(across).size).toBe(across.length);
  });
});
