import { describe, it, expect, afterEach, vi } from 'vitest';
import { W, NAMES, gen } from './world.js';
import { streetThrough } from './testStreets.js';
import { state, hero, currentView } from './state.js';
import { streetLook } from './streetLook.js';
import { streetPlants, plantLook, LEAF_SHADES, PLANT_SIZES, WALK_THROUGH } from './space.js';
import { obstacles, lowObstacles } from './obstacles.js';
import { makeCrowd, stepCrowd, spotOf } from './crowd.js';
import { findPath, tileCost } from './paths.js';
import { move, enter } from './actions.js';
import { tick } from './sim.js';
import { newChronicle } from './story.js';

state.small = true; // streets of one cell (realms.js): these tests set people on exact tiles of it

// a dressed street (it has trees) from the starting planet
const STREET = () => {
  state.path = [
    { x: 12, y: 8 },
    { x: 25, y: 14 },
    { x: 19, y: 9 },
    { x: 23, y: 12 },
    { x: 8, y: 8 },
  ];
  state.views = {};
  state.view = currentView();
  state.chronicle = newChronicle();
  state.controlled = hero;
  return state.view;
};
afterEach(() => vi.restoreAllMocks());

describe('obstacles', () => {
  it('make trees, bushes and fountains solid, and leave flowers, roads and bare maps open', () => {
    const view = STREET();
    const solid = obstacles(view);
    expect(solid.size).toBeGreaterThan(0);
    const plants = streetPlants(view.g, view.seed, view.look);
    for (const p of plants) {
      const i = p.y * W + p.x;
      const soft = WALK_THROUGH.has(p.kind);
      expect(solid.has(i)).toBe(!soft);
      expect(tileCost(view, i)).toBe(soft ? 1 : Infinity);
      expect(tileCost(view, i, 'fly')).toBe(1); // flyers go over
    }
    for (const i of solid) expect(view.g[i].n).toBe(NAMES.grass);
    expect(obstacles({ L: 0, g: view.g, seed: view.seed }).size).toBe(0); // no look, no plants
  });

  it('send routes round them', () => {
    const view = STREET();
    const solid = obstacles(view);
    let checked = 0;
    for (const i of solid) {
      if (checked === 10) break;
      const x = i % W,
        y = (i - x) / W;
      const from = { x: Math.max(0, x - 3), y },
        to = { x: Math.min(W - 1, x + 3), y };
      if (solid.has(from.y * W + from.x) || solid.has(to.y * W + to.x)) continue; // both ends must be open
      const route = findPath(view, from, to);
      if (!route) continue;
      checked++;
      for (const step of route) expect(solid.has(step.y * W + step.x)).toBe(false);
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('stop the hero walking into a tree, but not a flyer over one', () => {
    const view = STREET();
    const i = [...obstacles(view)][0];
    const x = i % W,
      y = (i - x) / W;
    Object.assign(hero, { x: x === 0 ? 1 : x - 1, y, act: null, step: null });
    move(x === 0 ? -1 : 1, 0);
    expect([hero.x, hero.y]).not.toEqual([x, y]);
    hero.act = { kind: 'fly' };
    move(x === 0 ? -1 : 1, 0);
    expect([hero.x, hero.y]).toEqual([x, y]);
    hero.act = null;
  });

  it('are never walked into by the people of a street over many ticks', () => {
    const view = STREET();
    const solid = obstacles(view);
    vi.spyOn(Math, 'random').mockImplementation(
      (() => {
        let s = 7;
        return () => (s = (s * 16807) % 2147483647) / 2147483647;
      })(),
    );
    expect(view.npcs.some((c) => solid.has(c.y * W + c.x))).toBe(false); // nobody starts inside a tree
    const startedOn = new Set();
    for (let k = 0; k < 150; k++) {
      tick(1);
      for (const c of view.npcs)
        if (!startedOn.has(c) && c.act?.kind !== 'fly') expect(solid.has(c.y * W + c.x)).toBe(false);
    }
  });
});

describe('trees', () => {
  it('come in different sizes and shades, the same every visit', () => {
    const looks = Array.from({ length: 60 }, (_, i) => plantLook('oak', `street:${i},3`));
    const sizes = new Set(looks.map((l) => l.scale.toFixed(2)));
    const leaves = new Set(looks.map((l) => l.leaf));
    expect(sizes.size).toBeGreaterThan(10);
    expect(leaves.size).toBeGreaterThan(3);
    for (const l of looks) {
      expect(l.scale).toBeGreaterThanOrEqual(PLANT_SIZES.tree[0]);
      expect(l.scale).toBeLessThanOrEqual(PLANT_SIZES.tree[1]);
    }
    expect(leaves.size).toBeLessThanOrEqual(LEAF_SHADES.length + 3); // a short list: shades plus autumn colours
    expect(plantLook('oak', 'street:5,3')).toEqual(plantLook('oak', 'street:5,3'));
  });

  it('never put a bush or cactus on a tile beside a road, where it would cover the sidewalk', () => {
    for (const key of [streetThrough(0, 1), streetThrough(8, 8), streetThrough(2, 4)]) {
      const g = gen(0, key);
      for (const look of [streetLook(key), streetLook(key, 'desert')]) {
        for (const p of streetPlants(g, key, look)) {
          if (p.kind !== 'bush' && p.kind !== 'cactus') continue;
          const byRoad = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ].some(
            ([dx, dy]) => g[(p.y + dy) * W + p.x + dx]?.n === NAMES.road && p.x + dx >= 0 && p.x + dx < W,
          );
          expect(byRoad).toBe(false);
        }
      }
    }
  });
});

describe('passers-by', () => {
  it('keep clear of bushes and fountains on the sidewalk strip', () => {
    const view = STREET();
    const low = lowObstacles(view);
    const crowd = makeCrowd(view.g, view.seed, 1, low);
    for (let t = 0; t < 120; t += 0.1) {
      stepCrowd(crowd, t, 0.1);
      for (const p of crowd.people) {
        if (p.off) continue;
        const { x, y } = spotOf(crowd, p);
        expect(low.has(Math.floor(y) * W + Math.floor(x))).toBe(false);
      }
    }
    for (const i of low) expect(obstacles(view).has(i)).toBe(true);
  });
});

describe('arriving', () => {
  it('puts the hero beside a tree, never inside it', () => {
    const view = STREET();
    const i = [...obstacles(view)][0];
    const x = i % W,
      y = (i - x) / W;
    enter(x, y);
    expect(obstacles(view).has(hero.y * W + hero.x)).toBe(false);
    expect(Math.max(Math.abs(hero.x - x), Math.abs(hero.y - y))).toBe(1);
  });
});
