import { describe, it, expect } from 'vitest';
import { gen, NAMES, W } from './world.js';
import { TRAIL, streetLook } from './streetLook.js';
import { makeTraffic, handOver } from './traffic.js';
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
} from './highways.js';
import { LANE, MAIN_HALF, RAMP_W } from './interchange.js';
import { makeHighwayTraffic, stepHighway, highwaySpot } from './highwayTraffic.js';

// A street with an interchange in it (ns highway at planet column 243, ew highway at planet row 291) and others.
const AT_CROSSING = 'road/planet/6,11';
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
        { axis: 'ew', road: 5 },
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
  it('builds solid decks, barriers and gantry signs, and never stands a ramp pier on a road', () => {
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
      if (b.kind !== 'pylon' || b.y !== 0) continue;
      const onMain = hw.roads.some((r) => Math.abs((r.axis === 'ns' ? b.x : b.z) - r.centre) < 1e-9);
      const tx = Math.floor(b.x),
        ty = Math.floor(b.z);
      if (!onMain && tx >= 0 && ty >= 0 && tx < W && ty < g.length / W)
        expect(g[ty * W + tx].n).not.toBe(NAMES.road);
    }
  });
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
      stepHighway(tr, 0.1, ground);
      for (const v of tr.vehicles) if (!v.off && v.path.kind === 'ramp') parts.add(v.path.part);
    }
    expect([...parts].sort()).toEqual(['branch', 'down', 'left', 'right', 'trunk']);
  });

  it('never locks up: every vehicle keeps moving, leaving and coming back', () => {
    const { tr, ground } = setup();
    const last = new Map();
    for (let t = 0; t < 300; t += 0.1) {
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
      const waiting = ground.vehicles.find((v) => !v.off);
      waiting.off = true; // make room: a vehicle waiting off the street
      if (handOver(ground, down.ground, waiting.type)) joined++;
    }
    expect(joined).toBeGreaterThan(0);
  });
});

describe('drawing interchanges over several streets', () => {
  it('names a crossing the same from every street it reaches, so it is drawn once', () => {
    const here = hwOf(AT_CROSSING);
    const west = 'road/planet/5,11'; // the next street west shares the interchange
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
