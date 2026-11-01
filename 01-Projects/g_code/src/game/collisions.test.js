import { describe, it, expect } from 'vitest';
import { gen, W, H, roadStart } from './world.js';
import { streetThrough } from './testStreets.js';
import { streetLook } from './streetLook.js';
import { makeTraffic, stepTraffic, streetSpot, regionOf, VEHICLES } from './traffic.js';
import { streetHighways, interchangeLand } from './highways.js';
import { makeHighwayTraffic, stepHighway, highwaySpot } from './highwayTraffic.js';

// No vehicle ever drives through another: on the roads (junctions included, where crossing traffic, turns and
// changing lights meet), on the highway decks and ramps, and where ramps meet the roads below.

// The interchange street on p181 (see highways.test.js) and the streets round it.
const crossingStreet = (base, k) =>
  `${base}/${Math.floor((roadStart(k * 16, 'x') + 2) / W)},${Math.floor((roadStart(0, 'y') + 2) / H)}`;
const AT_CROSSING = crossingStreet('p181/planet', 2);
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
const groundBody = (traffic, v) => {
  const s = streetSpot(traffic, v);
  const [len, height, width] = VEHICLES[v.type].size;
  return {
    x: s.x,
    y: s.y,
    yaw: Math.atan2(s.dir[1], s.dir[0]),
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
    for (const key of [streetThrough(0, 1), streetThrough(8, 8), AT_CROSSING]) {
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
  }, 30000);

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
