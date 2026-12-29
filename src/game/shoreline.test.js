import { describe, it, expect } from 'vitest';
import { W, H, NAMES } from './world.js';
import { groundHeights } from './solids.js';
import { streetTerrain, waterlineAt } from './streetTerrain.js';
import { TIDE_MAX } from './tide.js';
import { SHORE, crestFrom, waveAt } from './waves.js';
import { contour, glintsOf, isBared, shoresOf } from './shoreline.js';

const SEA = { n: NAMES.water, c: '#3668a8', label: 'open sea' };
const SAND = { n: NAMES.sand, c: '#e0cc90', label: 'beach' };
const PARK = { n: NAMES.grass, c: '#5aa64a' };
const map = (pick) => (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? undefined : pick(x, y));
const coast = map((x, y) => (x >= 10 ? SEA : y < 5 ? PARK : SAND));

describe('the shoreline on the map', () => {
  it('finds every side where the sea meets land, and which of them are beaches', () => {
    const shores = shoresOf(coast);
    expect(shores).toHaveLength(H);
    for (const { x, y, dx, dy, isSand, out } of shores)
      expect([x, dx, dy, isSand, out]).toEqual([10, -1, 0, y >= 5, 2]);
  });

  it('has no breakers in a corner between two shores', () => {
    const bay = shoresOf(map((x, y) => (x < 10 || y < 5 ? SAND : SEA)));
    expect(bay.filter(({ x, y }) => x === 10 && y === 5).map(({ out }) => out)).toEqual([0, 0]);
    expect(bay.find(({ x, y }) => x === 10 && y === 9).out).toBe(2);
  });

  it('leaves out canals, ports, ice and the edge of the land made so far', () => {
    for (const cell of [
      { ...SEA, label: 'canal' },
      { ...SEA, label: 'harbour', port: 'harbour' },
      { ...SEA, liquid: 'ice' },
    ])
      // prettier-ignore
      expect(shoresOf(map((x) => (x < 10 ? SAND : cell)))).toEqual([]);
    expect(shoresOf(map(() => SEA))).toEqual([]);
  });

  it('bares as much of a beach as the 3D ground does', () => {
    const g = Array.from({ length: W * H }, (_, i) => coast(i % W, Math.floor(i / W)));
    const { heightAt, isBared: isDry } = streetTerrain([{ dx: 0, dy: 0, g, groundOf: groundHeights({ g, seed: 's' }) }], 'p1/planet/3,4'); // prettier-ignore
    for (const tide of [-TIDE_MAX, -0.2, 0, 0.3, TIDE_MAX]) {
      expect(heightAt(10 + waterlineAt(tide), 15.5)).toBeCloseTo(1 + tide, 2);
      expect(isBared(coast, 10, 15, tide)).toBe(isDry(10.5, 15.5, tide));
    }
    expect(isBared(coast, 10, 2, -TIDE_MAX)).toBe(false); // grass: a steep bank
    expect(isBared(coast, 12, 15, -TIDE_MAX)).toBe(false);
  });

  it('puts the breakers where the waves have their crests', () => {
    for (let time = 0; time < 30; time += 1.7) {
      const far = crestFrom(4, 7, time);
      expect(far).toBeGreaterThanOrEqual(0);
      expect(far).toBeLessThan(SHORE.long);
      const at = (d) => waveAt(4, 7, { far: d, open: 1 }, time);
      if (far < SHORE.turned) expect(at(far)).toBeGreaterThan(0.8 * SHORE.runUp);
    }
  });

  it('draws lines of equal distance from the land, joined from tile to tile', () => {
    const straight = contour((x) => x - 3, 1.25);
    expect(straight).toHaveLength(H);
    for (const [x0, y0, x1, y1] of straight) expect([x0, x1, Math.abs(y1 - y0)]).toEqual([4.25, 4.25, 1]);
    const ring = contour((x, y) => Math.hypot(x - 20, y - 13), 5.3);
    const ends = new Map();
    for (const [x0, y0, x1, y1] of ring)
      for (const end of [[x0, y0], [x1, y1]].map((p) => p.map((v) => v.toFixed(6)).join())) ends.set(end, (ends.get(end) ?? 0) + 1); // prettier-ignore
    expect(ring.length).toBeGreaterThan(20);
    expect([...ends.values()].every((n) => n === 2)).toBe(true); // closed
  });

  it('lets ripples glint on water only, always in the same places', () => {
    const glints = glintsOf(coast, 's');
    expect(glints.length).toBeGreaterThan(40);
    for (const { x, y, beat } of glints) {
      expect(coast(Math.floor(x), Math.floor(y)).n).toBe(NAMES.water);
      expect(beat).toBeLessThan(1);
    }
    expect(glintsOf(coast, 's')).toEqual(glints);
    expect(
      glintsOf(
        map(() => ({ ...SEA, liquid: 'ice' })),
        's',
      ),
    ).toEqual([]);
  });
});
