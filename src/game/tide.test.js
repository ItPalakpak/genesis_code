import { describe, it, expect } from 'vitest';
import { NAMES } from './world.js';
import { START_TIME } from './dayNight.js';
import { TIDE_MAX, isTidal, tideAt, tideName, tideRange, wetLine } from './tide.js';

const RANGE = 0.4;
const MINUTE = 1 / 1440;
const minutes = Array.from({ length: 3 * 1440 }, (_, i) => i * MINUTE); // three days
const turns = (sign) =>
  minutes.filter((t) => {
    const h = (at) => sign * tideAt(at, RANGE);
    return h(t) > h(t - MINUTE) && h(t) >= h(t + MINUTE);
  });

describe('the tide', () => {
  it('has a high about every 12 h 25 min and a low half-way between', () => {
    const [highs, lows] = [turns(1), turns(-1)];
    expect(highs.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < highs.length; i++) expect((highs[i] - highs[i - 1]) * 24).toBeCloseTo(12.42, 1);
    const low = lows.find((t) => t > highs[0]);
    expect((low - highs[0]) * 24).toBeCloseTo(6.21, 1);
  });

  it('moves without a jump, midnight included, and stays within its range', () => {
    for (const t of minutes) {
      expect(Math.abs(tideAt(t + MINUTE, RANGE) - tideAt(t, RANGE))).toBeLessThan(0.01);
      expect(Math.abs(tideAt(t, RANGE))).toBeLessThanOrEqual(RANGE);
    }
  });

  it('is named by what the sea is doing', () => {
    expect(tideName(START_TIME)).toBe('Tide rising');
    for (const t of minutes) {
      const [name, now, next] = [tideName(t), tideAt(t, 1), tideAt(t + MINUTE, 1)];
      if (name === 'High tide') expect(now).toBeGreaterThan(0.89);
      else if (name === 'Low tide') expect(now).toBeLessThan(-0.89);
      else expect(name).toBe(next > now ? 'Tide rising' : 'Tide falling');
    }
  });

  it('leaves most of the beach wet at low tide, and dries it before the sea is back', () => {
    for (const t of minutes) {
      expect(wetLine(t, RANGE)).toBeGreaterThanOrEqual(tideAt(t, RANGE) - 1e-9);
      expect(Math.abs(wetLine(t + MINUTE, RANGE) - wetLine(t, RANGE))).toBeLessThan(0.01);
    }
    const [low] = turns(-1);
    expect(wetLine(low, RANGE)).toBeGreaterThan(RANGE / 2);
    expect(wetLine(low + 2.5 / 24, RANGE)).toBeLessThan(0);
  });

  it('differs by planet, within what the beaches are made for, and is none in lava or ice', () => {
    const ranges = Array.from({ length: 50 }, (_, i) => tideRange('planet' + i));
    expect(new Set(ranges).size).toBeGreaterThan(30);
    expect(Math.min(...ranges)).toBeGreaterThanOrEqual(0.3);
    expect(Math.max(...ranges)).toBeLessThanOrEqual(TIDE_MAX);
    expect(tideRange('planet1', 'acid')).toBeGreaterThan(0);
    for (const liquid of ['lava', 'ice']) expect(tideRange('planet1', liquid)).toBe(0);
  });

  it('is felt by the sea and harbours, not by canals or land', () => {
    const water = (more) => isTidal({ n: NAMES.water, ...more });
    for (const label of ['open sea', 'harbour', 'acid sea']) expect(water({ label })).toBe(true);
    expect(water({})).toBe(false);
    expect(water({ label: 'canal' })).toBe(false);
    for (const liquid of ['lava', 'ice']) expect(water({ label: 'open sea', liquid })).toBe(false);
    expect(isTidal({ n: NAMES.sand, label: 'beach' })).toBe(false);
  });
});
