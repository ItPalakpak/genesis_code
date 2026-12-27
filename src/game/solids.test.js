import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { W, NAMES } from './world.js';
import { state, hero } from './state.js';
import { buildView, realmKey } from './realms.js';
import { solidsOf, streetSolids, standingPlaces, BODY } from './solids.js';
import { findPath, tileCost } from './paths.js';
import { startStep, stepPosition, stepHeight } from './motion.js';
import { move } from './actions.js';
import { makeCrowd, stepCrowd, spotOf } from './crowd.js';
import { lowObstacles } from './obstacles.js';

// Nobody passes through anything solid, on real streets of the starting planet made Type I: a grid of tiles
// across it covers woods, farms, towns, coasts and mountains.
const PLANET = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 23, y: 12 },
];
const CIV = 1;
const STREETS = [
  [2, 2],
  [37, 6],
  [9, 18],
  [19, 6],
  [14, 2],
  [22, 14],
  [31, 6],
].map(([x, y]) => [...PLANET, { x, y }]);
const NEXT = [1, -1, W, -W, W + 1, W - 1, 1 - W, -W - 1];
const at = (i) => ({ x: i % W, y: Math.floor(i / W) });
const beside = (i, j, n) => j >= 0 && j < n && Math.abs((i % W) - (j % W)) <= 1;

const saved = {};
let streets;
beforeAll(() => {
  Object.assign(saved, { realms: state.realms, path: state.path, view: state.view });
  state.realms = { [realmKey(state.root, PLANET)]: { civ: CIV } };
  streets = STREETS.map((path) => {
    const view = buildView(state, state.root, path);
    return { path, view, solids: streetSolids(view, CIV) };
  });
});
afterAll(() => Object.assign(state, saved));

// Every step from one tile to the next that the solids allow, away from buildings.
function* steps({ view, solids }) {
  const walkable = (i) => tileCost(view, i) !== Infinity;
  for (let i = 0; i < view.g.length; i++)
    for (const d of walkable(i) ? NEXT : []) {
      const j = i + d;
      if (!beside(i, j, view.g.length) || !walkable(j)) continue;
      const way = solids.route(i, j);
      if (way) yield { i, j, way };
    }
}

