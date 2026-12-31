import { ZEBRA } from './cornerShape.js';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { gen, NAMES, W, H, rng, streetFrame, roadStart } from './world.js';
import { streetThrough } from './testStreets.js';
import { roadKind, streetRoads } from './roads.js';
import { TRAIL } from './streetLook.js';
import { makeCrowd, stepCrowd, crowdSpots } from './crowd.js';
import { ORIGINAL, buildView, neighbourStreets } from './realms.js';
import { lowObstacles } from './obstacles.js';
import { streetHighways } from './highways.js';
import { makeHighwayTraffic, mainLanesOf, linkHighways, stepHighways } from './highwayTraffic.js';
import {
  makeTraffic,
  stepTraffic,
  vehicleSpot,
  signalAt,
  junctionOffset,
  canWalk,
  CYCLE,
  VEHICLES,
  VEHICLE_PARTS,
  PART_COLOURS,
  regionOf,
  streetSpot,
  carryOver,
  rampFoot,
  landFromRamp,
  route,
  busyTiles,
  vehicleBoxes,
  curveSpot,
  easeDrawn,
} from './traffic.js';

// streets with main roads (0 and 8 each way), side streets and junctions on land; see testStreets.js
const KEYS = [streetThrough(0, 1), streetThrough(8, 8), streetThrough(2, 4)];
const cellAt = (g, x, y) => g[Math.floor(y) * W + Math.floor(x)];
const run = (traffic, seconds, people = [], from = 0) => {
  for (let t = from; t < from + seconds; t += 0.05) stepTraffic(traffic, t, 0.05, people);
};
// Gap between two vehicles on the same lane, bumper to bumper.
const bumperGap = (a, b) => Math.abs(b.p - a.p) - (a.len + b.len) / 2;
const onMap = (g, { x, y }) => x >= 0 && y >= 0 && x < W && y < g.length / W;

describe('signals', () => {
  it('never gives green to both roads of a junction, and runs a full cycle', () => {
    const seen = new Set();
    for (let t = 0; t < CYCLE; t += 0.25) {
      const s = signalAt(7, t);
      expect(s.ns === 'red' || s.ew === 'red').toBe(true);
      seen.add(s.ns).add(s.ew);
    }
    expect([...seen].sort()).toEqual(['amber', 'green', 'red']);
  });

  it('gives every tile of a junction the same offset', () => {
    // the four corner tiles where main road 0 across meets main road 0 down are one junction
    const x = roadStart(0, 'x'),
      y = roadStart(0, 'y');
    const offsets = [
      [x, y],
      [x + 3, y],
      [x, y + 3],
      [x + 3, y + 3],
    ].map(([gx, gy]) => junctionOffset('road/planet', gx, gy));
    expect(new Set(offsets).size).toBe(1);
  });

  it('lets people cross a road only while its traffic has red', () => {
    for (let t = 0; t < CYCLE; t += 1) {
      const s = signalAt(3, t);
      expect(canWalk(3, 'ns', t)).toBe(s.ns === 'red');
      expect(canWalk(3, 'ew', t)).toBe(s.ew === 'red');
    }
  });
});

describe('makeTraffic', () => {
  it('puts vehicles on drivable road tiles, the same every visit', () => {
    for (const key of KEYS) {
      const g = gen(0, key);
      const traffic = makeTraffic(g, key, 0);
      expect(traffic.vehicles.length).toBeGreaterThan(5);
      for (const v of traffic.vehicles) {
        const { x, y } = vehicleSpot(traffic, v);
        expect(cellAt(g, x, y).n).toBe(NAMES.road);
        expect(VEHICLES[v.type]).toBeDefined();
      }
      const again = makeTraffic(g, key, 0).vehicles.map(({ type, lane, p }) => ({ type, lane, p }));
      expect(again).toEqual(traffic.vehicles.map(({ type, lane, p }) => ({ type, lane, p })));
    }
  });

  it('drives on the right: northbound and eastbound traffic uses the east or south half of the road', () => {
    const key = KEYS[0];
    const { gx0, gy0 } = streetFrame(key);
    const traffic = makeTraffic(gen(0, key), key, 0);
    for (const v of traffic.vehicles) {
      const { x, y, dir } = vehicleSpot(traffic, v);
      const { lane, width } =
        dir[0] === 0 ? roadKind(gx0 + Math.floor(x), 0) : roadKind(0, gy0 + Math.floor(y));
      const secondHalf = lane >= width / 2;
      expect(secondHalf).toBe(dir[1] === -1 || dir[0] === 1);
    }
  });

  it('has no traffic on natural streets or trails', () => {
    const g = gen(0, KEYS[0]);
    expect(makeTraffic(g, KEYS[0], null).vehicles).toEqual([]);
    const trails = g.map((cell) => (cell.n === NAMES.road ? { ...cell, ...TRAIL } : cell));
    expect(makeTraffic(trails, KEYS[0], 0).vehicles).toEqual([]);
  });
});

