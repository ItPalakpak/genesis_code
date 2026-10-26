import { describe, it, expect } from 'vitest';
import { NAMES, W, H } from './world.js';
import { findPath, nearestOpen, tileCost } from './paths.js';

// A street built by hand: park everywhere, a wall of buildings at x = 10 with a gap at y = 20, a canal at x = 20.
function street({ gap = true } = {}) {
  const g = Array.from({ length: W * H }, () => ({ n: NAMES.grass }));
  for (let y = 0; y < H; y++) {
    if (!(gap && y === 20)) g[y * W + 10] = { n: NAMES.bld };
    g[y * W + 20] = { n: NAMES.water };
  }
  return { L: 0, g };
}
const walkable = (view, path) => path.every((t) => tileCost(view, t.y * W + t.x) !== Infinity);
const connected = (from, path) =>
  path.every((t, i) => {
    const p = i ? path[i - 1] : from;
    return Math.max(Math.abs(t.x - p.x), Math.abs(t.y - p.y)) === 1;
  });

describe('findPath', () => {
  it('goes round buildings through the gap, one tile at a time', () => {
    const view = street();
    const from = { x: 5, y: 5 },
      to = { x: 15, y: 5 };
    const path = findPath(view, from, to);
    expect(path.at(-1)).toEqual(to);
    expect(connected(from, path)).toBe(true);
    expect(walkable(view, path)).toBe(true);
    expect(path.some((t) => t.x === 10 && t.y === 20)).toBe(true);
  });

  it('never squeezes diagonally between two buildings', () => {
    const view = { L: 0, g: Array.from({ length: W * H }, () => ({ n: NAMES.grass })) };
    view.g[5 * W + 6] = { n: NAMES.bld };
    view.g[6 * W + 5] = { n: NAMES.bld };
    const path = findPath(view, { x: 5, y: 5 }, { x: 6, y: 6 });
    expect(path.length).toBeGreaterThan(1);
  });

  it('crosses water only when it must, and finds no way through a solid wall', () => {
    const view = street();
    expect(findPath(view, { x: 15, y: 5 }, { x: 25, y: 5 }).some((t) => t.x === 20)).toBe(true);
    expect(findPath(street({ gap: false }), { x: 5, y: 5 }, { x: 15, y: 5 })).toBeNull();
    expect(findPath(view, { x: 5, y: 5 }, { x: 10, y: 5 })).toBeNull(); // into a building
  });

  it('lets flyers go straight over anything, and lets someone inside a building step out', () => {
    const view = street({ gap: false });
    expect(findPath(view, { x: 5, y: 5 }, { x: 15, y: 5 }, 'fly')).toHaveLength(10);
    expect(findPath(view, { x: 10, y: 5 }, { x: 9, y: 5 })).toEqual([{ x: 9, y: 5 }]);
  });

  it('treats every tile as open above the street', () => {
    const view = { ...street({ gap: false }), L: 1 };
    expect(findPath(view, { x: 5, y: 5 }, { x: 15, y: 5 })).toHaveLength(10);
  });
});

describe('nearestOpen', () => {
  it('finds the closest tile someone can stand on beside a building', () => {
    const view = street();
    expect(nearestOpen(view, 4, 4)).toEqual({ x: 4, y: 4 });
    const near = nearestOpen(view, 10, 5);
    expect(Math.abs(near.x - 10)).toBe(1);
  });
});
