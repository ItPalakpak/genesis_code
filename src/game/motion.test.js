import { describe, it, expect } from 'vitest';
import { PACE, startStep, stepDone, stepPosition, stepHeight } from './motion.js';

describe('steps', () => {
  it('moves the character to the new tile now and remembers where the step began', () => {
    const c = { x: 3, y: 4 };
    startStep(c, 4, 5, 10, PACE.walk);
    expect([c.x, c.y]).toEqual([4, 5]);
    expect(c.step).toEqual({ x: 3, y: 4, at: 10, ticks: PACE.walk, motion: 'walk' });
  });

  it('is drawn part-way between the two tiles until the step is done', () => {
    const c = { x: 3, y: 4 };
    startStep(c, 5, 4, 10, 2);
    expect(stepPosition(c, 10)).toMatchObject({ x: 3, y: 4, k: 0, moving: true });
    expect(stepPosition(c, 11)).toMatchObject({ x: 4, y: 4, k: 0.5, moving: true });
    expect(stepPosition(c, 12)).toMatchObject({ x: 5, y: 4, k: 1, moving: false });
    expect(stepPosition(c, 99).x).toBe(5);
  });

  it('lets a character take its next step only once the last is done', () => {
    const c = { x: 0, y: 0 };
    expect(stepDone(c, 0)).toBe(true);
    startStep(c, 1, 0, 0, PACE.walk);
    expect(stepDone(c, 1)).toBe(false);
    expect(stepDone(c, 2)).toBe(true);
  });

  it('follows the path it is given round things, and stands on its spot when there', () => {
    const c = { x: 3, y: 4 };
    const path = [
      [3.5, 4.5],
      [4, 4.8],
      [4.5, 4.5],
    ];
    startStep(c, 4, 4, 0, 2, 'walk', { path });
    expect(stepPosition(c, 1).x).toBeCloseTo(3.5, 5);
    expect(stepPosition(c, 1).y).toBeCloseTo(4.3, 5); // bent out of the straight line
    const resting = { x: 4, y: 4, spot: [4.7, 4.5] };
    expect(stepPosition(resting, 9).x).toBeCloseTo(4.2, 5);
  });

  it('climbs a bank before its edge and drops after it, and walks a slope evenly', () => {
    const step = { edge: [0.37, 0.63] };
    expect(stepHeight(step, 0, 1, 2)).toBe(1);
    expect(stepHeight(step, 0.37, 1, 2)).toBeCloseTo(2, 5); // up before the body reaches the bank
    expect(stepHeight(step, 0.63, 2, 1)).toBeCloseTo(2, 5); // still up while any of it is over the bank
    expect(stepHeight(step, 1, 2, 1)).toBeCloseTo(1, 5);
    expect(stepHeight({}, 0.5, 1, 2)).toBe(1.5);
  });

  it('leaps straight up, over and down where walls are in the way', () => {
    const c = { x: 0, y: 0 };
    const way = {
      path: [
        [0.5, 0.5],
        [1.5, 0.5],
      ],
      over: 9,
    };
    startStep(c, 1, 0, 0, 1, 'walk', way);
    expect(stepPosition(c, 0.25).x).toBe(0); // still going up
    expect(stepHeight(c.step, 0.3, 2, 5)).toBeCloseTo(9, 5);
    expect(stepHeight(c.step, 0.7, 2, 5)).toBeCloseTo(9, 5); // over the top all the way across
    expect(stepPosition(c, 0.75).x).toBeCloseTo(1, 5); // there: now down
    expect(stepHeight(c.step, 1, 2, 5)).toBeCloseTo(5, 5);
  });

  it('walks slower than it runs, at the real scale', () => {
    expect(PACE.walk).toBeGreaterThan(PACE.run);
    expect(PACE.swim).toBeGreaterThan(PACE.walk);
  });
});
