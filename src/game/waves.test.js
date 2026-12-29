import { describe, it, expect } from 'vitest';
import { NAMES } from './world.js';
import { TIDE_MAX } from './tide.js';
import { LOOP, SHORE, WAVE_MAX, hasWaves, landDistance, openness, waveAt, waveIn } from './waves.js';

const SEA = { n: NAMES.water, label: 'open sea' };
const OPEN = { far: SHORE.reach, open: 1 };
const times = Array.from({ length: 200 }, (_, k) => k * 1.37);

describe('waves', () => {
  it('rolls out at sea and stays under a bridge deck even at high tide', () => {
    const heights = times.flatMap((t) => [0, 1, 3, 6].map((far) => waveAt(12.3, 4.5, { far, open: 1 }, t)));
    expect(Math.max(...heights)).toBeGreaterThan(0.12);
    expect(Math.min(...heights)).toBeLessThan(-0.12);
    expect(1 + TIDE_MAX + Math.max(WAVE_MAX, SHORE.peak)).toBeLessThan(1.8);
  });

  it('repeats without a jump', () => {
    for (const far of [0, 2, 6])
      expect(waveAt(3, 7, { far, open: 1 }, LOOP)).toBeCloseTo(waveAt(3, 7, { far, open: 1 }, 0), 8);
  });

  it('comes in towards the land', () => {
    // the crest nearest to a spot 1 tile out, a moment later, is nearer to the land
    const crest = (t) => {
      let best = [-1, 0];
      for (let far = 0; far < SHORE.turned; far += 0.01) {
        const h = waveAt(0, 0, { far, open: 1 }, t);
        if (h > best[0]) best = [h, far];
      }
      return best[1];
    };
    const inside = times.filter((t) => crest(t) > 0.5 && crest(t) < 1.2);
    expect(inside.length).toBeGreaterThan(10);
    for (const t of inside) expect(crest(t + 0.1)).toBeLessThan(crest(t));
  });

  it('is small in ports and nothing in canals and on ice', () => {
    expect(openness(SEA)).toBe(1);
    expect(openness({ ...SEA, label: 'harbour', port: 'waters' })).toBe(0.5);
    expect(openness({ ...SEA, label: 'harbour', port: 'basin' })).toBeLessThan(0.2);
    expect(openness({ ...SEA, label: 'canal' })).toBe(0);
    expect(openness({ ...SEA, liquid: 'ice' })).toBe(0);
    expect(openness({ n: NAMES.grass, label: 'park' })).toBe(0);
    expect(hasWaves('ice')).toBe(false);
    for (const t of times) expect(waveAt(1, 2, { far: 1, open: 0 }, t)).toBe(0);
  });

  it('opens no crack between a fine tile and a coarse one', () => {
    const coast = (far) => ({ far, open: 1 });
    const left = [coast(1), coast(2), coast(1.4), coast(2.4)]; // its right corners are the next tile's left ones
    const right = [coast(2), coast(3), coast(2.4), coast(3.4)];
    for (const t of times.slice(0, 40)) {
      const [top, bottom] = [waveAt(6, 9, coast(2), t), waveAt(6, 10, coast(2.4), t)];
      for (const v of [0, 0.25, 0.5, 0.75, 1]) {
        const straight = top + (bottom - top) * v; // the edge of a tile that is one square
        expect(waveIn(5, 9, 1, v, left, t)).toBeCloseTo(straight, 10);
        expect(waveIn(6, 9, 0, v, right, t)).toBeCloseTo(straight, 10);
      }
    }
    expect(waveIn(5, 9, 0.5, 0.5, [OPEN, OPEN, OPEN, OPEN], 3)).not.toBe(0);
  });

  it('measures how far land is, the same from two blocks side by side', () => {
    const isLand = (x, y) => (x * 7 + y * 13) % 41 === 0 || x < -3;
    const [a, b] = [landDistance(10, 8, isLand), landDistance(10, 8, (x, y) => isLand(x + 10, y))];
    for (let y = 0; y <= 8; y++) expect(a(10, y)).toBeCloseTo(b(0, y), 5);
    const line = landDistance(10, 8, (x) => x < 0);
    expect([0, 1, 4, 10].map((x) => line(x, 3))).toEqual([0, 1, 4, SHORE.reach]);
    expect(landDistance(4, 4, (x, y) => x === 0 && y === 0)(1, 1)).toBe(0); // a corner of the land itself
  });
});
