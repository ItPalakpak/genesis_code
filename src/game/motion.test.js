import { describe, it, expect } from 'vitest';
import { PACE, startStep, stepDone, stepPosition } from './motion.js';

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

  it('walks slower than it runs, at the real scale', () => {
    expect(PACE.walk).toBeGreaterThan(PACE.run);
    expect(PACE.swim).toBeGreaterThan(PACE.walk);
  });
});
