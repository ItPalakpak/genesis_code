import { describe, expect, it } from 'vitest';
import { W, H, NAMES, SPAN } from './world.js';
import { makeStreet } from './street.js';
import { ORIGINAL } from './realms.js';
import { trailTiles } from './trails.js';

const VETO = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 23, y: 12 },
]; // the starting planet: natural
const street = (x, y) =>
  makeStreet(
    { root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {} },
    ORIGINAL,
    VETO.concat({ x, y }),
  );
const seedAt = (x, y, i, j) => `12,8/25,14/19,9/23,12~${x},${y}/${(x * SPAN + i) % W},${y * SPAN + j}`;

describe('trails', () => {
  it('run on from cell to cell, also into the next street', () => {
    let met = 0;
    const touches = (list, at) => list.some((v) => Math.abs(v - at) <= 4); // it may cross at a slant
    const edges = [];
    for (let j = 0; j < SPAN; j++) {
      for (let i = 0; i < SPAN - 1; i++) edges.push([seedAt(20, 10, i, j), seedAt(20, 10, i + 1, j)]);
      edges.push([seedAt(20, 10, SPAN - 1, j), seedAt(21, 10, 0, j)]);
    }
    for (const [west, east] of edges) {
      const rows = (seed, x) =>
        [...trailTiles(seed)].filter((k) => k % W === x).map((k) => Math.floor(k / W));
      const [a, b] = [rows(west, W - 1), rows(east, 0)];
      for (const y of a) {
        const isAlong = [1, 2, 3, 4, 5, 6].every((d) => a.includes(y + d) || a.includes(y - d));
        if (y < 7 || y > H - 8 || isAlong) continue; // near a corner, or one that only runs along the edge
        expect(touches(b, y)).toBe(true);
        met++;
      }
    }
    expect(met).toBeGreaterThan(5);
  });

  it('curve: they lead in every direction, not along a grid', () => {
    const { cellAt } = street(20, 10);
    let [straight, slanted] = [0, 0];
    for (let j = 0; j < SPAN; j++)
      for (let i = 0; i < SPAN; i++) {
        const { g } = cellAt(i, j);
        const isTrail = (x, y) => g[y * W + x]?.label === 'trail' && x >= 0 && x < W;
        for (let y = 4; y < H - 4; y++)
          for (let x = 4; x < W - 4; x++) {
            if (!isTrail(x, y)) continue;
            const along = [-4, 4].every((d) => isTrail(x + d, y)) || [-4, 4].every((d) => isTrail(x, y + d));
            if (along) straight++;
            else slanted++;
          }
      }
    expect(slanted).toBeGreaterThan(300);
    expect(slanted).toBeGreaterThan(straight * 0.5);
  }, 30000);

  it('lead over dry land and through ponds, never into the sea', () => {
    const { cellAt } = street(20, 13); // a coast
    let trail = 0;
    for (let i = 0; i < SPAN; i++) {
      const { g, look } = cellAt(i, 5);
      for (const cell of g) {
        if (cell.label === 'trail') trail++;
        if (cell.label === look.seaLabel) expect(cell.n).toBe(NAMES.water);
      }
    }
    expect(trail).toBeGreaterThan(0);
  });
});
