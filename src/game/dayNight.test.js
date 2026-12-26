import { describe, it, expect } from 'vitest';
import {
  START_TIME,
  airColour,
  clockText,
  lightAt,
  litShare,
  mixColour,
  nextDayPart,
  sunDirection,
  windowRank,
} from './dayNight.js';
import { NAMES, P } from './world.js';
import { TILE, tilePixels, windowPixels } from './pixelPatterns.js';

const at = (hour) => hour / 24;

describe('light through the day', () => {
  it('is full by day and at the start, gone at night, and part-way at sunset', () => {
    for (const h of [9, 12, 14, 15]) expect(lightAt(at(h))).toBe(1);
    expect(lightAt(START_TIME)).toBe(1);
    for (const h of [0, 3, 21, 23]) expect(lightAt(at(h))).toBe(0);
    expect(lightAt(at(18))).toBeGreaterThan(0.2);
    expect(lightAt(at(18))).toBeLessThan(0.8);
  });

  it('brings the sun up in the east and down in the west, never from under the ground', () => {
    expect(sunDirection(at(8)).x).toBeGreaterThan(0.5);
    expect(sunDirection(at(16)).x).toBeLessThan(-0.4);
    for (let h = 0; h < 24; h++) expect(sunDirection(at(h)).y).toBeGreaterThan(0);
  });

  it("keeps the planet's own sky by day, turns dark at night and warm at sunset, but not underwater", () => {
    const sky = '#87b5e0';
    expect(airColour(sky, at(12))).toBe(sky);
    const sum = (c) => [1, 3, 5].reduce((s, i) => s + parseInt(c.slice(i, i + 2), 16), 0);
    expect(sum(airColour(sky, at(0)))).toBeLessThan(150);
    const redOverBlue = (c) => parseInt(c.slice(1, 3), 16) - parseInt(c.slice(5, 7), 16);
    expect(redOverBlue(airColour(sky, at(18)))).toBeGreaterThan(0);
    expect(redOverBlue(airColour(sky, at(18), true))).toBeLessThan(0);
  });

  it('has no jump at midnight or anywhere else', () => {
    const step = 1 / 1440;
    for (let i = 0; i < 1440; i++) {
      const [a, b] = [i * step, ((i + 1) % 1440) * step];
      expect(Math.abs(lightAt(a) - lightAt(b))).toBeLessThan(0.02);
      expect(Math.abs(litShare(a, 2) - litShare(b, 2))).toBeLessThan(0.02);
    }
  });
});

describe('lit windows', () => {
  it('come on after sunset, thin out late at night and are off by day', () => {
    expect(litShare(at(12), 1)).toBe(0);
    expect(litShare(at(18), 1)).toBeGreaterThan(0);
    expect(litShare(at(21), 1)).toBeGreaterThan(litShare(at(18), 1));
    expect(litShare(at(3), 1)).toBeLessThan(litShare(at(21), 1) / 2);
  });

  it('are more in higher civilizations and none on natural land', () => {
    for (let civ = 1; civ <= 5; civ++)
      expect(litShare(at(21), civ)).toBeGreaterThan(litShare(at(21), civ - 1));
    expect(litShare(at(21), null)).toBe(0);
  });

  it('light one by one: every tile has its own moment, the same on each visit', () => {
    const ranks = Array.from({ length: 200 }, (_, i) => windowRank('s', i % 40, Math.floor(i / 40)));
    expect(new Set(ranks).size).toBeGreaterThan(150);
    expect(windowRank('s', 3, 4)).toBe(windowRank('s', 3, 4));
  });

  it('glow only in the panes of a wall, not its bricks or frames', () => {
    const colour = P.bld[0];
    const mask = windowPixels(NAMES.bld);
    const wall = tilePixels(NAMES.bld, 'side', colour, 0);
    expect(mask).toHaveLength(TILE * TILE);
    const lit = mask.filter((c) => c === '#ffffff').length / mask.length;
    expect(lit).toBeGreaterThan(0.15);
    expect(lit).toBeLessThan(0.4);
    expect(mask[0]).toBe('#000000');
    expect(wall).toHaveLength(mask.length);
    expect(windowPixels('stone')).toBe(null);
  });
});

describe('the clock', () => {
  it('reads as hours and minutes', () => {
    expect(clockText(START_TIME)).toBe('14:00');
    expect(clockText(at(0.5))).toBe('00:30');
    expect(clockText(1)).toBe('00:00');
  });

  it('skips to the next part of the day, round past midnight', () => {
    expect(nextDayPart(START_TIME)).toEqual({ time: 0.75, name: 'Dusk' });
    expect(nextDayPart(0.75).name).toBe('Night');
    expect(nextDayPart(at(22)).name).toBe('Dawn');
    expect(nextDayPart(at(23.9)).name).toBe('Dawn');
  });

  it('mixes colours end to end', () => {
    expect(mixColour('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mixColour('#000000', '#ffffff', 1)).toBe('#ffffff');
  });
});