describe('solid things on a street', { timeout: 20_000 }, () => {
  it('lets nobody pass through the ground: banks and terraces are climbed before the edge', () => {
    let climbs = 0;
    for (const street of streets) {
      const { groundOf } = street.solids;
      const rows = groundOf.length / W;
      for (const { i, j, way } of steps(street)) {
        if (!way.edge) continue;
        climbs++;
        const c = at(i);
        startStep(c, at(j).x, at(j).y, 0, 1, 'walk', way);
        for (let k = 0; k <= 1; k += 0.05) {
          const p = stepPosition(c, k);
          const y = stepHeight(c.step, k, groundOf[i], groundOf[j]);
          for (const sx of [-1, 1])
            for (const sz of [-1, 1]) {
              const [x, z] = [p.x + 0.5 + sx * 0.12, p.y + 0.5 + sz * 0.12].map(Math.floor);
              if (x < 0 || z < 0 || x >= W || z >= rows) continue;
              if (y < groundOf[z * W + x] - 0.13) throw new Error(`${i} to ${j} goes through the ground`);
            }
        }
      }
    }
    expect(climbs).toBeGreaterThan(1000);
  });

  it('stands and walks people clear of trunks, lamps, benches, railings and walls', () => {
    for (const { view, solids } of streets)
      for (let i = 0; i < view.g.length; i++) {
        if (tileCost(view, i) === Infinity) continue;
        const [x, z] = solids.spot(i);
        const y = solids.groundOf[i];
        expect(solids.touches(x, z, y, y + BODY.tall, true)).toBe(false);
      }
    for (const street of streets)
      for (const { i, j, way } of steps(street)) {
        if (way.edge) continue;
        const c = at(i);
        startStep(c, at(j).x, at(j).y, 0, 1, 'walk', way);
        const { groundOf, touches } = street.solids;
        for (let k = 0; k <= 1; k += 0.1) {
          const p = stepPosition(c, k);
          const y = stepHeight(c.step, k, groundOf[i], groundOf[j]);
          if (touches(p.x + 0.5, p.y + 0.5, y, y + BODY.tall, true)) throw new Error(`clips ${i} to ${j}`);
        }
      }
  });

  it('lets hardly a step brush through flowers, crops or low leaves', () => {
    let all = 0,
      brushed = 0;
    for (const street of streets)
      for (const { i, j, way } of steps(street)) {
        if (way.edge) continue;
        all++;
        const c = at(i);
        startStep(c, at(j).x, at(j).y, 0, 1, 'walk', way);
        const { groundOf, touches } = street.solids;
        const y = groundOf[i];
        if (
          [0, 0.2, 0.4, 0.6, 0.8, 1].some((k) => {
            const p = stepPosition(c, k);
            return touches(p.x + 0.5, p.y + 0.5, y, y + BODY.tall);
          })
        )
          brushed++;
      }
    expect(all).toBeGreaterThan(10000);
    expect(brushed / all).toBeLessThan(0.002); // only out of a spot shut in by leaves on every side
  });

  it('takes the hero up to roofs and down again without passing through walls', () => {
    let climbs = 0,
      through = 0;
    for (const { view, solids } of streets)
      for (let i = 0; i < view.g.length; i++)
        for (const d of [1, -1, W, -W]) {
          const j = i + d;
          if (!beside(i, j, view.g.length) || (view.g[i].n !== NAMES.bld && view.g[j].n !== NAMES.bld))
            continue;
          const way = solids.route(i, j);
          if (!way) continue;
          climbs++;
          const c = at(i);
          startStep(c, at(j).x, at(j).y, 0, 1, 'walk', way);
          for (let k = 0; k <= 1; k += 0.1) {
            const p = stepPosition(c, k);
            const y = stepHeight(c.step, k, solids.standing(i), solids.standing(j));
            if (!solids.touches(p.x + 0.5, p.y + 0.5, y, y + BODY.tall, true)) continue;
            through++;
            break;
          }
        }
    expect(climbs).toBeGreaterThan(1000);
    expect(through / climbs).toBeLessThan(0.01); // only off a roof walled in on every side
  });

  it("puts a neighbouring street's people in the same places as the full list does", () => {
    for (const { view, solids } of streets) {
      const people = view.npcs.filter((c) => !c.away);
      expect(standingPlaces(view, CIV, people)).toEqual(people.map((c) => solids.place(c.y * W + c.x)));
      const moved = people.map((c, i) => (i ? c : { ...c, x: (c.x + 5) % W })); // asked again after someone walked
      expect(standingPlaces(view, CIV, moved)).toEqual(moved.map((c) => solids.place(c.y * W + c.x)));
    }
  });

  it('turns walkers and the player back at a bridge railing', () => {
    const { path, view, solids } = streets[1];
    const n = view.g.length;
    const rail = [...Array(n).keys()]
      .flatMap((i) => [1, -1, W, -W].map((d) => [i, i + d]))
      .find(
        ([i, j]) =>
          beside(i, j, n) &&
          view.g[i].n === NAMES.road &&
          view.g[j].n === NAMES.water &&
          !solids.route(i, j) &&
          !view.npcs.some((c) => c.y * W + c.x === j),
      );
    expect(rail).toBeDefined();
    Object.assign(state, { path, view, controlled: hero });
    Object.assign(hero, at(rail[0]), { step: null });
    move(at(rail[1]).x - hero.x, at(rail[1]).y - hero.y);
    expect([hero.x, hero.y]).toEqual(Object.values(at(rail[0])));
    expect(findPath(view, at(rail[0]), at(rail[1]))?.length ?? Infinity).toBeGreaterThan(1);
  });

  it('walks passers-by round lamps, traffic lights and walls, without jamming them', () => {
    let seen = 0,
      stuck = 0;
    for (const { path, view, solids } of streets) {
      Object.assign(state, { path, view });
      const crowd = makeCrowd(view.g, view.seed, CIV, lowObstacles(view));
      for (let t = 0; t < 60; t += 0.1) {
        stepCrowd(crowd, t, 0.1);
        for (const p of crowd.people) {
          const { x, y } = spotOf(crowd, p);
          const ground = solids.groundOf[Math.floor(y) * W + Math.floor(x)];
          if (p.off || ground === undefined) continue;
          seen++;
          expect(solids.touches(x, y, ground, ground + BODY.tall, true, 0.09)).toBe(false);
        }
      }
      stuck += crowd.people.filter((p) => !p.off && p.held > 40).length;
    }
    expect(seen).toBeGreaterThan(1000);
    expect(stuck).toBeLessThan(10);
  });

  it('keeps most of a street within reach', () => {
    for (const { path, view, solids } of streets) {
      Object.assign(state, { path, view });
      const open = view.g.map((_, i) => i).filter((i) => tileCost(view, i) !== Infinity);
      const reach = (allowed) => {
        const left = new Set(open);
        let best = 0;
        for (const start of open) {
          if (!left.delete(start)) continue;
          const queue = [start];
          for (const i of queue)
            for (const d of NEXT) {
              const j = i + d;
              if (left.has(j) && beside(i, j, view.g.length) && allowed(i, j)) {
                left.delete(j);
                queue.push(j);
              }
            }
          best = Math.max(best, queue.length);
        }
        return best;
      };
      expect(reach((i, j) => solids.route(i, j))).toBeGreaterThan(reach(() => true) * 0.35);
    }
  });

  it('keeps flyers above everything on and beside their tile', () => {
    for (const { view, solids } of streets)
      view.g.forEach((_, i) => {
        for (const d of [0, ...NEXT])
          if (beside(i, i + d, view.g.length))
            expect(solids.skyAt(i)).toBeGreaterThanOrEqual(solids.groundOf[i + d]);
      });
  });

  it('has nothing in the way on other layers, bare maps and streets not on screen', () => {
    expect(solidsOf({ L: 1, g: [], look: {} })).toBeNull();
    expect(solidsOf({ L: 0, g: [] })).toBeNull();
    expect(solidsOf({ L: 0, g: [], look: {} })).toBeNull();
  });
});
