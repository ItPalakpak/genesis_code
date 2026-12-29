// Passers-by never vanish (Rex, 2026-12-29): over the edge of a cell they walk on into the next one, or turn back; now and
// then they stop for a while, out of the way. On real land, nine cells of a street together.
import { beforeAll, describe, expect, it } from 'vitest';
import { W, H, NAMES } from './world.js';
import { ORIGINAL } from './realms.js';
import { makeStreet } from './street.js';
import { joinCrowds, makeCrowd, spotOf, stepCrowd } from './crowd.js';
import { lowObstacles } from './obstacles.js';
import { solidsOf } from './solids.js';

const PLANET = [[12, 8], [25, 14], [19, 9], [25, 0]].map(([x, y]) => ({ x, y })); // prettier-ignore
const STEP = 0.1;
const SECONDS = 60;

function crowdsOf(tile, cells) {
  const world = { root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {}, path: [] };
  const street = makeStreet(world, ORIGINAL, PLANET.concat(tile));
  return cells.map(([i, j]) => {
    const view = street.cellAt(i, j);
    solidsOf(view);
    return { origin: view.origin, crowd: makeCrowd(view.g, view.seed, view.civ, lowObstacles(view)) };
  });
}
const NINE = [4, 5, 6].flatMap((j) => [4, 5, 6].map((i) => [i, j]));

// Every step of everyone, in street tiles: { p, crowd, x, y, was } for each person at each step.
function watch(crowds, look) {
  const last = new Map();
  for (let t = 0; t < SECONDS; t += STEP) {
    for (const { crowd } of crowds) stepCrowd(crowd, t, STEP);
    const now = new Map();
    for (const { crowd, origin } of crowds)
      for (const p of crowd.people) {
        const { x, y } = spotOf(crowd, p);
        now.set(p, { p, crowd, x, y, at: [x + origin[0], y + origin[1]], was: last.get(p)?.at });
      }
    look([...now.values()]);
    last.clear();
    for (const [p, seen] of now) last.set(p, seen);
  }
}

describe('passers-by on nine cells of a street', () => {
  const seen = {
    counts: new Set(),
    jump: 0,
    closest: Infinity,
    moves: 0,
    kinds: new Set(),
    stood: 0,
    badly: 0,
  };
  let crowds, homes, all;
  beforeAll(() => {
    crowds = crowdsOf({ x: 32, y: 4 }, NINE);
    joinCrowds(crowds);
    homes = new Map(crowds.flatMap(({ crowd }) => crowd.people.map((p) => [p, crowd])));
    all = homes.size;
    let n = 0;
    watch(crowds, (people) => {
      seen.counts.add(people.length);
      for (const { p, crowd, x, y, at, was } of people) {
        const isOver = homes.get(p) !== crowd;
        if (isOver) {
          homes.set(p, crowd);
          seen.moves++;
          seen.jump = Math.max(seen.jump, Math.hypot(at[0] - was[0], at[1] - was[1]));
        }
        if (!p.pause) continue;
        seen.kinds.add(p.pause.kind);
        seen.stood++;
        // never on a road, a car park or a crossing
        const cell = crowd.g[Math.floor(y) * W + Math.floor(x)];
        if (p.crossing || !cell || cell.n === NAMES.road || cell.n === NAMES.water) seen.badly++;
      }
      if (n++ % 3) return;
      people.sort((a, b) => a.at[0] - b.at[0]);
      people.forEach((a, i) => {
        for (let k = i + 1; k < people.length && people[k].at[0] - a.at[0] < 0.3; k++)
          seen.closest = Math.min(
            seen.closest,
            Math.hypot(people[k].at[0] - a.at[0], people[k].at[1] - a.at[1]),
          );
      });
    });
  }, 60000);

  it('are all there all the time', () => {
    expect(all).toBeGreaterThan(300);
    expect([...seen.counts]).toEqual([all]);
  });
  it('walk on from cell to cell without a jump, and keep apart there too', () => {
    expect(seen.moves).toBeGreaterThan(40);
    expect(seen.jump).toBeLessThan(0.15);
    expect(seen.closest).toBeGreaterThanOrEqual(0.13);
  });
  it('stop now and then for ordinary things, off the road and out of the way', () => {
    expect([...seen.kinds].sort()).toEqual(['chat', 'look', 'phone', 'stretch']);
    expect(seen.badly).toBe(0);
    expect(seen.stood / (all * (SECONDS / STEP))).toBeGreaterThan(0.03);
    expect(seen.stood / (all * (SECONDS / STEP))).toBeLessThan(0.3);
  });
  it('hold nobody up for long', () => {
    const stuck = crowds.flatMap(({ crowd }) => crowd.people.filter((p) => p.held > 40));
    expect(stuck.length).toBeLessThan(4);
  });
});

describe('where the people of the next cell are not out', () => {
  it('turns people back at the edge instead of losing them', () => {
    const [only] = crowdsOf({ x: 32, y: 4 }, [[5, 5]]);
    const count = only.crowd.people.length;
    watch([only], (people) => {
      expect(people).toHaveLength(count);
      for (const { x, y } of people) expect(x > -1 && y > -1 && x < W + 1 && y < H + 1).toBe(true);
    });
  });
});
