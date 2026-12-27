import { describe, it, expect } from 'vitest';
import { W, NAMES } from './world.js';
import { ORIGINAL, buildView, realmKey } from './realms.js';
import { streetStructures } from './structures.js';
import { RUIN_KINDS, ruinCubes, ruinSize } from './ruins.js';
import { obstacles } from './obstacles.js';
import { streetLift } from './mountainRoutes.js';
import { streetSolids } from './solids.js';
import { SLENDER, SPAN } from './engineering.js';
import { standing, piecesOf } from './testStructures.js';

const VETO = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 23, y: 12 },
]; // the starting planet: natural
const viewAt = (path, civ) => {
  const realms = civ === undefined ? {} : { [realmKey(ORIGINAL, VETO)]: { civ } };
  return buildView({ root: ORIGINAL, multiverses: [ORIGINAL], realms, views: {}, path }, ORIGINAL, path);
};
const STREETS = 60;
const ruined = Array.from({ length: STREETS }, (_, k) =>
  VETO.concat({ x: (k * 7) % 40, y: 4 + ((k * 5) % 18) }),
)
  .map((path) => ({ path, view: viewAt(path) }))
  .filter(({ view }) => view.g.some((cell) => cell.ruin));
const ruinsOf = (view, civ = null) =>
  streetStructures(view.g, view.seed, civ).structures.filter((s) => RUIN_KINDS.includes(s.kind));

describe('ruins', () => {
  it.each(RUIN_KINDS)('a %s only has what can still stand', (kind) => {
    for (const turned of [false, true])
      for (let n = 0; n < 40; n++) {
        const at = `${kind} ${n}${turned ? ' turned' : ''}`;
        const cubes = ruinCubes({ kind, turned, stone: '#a8a497' }, 5, 5, 'roll' + n);
        const { loose, reach } = standing(cubes);
        expect(loose, at + ': parts joined to nothing').toBe(0);
        expect(reach, at + ': parts too far from a support').toBeLessThanOrEqual(SPAN);
        for (const piece of piecesOf(cubes)) {
          const { top, width } = standing(piece);
          expect(top / width, at + ': a piece too tall for its width').toBeLessThanOrEqual(SLENDER.shaft);
        }
        const [w, h] = ruinSize(kind, turned);
        for (const c of cubes) {
          expect(Math.min(c.x - 5, c.z - 5) - c.s / 2, at).toBeGreaterThanOrEqual(-1e-6);
          expect(Math.max(c.x - 5 - w, c.z - 5 - h) + c.s / 2, at).toBeLessThanOrEqual(1e-6);
        }
      }
  });

  it('lie on some natural streets, of several kinds, the same on every visit', () => {
    expect(ruined.length).toBeGreaterThan(STREETS * 0.08);
    expect(ruined.length).toBeLessThan(STREETS * 0.4);
    expect(new Set(ruined.flatMap(({ view }) => ruinsOf(view).map((s) => s.kind))).size).toBeGreaterThan(2);
    expect(viewAt(ruined[0].path).g).toEqual(ruined[0].view.g);
  });

  it('take open level ground, clear of the trails and the camp', () => {
    for (const { view } of ruined) {
      const [{ rect }, ...more] = ruinsOf(view);
      expect(more).toEqual([]);
      const lift = streetLift(view.seed);
      const levels = new Set();
      for (let y = rect.y; y < rect.y + rect.h; y++)
        for (let x = rect.x; x < rect.x + rect.w; x++) {
          expect(view.g[y * W + x]).toMatchObject({ n: NAMES.grass, label: 'ruins' });
          levels.add(lift?.[y * W + x] ?? 0);
        }
      expect(levels.size).toBe(1);
    }
  });

  it('are walked round and into: nobody starts in a wall, and no open tile of them is shut in', () => {
    for (const { view } of ruined.slice(0, 8)) {
      const [{ kind, rect }] = ruinsOf(view);
      const solid = obstacles(view);
      for (const c of view.npcs) expect(solid.has(c.y * W + c.x)).toBe(false);
      const solids = streetSolids(view, null);
      const inside = [],
        open = new Set();
      for (let y = rect.y - 1; y <= rect.y + rect.h; y++)
        for (let x = rect.x - 1; x <= rect.x + rect.w; x++) {
          const i = y * W + x;
          if (solid.has(i) || view.g[i].n === NAMES.water) continue;
          open.add(i);
          if (view.g[i].label === 'ruins') inside.push(i);
        }
      const seen = new Set([...open].filter((i) => view.g[i].label !== 'ruins')); // from all the ground round it
      for (const i of seen)
        for (const d of [1, -1, W, -W]) if (open.has(i + d) && solids.canPass(i, i + d)) seen.add(i + d);
      expect(
        inside.filter((i) => !seen.has(i)),
        `${kind} on ${view.seed}`,
      ).toEqual([]);
    }
  });

  it('are only where there is no civilization now', () => {
    expect(ruinsOf(viewAt(ruined[0].path, 1), 1)).toEqual([]);
  });
});
