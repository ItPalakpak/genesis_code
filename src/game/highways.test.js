import { describe, it, expect } from 'vitest';
import { gen, NAMES, P, W, H, roadStart, streetFrame } from './world.js';
import { planetCityClusters } from './planetTypes.js';
import { TRAIL, streetLook, dressStreet, seaField } from './streetLook.js';
import { streetPlants, WALK_THROUGH, giantVoxels, plantVoxels } from './space.js';
import { parkFeatures, streetStructures } from './structures.js';
import { grownPlants, plantPlacer } from './solids.js';
import { ORIGINAL, buildView, neighbourStreets, realmKey } from './realms.js';
import { makeTraffic, stepTraffic, rampFoot, landFromRamp } from './traffic.js';
import {
  streetHighways,
  interchangeLand,
  highwayBoxes,
  pathPoint,
  LEVEL,
  FLYOVER,
  REACH,
  ROAD_CLEAR,
  HIGHWAY_FROM,
  crossingKey,
  planetInterchanges,
  planetCoastalNetwork,
} from './highways.js';
import { LANE, MAIN_HALF, RAMP_W, LAYOUT, HELIX_FROM } from './interchange.js';
import {
  makeHighwayTraffic,
  stepHighway,
  highwaySpot,
  linkHighways,
  stepHighways,
  mainLanesOf,
} from './highwayTraffic.js';
import { VEHICLES } from './traffic.js';

// Interchanges are rare: highways run over every sixteenth road (3 north-south ones round the planet, 1 east-west
// one on its equator, row 13), and a crossing only becomes an interchange on the edge of a city. Planets found by
// search (civ 1), each crossing inland so no coastal highway end reaches it: on p66 north-south highway 2 meets the
// east-west one on a city's edge (an interchange); on p89 highway 2 meets it inside a city, on p0 highway 0 out in
// the wild (neither is an interchange).
const crossingStreet = (base, k) =>
  `${base}/${Math.floor((roadStart(k * 16, 'x') + 2) / W)},${Math.floor((roadStart(0, 'y') + 2) / H)}`;
const BASE = 'p66/planet';
const AT_CROSSING = crossingStreet(BASE, 2);
const IN_CITY = { key: crossingStreet('p89/planet', 2), road: 32 };
const IN_WILD = crossingStreet('p0/planet', 0);
const landOf = (key) => interchangeLand(gen(0, key), key, streetLook(key));
const hwOf = (key, civ = 1) => streetHighways(landOf(key), key, civ);
const TRUCK = 1.17; // a truck's height, blocks
const CLEAR = TRUCK + 0.28; // a loaded deck passes this far over another: truck, slab and a little air

describe('streetHighways', () => {
  it('builds nothing below Type I, on natural streets or on trails', () => {
    const g = gen(0, AT_CROSSING);
    expect(HIGHWAY_FROM).toBe(1);
    expect(streetHighways(g, AT_CROSSING, 0).lanes).toEqual([]);
    expect(streetHighways(g, AT_CROSSING, null).lanes).toEqual([]);
    const trails = g.map((c) => (c.n === NAMES.road ? { ...c, ...TRAIL } : c));
    expect(streetHighways(trails, AT_CROSSING, 2).lanes).toEqual([]);
  });

  it('runs two lanes each way over main roads, north-south below east-west', () => {
    const hw = hwOf(AT_CROSSING);
    expect(hw.roads.map(({ axis, road }) => ({ axis, road }))).toEqual(
      expect.arrayContaining([
        { axis: 'ns', road: 3 },
        { axis: 'ew', road: 1 },
      ]),
    );
    for (const road of hw.roads) {
      const mine = hw.lanes.filter((l) => l.road === road.road && (l.dir[0] === 0) === (road.axis === 'ns'));
      expect(mine).toHaveLength(4);
      for (const lane of mine) {
        const ns = lane.dir[0] === 0;
        expect(lane.pts.every((p) => p.h === LEVEL[ns ? 'ns' : 'ew'])).toBe(true);
        // right-hand traffic: each way's lanes on its right of the centre line
        const across = (ns ? lane.pts[0].x : lane.pts[0].y) - road.centre;
        const rightSign = ns ? -lane.dir[1] : lane.dir[0];
        expect(Math.sign(across)).toBe(rightSign);
        expect(Math.abs(across)).toBe(LANE[lane.which]);
      }
    }
    expect(LEVEL.ew - LEVEL.ns).toBeGreaterThanOrEqual(CLEAR);
  });

  it('gives each way in a stack: a trunk that splits into a right turn, a helix down and a left flyover', () => {
    const hw = hwOf(AT_CROSSING);
    const c = hw.crossings[0];
    const here = hw.ramps.filter((r) => r.crossing === c);
    expect(here).toHaveLength(20);
    for (const trunk of here.filter((r) => r.part === 'trunk')) {
      const [branch, left] = trunk.next;
      expect(branch.part).toBe('branch');
      expect(left.part).toBe('left');
      expect(branch.next.map((r) => r.part)).toEqual(['right', 'down']);
      // paths join up: each branch starts where the one before it ends, at the same height
      for (const [from, next] of [
        [trunk, branch],
        [trunk, left],
        [branch, branch.next[0]],
        [branch, branch.next[1]],
      ]) {
        const a = pathPoint(from, from.length),
          b = pathPoint(next, 0);
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-6);
        expect(a.h).toBeCloseTo(b.h, 6);
      }
    }
    for (const left of here.filter((r) => r.part === 'left')) {
      const top = Math.max(...left.pts.map((p) => p.h));
      expect(top).toBeCloseTo(FLYOVER[left.dir[0] === 0 ? 'ns' : 'ew'], 6);
    }
    for (const down of here.filter((r) => r.part === 'down')) {
      expect(down.pts.at(-1).h).toBe(0);
      expect(down.ground).toMatchObject({
        axis: down.dir[0] === 0 ? 'ns' : 'ew',
        dir: down.dir[0] + down.dir[1],
      });
    }
  });

  it('joins and leaves the main deck level and in line, never a deck on a deck', () => {
    const hw = hwOf(AT_CROSSING);
    const c = hw.crossings[0];
    const overDeck = (p, axis) =>
      Math.abs(axis === 'ns' ? p.x - c.x : p.y - c.y) < MAIN_HALF.zone + RAMP_W / 2;
    for (const ramp of hw.ramps.filter((r) => r.crossing === c))
      for (let s = 0; s <= ramp.length; s += 0.25) {
        const p = pathPoint(ramp, s);
        if (p.h < 0.5) continue; // the slip road at the foot of a helix runs on the ground below the decks
        for (const axis of ['ns', 'ew'])
          if (overDeck(p, axis)) {
            const dh = p.h - LEVEL[axis];
            // over a main deck a ramp is on it (at its level), well above it, or well below it
            expect(Math.abs(dh) < 0.02 || dh >= CLEAR || dh <= -CLEAR).toBe(true);
          }
      }
    const linked = hw.lanes.flatMap((l) => l.diverges.map((d) => ({ lane: l, ...d })));
    expect(linked.length).toBeGreaterThan(0);
    for (const { lane, at, ramp } of linked) {
      const p = pathPoint(lane, at),
        q = pathPoint(ramp, 0);
      expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeLessThan(1e-6);
      expect(lane.which).toBe('outer');
    }
  });

  it('keeps ramps apart: two decks never meet unless one passes well over the other', () => {
    const hw = hwOf(AT_CROSSING);
    const c = hw.crossings[0];
    const ramps = hw.ramps.filter((r) => r.crossing === c);
    // pieces of one split meet where they join; skip those pairs
    const joined = (a, b) => a.dir === b.dir && [a.part, b.part].sort().join() !== 'down,left';
    const samples = ramps.map((r) => {
      const pts = [];
      for (let s = 0; s <= r.length; s += 0.5) pts.push({ ...pathPoint(r, s), s });
      return pts;
    });
    for (let a = 0; a < ramps.length; a++)
      for (let b = a + 1; b < ramps.length; b++) {
        if (joined(ramps[a], ramps[b])) continue;
        const sameSplit = ramps[a].dir === ramps[b].dir;
        for (const p of samples[a])
          for (const q of samples[b]) {
            if (sameSplit && p.s < 4 && q.s < 4) continue; // branches leaving one split
            if (Math.hypot(p.x - q.x, p.y - q.y) < RAMP_W - 0.05)
              expect(Math.abs(p.h - q.h)).toBeGreaterThanOrEqual(CLEAR);
          }
      }
  });
});

