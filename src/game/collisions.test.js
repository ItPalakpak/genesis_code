import { describe, it, expect } from 'vitest';
import { gen, W, H, NAMES, roadStart } from './world.js';
import { streetThrough } from './testStreets.js';
import { streetLook, dressStreet, seaField } from './streetLook.js';
import { makeTraffic, stepTraffic, curveSpot, regionOf, rampFoot, VEHICLES } from './traffic.js';
import { streetHighways, interchangeLand, SPEED } from './highways.js';
import {
  makeHighwayTraffic,
  stepHighway,
  stepHighways,
  linkHighways,
  mainLanesOf,
  highwaySpot,
} from './highwayTraffic.js';
import { ORIGINAL, realmKey, buildView, neighbourStreets } from './realms.js';
import { state } from './state.js';

// No vehicle ever drives through another: on the roads (junctions included, where crossing traffic, turns and
// changing lights meet), on the highway decks and ramps, and where ramps meet the roads below.

// The interchange street on p66 (see highways.test.js) and the streets round it.
const crossingStreet = (base, k) =>
  `${base}/${Math.floor((roadStart(k * 16, 'x') + 2) / W)},${Math.floor((roadStart(0, 'y') + 2) / H)}`;
const AT_CROSSING = crossingStreet('p66/planet', 2);
const landOf = (key) => interchangeLand(gen(0, key), key, streetLook(key));
const near = (key, rings, map = landOf) => {
  const [base, at] = [key.slice(0, key.lastIndexOf('/')), key.slice(key.lastIndexOf('/') + 1)];
  const [x, y] = at.split(',').map(Number);
  const out = [];
  for (let dy = -rings; dy <= rings; dy++)
    for (let dx = -rings; dx <= rings; dx++) {
      const k = `${base}/${(((x + dx) % W) + W) % W},${y + dy}`;
      if (dx || dy) out.push({ dx, dy, view: { g: map(k), seed: k } });
    }
  return out;
};

// A vehicle's body seen from above, with its height band: { x, y, yaw, hl, hw, h0, h1 } in street tiles.
// Round a turn that is where the vehicle is on its curve (curveSpot), not on either lane.
const groundBody = (traffic, v) => {
  const [ox, oy] = traffic.origin ?? [0, 0];
  const s = curveSpot(traffic, v);
  const [len, height, width] = VEHICLES[v.type].size;
  return {
    x: s.x - ox,
    y: s.y - oy,
    yaw: s.yaw,
    hl: len / 2,
    hw: width / 2,
    h0: 0,
    h1: height,
  };
};
const deckBody = (v) => {
  const p = highwaySpot(v);
  const [len, height, width] = VEHICLES[v.type].size;
  return { x: p.x, y: p.y, yaw: p.yaw, hl: len / 2, hw: width / 2, h0: p.h, h1: p.h + height };
};

// Whether two bodies overlap (by more than a hair): separating axes of two rectangles, then the height bands.
function overlap(a, b) {
  if (a.h1 <= b.h0 || b.h1 <= a.h0) return false;
  return [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2].every((yaw) => {
    const [ux, uy] = [Math.cos(yaw), Math.sin(yaw)];
    const reach = (r) =>
      Math.abs(r.hl * (Math.cos(r.yaw) * ux + Math.sin(r.yaw) * uy)) +
      Math.abs(r.hw * (Math.cos(r.yaw) * uy - Math.sin(r.yaw) * ux));
    return Math.abs((b.x - a.x) * ux + (b.y - a.y) * uy) < reach(a) + reach(b) - 0.02;
  });
}

const touching = (bodies) => {
  const out = [];
  for (let i = 0; i < bodies.length; i++)
    for (let j = i + 1; j < bodies.length; j++) if (overlap(bodies[i], bodies[j])) out.push([i, j]);
  return out;
};

