import { describe, it, expect } from 'vitest';
import { W, H } from './world.js';
import { FAR_STREETS } from './farLand.js';
import { NEAR_RINGS, OUTER, OUTER_HALF, outerOffsets } from './viewRange.js';

const TILE_M = 3;

describe('how much a street view draws', () => {
  it('covers one to two square kilometres', () => {
    const km2 = (OUTER_HALF.x * 2 * TILE_M * (OUTER_HALF.z * 2 * TILE_M)) / 1e6;
    expect(km2).toBeGreaterThan(1);
    expect(km2).toBeLessThan(2);
  });

  it('lists every outer street once, nearest first, and none of the near ones', () => {
    const list = outerOffsets();
    const near = (2 * NEAR_RINGS + 1) ** 2;
    expect(list.length).toBe((2 * OUTER.x + 1) * (2 * OUTER.y + 1) - near);
    expect(new Set(list.map(({ dx, dy }) => dx + ',' + dy)).size).toBe(list.length);
    expect(list.every(({ dx, dy }) => Math.max(Math.abs(dx), Math.abs(dy)) > NEAR_RINGS)).toBe(true);
    const far = list.map(({ dx, dy }) => Math.hypot(dx * W, dy * H));
    expect(far).toEqual([...far].sort((a, b) => a - b));
  });

  it('stays inside the far land, which goes on past it', () => {
    expect(OUTER.x).toBeLessThan(FAR_STREETS.x);
    expect(OUTER.y).toBeLessThan(FAR_STREETS.y);
  });
});