describe('interchangeLand', () => {
  it('clears building lots and side streets round an interchange, keeping the main roads under the highways', () => {
    const g = gen(0, AT_CROSSING);
    const land = landOf(AT_CROSSING);
    const c = streetHighways(land, AT_CROSSING, 1).crossings[0];
    land.forEach((cell, i) => {
      const x = i % W,
        y = (i - x) / W;
      const dx = Math.abs(x + 0.5 - c.x),
        dy = Math.abs(y + 0.5 - c.y);
      if (dx <= REACH && dy <= REACH) expect(cell.n).not.toBe(NAMES.bld);
      if (g[i].n === NAMES.road && dx <= ROAD_CLEAR && dy <= ROAD_CLEAR)
        expect(cell.n).toBe(dx < 2 || dy < 2 ? NAMES.road : NAMES.grass);
      if (dx > REACH || dy > REACH) {
        if (g[i].n !== NAMES.road) expect(cell).toEqual(g[i]); // outside: buildings stay
      }
    });
  });
});

describe('highwayBoxes', () => {
  it('builds solid decks, barriers and gantry signs, and stands piers on a road only on its middle line', () => {
    const g = landOf(AT_CROSSING);
    const hw = streetHighways(g, AT_CROSSING, 1);
    const { boxes, signs } = highwayBoxes(hw, g, AT_CROSSING, 2);
    expect(boxes.length).toBeGreaterThan(500);
    expect(signs.some((s) => s.text.join(' ').includes('EXIT'))).toBe(true);
    for (const kind of ['asphalt', 'barrier', 'noise', 'gantry', 'wall'])
      expect(boxes.some((b) => b.kind === kind)).toBe(true);
    for (const b of boxes) {
      for (const v of [b.w, b.h, b.d]) expect(v).toBeGreaterThan(0);
      expect(b.c).toMatch(/^#[0-9a-f]{6}$/i);
      // a pier on a ground road stands on the double yellow line of the highway's own main road, never in a lane
      if (b.kind !== 'pylon' || b.y !== 0) continue;
      const tx = Math.floor(b.x),
        ty = Math.floor(b.z);
      if (tx >= 0 && ty >= 0 && tx < W && ty < g.length / W) {
        const onMiddle = hw.roads.some((rd) => Math.abs((rd.axis === 'ns' ? b.x : b.z) - rd.centre) < 0.01);
        if (!onMiddle) expect(g[ty * W + tx].n).not.toBe(NAMES.road);
      }
    }
  });

  it('places spiral ramp columns around the spirals and never through lower road decks', () => {
    const g = landOf(AT_CROSSING);
    const hw = streetHighways(g, AT_CROSSING, 1);
    const { boxes } = highwayBoxes(hw, g, AT_CROSSING, 2);
    const downRamps = hw.ramps.filter((r) => r.part === 'down');
    expect(downRamps.length).toBeGreaterThan(0);
    for (const ramp of downRamps) {
      for (const b of boxes) {
        if (b.kind !== 'pylon' || b.y !== 0) continue;
        // Pylons must not pierce lower decks of the spiral
        for (const p of ramp.pts) {
          if (p.h > 0.6) {
            const dist = Math.hypot(b.x - p.x, b.z - p.y);
            if (dist < RAMP_W / 2) {
              // Directly under the road deck: pylon height cannot exceed the deck bottom
              expect(b.h).toBeLessThanOrEqual(p.h + 0.1);
            }
          }
        }
      }
    }
  });

  it('creates seamless interchange connections with infill wedges and continuous parapets', () => {
    const g = landOf(AT_CROSSING);
    const hw = streetHighways(g, AT_CROSSING, 1);
    const { boxes } = highwayBoxes(hw, g, AT_CROSSING, 2);
    // Infill deck and asphalt boxes exist bridging the gore wedge gap
    expect(boxes.some((b) => b.kind === 'deck' && b.w > 0.1 && b.d > 0.1)).toBe(true);
    expect(boxes.some((b) => b.kind === 'asphalt' && b.w > 0.1 && b.d > 0.1)).toBe(true);
    // Parapets exist along the ramp approaches and main highway
    const parapets = boxes.filter((b) => b.kind === 'parapet');
    expect(parapets.length).toBeGreaterThan(50);
    // Ground slip road retaining walls never stand in road cells
    const walls = boxes.filter((b) => b.kind === 'wall');
    for (const w of walls) {
      const tx = Math.floor(w.x),
        ty = Math.floor(w.z);
      if (tx >= 0 && ty >= 0 && tx < W && ty < g.length / W) {
        expect(g[ty * W + tx].n).not.toBe(NAMES.road);
      }
    }
  });

  it('keeps both outer walls where a spiral splits off, its slip road marked, off the city road and free of piers', () => {
    const g = landOf(AT_CROSSING);
    const hw = streetHighways(g, AT_CROSSING, 1);
    const { boxes } = highwayBoxes(hw, g, AT_CROSSING, 2);
    const near = (kind, x, y, r) => boxes.some((b) => b.kind === kind && Math.hypot(b.x - x, b.z - y) < r);
    const isRoad = (x, y) =>
      x >= 0 && y >= 0 && x < W && y < g.length / W && g[Math.floor(y) * W + Math.floor(x)].n === NAMES.road;
    const downRamps = hw.ramps.filter((r) => r.crossing && r.part === 'down');
    expect(downRamps).toHaveLength(4);
    for (const down of downRamps) {
      // one smooth curve all the way: never tighter than the helix, never turning back the other way
      const yaws = down.pts.slice(1).map((p, i) => Math.atan2(p.y - down.pts[i].y, p.x - down.pts[i].x));
      yaws.slice(1).forEach((yaw, i) => {
        const turn = Math.atan2(Math.sin(yaw - yaws[i]), Math.cos(yaw - yaws[i]));
        expect(turn).toBeGreaterThan(-1e-6);
        const [p, q] = [down.pts[i + 1], down.pts[i + 2]];
        expect(turn / Math.hypot(q.x - p.x, q.y - p.y)).toBeLessThan(1 / (LAYOUT.down.helixR - 0.1));
      });
      // level with the turn it splits from while their decks overlap, so neither wall sinks into the other
      const right = hw.ramps.find((r) => r.id === down.id.replace(/down$/, 'right'));
      for (const p of down.pts.slice(0, 20))
        for (const q of right.pts)
          if (Math.hypot(p.x - q.x, p.y - q.y) < RAMP_W - 0.1) expect(Math.abs(p.h - q.h)).toBeLessThan(0.05);
      const joint = down.pts[0];
      const yaw = Math.atan2(down.pts[1].y - joint.y, down.pts[1].x - joint.x);
      for (const s of [-1, 1])
        for (const along of [-0.5, -0.25, 0, 0.25, 0.5]) {
          const x = joint.x + Math.cos(yaw) * along - Math.sin(yaw) * s * (RAMP_W / 2);
          const y = joint.y + Math.sin(yaw) * along + Math.cos(yaw) * s * (RAMP_W / 2);
          expect(near('parapet', x, y, 0.2), `wall ${s} at ${along} of ${down.id}`).toBe(true);
        }
      for (const p of down.pts.filter((q) => q.h < 0.04)) {
        const pier = boxes.find(
          (b) => b.kind === 'pylon' && b.y === 0 && Math.hypot(b.x - p.x, b.z - p.y) < RAMP_W / 2 + b.w / 2,
        );
        expect(pier, `pier in the slip road of ${down.id}`).toBeUndefined();
        const byRoad = [-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => isRoad(p.x + dx, p.y + dy)));
        if (!byRoad) expect(near('line', p.x, p.y, RAMP_W / 2 + 0.2)).toBe(true);
      }
      // on the road, nothing stands over its asphalt: the slip road's end lies level with it, under its paint, in its grey
      const foot = down.pts.at(-1);
      const slab = boxes.some(
        (b) =>
          b.kind === 'asphalt' &&
          b.y < 2.1 &&
          Math.hypot(b.x - foot.x, b.z - foot.y) < 0.3 &&
          !(b.y === 2 && b.h < 0.01 && b.c === P.road[0]),
      );
      expect(isRoad(foot.x, foot.y) && slab, `slab on the road at ${foot.x}`).toBe(false);
    }
  });

  it('marks noTree, noPlant, and noFeature under spiral ramps so trees and park clutter never phase through road decks', () => {
    const land = landOf(AT_CROSSING);
    const noTreeTiles = land.filter((c) => c.noTree);
    expect(noTreeTiles.length).toBeGreaterThan(0);
    const noPlantTiles = land.filter((c) => c.noPlant);
    expect(noPlantTiles.length).toBeGreaterThan(0);
    const noFeatureTiles = land.filter((c) => c.noFeature);
    expect(noFeatureTiles.length).toBeGreaterThan(0);

    const plants = streetPlants(land, AT_CROSSING, streetLook(AT_CROSSING));
    for (const p of plants) {
      const cell = land[p.y * W + p.x];
      expect(cell?.noPlant).toBeFalsy();
      if (cell?.noTree) {
        expect(WALK_THROUGH.has(p.kind)).toBe(true);
      }
    }

    const features = parkFeatures(land, AT_CROSSING, new Set());
    for (const f of features) {
      const cell = land[f.y * W + f.x];
      expect(cell?.noFeature).toBeFalsy();
      expect(cell?.noPlant).toBeFalsy();
    }
  });
});

