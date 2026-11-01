import { describe, it, expect } from 'vitest';
import { W, H, NAMES } from './world.js';
import {
  nearbyMountains,
  horizonSkyline,
  tilePeaks,
  HORIZON_REACH,
  LAYERS,
  SLICES,
  FOOT,
} from './mountains.js';
import { biomeLook } from './space.js';

const look = biomeLook('alpine');
const sky = '#' + look.sky.toString(16).padStart(6, '0');
const keys = Array.from({ length: 80 }, (_, i) => `road/planet/${(i * 7) % 40},${2 + ((i * 3) % 22)}`);
const ranged = keys.filter((k) => nearbyMountains(k).length > 0);
const tiltOf = (name) => LAYERS.find((l) => l.name === name).tilt;
const gap = (a, b) =>
  [16, 8, 0].reduce(
    (s, k) => s + Math.abs(((parseInt(a.slice(1), 16) >> k) & 255) - ((parseInt(b.slice(1), 16) >> k) & 255)),
    0,
  );
const angleGap = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

describe('horizon mountains', () => {
  it("come from the planet's real mountain tiles round the street", () => {
    expect(ranged.length).toBeGreaterThan(5);
    for (const key of ranged.slice(0, 10))
      for (const m of nearbyMountains(key)) {
        expect(Math.max(Math.abs(m.dx), Math.abs(m.dy))).toBeLessThanOrEqual(HORIZON_REACH);
        expect(m.h).toBeGreaterThanOrEqual(6);
      }
  });

  it('stand in layers, far to near, no higher than real mountains look, feet sunk into the haze', () => {
    for (const key of ranged.slice(0, 10)) {
      const skyline = horizonSkyline(key, look);
      const order = skyline.map((l) => LAYERS.findIndex((x) => x.name === l.layer));
      expect(order).toEqual([...order].sort((a, b) => b - a)); // drawn far first
      for (const layer of skyline)
        for (const s of layer.slices) {
          expect(s.top).toBeLessThanOrEqual(tiltOf(layer.layer) * 1.13);
          expect(s.bands[0]).toMatchObject({ from: FOOT, to: 0, low: sky });
          for (let i = 1; i < s.bands.length; i++) expect(s.bands[i].from).toBeCloseTo(s.bands[i - 1].to, 9);
          expect(s.bands.at(-1).to).toBeCloseTo(s.top, 9);
        }
    }
  });

  it('point each mountain the way it lies on the planet', () => {
    for (const key of ranged.slice(0, 8)) {
      const slices = horizonSkyline(key, look)
        .filter((l) => l.layer !== 'foothills')
        .flatMap((l) => l.slices)
        .filter((s) => s.top > 0.5);
      for (const m of nearbyMountains(key)) {
        const want = Math.atan2(m.dy * H, m.dx * W);
        const spread = Math.atan(W / 2 / Math.hypot(m.dx * W, m.dy * H)) * 2;
        expect(Math.min(...slices.map((s) => angleGap(s.angle, want)))).toBeLessThan(spread);
      }
    }
  });

  it('rise to peaks with a sunlit side and a shadowed side, not flat bands', () => {
    const key = ranged.reduce((best, k) =>
      horizonSkyline(k, look).flat().length >= horizonSkyline(best, look).flat().length ? k : best,
    );
    for (const layer of horizonSkyline(key, look).filter((l) => l.layer !== 'foothills')) {
      const tops = Array(SLICES).fill(0);
      for (const s of layer.slices) tops[Math.floor((s.angle / (2 * Math.PI)) * SLICES)] = s.top;
      const summits = tops.filter(
        (t, i) => t > 1 && t > tops[(i + SLICES - 1) % SLICES] && t >= tops[(i + 1) % SLICES],
      );
      expect(summits.length).toBeGreaterThan(0);
      expect(new Set(layer.slices.map((s) => s.lit))).toEqual(new Set([true, false]));
    }
  });

  it('wear forest, rock and snow, paler the farther they stand; deserts keep no snow', () => {
    const all = ranged.flatMap((k) => horizonSkyline(k, look));
    expect(all.some((l) => l.slices.some((s) => s.bands.length === 4))).toBe(true); // foot, forest, rock, snow
    const meanGap = (name) => {
      const bands = all
        .filter((l) => l.layer === name)
        .flatMap((l) => l.slices.flatMap((s) => s.bands.slice(1)));
      return bands.reduce((sum, b) => sum + gap(b.c, sky), 0) / bands.length;
    };
    expect(meanGap('near')).toBeGreaterThan(meanGap('far'));
    const desert = biomeLook('desert');
    for (const key of ranged.slice(0, 5))
      for (const layer of horizonSkyline(key, desert))
        for (const s of layer.slices) expect(s.bands.length).toBeLessThanOrEqual(2); // foot and rock
  });

  it('give each tile the same peaks whichever street looks at it, and mountains more than hills', () => {
    expect(tilePeaks('road/planet', 5, 7, NAMES.mtn, 11)).toEqual(
      tilePeaks('road/planet', 5, 7, NAMES.mtn, 11),
    );
    for (let i = 0; i < 50; i++) {
      const peaks = tilePeaks('road/planet', i, 3, NAMES.mtn, 6 + (i % 8));
      expect(peaks.filter((p) => p.layer === undefined).length).toBeGreaterThanOrEqual(1);
      for (const p of tilePeaks('road/planet', i, 3, NAMES.hills)) expect(p.layer).toBe(0);
    }
    expect(horizonSkyline(ranged[1], look)).toEqual(horizonSkyline(ranged[1], look));
  });

  it('show nothing where there is no planet round the street', () => {
    expect(horizonSkyline('a-street-of-its-own@gen', look)).toEqual([]);
  });
});