describe('stepTraffic', () => {
  it('keeps vehicles moving, on the road and never overlapping', () => {
    for (const key of KEYS) {
      const g = gen(0, key);
      const traffic = makeTraffic(g, key, 0);
      const start = traffic.vehicles.map((v) => vehicleSpot(traffic, v));
      for (let second = 0; second < 60; second++) {
        run(traffic, 1, [], second);
        for (const v of traffic.vehicles) {
          if (v.off) continue;
          const spot = vehicleSpot(traffic, v);
          if (onMap(g, spot)) expect(cellAt(g, spot.x, spot.y).n).toBe(NAMES.road);
          expect(v.v).toBeLessThanOrEqual(v.top + 1e-9);
          for (const o of traffic.vehicles)
            if (o !== v && !o.off && o.lane === v.lane) expect(bumperGap(v, o)).toBeGreaterThan(0);
        }
      }
      const moved = traffic.vehicles.filter((v, i) => {
        if (v.off) return true; // drove off the street
        const now = vehicleSpot(traffic, v);
        return Math.hypot(now.x - start[i].x, now.y - start[i].y) > 1;
      });
      expect(moved.length).toBeGreaterThan(traffic.vehicles.length / 2);
    }
  });

  it('never locks up: over five minutes every vehicle keeps driving, leaving and coming back', () => {
    for (const key of [...KEYS, 'x/7,7']) {
      const traffic = makeTraffic(gen(0, key), key, 0);
      const lastMoved = new Map();
      for (let t = 0; t < 300; t += 0.1) {
        stepTraffic(traffic, t, 0.1);
        for (const v of traffic.vehicles) if (v.off || v.v > 0.1) lastMoved.set(v, t);
      }
      for (const v of traffic.vehicles) expect(lastMoved.get(v)).toBeGreaterThan(240);
      expect(traffic.vehicles.filter((v) => !v.off).length).toBeGreaterThan(traffic.vehicles.length / 2);
    }
  });

  it('turns some vehicles onto crossing roads', () => {
    const key = KEYS[1];
    const traffic = makeTraffic(gen(0, key), key, 0);
    const axisOf = (v) => traffic.lanes[v.lane].axis;
    const before = traffic.vehicles.map(axisOf);
    run(traffic, 90);
    expect(traffic.vehicles.some((v, i) => axisOf(v) !== before[i])).toBe(true);
  });

  it('stops for a red light before the junction, then goes on green', () => {
    const key = KEYS[0];
    const traffic = makeTraffic(gen(0, key), key, 0);
    const lane = traffic.lanes.findIndex(
      (l) => l.junctions.some((j) => j.start >= 7) && l.open.every(Boolean),
    );
    expect(lane).toBeGreaterThanOrEqual(0);
    const j = traffic.lanes[lane].junctions.find((j) => j.start >= 7);
    const car = traffic.vehicles.find((v) => v.type === 'car') ?? traffic.vehicles[0];
    traffic.vehicles = [
      Object.assign(car, {
        lane,
        p: j.start - 6,
        v: 0,
        plan: null,
      }),
    ];
    const axis = traffic.lanes[lane].axis;
    // start at the moment this road turns red (just after its amber) and give it the whole red phase
    let t0 = 0;
    while (signalAt(j.offset, t0)[axis] !== 'amber') t0 += 0.05;
    while (signalAt(j.offset, t0)[axis] === 'amber') t0 += 0.05;
    run(traffic, 8, [], t0);
    const front = car.p + car.len / 2;
    // 1 m (a third of a tile) before the zebra crossing (Rex, 2026-12-29), and not far back from it
    expect(front).toBeLessThanOrEqual(j.start - ZEBRA - 1 / 3 + 1e-6);
    expect(front).toBeGreaterThan(j.start - ZEBRA - 1);
    expect(car.v).toBeLessThan(0.05);
    let t = t0 + 8;
    while (signalAt(j.offset, t)[axis] !== 'green') t += 0.05;
    run(traffic, 2, [], t);
    expect(car.v).toBeGreaterThan(1);
  });

  it('stops for a person standing in its lane', () => {
    const key = KEYS[0];
    const traffic = makeTraffic(gen(0, key), key, 0);
    const lane = traffic.lanes.findIndex((l) => l.open.every(Boolean));
    const l = traffic.lanes[lane];
    const car = traffic.vehicles[0];
    traffic.vehicles = [Object.assign(car, { lane, p: 1, v: 0, plan: null })];
    l.junctions = []; // no lights in the way, only the person
    const along = l.dir > 0 ? 10.5 : l.length - 10.5;
    const person = l.axis === 'ns' ? { x: l.tile + 0.5, y: along } : { x: along, y: l.tile + 0.5 };
    run(traffic, 15, [person]);
    expect(car.p + car.len / 2).toBeLessThanOrEqual(10 + 1e-6);
    expect(car.v).toBeLessThan(0.05);
  });
});

