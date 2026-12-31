// How much of a real planet's land is water, and how full its towns are.
import { describe, expect, it } from 'vitest';
import { SPAN, isInTown, streetFrame, wildLayout, windowBase } from './world.js';
import { ORIGINAL, buildView } from './realms.js';
import { streetStructures } from './structures.js';
import { makeCrowd } from './crowd.js';

const STAR = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
];
const PLANET = STAR.concat({ x: 25, y: 0 }); // Type I
const STREETS = [
  [31, 15],
  [20, 13],
  [12, 10],
];
// some cells of a few streets, in towns and in the country
const cells = STREETS.flatMap(([x, y]) => {
  const world = { realms: {}, views: {}, small: false, multiverses: [ORIGINAL] };
  return [1, 3, 5, 7, 9].flatMap((i) =>
    [1, 4, 7, 9].map((j) => buildView(world, ORIGINAL, PLANET.concat({ x, y, i, j }))),
  );
}).map((view) => {
  const { base, gx0, gy0 } = streetFrame(view.seed);
  return { view, isTown: isInTown(base, gx0 + 20, gy0 + 13) };
});
const mean = (list) => list.reduce((sum, v) => sum + v, 0) / list.length;

describe('built-up land', () => {
  it('is full of buildings and people, with far fewer buildings in the country', () => {
    const count = (town) =>
      cells
        .filter((c) => c.isTown === town)
        .map(({ view }) => streetStructures(view.g, view.seed, 1).structures.length);
    expect(count(true).length).toBeGreaterThan(8);
    expect(count(false).length).toBeGreaterThan(8);
    // buildings stand only along roads (world.js isBuildable): the middles of big blocks are parks now
    expect(mean(count(true))).toBeGreaterThan(25);
    expect(mean(count(false))).toBeLessThan(mean(count(true)) / 2);
    const people = (town) =>
      Math.max(
        ...cells
          .filter((c) => c.isTown === town)
          .map(({ view }) => makeCrowd(view.g, view.seed, 1).people.length),
      );
    expect(people(true)).toBe(48);
    expect(people(false)).toBe(32);
  });
});

describe('lakes and ponds', () => {
  it('cover 1-2% of the land', () => {
    let [wet, all] = [0, 0];
    for (let k = 0; k < 8; k++) {
      const base = windowBase(`wet${k}`, { x: 20, y: 13 });
      const wrap = 1600;
      for (let gy = 13 * SPAN * 26 - 300; gy < 13 * SPAN * 26 + 600; gy += 7)
        for (let gx = 0; gx < wrap; gx += 7) {
          all++;
          wet += wildLayout({ base, wrap }, gx, gy) === 'water';
        }
    }
    expect(wet / all).toBeGreaterThan(0.01);
    expect(wet / all).toBeLessThan(0.02);
  });
});