describe('an interchange over several real streets', () => {
  // the starting planet as a Type I world, whose interchange at street 0,13 reaches into the streets round it
  const PLANET = [
    { x: 12, y: 8 },
    { x: 25, y: 14 },
    { x: 19, y: 9 },
    { x: 23, y: 12 },
  ];
  const path = PLANET.concat({ x: 0, y: 13 });
  const realms = { [realmKey(ORIGINAL, PLANET)]: { civ: 1 } };
  const world = { root: ORIGINAL, small: true, multiverses: [ORIGINAL], realms, views: {}, path };
  const streets = [
    { dx: 0, dy: 0, view: buildView(world, ORIGINAL, path) },
    ...neighbourStreets(world, ORIGINAL, path, 1),
  ].map((s) => ({ ...s, hw: streetHighways(s.view.g, s.view.seed, 1) }));
  // drawn as the game does: main decks street by street, each interchange once
  const drawnFrom = (order) => {
    const skip = new Set();
    return order.flatMap(({ dx, dy, view, hw }) => {
      const { boxes } = highwayBoxes(hw, view.g, view.seed, 0, { past: 0, skip: new Set(skip) });
      for (const c of [...hw.crossings, ...hw.coastalNodes]) skip.add(crossingKey(view.seed, c));
      return boxes.map((b) => ({ ...b, x: b.x + dx * W, z: b.z + dy * H }));
    });
  };

  it('puts no wall across a carriageway, whichever street draws the ramps', () => {
    const c = streets[0].hw.crossings[0];
    for (const order of [streets, [...streets].reverse()]) {
      const walls = drawnFrom(order).filter((b) => b.kind === 'parapet');
      expect(walls.length).toBeGreaterThan(500);
      const inLane = walls.filter((b) => {
        const [x, y] = [Math.abs(b.x - c.x), Math.abs(b.z - c.y)];
        const over = (level, off, along) => Math.abs(b.y - level) < 0.2 && off < 2.1 && along < REACH;
        return over(LEVEL.ns, x, y) || over(LEVEL.ew, y, x);
      });
      expect(inLane).toEqual([]);
    }
  });

  it('keeps plants, lamps and buildings out of every deck and pier', () => {
    const solid = drawnFrom(streets).filter((b) => ['deck', 'pylon'].includes(b.kind));
    const inside = (b, x, y, z, half) => {
      const [cos, sin] = [Math.cos(b.yaw ?? 0), Math.sin(b.yaw ?? 0)];
      const [u, v] = [(x - b.x) * cos + (z - b.z) * sin, (z - b.z) * cos - (x - b.x) * sin];
      const top = b.y + b.h + (b.kind === 'deck' ? 1.2 : 0); // and the vehicles on it
      return Math.abs(u) < b.w / 2 + half && Math.abs(v) < b.d / 2 + half && y < top && y + 2 * half > b.y;
    };
    for (const { dx, dy, view } of streets.slice(0, 3)) {
      const { g, seed, look } = view;
      const ground = g.map(() => 0);
      const near = solid.filter(
        (b) => b.x > dx * W - 6 && b.x < dx * W + W + 6 && b.z > dy * H - 6 && b.z < dy * H + H + 6,
      );
      const { plants } = grownPlants(view, look, new Set());
      for (const p of plants) {
        const key = `${seed}:${p.x},${p.y}`;
        const place = plantPlacer(p, key, g, ground);
        for (const cube of p.giant ? giantVoxels(p.kind, key) : plantVoxels(p.kind, key)) {
          const at = place(cube);
          if (!at) continue;
          const [x, z] = [dx * W + p.x + 0.5 + at.x, dy * H + p.y + 0.5 + at.z];
          if (near.some((b) => inside(b, x, at.y, z, at.s / 2 - 0.03)))
            expect.unreachable(`${p.kind} at ${key}`);
        }
      }
      for (const { cubes } of streetStructures(g, seed, 1).structures)
        for (const q of cubes)
          if (near.some((b) => inside(b, dx * W + q.x, q.y, dy * H + q.z, q.s / 2 - 0.03)))
            expect.unreachable(`a building at ${q.x},${q.z} of ${seed}`);
    }
  }, 20000);
});

