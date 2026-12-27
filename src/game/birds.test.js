import { describe, it, expect } from 'vitest';
import { W, NAMES } from './world.js';
import { ORIGINAL, buildView, realmKey } from './realms.js';
import { streetSolids } from './solids.js';
import { BIOMES } from './space.js';
import { BIRDS, skyOf, makeBirds, stepBirds } from './birds.js';

const VETO = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 23, y: 12 },
]; // the starting planet: natural
const streets = Array.from({ length: 14 }, (_, k) => {
  const realms = { [realmKey(ORIGINAL, VETO)]: { civ: 'natural' } };
  const path = VETO.concat({ x: (k * 7) % 40, y: 4 + ((k * 5) % 18) });
  const view = buildView(
    { root: ORIGINAL, multiverses: [ORIGINAL], realms, views: {}, path: [] },
    ORIGINAL,
    path,
  );
  const solids = streetSolids(view, null);
  return { view, solids, make: () => makeBirds(view, solids) };
});
const lively = streets.filter((s) => s.make().birds.length);
const flocked = streets.filter((s) => s.make().flocks.some((f) => !f.isSoaring));
const flockOf = (sky) => sky.flocks.find((f) => !f.isSoaring);
const tileOf = (b) => Math.floor(b.y) * W + Math.floor(b.x);
// Whether a bird is in a tree or a wall, or off the map.
const isStuck = ({ view, solids }, b) =>
  b.x < 0 ||
  b.y < 0 ||
  b.x >= W ||
  b.y >= view.g.length / W ||
  b.h < solids.groundOf[tileOf(b)] - 1e-6 ||
  solids.touches(b.x, b.y, b.h, b.h + 0.1, false, 0.12);

describe('birds', () => {
  it('fly over most natural streets, the same at every visit, with kinds for every biome', () => {
    expect(lively.length).toBeGreaterThan(streets.length / 2);
    const places = (sky) => sky.birds.map((b) => [b.kind, b.x, b.y, b.h]);
    for (const { make } of lively) expect(places(make())).toEqual(places(make()));
    for (const biome of Object.keys(BIOMES))
      for (const kind of [...skyOf(biome).flock, skyOf(biome).soar]) expect(BIRDS[kind], biome).toBeDefined();
  });

  it('go up, round and down for five minutes without ever flying into anything', () => {
    let [up, down] = [0, 0];
    for (const street of lively) {
      const sky = street.make();
      const was = new Map();
      for (let t = 0; t < 300; t += 0.2) {
        stepBirds(sky, 0.2);
        for (const b of sky.birds) {
          if (isStuck(street, b))
            expect.unreachable(`a ${b.kind} at ${t.toFixed(1)} s on ${street.view.seed}`);
          if (was.has(b) && was.get(b) !== b.isUp) b.isUp ? up++ : down++;
          was.set(b, b.isUp);
        }
      }
    }
    expect(up).toBeGreaterThan(20);
    expect(down).toBeGreaterThan(20);
  });

  it('stand on open ground, never in water or two on a tile', () => {
    for (const street of flocked) {
      const sky = street.make();
      for (let t = 0; t < 120; t += 0.5) {
        stepBirds(sky, 0.5);
        const standing = sky.birds.filter((b) => !b.isUp);
        for (const b of standing) expect(street.view.g[tileOf(b)].n).not.toBe(NAMES.water);
        expect(new Set(standing.map(tileOf)).size).toBe(standing.length);
      }
    }
  });

  it('take off together when someone comes near, and settle away from them', () => {
    expect(flocked.length).toBeGreaterThan(3);
    let settled = 0;
    for (const street of flocked) {
      const sky = street.make();
      const flock = flockOf(sky);
      flock.left = 60; // at its ease
      stepBirds(sky, 1);
      expect(flock.birds.every((b) => !b.isUp)).toBe(true);
      const person = { x: flock.birds[0].x + 1.5, y: flock.birds[0].y };
      stepBirds(sky, 1, [person]);
      expect(flock.birds.every((b) => b.isUp)).toBe(true);
      for (let t = 0; t < 60 && flock.isUp; t += 0.1) stepBirds(sky, 0.1, [person]);
      if (flock.isUp) continue; // no other open ground on this street
      settled++;
      for (const b of flock.birds) expect(Math.hypot(b.x - person.x, b.y - person.y)).toBeGreaterThan(3);
    }
    expect(settled).toBeGreaterThan(flocked.length / 2);
  });

  it('soar all the time where they are the soaring kind', () => {
    const street = lively.find((s) => s.make().flocks.some((f) => f.isSoaring));
    const sky = street.make();
    const soaring = sky.flocks.find((f) => f.isSoaring).birds;
    for (let t = 0; t < 60; t += 0.5) {
      stepBirds(sky, 0.5, [{ x: soaring[0].x, y: soaring[0].y }]);
      expect(soaring.every((b) => b.isUp)).toBe(true);
    }
  });
});
