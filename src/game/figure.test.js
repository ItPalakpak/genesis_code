import { describe, it, expect } from 'vitest';
import {
  FIGURE_PARTS,
  FIGURE_HEIGHT,
  PIVOT_Y,
  figureColours,
  limbSwing,
  idleTurn,
  onWater,
  BOAT_PARTS,
  BOAT_LIFT,
} from './figure.js';
import { NAMES } from './world.js';
import { lookOf, PANTS, HURT } from './pixelPatterns.js';

describe('figure', () => {
  it('stands on the ground and is as tall as the 2D sprite', () => {
    const bottoms = FIGURE_PARTS.map((p) => p.at[1] - p.size[1] / 2);
    const tops = FIGURE_PARTS.map((p) => p.at[1] + p.size[1] / 2);
    expect(Math.min(...bottoms)).toBeCloseTo(0, 5);
    expect(Math.max(...tops)).toBeCloseTo(FIGURE_HEIGHT + 0.02, 5);
  });

  it('has eyes on the front (+z) of the head, so it has a facing', () => {
    const head = FIGURE_PARTS.find((p) => p.name === 'head');
    for (const eye of FIGURE_PARTS.filter((p) => p.role === 'eyes'))
      expect(eye.at[2]).toBeGreaterThan(head.at[2] + head.size[2] / 2 - 0.01);
  });

  it('hangs limbs from joints at or above their own top', () => {
    for (const p of FIGURE_PARTS.filter((q) => q.pivot))
      expect(PIVOT_Y[p.pivot]).toBeGreaterThanOrEqual(p.at[1] + p.size[1] / 2 - 0.03);
  });

  it('colours the clothes in the character colour, and the eyes red when hurt', () => {
    const look = lookOf('Vilundra', '#3d8be0');
    expect(figureColours(look)).toMatchObject({
      cloth: '#3d8be0',
      pants: PANTS,
      skin: look.skin,
      hair: look.hair,
    });
    expect(figureColours(lookOf('Vilundra', '#3d8be0', true)).eyes).toBe(HURT);
  });

  it('swings only while walking, legs opposite each other and arms opposite their leg', () => {
    expect(limbSwing(0.3, 1, 'leg', 0)).toBeCloseTo(0, 10);
    const t = 0.2;
    expect(limbSwing(t, 1, 'leg', 1)).toBeCloseTo(-limbSwing(t, -1, 'leg', 1), 10);
    expect(Math.sign(limbSwing(t, 1, 'arm', 1))).toBe(Math.sign(limbSwing(t, 1, 'leg', 1)));
    // armL has side +1 while legL has side -1, so the left arm swings against the left leg
    const legL = FIGURE_PARTS.find((p) => p.name === 'legL');
    const armL = FIGURE_PARTS.find((p) => p.name === 'armL');
    expect(armL.side).toBe(-legL.side);
  });

  it('gives each name its own steady idle facing', () => {
    expect(idleTurn('Aren')).toBe(idleTurn('Aren'));
    expect(idleTurn('Aren')).not.toBe(idleTurn('Siveor'));
    expect(idleTurn('Aren')).toBeGreaterThanOrEqual(0);
    expect(idleTurn('Aren')).toBeLessThan(2 * Math.PI);
  });
});

describe('boats', () => {
  it('floats anyone on canals, sea and planet oceans, and no one on land', () => {
    expect(onWater({ n: NAMES.water })).toBe(true);
    expect(onWater({ n: NAMES.ocean })).toBe(true);
    for (const n of [NAMES.road, NAMES.grass, NAMES.sand, NAMES.bld]) expect(onWater({ n })).toBe(false);
    expect(onWater(undefined)).toBe(false);
  });

  it('builds a boat under the feet that the figure stands in', () => {
    const tops = BOAT_PARTS.map((p) => p.at[1] + p.size[1] / 2);
    const bottoms = BOAT_PARTS.map((p) => p.at[1] - p.size[1] / 2);
    expect(Math.min(...bottoms)).toBeCloseTo(0, 5);
    const hull = BOAT_PARTS.find((p) => p.name === 'hull');
    expect(hull.at[1] + hull.size[1] / 2).toBeLessThanOrEqual(BOAT_LIFT + 1e-9);
    expect(Math.max(...tops)).toBeGreaterThan(BOAT_LIFT); // the sides rise above the floor
    for (const p of BOAT_PARTS) expect(p.colour).toMatch(/^#[0-9a-f]{6}$/i);
  });
});