describe('highway traffic', () => {
  const setup = () => {
    const g = landOf(AT_CROSSING);
    const hw = streetHighways(g, AT_CROSSING, 1);
    return { tr: makeHighwayTraffic(hw, AT_CROSSING), ground: makeTraffic(g, AT_CROSSING, 1) };
  };

  it('keeps a gap on every lane and ramp, and drives at highway speed', () => {
    const { tr, ground } = setup();
    expect(tr.vehicles.length).toBeGreaterThan(5);
    expect(tr.vehicles.some((v) => v.type === 'bicycle')).toBe(false);
    for (let t = 0; t < 120; t += 0.1) {
      stepTraffic(ground, t, 0.1);
      stepHighway(tr, 0.1, ground);
      for (const v of tr.vehicles) {
        if (v.off) continue;
        expect(Number.isFinite(highwaySpot(v).h)).toBe(true);
        expect(v.v).toBeLessThanOrEqual(Math.max(v.top, v.path.speed) + 1e-9);
        for (const o of tr.vehicles)
          if (o !== v && !o.off && o.path === v.path)
            expect(Math.abs(o.s - v.s)).toBeGreaterThan((v.len + o.len) / 2);
      }
    }
  });

  it('takes every kind of ramp: right turns, left flyovers and helixes down to the street', () => {
    const { tr, ground } = setup();
    const parts = new Set();
    for (let t = 0; t < 300; t += 0.1) {
      stepTraffic(ground, t, 0.1);
      stepHighway(tr, 0.1, ground);
      for (const v of tr.vehicles) if (!v.off && v.path.kind === 'ramp') parts.add(v.path.part);
    }
    expect([...parts].sort()).toEqual(['branch', 'down', 'left', 'right', 'trunk']);
  });

  it('never locks up: every vehicle keeps moving, leaving and coming back', () => {
    const { tr, ground } = setup();
    const last = new Map();
    for (let t = 0; t < 300; t += 0.1) {
      stepTraffic(ground, t, 0.1);
      stepHighway(tr, 0.1, ground);
      for (const v of tr.vehicles) if (v.off || v.v > 0.1) last.set(v, t);
    }
    for (const v of tr.vehicles) expect(last.get(v)).toBeGreaterThan(240);
  });
});

