import { describe, it, expect } from 'vitest';
import { W, NAMES } from './world.js';
import { ORIGINAL, buildView, realmKey } from './realms.js';
import { parkFeatures, featureCubes } from './structures.js';
import { obstacles } from './obstacles.js';
import { streetLift } from './mountainRoutes.js';
import { streetSolids } from './solids.js';
import { standing } from './testStructures.js';

const VETO = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 23, y: 12 },
]; // the starting planet: natural
const viewAt = (x, y, civ) => {
  const realms = civ === undefined ? {} : { [realmKey(ORIGINAL, VETO)]: { civ } };
  const world = { root: ORIGINAL, small: true, multiverses: [ORIGINAL], realms, views: {}, path: VETO };
  return buildView(world, ORIGINAL, VETO.concat({ x, y }));
};
const views = Array.from({ length: 48 }, (_, k) => viewAt((k * 7) % 40, 4 + ((k * 5) % 18)));
const campOf = (view) => view.g.flatMap((cell, i) => (cell.camp ? [{ i, ...cell.camp }] : []));
const camps = views.map((view) => ({ view, things: campOf(view) })).filter(({ things }) => things.length);

describe('camps on natural streets', () => {
  it('stand on about a third of the streets with room for one, the same on every visit', () => {
    expect(camps.length).toBeGreaterThan(48 * 0.12);
    expect(camps.length).toBeLessThan(48 * 0.45);
    const [x, y] = [7, 9];
    expect(viewAt(x, y).g).toEqual(viewAt(x, y).g);
  });

  it('have one fire, 2 to 4 tents, 2 logs and a crate or two, on level park off the trails', () => {
    for (const { view, things } of camps) {
      const count = (kind) => things.filter((t) => t.kind === kind).length;
      expect(count('campfire')).toBe(1);
      expect(count('tent')).toBeGreaterThanOrEqual(2);
      expect(count('tent')).toBeLessThanOrEqual(4);
      expect(count('log')).toBe(2);
      expect([1, 2]).toContain(count('crate'));
      const lift = streetLift(view.seed);
      const tiles = view.g.flatMap((cell, i) => (cell.label === 'camp' ? [i] : []));
      expect(tiles).toHaveLength(25);
      for (const i of tiles) expect(view.g[i].n).toBe(NAMES.grass);
      if (lift) expect(new Set(tiles.map((i) => lift[i])).size).toBe(1);
    }
  });

  it('turn every tent toward the fire', () => {
    for (const { things } of camps) {
      const fire = things.find((t) => t.kind === 'campfire').i;
      for (const { i, kind, turn } of things) {
        if (kind !== 'tent') continue;
        const door = featureCubes({ x: 10, y: 10, kind, turn }).filter((c) => c.mat === 'metal');
        const middle = (k) => door.reduce((sum, c) => sum + c[k], 0) / door.length - 10.5;
        const toFire = [(fire % W) - (i % W), Math.floor(fire / W) - Math.floor(i / W)];
        expect([Math.sign(Math.round(middle('x') * 4)), Math.sign(Math.round(middle('z') * 4))]).toEqual(
          toFire.map(Math.sign),
        );
      }
    }
  });

  it('are seen by everything: drawn, walked round, and open to walk up to', () => {
    for (const { view, things } of camps.slice(0, 5)) {
      const drawn = parkFeatures(view.g, view.seed, new Set());
      expect(drawn.map((f) => f.kind).sort()).toEqual(things.map((t) => t.kind).sort());
      const solid = obstacles(view);
      for (const { i, kind } of things) expect(solid.has(i), kind).toBe(kind !== 'log');
      for (const c of view.npcs) expect(solid.has(c.y * W + c.x)).toBe(false);
      // from the grass round the camp there is a way to the fire's side
      const solids = streetSolids(view, null);
      const inCamp = new Set(
        view.g.flatMap((cell, i) => (cell.label === 'camp' && !solid.has(i) ? [i] : [])),
      );
      const fire = things.find((t) => t.kind === 'campfire').i;
      const seen = new Set([...inCamp].filter((i) => Math.abs((i % W) - (fire % W)) <= 1 && Math.abs(Math.floor(i / W) - Math.floor(fire / W)) <= 1).slice(0, 1)); // prettier-ignore
      for (const i of seen) for (const d of [1, -1, W, -W]) if (inCamp.has(i + d) && solids.canPass(i, i + d)) seen.add(i + d); // prettier-ignore
      expect(seen.size).toBe(inCamp.size);
    }
  });

  it('hold together, every thing of them', () => {
    for (const kind of ['tent', 'campfire', 'log', 'crate'])
      expect(standing(featureCubes({ x: 3, y: 3, kind, turn: 1 })).loose, kind).toBe(0);
  });

  it('are pitched only where there is no civilization', () => {
    const { view } = camps[0];
    const { x, y } = Object.fromEntries(
      ['x', 'y'].map((k, n) => [k, Number(view.seed.split('/').pop().split(',')[n])]),
    );
    expect(campOf(viewAt(x, y))).not.toEqual([]);
    expect(campOf(viewAt(x, y, 0))).toEqual([]);
  });
});
