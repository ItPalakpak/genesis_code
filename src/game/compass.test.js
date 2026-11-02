import { describe, it, expect } from 'vitest';
import { heading, pointName, tapeMarks, POINTS } from './compass.js';

describe('compass', () => {
  it('reads north as −z (up the map), east as +x, clockwise', () => {
    expect(heading(0, -1)).toBeCloseTo(0, 9);
    expect(heading(1, 0)).toBeCloseTo(90, 9);
    expect(heading(0, 1)).toBeCloseTo(180, 9);
    expect(heading(-1, 0)).toBeCloseTo(270, 9);
    expect(heading(1, -1)).toBeCloseTo(45, 9);
    for (let i = 0; i < 50; i++) {
      const h = heading(Math.cos(i), Math.sin(i * 1.7));
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(360);
    }
  });

  it('names the nearest of the 16 points, wrapping round north', () => {
    expect(POINTS).toHaveLength(16);
    expect(pointName(0)).toBe('N');
    expect(pointName(359)).toBe('N');
    expect(pointName(-5)).toBe('N');
    expect(pointName(47)).toBe('NE');
    expect(pointName(100)).toBe('E');
    expect(pointName(200)).toBe('SSW');
    expect(pointName(292)).toBe('WNW');
  });

  it('lays the tape marks round a heading, left to right, with every point named once', () => {
    const marks = tapeMarks(10, 60);
    expect(marks.map((m) => m.at)).toEqual([...marks.map((m) => m.at)].sort((a, b) => a - b));
    for (const m of marks) expect(Math.abs(m.at)).toBeLessThanOrEqual(60 + 1e-9);
    expect(marks.filter((m) => m.label).map((m) => m.label)).toEqual(['NW', 'NNW', 'N', 'NNE', 'NE', 'ENE']);
    expect(marks.find((m) => m.label === 'N').at).toBeCloseTo(-10, 9);
    expect(marks.find((m) => m.label === 'N').main).toBe(true);
    expect(marks.find((m) => m.label === 'NE').main).toBe(false);
    const all = tapeMarks(0, 180).filter((m) => m.label);
    expect(new Set(all.map((m) => m.label))).toEqual(new Set(POINTS));
  });
});
