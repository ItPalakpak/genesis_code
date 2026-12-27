// How much of its planet a street's 3D view draws round it: the one place that says so. No DOM.
// Near rings are drawn when you arrive, and their traffic runs; the outer streets fill in afterwards, in low detail.
import { W, H } from './world.js';

export const NEAR_RINGS = 2;
export const OUTER = { x: 4, y: 6 }; // streets out each way: 9 × 13 streets, 1080 × 1014 m, about 1.1 km²

const middleOut = (a, b) => Math.hypot(a.dx * W, a.dy * H) - Math.hypot(b.dx * W, b.dy * H);
const area = (across, down) =>
  Array.from({ length: (2 * across + 1) * (2 * down + 1) }, (_, i) => ({
    dx: (i % (2 * across + 1)) - across,
    dy: Math.floor(i / (2 * across + 1)) - down,
  }));

// The offsets (in streets) of the outer streets, nearest first.
export const outerOffsets = () =>
  area(OUTER.x, OUTER.y)
    .filter(({ dx, dy }) => Math.max(Math.abs(dx), Math.abs(dy)) > NEAR_RINGS)
    .sort(middleOut);

// Half the width and depth, in tiles, of the ground the drawn streets cover: on arrival, and once the outer ones are in.
const halfOf = (x, y) => ({ x: (x + 0.5) * W, z: (y + 0.5) * H });
export const NEAR_HALF = halfOf(NEAR_RINGS, NEAR_RINGS);
export const OUTER_HALF = halfOf(OUTER.x, OUTER.y);