describe('vehicle parts', () => {
  it('give every vehicle type boxes that fit its size, with a body and known colours', () => {
    for (const [type, { size }] of Object.entries(VEHICLES)) {
      const parts = VEHICLE_PARTS[type];
      expect(parts.some((part) => part[5] === 'body')).toBe(true);
      for (const [forward, up, len, h, width, look] of parts) {
        expect(look === 'body' || PART_COLOURS[look]).toBeTruthy();
        expect(Math.abs(forward) + len / 2).toBeLessThanOrEqual(size[0] / 2 + 0.02);
        expect(width).toBeLessThanOrEqual(size[2] * 1.05);
        expect(up + h).toBeLessThanOrEqual(Math.max(size[1], 0.65) + 1e-9);
      }
    }
  });
});

describe('live traffic lights', () => {
  it('list three bulbs per light in place of bulb boxes, each light tied to its road and junction', () => {
    const key = KEYS[0];
    const g = gen(0, key);
    const still = streetRoads(g, key);
    const live = streetRoads(g, key, { live: true });
    expect(still.lights).toEqual([]);
    expect(live.lights.length).toBeGreaterThan(0);
    expect(still.boxes.length - live.boxes.length).toBe(live.lights.length * 3);
    for (const light of live.lights) {
      expect(['ns', 'ew']).toContain(light.axis);
      expect(light.offset).toBeGreaterThanOrEqual(0);
      expect(light.offset).toBeLessThan(CYCLE);
      expect(light.bulbs).toHaveLength(3);
    }
  });
});

describe('main roads', () => {
  it('carry two lanes each way, side by side, and both get traffic', () => {
    for (const key of KEYS.slice(0, 2)) {
      // the first two streets have a main road; the third only side streets
      const traffic = makeTraffic(gen(0, key), key, 0);
      const pairs = [];
      traffic.lanes.forEach((a, i) =>
        traffic.lanes.forEach((b, j) => {
          if (j > i && a.axis === b.axis && a.dir === b.dir && Math.abs(a.tile - b.tile) === 1)
            pairs.push([i, j]);
        }),
      );
      expect(pairs.length).toBeGreaterThan(0);
      const used = new Set();
      for (let t = 0; t < 30; t += 0.1) {
        stepTraffic(traffic, t, 0.1);
        for (const v of traffic.vehicles) if (!v.off) used.add(v.lane);
      }
      expect(pairs.some(([i, j]) => used.has(i) && used.has(j))).toBe(true);
    }
  });
});