describe('vehicles never drive through each other', () => {
  it('on the roads and through their junctions, over a street and its neighbours', () => {
    // two country streets, the interchange street, and a city street (road/planet/18,12: wider roads)
    for (const key of [streetThrough(0, 1), streetThrough(8, 8), AT_CROSSING, 'road/planet/18,12']) {
      const view = { g: gen(0, key), seed: key };
      const traffic = makeTraffic(
        view.g,
        key,
        1,
        regionOf(
          view,
          near(key, 1, (k) => gen(0, k)),
        ),
      );
      for (let t = 0; t < 180; t += 0.1) {
        stepTraffic(traffic, t, 0.1);
        const bodies = traffic.vehicles.filter((v) => !v.off).map((v) => groundBody(traffic, v));
        expect(touching(bodies)).toEqual([]);
      }
    }
  }, 60000);

  it('on the highway decks and ramps of an interchange: leaving, joining and crossing lanes', () => {
    const g = landOf(AT_CROSSING);
    const view = { g, seed: AT_CROSSING };
    const ground = makeTraffic(g, AT_CROSSING, 1, regionOf(view, near(AT_CROSSING, 1)));
    const tr = makeHighwayTraffic(streetHighways(g, AT_CROSSING, 1), AT_CROSSING);
    for (let t = 0; t < 300; t += 0.1) {
      stepTraffic(ground, t, 0.1);
      stepHighway(tr, 0.1, ground);
      expect(touching(tr.vehicles.filter((v) => !v.off).map(deckBody))).toEqual([]);
    }
  }, 30000);
});

describe('ramps that come down at a crossing road', () => {
  // road/planet/19,5: a highway ends at the coast and comes down into a crossing's box, two lanes down and two up
  // (testStreets-style search: the first street on this planet whose ramp feet stand in a junction box)
  const KEY = 'road/planet/19,5';
  const planet = gen(1, 'road/planet');
  const sea = seaField(planet);
  const dressed = (key) => {
    const [px, py] = key
      .slice(key.lastIndexOf('/') + 1)
      .split(',')
      .map(Number);
    const look = streetLook(key, 'earthlike', planet[py * W + px].n);
    return interchangeLand(dressStreet(gen(0, key), key, look, sea), key, look, 1);
  };

  it('lets drivers come down and turn left or right, and drivers turn onto the ramps going up', () => {
    const g = dressed(KEY);
    const ground = makeTraffic(g, KEY, 1, regionOf({ g, seed: KEY }, near(KEY, 1, dressed)));
    const tr = makeHighwayTraffic(streetHighways(g, KEY, 1), KEY);
    const downs = tr.hw.ramps.filter((r) => r.ground).map((r) => rampFoot(ground, r.ground));
    const ups = tr.hw.ramps.filter((r) => r.fromGround).map((r) => rampFoot(ground, r.fromGround));
    expect(downs.length).toBe(2);
    expect(ups.length).toBe(2);
    for (const foot of [...downs, ...ups]) expect(foot.j).toBeTruthy(); // in the crossing's box
    const axisOf = (v) => ground.lanes[v.lane].axis;
    const landed = new Map(); // ground vehicle -> the axis it came down on
    const history = new Map(); // ground vehicle -> the axes it drove along (two minutes back)
    let turnedOff = 0,
      wentUp = 0,
      turnedUp = 0;
    for (let t = 0; t < 400; t += 0.1) {
      const before = new Map(ground.vehicles.map((v) => [v, { off: v.off, lane: v.lane, p: v.p }]));
      stepTraffic(ground, t, 0.1);
      stepHighway(tr, 0.1, ground);
      for (const v of ground.vehicles) {
        const was = before.get(v);
        if (v.off || v.parked) {
          // went up: it came to a ramp's foot and left the roads
          if (was && !was.off && ups.some((f) => f.li === was.lane && Math.abs(was.p - f.p) <= 1.5)) {
            wentUp++;
            if ((history.get(v) ?? []).some((axis) => axis !== ground.lanes[was.lane].axis)) turnedUp++;
          }
          history.delete(v);
          continue;
        }
        if ((!was || was.off) && downs.some((f) => f.li === v.lane && Math.abs(v.p - f.p) < 0.01))
          landed.set(v, axisOf(v));
        if (landed.has(v) && landed.get(v) !== axisOf(v)) {
          turnedOff++;
          landed.delete(v);
        }
        history.set(v, [...(history.get(v) ?? []), axisOf(v)].slice(-1200));
      }
      const bodies = [
        ...ground.vehicles.filter((v) => !v.off).map((v) => groundBody(ground, v)),
        ...tr.vehicles.filter((v) => !v.off).map(deckBody),
      ];
      expect(touching(bodies)).toEqual([]);
    }
    expect(turnedOff).toBeGreaterThan(0);
    expect(wentUp).toBeGreaterThan(0);
    expect(turnedUp).toBeGreaterThan(0);
    expect(g.length).toBe(W * H);
    expect(g.some((cell) => cell.n === NAMES.road)).toBe(true);
  }, 60000);
});

