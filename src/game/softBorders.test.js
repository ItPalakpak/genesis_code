import { describe, expect, it } from 'vitest';
import { W, H } from './world.js';
import { softBorders } from './softBorders.js';

const map = (ownerAt) => Array.from({ length: W * H }, (_, i) => ownerAt(i % W, Math.floor(i / W)));

describe('softBorders', () => {
  it("gives every tile's middle to its own owner, even one tile alone among others", () => {
    const owner = map((x, y) => ((x * 7 + y * 13) % 5) - 1);
    const at = softBorders(owner);
    owner.forEach((o, i) => expect(at(i % W, Math.floor(i / W)).owner).toBe(o));
  });

  it('puts a straight border half-way between two tiles', () => {
    const at = softBorders(map((x) => (x < 20 ? 0 : 1)));
    expect(at(19.45, 10).owner).toBe(0);
    expect(at(19.55, 10).owner).toBe(1);
    expect(at(19.5, 10).lead).toBeCloseTo(0);
    expect(at(5, 10).lead).toBeCloseTo(1);
  });

  it('rounds the corner of a square area off', () => {
    const at = softBorders(map((x, y) => (x < 20 && y < 13 ? 0 : -1)));
    expect(at(19.4, 5).owner).toBe(0);
    expect(at(19.4, 12.4).owner).toBe(-1);
  });

  it('carries on to the edges of the map, and copes with one owner for all of it', () => {
    const at = softBorders(map(() => -1));
    expect(at(-0.5, -0.5)).toEqual({ owner: -1, lead: 1 });
    expect(at(W - 0.5, H - 0.5).owner).toBe(-1);
  });
});