describe('traffic over a street and its neighbours', () => {
  // the 3 × 3 streets round KEYS[0], as the game builds them (views are only their maps and seeds here)
  const viewAt = (key, dx, dy) => {
    const [base, at] = [key.slice(0, key.lastIndexOf('/')), key.slice(key.lastIndexOf('/') + 1)];
    const [x, y] = at.split(',').map(Number);
    const k = `${base}/${x + dx},${y + dy}`;
    return { g: gen(0, k), seed: k };
  };
  const areaAround = (key, missing = []) => {
    const view = viewAt(key, 0, 0);
    const neighbours = [];
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++)
        if ((dx || dy) && !missing.includes(`${dx},${dy}`))
          neighbours.push({ dx, dy, view: viewAt(key, dx, dy) });
    return { view, area: regionOf(view, neighbours) };
  };

  it('stitches the street between its neighbours, with a missing one as no road', () => {
    const { view, area } = areaAround(KEYS[0], ['1,0']);
    expect(area.cols).toBe(W * 3);
    expect(area.g.length).toBe(W * 3 * H * 3);
    expect(area.g[(H + 5) * area.cols + W + 7]).toBe(view.g[5 * W + 7]);
    expect(area.g[(H + 5) * area.cols + 2 * W + 7].n).toBe('void'); // the street to the east is missing
    expect(area.origin).toEqual([W, H]);
  });

  it('lets vehicles drive on out of the street into a neighbour, seen in street tiles', () => {
    const { view, area } = areaAround(KEYS[0]);
    const traffic = makeTraffic(view.g, view.seed, 1, area);
    const inside = ({ x, y }) => x >= 0 && y >= 0 && x < W && y < H;
    const startedIn = new Set(
      traffic.vehicles.filter((v) => inside(streetSpot(traffic, v))).map((v) => v.id),
    );
    let crossed = 0;
    for (let t = 0; t < 60; t += 0.5) {
      stepTraffic(traffic, t, 0.5);
      for (const v of traffic.vehicles)
        if (!v.off && startedIn.has(v.id) && !inside(streetSpot(traffic, v))) {
          crossed++;
          startedIn.delete(v.id);
        }
    }
    expect(crossed).toBeGreaterThan(0);
  });

  it('carries the vehicles both areas share over to the next street, without doubling them', () => {
    const here = areaAround(KEYS[0]);
    const from = makeTraffic(here.view.g, here.view.seed, 1, here.area);
    run(from, 10);
    const [base, at] = [
      KEYS[0].slice(0, KEYS[0].lastIndexOf('/')),
      KEYS[0].slice(KEYS[0].lastIndexOf('/') + 1),
    ];
    const [x, y] = at.split(',').map(Number);
    const east = areaAround(`${base}/${x + 1},${y}`);
    const fresh = makeTraffic(east.view.g, east.view.seed, 1, east.area);
    const to = carryOver(from, fresh);
    const planet = (tr, v) => {
      const s = vehicleSpot(tr, v);
      return `${Math.round((s.x + tr.gx0) * 100)},${Math.round((s.y + tr.gy0) * 100)}`;
    };
    const before = new Map(from.vehicles.filter((v) => !v.off).map((v) => [v.id, planet(from, v)]));
    const carried = to.vehicles.filter((v) => before.has(v.id));
    expect(carried.length).toBeGreaterThan(0);
    for (const v of carried) expect(planet(to, v)).toBe(before.get(v.id)); // the same place on the planet
    // in the shared part (the old street and the new one: columns 0–79 of the new map) only carried vehicles drive
    const ownInShared = to.vehicles.filter(
      (v) => !v.off && !before.has(v.id) && vehicleSpot(to, v).x < 2 * W,
    );
    expect(ownInShared).toEqual([]);
  });

  it('lands vehicles coming down a ramp in street tiles, wherever the street sits in the area', () => {
    const { view, area } = areaAround(KEYS[0]);
    const traffic = makeTraffic(view.g, view.seed, 1, area);
    traffic.vehicles[0].off = true;
    const lane = traffic.lanes.find(
      (l) => l.axis === 'ns' && l.tile >= W && l.tile < 2 * W && l.open[H + 10],
    );
    const link = { axis: 'ns', dir: lane.dir, across: lane.tile - W + 0.5, along: 10.5 };
    const joined = landFromRamp(traffic, rampFoot(traffic, link), traffic.vehicles[0].type);
    expect(joined).toBe(traffic.vehicles[0]); // the vehicle waiting off the street takes its place
    const v = joined;
    expect(v.off).toBe(false);
    const s = streetSpot(traffic, v);
    expect(Math.floor(s.x)).toBe(Math.floor(link.across));
    expect(Math.abs(s.y - link.along)).toBeLessThan(0.01);
  });
});

