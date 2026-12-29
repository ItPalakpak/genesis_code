import { describe, expect, it } from 'vitest';
import { W, H, isBendAt, roadPos, roadFloor, roadWidthAt, streetFrame } from './world.js';
import { ORIGINAL, buildView, neighbourStreets } from './realms.js';
import { BIG_R, KERB_W, junctionOffset, roadCorners, streetRoads } from './roads.js';
import { makeTraffic, regionOf, stepTraffic, easeDrawn, drawnSpot } from './traffic.js';

// Real streets of Thuto Prime (Type I) where a road only turns (world.js isBendAt), as [street x, y, cell i, j].
const PLANET = [
  { x: 12, y: 8 },
  { x: 20, y: 13 },
  { x: 21, y: 13 },
  { x: 20, y: 13 },
];
const STREETS = [
  [25, 12, 6, 7],
  [20, 13, 10, 7],
  [32, 13, 10, 8],
  [24, 14, 3, 0],
].map(([x, y, i, j]) => {
  const path = PLANET.concat({ x, y, i, j });
  const world = { root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {}, path };
  const view = buildView(world, ORIGINAL, path);
  const near = [1, 2].flatMap((ring) => neighbourStreets(world, ORIGINAL, path, ring));
  const frame = streetFrame(view.seed);
  const bends = [];
  for (let a = roadFloor(frame.gx0, 'x'); roadPos(a, 'x') < frame.gx0 + W; a++)
    for (let b = roadFloor(frame.gy0, 'y'); roadPos(b, 'y') < frame.gy0 + H; b++) {
      const [gx, gy] = [roadPos(a, 'x'), roadPos(b, 'y')];
      if (gx < frame.gx0 || gy < frame.gy0 || !isBendAt(frame.base, a, b)) continue;
      const width = roadWidthAt(a, 'x', gy, frame.base);
      bends.push({ x: gx - frame.gx0, y: gy - frame.gy0, gx, gy, width });
    }
  return { view, near, frame, bends: bends.filter((b) => b.width === 2) };
});

// The round corner on the inside of bend b (a box of width × width tiles at b.x, b.y): its point is one of the box's corners.
const innerOf = (corners, b) =>
  corners.find(
    (c) => [b.x, b.x + b.width].includes(c.x) && [b.y, b.y + b.width].includes(c.y) && c.dx === (c.x === b.x ? 1 : -1) && c.dy === (c.y === b.y ? 1 : -1), // prettier-ignore
  );

describe('bends', () => {
  it('have no lights and no crossings, but a kerb round both sides', () => {
    let seen = 0;
    for (const { view, frame, bends } of STREETS) {
      const { boxes, lights } = streetRoads(view.g, view.seed, { live: true });
      for (const { x, y, gx, gy } of bends) {
        seen++;
        expect(junctionOffset(frame.base, gx, gy, frame.base)).toBeNull();
        const isNear = (b) => Math.abs(b.x - x - 1) < 3.4 && Math.abs(b.z - y - 1) < 3.4;
        expect(lights.some(isNear)).toBe(false);
        expect(boxes.some((b) => isNear(b) && b.c === '#f2f2ee' && b.w === 0.16)).toBe(false); // zebra stripes
        expect(boxes.filter((b) => isNear(b) && b.yaw !== undefined && b.h > 0.02).length).toBeGreaterThan(9);
      }
    }
    expect(seen).toBeGreaterThan(2);
  });

  it('turn round the 12 m curve on the inside where the land has the room, with the outer kerb round the same middle', () => {
    let [big, all] = [0, 0];
    for (const { view, bends } of STREETS) {
      const corners = [...roadCorners(view.g, view.seed).values()];
      const { boxes } = streetRoads(view.g, view.seed);
      for (const b of bends) {
        const c = innerOf(corners, b);
        if (!c) continue;
        all++;
        if (c.r !== BIG_R) continue;
        big++;
        expect(c.isBend).toBe(true);
        // the outer kerb: a ring of kerb stones at the inner radius + the road's width, round the inner curve's middle
        const [mx, my] = [c.x - c.dx * c.r, c.y - c.dy * c.r];
        const outer = boxes.filter((o) => {
          const [u, v] = [(o.x - mx) * c.dx, (o.z - my) * c.dy];
          return o.yaw !== undefined && o.d === KERB_W && u > 0 && v > 0 && Math.abs(Math.hypot(u, v) - c.r - b.width - KERB_W / 2) < 0.02; // prettier-ignore
        });
        expect(outer.length).toBeGreaterThan(9);
      }
    }
    expect(all).toBeGreaterThan(2);
    expect(big / all).toBeGreaterThan(0.5);
  });

  it('are driven round between the kerbs, and nobody gets stuck there', () => {
    let round = 0;
    for (const { view, near, bends } of STREETS) {
      const corners = [...roadCorners(view.g, view.seed).values()];
      const curves = bends
        .map((b) => ({ b, c: innerOf(corners, b) }))
        .filter(({ c }) => c)
        .map(({ b, c }) => ({ ...c, width: b.width, mx: c.x - c.dx * c.r, my: c.y - c.dy * c.r }));
      const traffic = makeTraffic(view.g, view.seed, view.civ, regionOf(view, near, 2));
      const stood = new Map();
      for (let t = 0; t < 120; t += 0.1) {
        stepTraffic(traffic, t, 0.1);
        easeDrawn(traffic, 0.1);
        for (const v of traffic.vehicles) {
          if (v.off || v.parked) continue;
          const spot = drawnSpot(traffic, v);
          // where it is from the middle of a bend's curve, in the quarter that faces the road
          const curve = curves.find((c) => {
            const [u, w] = [(spot.x - c.mx) * c.dx, (spot.y - c.my) * c.dy];
            return u > 0 && w > 0 && Math.hypot(u, w) < c.r + c.width + 0.5 && Math.min(u, w) > c.r * 0.3;
          });
          stood.set(v, curve && v.v < 0.01 ? (stood.get(v) ?? 0) + 0.1 : 0);
          expect(stood.get(v)).toBeLessThan(40);
          if (!curve || v.len > 2.5) continue; // a bus swings wide
          const off = Math.hypot(spot.x - curve.mx, spot.y - curve.my);
          expect(off).toBeGreaterThan(curve.r + 0.2); // clear of the inner kerb…
          expect(off).toBeLessThan(curve.r + curve.width - 0.2); // …and of the outer one
          round++;
        }
      }
    }
    expect(round).toBeGreaterThan(50);
  }, 60000);
});