describe('ground links', () => {
  it('end every helix on a ground lane running the same way, where street traffic takes the vehicle on', () => {
    const g = landOf(AT_CROSSING);
    const hw = streetHighways(g, AT_CROSSING, 1);
    const ground = makeTraffic(g, AT_CROSSING, 1);
    const rows = g.length / W;
    let joined = 0;
    for (const down of hw.ramps.filter((r) => r.part === 'down')) {
      const { axis, across, along } = down.ground;
      const [x, y] = axis === 'ns' ? [across, along] : [along, across];
      if (x < 0 || y < 0 || x >= W || y >= rows) continue; // this helix's foot is on a neighbouring street
      expect(g[Math.floor(y) * W + Math.floor(x)].n).toBe(NAMES.road);
      const foot = rampFoot(ground, down.ground);
      expect(ground.lanes[foot.li].dir).toBe(down.ground.dir);
      const waiting = ground.vehicles.find((v) => !v.off);
      waiting.off = true; // make room: a vehicle waiting off the street
      if (landFromRamp(ground, foot, waiting.type)) joined++;
    }
    expect(joined).toBeGreaterThan(0);
  });
});

describe('drawing interchanges over several streets', () => {
  it('names a crossing the same from every street it reaches, so it is drawn once', () => {
    const here = hwOf(AT_CROSSING);
    const west = AT_CROSSING.replace(/\/(\d+),/, (_, x) => `/${Number(x) - 1},`); // the next street west shares the interchange
    const there = hwOf(west);
    const keys = (hw, key) => hw.crossings.map((c) => crossingKey(key, c));
    expect(keys(there, west)).toEqual(expect.arrayContaining(keys(here, AT_CROSSING)));
  });

  it('skips interchanges already drawn and keeps decks inside the street with past 0', () => {
    const g = landOf(AT_CROSSING);
    const hw = streetHighways(g, AT_CROSSING, 1);
    const all = highwayBoxes(hw, g, AT_CROSSING, 2);
    const skip = new Set(hw.crossings.map((c) => crossingKey(AT_CROSSING, c)));
    const none = highwayBoxes(hw, g, AT_CROSSING, 2, { skip, past: 0, detail: false });
    expect(none.boxes.length).toBeLessThan(all.boxes.length);
    expect(none.signs).toEqual([]);
    expect(none.boxes.some((b) => b.yaw !== undefined && b.kind === 'deck')).toBe(false); // no ramp decks left
    const rows = g.length / W;
    for (const b of none.boxes.filter((b) => b.kind === 'deck'))
      expect(hw.roads.some((r) => (r.axis === 'ns' ? b.z : b.x) <= (r.axis === 'ns' ? rows : W))).toBe(true);
    for (const b of none.boxes.filter((b) => b.kind === 'asphalt')) {
      const along = Math.abs(b.d - 1) < 1e-9 ? b.z : b.x;
      expect(along).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('designated urban/city area interchanges', () => {
  it('finds crossings on more than one east-west highway, not only the one on the equator', () => {
    const rows = new Set();
    for (let i = 0; i < 40; i++) for (const c of planetInterchanges(`p${i}/planet`, 1)) rows.add(c.py);
    // planet rows 5 and 13; in row 24 the pole cuts the north-south highway off inside the interchange
    expect([...rows].sort((a, b) => a - b)).toEqual([5, 13]);
  });

  it('builds an interchange only where both highways run right through it', () => {
    // on Thuri World both highways end at the coast short of the crossing in street 0,13, and one short of 0,5
    const thuri = '12,8/25,14/19,9/11,6';
    expect(planetInterchanges(thuri, 1).map((c) => [c.px, c.py])).toEqual([]);
    for (const base of [thuri, BASE, '12,8/25,14/19,9/23,12']) {
      const { stems } = planetCoastalNetwork(base, 1, false);
      if (base !== thuri) expect(planetInterchanges(base, 1).length).toBeGreaterThan(0);
      for (const c of planetInterchanges(base, 1))
        for (const [axis, road, at] of [
          ['ns', c.nsRoad, c.cy],
          ['ew', c.ewRoad, c.cx],
        ]) {
          const through = stems.some(
            (o) =>
              o.axis === axis &&
              o.roadGlobal === road &&
              [0, W * W].some((lap) => o.stemStart <= at + lap - REACH && o.stemEnd >= at + lap + REACH),
          );
          expect(through || stems.some((o) => o.roadGlobal === road && o.fullRing)).toBe(true);
        }
    }
  });

  it('places exactly one interchange on the edge outside each city cluster', () => {
    const list = planetInterchanges(BASE, 1);
    const clusters = planetCityClusters(gen(1, BASE), BASE, 1);
    expect(list.length).toBeGreaterThan(0);
    expect(list.length).toBeLessThanOrEqual(clusters.length); // at most one per city
    const city = clusters.flatMap((c) => c.tiles);
    for (const c of list) {
      expect(city.some((t) => t.x === c.px && t.y === c.py)).toBe(false); // never inside a city tile
      const near = (t) =>
        Math.max(Math.min(Math.abs(t.x - c.px), W - Math.abs(t.x - c.px)), Math.abs(t.y - c.py));
      expect(Math.min(...city.map(near))).toBeLessThanOrEqual(3); // but on a city's edge
    }
  });

  it('keeps highway overpasses straight without ramps inside the urban area and preserves buildings', () => {
    const insideKey = IN_CITY.key;
    const { gx0, gy0 } = streetFrame(insideKey);
    const ox = roadStart(IN_CITY.road, 'x') + 2 - gx0, // the crossing's centre in this street
      oy = roadStart(0, 'y') + 2 - gy0;
    const rawG = gen(0, insideKey);
    const land = landOf(insideKey);
    const hw = streetHighways(land, insideKey, 1);
    // Both highways run through the street
    expect(hw.roads.length).toBeGreaterThanOrEqual(2);
    // But the crossing inside the city does NOT form an interchange
    expect(hw.crossings.filter((c) => c.x >= 0 && c.x < W && c.y >= 0 && c.y < 26)).toEqual([]);
    // Buildings around the internal crossing are kept (not cleared to park)
    const nearOverpass = (i) => {
      const x = i % W,
        y = (i - x) / W;
      return Math.abs(x - ox) <= 10 && Math.abs(y - oy) <= 10;
    };
    const rawNear = rawG.filter((c, i) => c.n === NAMES.bld && nearOverpass(i)).length;
    const landNear = land.filter((c, i) => c.n === NAMES.bld && nearOverpass(i)).length;
    expect(landNear).toBe(rawNear);
    expect(landNear).toBeGreaterThan(0);
  });

  it('builds no interchange for crossings out in the wild far from any city', () => {
    const wildKey = IN_WILD;
    const land = landOf(wildKey);
    const hw = streetHighways(land, wildKey, 1);
    expect(hw.roads.length).toBeGreaterThanOrEqual(2);
    expect(hw.crossings).toEqual([]);
    expect(hw.ramps).toEqual([]);
  });
});

describe('all 4 spiral supporting pillars and coastal highway curves / T-interchanges', () => {
  it('supports all 4 interchange spirals with outer perimeter pillars even when overhanging street edges', () => {
    const g = landOf(AT_CROSSING);
    const hw = streetHighways(g, AT_CROSSING, 1);
    const { boxes } = highwayBoxes(hw, g, AT_CROSSING, 2);
    const downRamps = hw.ramps.filter((r) => r.crossing && r.part === 'down');
    expect(downRamps).toHaveLength(4);

    const groundPylons = boxes.filter((b) => b.kind === 'pylon' && b.y === 0);
    const loopTurnLen = 2 * Math.PI * LAYOUT.down.helixR;

    for (const ramp of downRamps) {
      let sx = 0,
        sy = 0;
      for (let m = 0; m < 16; m++) {
        const sp = pathPoint(ramp, HELIX_FROM + (m / 16) * loopTurnLen);
        sx += sp.x;
        sy += sp.y;
      }
      const hx = sx / 16;
      const hy = sy / 16;
      const ringCols = groundPylons.filter((b) => {
        const dist = Math.hypot(b.x - hx, b.z - hy);
        return dist >= LAYOUT.down.helixR + RAMP_W / 2 + 0.1 && dist <= LAYOUT.down.helixR + RAMP_W / 2 + 1.2;
      });
      // Every single one of the 4 spirals must have at least 4 outer supporting pillars
      expect(ringCols.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('handles undefined crossing in crossingKey and builds drivable coastal curves and T-interchanges without crashing', () => {
    expect(crossingKey(AT_CROSSING, undefined)).toBe('');
    expect(crossingKey(AT_CROSSING, null)).toBe('');

    const planetKey = 'road/planet';
    const planet = gen(1, planetKey);
    const sea = seaField(planet);
    let coastalHighwayCount = 0;
    let rampedVehiclesSeen = 0;

    for (let py = 1; py < H - 1 && coastalHighwayCount < 5; py++) {
      for (let px = 0; px < W - 1 && coastalHighwayCount < 5; px++) {
        if (planet[py * W + px].n === NAMES.ocean) continue;
        const nearOcean =
          planet[py * W + px + 1]?.n === NAMES.ocean ||
          planet[(py + 1) * W + px]?.n === NAMES.ocean ||
          (px > 0 && planet[py * W + px - 1]?.n === NAMES.ocean) ||
          planet[(py - 1) * W + px]?.n === NAMES.ocean;
        if (!nearOcean) continue;

        const key = `${planetKey}/${px},${py}`;
        const look = streetLook(key, 'earthlike', planet[py * W + px].n);
        const dressed = dressStreet(gen(0, key), key, look, sea);
        const land = interchangeLand(dressed, key, look, 1);
        const hw = streetHighways(land, key, 1);
        // ramps down to the roads or onto the shore road, not a detour's or parkway's through curves
        const coastalRamps = hw.ramps.filter((r) => !r.crossing && r.kind === 'ramp');
        if (!coastalRamps.length) continue;

        coastalHighwayCount++;
        // highwayBoxes must never throw when skip is non-empty and coastal ramps have no crossing
        const { boxes } = highwayBoxes(hw, land, key, 2, { skip: new Set(['0,0']), past: 0 });
        expect(boxes.length).toBeGreaterThan(0);

        // Simulate highway & ground traffic to confirm vehicles actively drive across coastal curves/ramps
        const tr = makeHighwayTraffic(hw, key);
        const ground = makeTraffic(land, key, 1);
        for (let t = 0; t < 40; t += 0.1) {
          stepTraffic(ground, t, 0.1);
          stepHighway(tr, 0.1, ground);
          for (const v of tr.vehicles) {
            if (!v.off && v.path.kind === 'ramp' && !v.path.crossing) rampedVehiclesSeen++;
          }
        }
      }
    }

    expect(coastalHighwayCount).toBeGreaterThan(0);
    expect(rampedVehiclesSeen).toBeGreaterThan(0);
  }, 20000);
});

describe('highways across streets', () => {
  // the interchange street on p66 and two rings of neighbours, as the live traffic builds them
  const at = AT_CROSSING.slice(AT_CROSSING.lastIndexOf('/') + 1)
    .split(',')
    .map(Number);
  const keyAt = (dx, dy) => `${BASE}/${(((at[0] + dx) % W) + W) % W},${at[1] + dy}`;
  const network = () => {
    const sims = [{ dx: 0, dy: 0, tr: makeHighwayTraffic(hwOf(AT_CROSSING), AT_CROSSING) }];
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        if (!dx && !dy) continue;
        const key = keyAt(dx, dy);
        const hw = hwOf(key);
        if (!hw.lanes.length) continue;
        const mainOnly = { ...hw, lanes: hw.lanes.map((l) => ({ ...l, diverges: [] })), ramps: [] };
        sims.push({ dx, dy, tr: makeHighwayTraffic(mainOnly, key) });
      }
    return linkHighways(sims);
  };

  it('passes cars on from street to street, brings them in only at its outer edge, and never locks up', () => {
    const net = network();
    expect(net.sims.length).toBeGreaterThan(3);
    const all = () => net.sims.flatMap((s) => s.tr.vehicles.map((v) => ({ v, s })));
    const offsetOf = new Map(all().map(({ v }) => [v, v.offset.join()]));
    const wasOn = new Map(all().map(({ v }) => [v, !v.off]));
    const moved = new Map();
    let passed = 0;
    for (let t = 0; t < 300; t += 0.1) {
      stepHighways(net, 0.1);
      for (const { v, s } of all()) {
        if (v.offset.join() !== offsetOf.get(v)) passed++;
        offsetOf.set(v, v.offset.join());
        if (!v.off && wasOn.get(v) === false) {
          // just came in: on a lane nobody feeds, at its very start (the network's edge)
          expect(s.tr.fed.has(v.path)).toBe(false);
          expect(v.s).toBeLessThanOrEqual(0.5);
        }
        wasOn.set(v, !v.off);
        if (v.off || v.v > 0.1) moved.set(v, t);
      }
    }
    expect(passed).toBeGreaterThan(0);
    for (const { v } of all()) expect(moved.get(v) ?? 0).toBeGreaterThan(240);
  }, 20000);
});

describe('city highways', () => {
  // p86/planet/4,13: the east-west highway through a one-street city (found by search), six lanes from x 5 to 35
  // (p89/planet/36,5 was, until 2026-11-02, when a highway began to end at a mountain's foot beside it)
  const CITY = 'p86/planet/4,13';
  // p27/planet/30,5 and 31,5: a city two streets long on the same highway (x 1205 to 1275, the seam at 1240)
  const [SEAM, SEAM_NEXT] = ['p27/planet/30,5', 'p27/planet/31,5'];
  const hw = hwOf(CITY);
  const third = hw.lanes.filter((l) => l.which === 'third');

  it('runs three lanes each way through a city street, entered and left by connectors on the outer lane', () => {
    expect(hw.roads[0].spans).toEqual([[5, 35]]);
    for (const name of ['E', 'W']) {
      const way = hw.lanes.filter((l) => l.id.split(':')[2] === name);
      expect(way.map((l) => l.which).sort()).toEqual(['inner', 'outer', 'third']);
      const [outer, lane] = ['outer', 'third'].map((w) => way.find((l) => l.which === w));
      expect(Math.abs(lane.pts[0].y - hw.roads[0].centre)).toBeCloseTo(LANE.merge);
      const diverge = outer.diverges.find((d) => d.ramp.city);
      expect(diverge.ramp.next).toEqual([lane]);
      expect(lane.next[0].merge.lane).toBe(outer);
      for (const link of [diverge.ramp, lane.next[0]]) expect(hw.links).toContain(link);
    }
    expect(hw.ramps.some((r) => r.city)).toBe(false); // connectors are drawn as deck, not as ramps
    // none outside cities, nor on the interchange street
    expect(hwOf(AT_CROSSING).lanes.some((l) => l.which === 'third')).toBe(false);
    expect(hwOf(IN_WILD).lanes.some((l) => l.which === 'third')).toBe(false);
  });

  it('widens the deck to six lanes there, tapering at the city edge', () => {
    const { boxes } = highwayBoxes(hw, landOf(CITY), CITY, 2, { past: 0 });
    const asphaltAt = (x) =>
      Math.max(...boxes.filter((b) => b.kind === 'asphalt' && Math.abs(b.x - x) < 0.2).map((b) => b.d));
    expect(asphaltAt(20.5)).toBeCloseTo(2 * MAIN_HALF.zone - 0.1);
    expect(asphaltAt(2.5)).toBeCloseTo(2 * MAIN_HALF.plain - 0.1);
    expect(asphaltAt(9)).toBeGreaterThan(2 * MAIN_HALF.plain);
    expect(asphaltAt(9)).toBeLessThan(2 * MAIN_HALF.zone - 0.1);
    // a car on the third lane stays on the deck
    const edge = Math.abs(third[0].pts[0].y - hw.roads[0].centre) + VEHICLES.truck.size[2] / 2;
    expect(edge).toBeLessThan(MAIN_HALF.zone);
  });

  it('links third lanes across a street seam when a city runs on into the next street', () => {
    const [left, right] = [hwOf(SEAM), hwOf(SEAM_NEXT)];
    expect(left.roads[0].spans).toEqual([[5, 75]]);
    expect(right.roads[0].spans).toEqual([[-35, 35]]);
    const net = linkHighways([
      { dx: 0, dy: 0, tr: makeHighwayTraffic(left, SEAM) },
      { dx: 1, dy: 0, tr: makeHighwayTraffic(right, SEAM_NEXT) },
    ]);
    const thirdOf = (tr, name) => tr.hw.lanes.find((l) => l.which === 'third' && l.id.split(':')[2] === name);
    expect(net.sims[1].tr.fed.has(thirdOf(net.sims[1].tr, 'E'))).toBe(true);
    expect(net.sims[0].tr.fed.has(thirdOf(net.sims[0].tr, 'W'))).toBe(true);
    // only the right street has the merges, only the left one the diverges
    expect(left.links.map((l) => l.id.split(':')[3]).sort()).toEqual(['diverge', 'merge']);
    expect(right.links.map((l) => l.id.split(':')[3]).sort()).toEqual(['diverge', 'merge']);
    expect(left.links.find((l) => l.id.includes(':E:')).id).toContain('diverge');
    expect(right.links.find((l) => l.id.includes(':E:')).id).toContain('merge');
  });

  it.each([CITY, SEAM])(
    'keeps cars apart round %s, uses the third lanes and never locks up',
    (key0) => {
      const [base, at] = [key0.slice(0, key0.lastIndexOf('/')), key0.slice(key0.lastIndexOf('/') + 1)];
      const [x, y] = at.split(',').map(Number);
      const sims = [{ dx: 0, dy: 0, tr: makeHighwayTraffic(hwOf(key0), key0) }];
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          if (!dx && !dy) continue;
          const key = `${base}/${(((x + dx) % W) + W) % W},${y + dy}`;
          const other = hwOf(key);
          if (other.lanes.length) sims.push({ dx, dy, tr: makeHighwayTraffic(mainLanesOf(other), key) });
        }
      const net = linkHighways(sims);
      const all = () => net.sims.flatMap((sim) => sim.tr.vehicles.map((v) => ({ v, sim })));
      const body = (v) => {
        const p = highwaySpot(v);
        const [len, height, width] = VEHICLES[v.type].size;
        return {
          x: p.x + v.offset[0],
          y: p.y + v.offset[1],
          yaw: p.yaw,
          hl: len / 2,
          hw: width / 2,
          h: p.h,
          height,
        };
      };
      const overlap = (a, b) =>
        Math.abs(a.h - b.h) < Math.max(a.height, b.height) &&
        [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2].every((yaw) => {
          const [ux, uy] = [Math.cos(yaw), Math.sin(yaw)];
          const reach = (r) =>
            Math.abs(r.hl * (Math.cos(r.yaw) * ux + Math.sin(r.yaw) * uy)) +
            Math.abs(r.hw * (Math.cos(r.yaw) * uy - Math.sin(r.yaw) * ux));
          return Math.abs((b.x - a.x) * ux + (b.y - a.y) * uy) < reach(a) + reach(b) - 0.02;
        });
      const wasOn = new Map(all().map(({ v }) => [v, !v.off]));
      const moved = new Map();
      const used = new Set();
      for (let t = 0; t < 200; t += 0.1) {
        stepHighways(net, 0.1);
        const live = all().filter(({ v }) => !v.off);
        for (const { v, sim } of live) {
          if (v.path.which === 'third' || v.path.city) used.add(v.path.which ?? v.path.id.split(':')[3]);
          if (wasOn.get(v) === false) {
            // just came in: at the very start of a lane nobody feeds (never mid-street on a third lane)
            expect(Boolean(sim.tr.fed.has(v.path) || v.path.fromLink)).toBe(false);
            expect(v.s).toBeLessThanOrEqual(0.5);
          }
        }
        for (const { v } of all()) {
          wasOn.set(v, !v.off);
          if (v.off || v.v > 0.1) moved.set(v, t);
        }
        const bodies = live.map(({ v }) => body(v));
        const hits = [];
        for (let i = 0; i < bodies.length; i++)
          for (let j = i + 1; j < bodies.length; j++) {
            const [a, b] = [bodies[i], bodies[j]];
            if (Math.abs(a.x - b.x) < 3 && Math.abs(a.y - b.y) < 3 && overlap(a, b)) hits.push([i, j]);
          }
        expect(hits).toEqual([]);
      }
      expect([...used].sort()).toEqual(['diverge', 'merge', 'third']);
      for (const { v } of all()) expect(moved.get(v) ?? 0).toBeGreaterThan(140);
    },
    60000,
  );
});