describe('car parks and trips', () => {
  // a city street area with car parks (Thuri World, Type I), as the game builds it
  const SYS = [
    { x: 12, y: 8 },
    { x: 25, y: 14 },
    { x: 19, y: 9 },
    { x: 11, y: 6 },
  ];
  const areaOf = (at) => {
    const path = SYS.concat(at);
    const world = { root: ORIGINAL, small: true, multiverses: [ORIGINAL], realms: {}, views: {}, path };
    const view = buildView(world, ORIGINAL, path);
    return makeTraffic(view.g, view.seed, 1, regionOf(view, neighbourStreets(world, ORIGINAL, path, 1)));
  };
  const traffic = areaOf({ x: 33, y: 18 });

  it('finds the way to a car park lane, turn by turn', () => {
    // a car park some lane can reach by turning (one up a one-way lane before any junction is reached only from the edge)
    const gates = traffic.parks.flatMap((park) => park.gates);
    const reachable = (gate) =>
      traffic.lanes.some((_, li) => !['here', null].includes(route(traffic, li, 0, gate.li, gate.p)));
    const gate = gates.find(reachable);
    expect(gate).toBeTruthy();
    expect(route(traffic, gate.li, gate.p - 3, gate.li, gate.p)).toBe('here');
    let routed = 0;
    for (const [li, lane] of traffic.lanes.entries()) {
      const hop = route(traffic, li, 0, gate.li, gate.p);
      if (!hop || hop === 'here') continue;
      routed++;
      expect(traffic.turns[li]).toContain(hop); // the first move is a turn this lane offers
      expect(hop.at).toBeLessThanOrEqual(lane.length);
    }
    expect(routed).toBeGreaterThan(0);
  });

  it('parks cars in free bays, then sends them off to another car park, without anyone getting stuck', () => {
    const tr = areaOf({ x: 33, y: 18 });
    expect(tr.parks.length).toBeGreaterThan(0);
    const before = new Map(tr.vehicles.map((v) => [v, Boolean(v.parked)]));
    let arrived = 0,
      left = 0;
    const still = new Map();
    for (let t = 0; t < 240; t += 0.1) {
      stepTraffic(tr, t, 0.1);
      if (Math.round(t * 10) % 10 === 0) {
        const bays = tr.vehicles.filter((v) => v.parked).map((v) => v.parked.bay);
        expect(new Set(bays).size).toBe(bays.length); // one car per bay
      }
      for (const v of tr.vehicles) {
        const now = Boolean(v.parked);
        if (now && !before.get(v)) arrived++;
        if (!now && before.get(v)) left++;
        before.set(v, now);
        const waiting = !now && !v.off && v.v < 0.01;
        still.set(v, waiting ? (still.get(v) ?? 0) + 0.1 : 0);
        expect(still.get(v)).toBeLessThan(60);
      }
    }
    expect(arrived).toBeGreaterThan(10);
    expect(left).toBeGreaterThan(10);
    for (const v of tr.vehicles.filter((o) => o.trip)) expect(VEHICLES[v.type]).toBeTruthy();
    expect(
      tr.vehicles.filter((v) => v.trip).every((v) => !['bus', 'truck', 'bicycle'].includes(v.type)),
    ).toBe(true);
  }, 20000); // builds a 3 × 3 street area and runs four minutes of traffic

  it('keeps a parked car in the same bay when walking into the street next door', () => {
    const from = areaOf({ x: 33, y: 18 });
    const to = carryOver(from, areaOf({ x: 34, y: 18 }));
    const spot = (tr, v) => {
      const s = vehicleSpot(tr, v);
      return `${s.x + tr.gx0},${s.y + tr.gy0}`;
    };
    const parked = new Map(from.vehicles.filter((v) => v.parked).map((v) => [v.id, spot(from, v)]));
    const carried = to.vehicles.filter((v) => v.parked && parked.has(v.id));
    expect(carried.length).toBeGreaterThan(0);
    for (const v of carried) expect(spot(to, v)).toBe(parked.get(v.id));
  });
});

describe('a driver whose turn stays full', () => {
  it('drives straight on after a while, so a ring of full streets comes loose', () => {
    const key = KEYS[0];
    const traffic = makeTraffic(gen(0, key), key, 0);
    // a lane with a crossing far enough in, and the turn right there
    const [li, turn] = traffic.lanes
      .map((lane, k) => [k, traffic.turns[k].find((t) => t.turn === 'right' && t.j.start >= 7)])
      .find(([k, t]) => t && traffic.lanes[k].open.every(Boolean));
    const other = traffic.turns[li].find((t) => t.turn === 'left' && t.j === turn.j);
    const [car, ...rest] = traffic.vehicles.filter((v) => v.type === 'car');
    const { j } = turn;
    Object.assign(car, { lane: li, p: j.start - 5, v: 0, trip: null, plan: { ...turn, wait: 0 } });
    // someone stands for good just past the crossing on either street it could turn into
    const stood = [turn, other].filter(Boolean).map((t, k) => {
      const box = traffic.lanes[t.to].junctions.find((o) => t.entry >= o.start && t.entry < o.end);
      return Object.assign(rest[k], { lane: t.to, p: box.end + 2, v: 0, trip: null, plan: null, top: 0 });
    });
    traffic.vehicles = [car, ...stood];
    let isOver = false;
    for (let t = 0; t < 3 * CYCLE && !isOver; t += 0.05) {
      stepTraffic(traffic, t, 0.05);
      isOver = car.lane === li && car.p > j.end;
    }
    expect(isOver).toBe(true);
  });
});