describe('ramps over a street and the streets round it', () => {
  // the starting galaxy's planet with two coastal interchanges: this one's ramps stand in the next street east, the
  // lane they join in the street south-east of that, so every link between roads, ramps and decks crosses a seam
  const PLANET = [
    { x: 12, y: 8 },
    { x: 25, y: 14 },
    { x: 19, y: 9 },
    { x: 22, y: 13 },
  ];
  const PATH = PLANET.concat({ x: 39, y: 23 });
  const SEEN = 60; // tiles round the street that a player sees

  it('takes every driver from the road up to the deck and back without vanishing or appearing', () => {
    const world = {
      root: ORIGINAL,
      small: true,
      multiverses: [ORIGINAL],
      realms: { [realmKey(ORIGINAL, PLANET)]: { civ: 1 } },
      views: {},
    };
    Object.assign(state, {
      root: ORIGINAL,
      small: true,
      multiverses: [ORIGINAL],
      realms: world.realms,
      views: {},
      path: PATH,
    });
    const view = buildView(world, ORIGINAL, PATH);
    const near = [1, 2].flatMap((ring) => neighbourStreets(state, ORIGINAL, PATH, ring));
    const ground = makeTraffic(view.g, view.seed, 1, regionOf(view, near, 2));
    const sims = [{ dx: 0, dy: 0, tr: makeHighwayTraffic(streetHighways(view.g, view.seed, 1), view.seed) }];
    for (const n of near) {
      const hw = streetHighways(n.view.g, n.view.seed, 1);
      if (hw.lanes.length)
        sims.push({ dx: n.dx, dy: n.dy, tr: makeHighwayTraffic(mainLanesOf(hw), n.view.seed) });
    }
    const net = linkHighways(sims);
    const all = () => sims.flatMap((s) => s.tr.vehicles);
    const spot = (v) => {
      const p = highwaySpot(v);
      return { x: p.x + v.offset[0], y: p.y + v.offset[1], h: p.h };
    };
    const seen = ({ x, y }) => Math.abs(x - W / 2) < SEEN && Math.abs(y - H / 2) < SEEN;
    expect(all().some((v) => v.path.kind === 'ramp')).toBe(false); // nobody starts on a ramp
    let up = 0,
      down = 0;
    for (let t = 0; t < 240; t += 0.1) {
      const before = new Map(all().map((v) => [v, v.off ? null : { path: v.path, at: spot(v) }]));
      stepTraffic(ground, t, 0.1);
      stepHighways(net, 0.1, ground);
      for (const v of all()) {
        const was = before.get(v);
        if (was && v.off && seen(was.at)) {
          expect(was.path.ground).toBeTruthy(); // the only way off in sight: down a ramp, onto the road
          down++;
        }
        if (was === null && !v.off) {
          if (v.path.kind === 'ramp') {
            expect(v.path.fromGround).toBeTruthy(); // the only way on in sight: up from the road
            expect(v.s).toBeLessThanOrEqual(SPEED.ramp * 0.1); // taken up at its foot, and one step on
            up++;
          } else expect(seen(spot(v))).toBe(false);
        }
      }
    }
    expect(up).toBeGreaterThan(0);
    expect(down).toBeGreaterThan(0);
  }, 60000);
});
