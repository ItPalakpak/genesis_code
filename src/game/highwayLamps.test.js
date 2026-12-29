// Lamps along the highways, the divider on their end ramps, and the roads those come down on.
import { describe, expect, it } from 'vitest';
import { W, H, SPAN, NAMES, cellRow, landCell, windowBase } from './world.js';
import { ORIGINAL, buildView, neighbourStreets, seedKey } from './realms.js';
import { highwayBoxes, planetCoastalNetwork, streetHighways } from './highways.js';
import { footLeadsOn, makeTraffic, rampFoot, regionOf } from './traffic.js';
import { LAMP_GLASS } from './pixelPatterns.js';

const PLANET = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 25, y: 0 },
]; // Type I
const mod = (v, n) => ((v % n) + n) % n;
// the ends of highways that come down on a street, with the view of the cell each is in
const endsOn = (x, y) => {
  const base = windowBase(seedKey({}, ORIGINAL, PLANET), { x, y });
  const { terms } = planetCoastalNetwork(base, 1, false);
  return terms
    .filter((T) => T.mode === 'boulevard' && !T.stem.grounded)
    .map((T) => {
      const { col, row } = landCell(
        base,
        cellRow(base, Math.floor(T.Oy)) * W + Math.floor(mod(T.Ox, W * W) / W),
      );
      return { T, col, row };
    })
    .filter(({ col, row }) => Math.floor(col / SPAN) === x && Math.floor(row / SPAN) === y)
    .map(({ T, col, row }) => {
      const path = PLANET.concat({ x, y, i: col % SPAN, j: row % SPAN });
      const world = { root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {}, path };
      const view = buildView(world, ORIGINAL, path);
      return { T, view, near: neighbourStreets(world, ORIGINAL, path, 1) };
    });
};
const STREETS = [
  [9, 12],
  [38, 6],
  [15, 21],
  [13, 6],
];
const ENDS = STREETS.flatMap(([x, y]) => endsOn(x, y));

describe("a highway's end", () => {
  it('comes down on a real road that carries on', () => {
    expect(ENDS.length).toBeGreaterThan(3);
    for (const { T, view, near } of ENDS) {
      expect(T.noRoom, T.stem.id).toBeFalsy();
      const traffic = makeTraffic(view.g, view.seed, 1, regionOf(view, near, 1));
      const at = [mod(T.Ox, W * W) % W, mod(T.Oy, H)];
      const down = streetHighways(view.g, view.seed, 1).ramps.filter(
        (r) => r.ground && Math.hypot(r.coastalNode.x - at[0], r.coastalNode.y - at[1]) < 1,
      );
      expect(down.length).toBe(2);
      const leads = down.map((r) => {
        const foot = rampFoot(traffic, r.ground);
        return foot && footLeadsOn(traffic, foot, 'car');
      });
      expect(leads.some(Boolean), `${T.stem.id} ${T.isEnd ? 'end' : 'start'}`).toBe(true);
    }
  });

  it('has a divider between the way down and the way up, all the way to the ground', () => {
    for (const { view } of ENDS) {
      const hw = streetHighways(view.g, view.seed, 1);
      const walls = highwayBoxes(hw, view.g, view.seed, 0).boxes.filter((b) => b.kind === 'barrier');
      const ramps = hw.ramps.filter((r) => r.divider);
      expect(ramps.length).toBeGreaterThan(0);
      for (const { divider } of ramps)
        for (const p of divider) {
          const cell = view.g[Math.floor(p.y) * W + Math.floor(p.x)];
          if (p.x < 0 || p.y < 0 || p.x >= W || p.y >= H || cell.n === NAMES.road) continue;
          if (p.h < 0.04) continue; // where it opens into the junction
          expect(walls.some((b) => Math.hypot(b.x - p.x, b.z - p.y) < 0.6 && Math.abs(b.y - p.h) < 0.4)).toBe(
            true,
          );
        }
    }
  });
});

describe('lamps along the highways', () => {
  it('stand all along the decks and ramps, lit after dark, with no vehicle or deck in their way', () => {
    let [lamps, onRamps] = [0, 0];
    // a city, and two accesses, besides the ends
    const others = [
      { x: 32, y: 4, i: 5, j: 0 },
      { x: 32, y: 4, i: 8, j: 9 },
      { x: 31, y: 15, i: 5, j: 7 },
      { x: 20, y: 13, i: 10, j: 4 },
    ].map((step) => {
      const path = PLANET.concat(step);
      return {
        view: buildView(
          { root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {}, path },
          ORIGINAL,
          path,
        ),
      };
    });
    for (const { view } of [...ENDS, ...others]) {
      const hw = streetHighways(view.g, view.seed, 1);
      const { boxes } = highwayBoxes(hw, view.g, view.seed, 0, { past: 0 });
      const heads = boxes.filter((b) => b.kind === 'lamp');
      lamps += heads.length;
      for (const b of heads) expect(b.c).toBe(LAMP_GLASS);
      const long = hw.roads.reduce((sum, r) => sum + r.kMax - r.kMin, 0);
      expect(heads.length).toBeGreaterThanOrEqual(2 * Math.floor(long / 16));
      // …and on every ramp of an end or an access that is in this cell, about one every 8 tiles
      for (const ramp of hw.ramps.filter((r) => r.divider || r.part === 'access')) {
        const line = ramp.divider ?? ramp.pts;
        if (!line.every((p) => p.x > 0 && p.y > 0 && p.x < W && p.y < H)) continue;
        onRamps++;
        const posts = boxes.filter(
          (b) =>
            b.kind === 'pole' &&
            b.h > 1 &&
            line.some((p) => Math.hypot(p.x - b.x, p.y - b.z) < 0.9 && Math.abs(p.h - b.y) < 0.6),
        );
        expect(posts.length, ramp.id).toBeGreaterThanOrEqual(2);
      }
      const decks = boxes.filter((b) => b.kind === 'deck');
      for (const post of boxes.filter((b) => b.kind === 'pole' && b.h > 1))
        for (const d of decks) {
          if (Math.hypot(d.x - post.x, d.z - post.z) > 5 || d.y < post.y + 0.1) continue;
          const [cos, sin] = [Math.cos(d.yaw ?? 0), Math.sin(d.yaw ?? 0)];
          const [u, v] = [
            (post.x - d.x) * cos + (post.z - d.z) * sin,
            (post.z - d.z) * cos - (post.x - d.x) * sin,
          ];
          const isIn = Math.abs(u) < d.w / 2 && Math.abs(v) < d.d / 2 && d.y < post.y + post.h;
          expect(isIn).toBe(false);
        }
      // clear of the lanes: only the arms hang over them, higher than a bus
      for (const post of boxes.filter((b) => b.kind === 'pole' && b.h > 1))
        for (const ramp of hw.ramps.filter((r) => r.part === 'access'))
          for (const p of ramp.pts)
            if (Math.abs(p.h - post.y) < 1)
              expect(Math.hypot(p.x - post.x, p.y - post.z)).toBeGreaterThan(0.5);
    }
    expect(lamps).toBeGreaterThan(20);
    expect(onRamps).toBeGreaterThan(1);
  });
});