describe('traffic jams', () => {
  // real streets of Thuri World (Type I) that used to lock up for good, with two rings of neighbours as in the game
  const SYS = [
    { x: 12, y: 8 },
    { x: 25, y: 14 },
    { x: 19, y: 9 },
    { x: 11, y: 6 },
  ];
  // cars coming down a ramp draw their looks and ways from Math.random: the same ones every run here
  beforeEach(() => vi.spyOn(Math, 'random').mockImplementation(rng(1)));
  afterEach(() => vi.restoreAllMocks());

  const streetAt = (x, y) => {
    const path = SYS.concat({ x, y });
    const world = { root: ORIGINAL, small: true, multiverses: [ORIGINAL], realms: {}, views: {}, path };
    const view = buildView(world, ORIGINAL, path);
    const near = [1, 2].flatMap((ring) => neighbourStreets(world, ORIGINAL, path, ring));
    return { view, near, traffic: makeTraffic(view.g, view.seed, 1, regionOf(view, near, 2)) };
  };
  const networkOf = ({ view, near }) => {
    const sim = (dx, dy, hw, seed) => ({ dx, dy, tr: makeHighwayTraffic(hw, seed) });
    return linkHighways([
      sim(0, 0, streetHighways(view.g, view.seed, 1), view.seed),
      ...near.map((n) => sim(n.dx, n.dy, mainLanesOf(streetHighways(n.view.g, n.view.seed, 1)), n.view.seed)),
    ]);
  };
  // the longest any vehicle still on the road at the end has stood, after four minutes of `step(t)`
  const longestStand = (traffic, step) => {
    const lastMoved = new Map();
    for (let t = 0; t < 240; t += 0.1) {
      step(t);
      for (const v of traffic.vehicles) if (v.off || v.parked || v.v > 0.01) lastMoved.set(v, t);
    }
    return Math.max(...traffic.vehicles.map((v) => 240 - (lastMoved.get(v) ?? 0)));
  };

  it.each([
    [12, 24],
    [30, 22],
  ])(
    'never turns round where a road or a highway is cut off: left, right or parked (street %i,%i)',
    (x, y) => {
      const street = streetAt(x, y);
      const { traffic } = street;
      const net = networkOf(street);
      const last = new Map();
      let ends = 0;
      for (let t = 0; t < 90; t += 0.1) {
        stepTraffic(traffic, t, 0.1);
        stepHighways(net, 0.1, traffic);
        for (const v of traffic.vehicles) {
          if (v.off || v.parked) {
            last.delete(v);
            continue;
          }
          const lane = traffic.lanes[v.lane];
          const at = streetSpot(traffic, v);
          const was = last.get(v);
          const near = was && Math.hypot(at.x - was.at.x, at.y - was.at.y) < 5; // else it left and another came
          if (near && was.lane.axis === lane.axis) expect(lane.dir).toBe(was.lane.dir);
          if (v.stuck === 100) ends++; // ten seconds at a dead end
          last.set(v, { lane, at });
        }
      }
      expect(ends).toBeLessThanOrEqual(1);
    },
    30000,
  );

  it.each([
    ['Veka Row', 32, 21],
    ['Kadra Ward', 32, 22],
  ])(
    'clear by themselves on %s: side by side, two vehicles turn into one lane',
    (_, x, y) => {
      const { traffic } = streetAt(x, y);
      expect(longestStand(traffic, (t) => stepTraffic(traffic, t, 0.1))).toBeLessThan(90);
    },
    30000,
  ); // builds 25 streets and runs four minutes of traffic

  it.each([
    [32, 21],
    [32, 22],
    [16, 22],
    [35, 21],
    [30, 22],
  ])(
    'clear by themselves with highways and passers-by, as in the game (street %i,%i)',
    (x, y) => {
      const street = streetAt(x, y);
      const { view, traffic } = street;
      const net = networkOf(street);
      const crowd = makeCrowd(view.g, view.seed, 1, lowObstacles(view));
      const stand = longestStand(traffic, (t) => {
        stepCrowd(crowd, t, 0.1, [], vehicleBoxes(traffic));
        stepTraffic(traffic, t, 0.1, crowdSpots(crowd));
        stepHighways(net, 0.1, traffic);
      });
      expect(stand).toBeLessThan(90);
    },
    30000,
  );

  // coastal T-junctions and corners that locked up within seconds: a bus's tail swung into the lane beside it, where
  // the driver waited for the bus and the bus for that driver
  it.each([
    ['T-junction', 0, 25],
    ['T-junction', 12, 25],
    ['corner', 0, 13],
    ['corner', 0, 24],
  ])(
    'never lock up on the highway at a coastal %s (street %i,%i)',
    (_, x, y) => {
      const street = streetAt(x, y);
      const net = networkOf(street);
      const moved = new Map();
      for (let t = 0; t < 100; t += 0.1) {
        stepTraffic(street.traffic, t, 0.1);
        stepHighways(net, 0.1, street.traffic);
        for (const sim of net.sims)
          for (const v of sim.tr.vehicles) if (v.off || v.v > 0.01 || !moved.has(v)) moved.set(v, t);
      }
      const cars = net.sims.flatMap((sim) => sim.tr.vehicles);
      expect(cars.length).toBeGreaterThan(20);
      expect(Math.max(...cars.map((v) => 100 - moved.get(v)))).toBeLessThan(70);
    },
    30000,
  );
});

