import { describe, expect, it } from 'vitest';
import { W, H, NAMES, isBendAt, roadPos, roadFloor, roadWidthAt, streetFrame } from './world.js';
import { ORIGINAL, buildView, neighbourStreets } from './realms.js';
import { CORNER_R, junctionOffset, streetRoads } from './roads.js';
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

  it('are driven round between the kerbs, and nobody gets stuck there', () => {
    let round = 0;
    for (const { view, near, bends } of STREETS) {
      const traffic = makeTraffic(view.g, view.seed, view.civ, regionOf(view, near, 2));
      const stood = new Map();
      for (let t = 0; t < 120; t += 0.1) {
        stepTraffic(traffic, t, 0.1);
        easeDrawn(traffic, 0.1);
        for (const v of traffic.vehicles) {
          if (v.off || v.parked) continue;
          const spot = drawnSpot(traffic, v);
          const bend = bends.find((b) => Math.hypot(spot.x - b.x - 1, spot.y - b.y - 1) < 1);
          stood.set(v, bend && v.v < 0.01 ? (stood.get(v) ?? 0) + 0.1 : 0);
          expect(stood.get(v)).toBeLessThan(40);
          if (!bend || v.len > 2.5) continue; // a bus swings wide
          const cell = view.g[Math.floor(spot.y) * W + Math.floor(spot.x)];
          expect(cell.n).toBe(NAMES.road);
          // the outer corner of the box is pavement: the kerb runs round the inner corner's middle
          const outer = [0, 2].flatMap((dx) => [0, 2].map((dy) => [bend.x + dx, bend.y + dy]));
          const isArm = ([cx, cy]) => {
            const [ox, oy] = [cx > bend.x ? 1 : -1, cy > bend.y ? 1 : -1];
            const road = (px, py) => view.g[Math.floor(py) * W + Math.floor(px)]?.n === NAMES.road;
            return road(cx + ox * 0.5, cy - oy * 0.5) || road(cx - ox * 0.5, cy + oy * 0.5);
          };
          const corner = outer.find((c) => !isArm(c));
          if (!corner) continue;
          const middle = [corner[0], corner[1]].map(
            (c, k) => c - Math.sign(c - [bend.x, bend.y][k] - 1) * (2 + CORNER_R),
          );
          expect(Math.hypot(spot.x - middle[0], spot.y - middle[1])).toBeLessThan(2 + CORNER_R - 0.2);
          round++;
        }
      }
    }
    expect(round).toBeGreaterThan(50);
  }, 60000);
});
