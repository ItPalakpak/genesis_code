import { describe, it, expect } from 'vitest';
import { W, NAMES } from './world.js';
import { ORIGINAL, buildView, realmKey } from './realms.js';
import { streetSolids } from './solids.js';
import { obstacles } from './obstacles.js';
import { ANIMALS, faunaOf } from './animals.js';
import { BIOMES } from './space.js';
import { makeWildlife, stepWildlife, animalSpot, animalTiles } from './wildlife.js';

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
  const [solids, blocked] = [streetSolids(view, null), obstacles(view)];
  return { view, solids, blocked, make: () => makeWildlife(view, solids, blocked) };
});
const lively = streets.filter((s) => s.make().animals.length);

// Whether any part of an animal, nose to tail, is in something solid (leaves of grass and flowers aside), off the land or off the map.
function isStuck({ view, solids, blocked }, a) {
  const { reach, half, tall } = ANIMALS[a.kind];
  const { x, y } = animalSpot(a);
  const level = solids.groundOf[a.i];
  for (const along of [-1, -0.5, 0, 0.5, 1]) {
    const [px, pz] = [Math.cos(a.face), Math.sin(a.face)].map(
      (v, n) => [x, y][n] + v * along * (reach - half),
    );
    if (px < 0 || pz < 0 || px >= W || pz >= view.g.length / W) return true;
    const i = Math.floor(pz) * W + Math.floor(px);
    if (view.g[i].n === NAMES.water) return true;
    if (solids.touches(px, pz, level, level + tall, solids.isPlanted(i) && !blocked.has(i), half))
      return true;
  }
  return false;
}
const near = (a, p) => Math.hypot(animalSpot(a).x - p.x, animalSpot(a).y - p.y);

describe('wildlife', () => {
  it('lives on most natural streets in small herds, of kinds that suit the land, the same at every visit', () => {
    expect(lively.length).toBeGreaterThan(streets.length / 2);
    for (const { view, make } of lively) {
      const { animals, herds } = make();
      expect(herds.length).toBeLessThanOrEqual(3);
      for (const herd of herds) {
        const size = animals.filter((a) => a.herd === herd).length;
        const [least, most] = ANIMALS[herd.kind].herd;
        expect(size).toBeGreaterThanOrEqual(least);
        expect(size).toBeLessThanOrEqual(most);
        expect(faunaOf(view.look.biome).kinds).toContain(herd.kind);
      }
      const places = (w) => w.animals.map((a) => [a.kind, a.i, a.coat]);
      expect(places(make())).toEqual(places({ animals }));
    }
  });

  it('has animals for every biome, each short enough to turn round on a tile', () => {
    for (const biome of Object.keys(BIOMES))
      for (const kind of faunaOf(biome).kinds) expect(ANIMALS[kind], `${kind} in ${biome}`).toBeDefined();
    for (const [kind, { reach, tall, parts }] of Object.entries(ANIMALS)) {
      expect(reach, kind).toBeLessThan(0.5);
      expect(tall, kind).toBeLessThan(0.75);
      for (const p of parts) expect(p.at[1] - p.size[1] / 2, kind).toBeGreaterThan(-0.02);
    }
  });

  it('grazes and wanders without ever sticking into anything or sharing a tile', () => {
    let walked = 0,
      grazed = 0;
    for (const street of lively) {
      const wildlife = street.make();
      for (let t = 0; t < 90; t += 0.2) {
        stepWildlife(wildlife, 0.2);
        const tiles = animalTiles(wildlife);
        const standing = wildlife.animals.map((a) => a.i);
        expect(new Set(standing).size).toBe(standing.length);
        expect(tiles.every((i) => street.view.g[i].label !== 'camp')).toBe(true);
        for (const a of wildlife.animals) {
          if (isStuck(street, a))
            expect.unreachable(`a ${a.kind} at ${t.toFixed(1)} s on ${street.view.seed}`);
          if (a.down > 0.9) grazed++;
        }
      }
      walked += wildlife.animals.filter((a) => a.gone > 12).length;
    }
    expect(walked).toBeGreaterThan(5);
    expect(grazed).toBeGreaterThan(1000);
  });

  it('runs from people, the herd with it, still without sticking into anything, and calms down after', () => {
    let [bolted, away] = [0, 0];
    for (const street of lively) {
      const wildlife = street.make();
      const prey = wildlife.animals[0];
      const { x, y } = animalSpot(prey);
      const person = { x: x + 1.6, y };
      const before = near(prey, person);
      for (let t = 0; t < 6; t += 0.1) {
        stepWildlife(wildlife, 0.1, [person]);
        for (const a of wildlife.animals)
          if (isStuck(street, a)) expect.unreachable(`a ${a.kind} on ${street.view.seed}`);
      }
      bolted++;
      if (near(prey, person) > before + 1) away++;
      for (let t = 0; t < 12; t += 0.1) stepWildlife(wildlife, 0.1);
      expect(wildlife.animals.every((a) => a.fright === 0)).toBe(true);
    }
    expect(away).toBeGreaterThanOrEqual(bolted * 0.7); // a few are hemmed in by trees and water
  });

  it('never runs onto a tile where someone stands', () => {
    const street = lively[0];
    const wildlife = street.make();
    const people = [0, 1, 2].map((n) => {
      const { x, y } = animalSpot(wildlife.animals[0]);
      return { x: Math.floor(x) + 0.5 + [2, -2, 0][n], y: Math.floor(y) + 0.5 + [0, 0, 2][n] };
    });
    const stood = new Set(people.map((p) => Math.floor(p.y) * W + Math.floor(p.x)));
    for (let t = 0; t < 10; t += 0.1) {
      stepWildlife(wildlife, 0.1, people);
      for (const i of wildlife.animals.filter((a) => a.k < 1).map((a) => a.i))
        expect(stood.has(i)).toBe(false);
    }
  });
});