describe('driving round a corner', () => {
  it('draws a turn as one curve: no jump, no turning on the spot, clear of the round kerb', () => {
    const key = KEYS[0];
    const traffic = makeTraffic(gen(0, key), key, 1);
    let turns = 0;
    const before = new Map();
    for (let t = 0; t < 120; t += 0.05) {
      stepTraffic(traffic, t, 0.05);
      easeDrawn(traffic, 0.05);
      for (const v of traffic.vehicles) {
        const was = before.get(v);
        before.set(v, v.drawn);
        if (!v.drawn || !was) continue;
        const moved = Math.hypot(v.drawn.x - was.x, v.drawn.y - was.y);
        const turned = Math.abs(Math.atan2(Math.sin(v.drawn.yaw - was.yaw), Math.cos(v.drawn.yaw - was.yaw)));
        if (moved > 3) continue; // came back in somewhere else
        expect(moved).toBeLessThan(0.5);
        expect(turned).toBeLessThan(0.3);
        if (turned > 0.05 && moved > 0.05) turns++;
      }
    }
    expect(turns).toBeGreaterThan(50);
  });

  it('follows the arc from lane to lane, meeting both lanes in line', () => {
    const lane = (axis, tile, dir) => ({ axis, tile, dir, length: 40 });
    const traffic = { lanes: [lane('ew', 10, 1), lane('ns', 20, 1)], vehicles: [], origin: [0, 0] };
    const plan = { turn: 'right', begun: true, at: 20.5, to: 1, entry: 10.5 };
    const v = { type: 'car', len: 1.5, v: 2, lane: 0, p: 19.01, plan };
    const start = curveSpot(traffic, v);
    expect([start.x, start.y, start.yaw].map((n) => Math.round(n * 10) / 10)).toEqual([19, 10.5, 0]);
    const corner = curveSpot(traffic, { ...v, p: 20.5 }); // half-way round: the same distance from both lanes
    expect(20.5 - corner.x).toBeCloseTo(corner.y - 10.5);
    expect(corner.yaw).toBeCloseTo(Math.PI / 4);
    const after = { ...v, lane: 1, p: 11.99, plan: null, turned: { lane: 1, entry: 10.5, dir: [1, 0] } };
    const end = curveSpot(traffic, after);
    expect(end.x).toBeCloseTo(20.5, 1);
    expect(end.yaw).toBeCloseTo(Math.PI / 2, 1);
    // held up, it stands where it is on its curve: it never slides back over into its lane
    expect(curveSpot(traffic, { ...v, v: 0 })).toEqual(start);
    const held = curveSpot(traffic, { ...v, p: 20.5, v: 0 });
    expect(held).toEqual(corner);
  });

  it('gives way to someone who has stepped off the round corner, on its curve, without touching them', () => {
    const key = KEYS[0];
    const stop = (people) => {
      const traffic = makeTraffic(gen(0, key), key, 1);
      for (let t = 0; t < 60; t += 0.05) {
        const turning = traffic.vehicles.find((v) => v.plan?.turn === 'right' && v.plan.begun && !v.off);
        if (turning) return people(traffic, turning, t);
        stepTraffic(traffic, t, 0.05);
      }
      return null;
    };
    const RADIUS = 0.07; // half a person's width, tiles
    const touches = (traffic, v, person) => {
      const { x, y, yaw } = curveSpot(traffic, v);
      const [len, , width] = VEHICLES[v.type].size;
      const [dx, dy] = [person.x - x, person.y - y];
      const along = dx * Math.cos(yaw) + dy * Math.sin(yaw);
      const across = -dx * Math.sin(yaw) + dy * Math.cos(yaw);
      return Math.abs(along) < len / 2 + RADIUS && Math.abs(across) < width / 2 + RADIUS;
    };
    const turnWith = (off) =>
      stop((traffic, v, t) => {
        const heading = (l) => (l.axis === 'ns' ? [0, l.dir] : [l.dir, 0]);
        const [from, on] = [heading(traffic.lanes[v.lane]), heading(traffic.lanes[v.plan.to])];
        const at = curveSpot(traffic, { ...v, plan: null, p: v.plan.at }); // where the two lanes cross
        const person = { x: at.x + off * (on[0] - from[0]), y: at.y + off * (on[1] - from[1]) };
        let [touched, slid, was] = [false, 0, curveSpot(traffic, v)];
        for (let k = 0; k < 60; k++) {
          stepTraffic(traffic, t + k * 0.05, 0.05, [person]);
          if (v.off) break;
          const now = curveSpot(traffic, v);
          // how far it moved sideways to the way it faces: never more than a hair (no stepping over to the side)
          const [mx, my] = [now.x - was.x, now.y - was.y];
          slid = Math.max(slid, Math.abs(-mx * Math.sin(was.yaw) + my * Math.cos(was.yaw)));
          touched ||= touches(traffic, v, person);
          was = now;
        }
        return { touched, slid };
      });
    for (const off of [0.72, 1.2]) {
      // on the asphalt just inside the corner, then up on the pavement
      const { touched, slid } = turnWith(off);
      expect(touched).toBe(false);
      expect(slid).toBeLessThan(0.05);
    }
  });
});

describe('turning at junctions', () => {
  // Round every turn, at crossings, T's and where ramps come down, a vehicle drives one smooth curve: it never steps over sideways,
  // never changes its mind once it has set off over the line, and never stands in a box with its turn not yet chosen.
  it.each([KEYS[0], KEYS[1], KEYS[2], 'road/planet/19,5'])(
    'drives one smooth curve from any lane to any lane, never stepping sideways (%s)',
    (key) => {
      const traffic = makeTraffic(gen(0, key), key, 2);
      const was = new Map();
      let turns = 0;
      for (let t = 0; t < 120; t += 0.1) {
        stepTraffic(traffic, t, 0.1);
        for (const v of traffic.vehicles) {
          if (v.off || v.parked) {
            was.delete(v);
            continue;
          }
          const now = {
            ...curveSpot(traffic, v),
            go: v.plan?.go && v.plan,
            turn: v.plan?.turn,
            aside: v.aside,
          };
          const before = was.get(v);
          was.set(v, now);
          if (!before) continue;
          const [mx, my] = [now.x - before.x, now.y - before.y];
          if (Math.hypot(mx, my) > 3) continue; // came back in somewhere else
          if (now.aside || before.aside) continue; // changing lane: it drifts over on purpose
          // (to the way it faces half-way through the step: round a curve the step's chord points that way)
          const mid =
            before.yaw + Math.atan2(Math.sin(now.yaw - before.yaw), Math.cos(now.yaw - before.yaw)) / 2;
          const sideways = Math.abs(-mx * Math.sin(mid) + my * Math.cos(mid));
          expect(sideways).toBeLessThan(0.09); // 0.9 tiles a second
          if (before.go && v.plan === before.go) expect(now.turn).toBe(before.turn); // set off: it keeps to its turn
          if (Math.abs(Math.atan2(Math.sin(now.yaw - before.yaw), Math.cos(now.yaw - before.yaw))) > 0.02)
            turns++;
        }
      }
      expect(turns).toBeGreaterThan(50);
    },
    30000,
  );
});

describe('busyTiles', () => {
  it('marks the tiles under every vehicle, parked ones too, and under passers-by', () => {
    const key = KEYS[0];
    const traffic = makeTraffic(gen(0, key), key, 1);
    const v = traffic.vehicles.find((o) => !o.off);
    const busy = busyTiles(traffic, [{ x: 3.5, y: 7.2 }]);
    const s = streetSpot(traffic, v);
    expect(busy.has(Math.floor(s.y) * W + Math.floor(s.x))).toBe(true);
    expect(busy.has(7 * W + 3)).toBe(true);
    const parked = { ...v, parked: { bay: { x: 9, y: 9, cx: 8.9, cy: 9.5, dir: [1, 0] } } };
    expect(busyTiles({ ...traffic, vehicles: [parked] }).has(9 * W + 9)).toBe(true);
    expect(busyTiles({ ...traffic, vehicles: [{ ...v, off: true }] }).size).toBe(0);
  });
});

describe('vehicles and the crowd', () => {
  it('never lets a vehicle touch a passer-by, driving straight on or turning', () => {
    const key = KEYS[1];
    const g = gen(0, key);
    const traffic = makeTraffic(g, key, 2);
    const crowd = makeCrowd(g, key, 2);
    const RADIUS = 0.07; // half a person's width, tiles
    for (let t = 0; t < 180; t += 0.1) {
      stepCrowd(crowd, t, 0.1, [], vehicleBoxes(traffic));
      stepTraffic(traffic, t, 0.1, crowdSpots(crowd));
      const people = crowdSpots(crowd);
      for (const v of traffic.vehicles) {
        if (v.off) continue;
        const s = vehicleSpot(traffic, v);
        const [len, , width] = VEHICLES[v.type].size;
        const [hx, hy] = s.dir[0] !== 0 ? [len / 2, width / 2] : [width / 2, len / 2];
        for (const p of people)
          expect(Math.abs(p.x - s.x) < hx + RADIUS && Math.abs(p.y - s.y) < hy + RADIUS).toBe(false);
      }
    }
  }, 20000); // three minutes of traffic and crowd together
});
