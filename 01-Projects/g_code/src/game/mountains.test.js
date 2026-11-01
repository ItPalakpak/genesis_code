import { describe, it, expect } from 'vitest';
import { W, H } from './world.js';
import { nearbyMountains, horizonMountains, ridges, HORIZON_REACH, LAYERS, SLICES } from './mountains.js';
import { biomeLook } from './space.js';

const FAR_LIMIT = 400; // the street camera's far plane
const CAMERA_OUT = 90; // how far the camera can be from the street's middle
const look = biomeLook('alpine');
const keys = Array.from({ length: 80 }, (_, i) => `road/planet/${(i * 7) % 40},${2 + ((i * 3) % 22)}`);
const ranged = keys.filter((k) => nearbyMountains(k).length > 0);
const away = (b) => Math.hypot(b.x - W / 2, b.z - H / 2);
const angleOf = (b) => Math.atan2(b.z - H / 2, b.x - W / 2);
const layerOf = (b) => LAYERS.findIndex((l) => Math.abs(l.at - away(b)) < 0.01);
const hexGap = (a, b) =>
  [16, 8, 0].reduce(
    (s, k) => s + Math.abs(((parseInt(a.slice(1), 16) >> k) & 255) - ((parseInt(b.slice(1), 16) >> k) & 255)),
    0,
  );
// each column once: its first box and its top
const columns = (boxes) => {
  const tops = new Map();
  for (const b of boxes) {
    const key = b.x.toFixed(3) + ',' + b.z.toFixed(3);
    const col = tops.get(key) ?? { b, top: 0 };
    col.top = Math.max(col.top, b.y + b.h);
    tops.set(key, col);
  }
  return [...tops.values()];
};

describe('horizon mountains', () => {
  it("come from the planet's real mountain tiles round the street", () => {
    expect(ranged.length).toBeGreaterThan(5);
    for (const key of ranged.slice(0, 10))
      for (const m of nearbyMountains(key)) {
        expect(Math.max(Math.abs(m.dx), Math.abs(m.dy))).toBeLessThanOrEqual(HORIZON_REACH);
        expect(m.h).toBeGreaterThanOrEqual(6);
      }
  });

  it('stand in their layers past the fog, inside what the camera can see from anywhere', () => {
    for (const key of ranged.slice(0, 10)) {
      const boxes = horizonMountains(key, look);
      expect(boxes.length).toBeGreaterThan(0);
      for (const b of boxes) {
        expect(layerOf(b)).toBeGreaterThanOrEqual(0);
        expect(away(b) + Math.hypot(b.w, b.d) / 2 + CAMERA_OUT).toBeLessThan(FAR_LIMIT);
        const turn = b.yaw - angleOf(b) - Math.PI / 2; // turned side-on to the street
        expect(Math.abs(Math.sin(turn))).toBeLessThan(1e-9);
      }
    }
  });

  it('rise no higher than real mountains look (10° near, 3° far) and spread wider than tall', () => {
    for (const key of ranged.slice(0, 15)) {
      const cols = columns(horizonMountains(key, look));
      for (const { top, b } of cols) {
        const layer = LAYERS[layerOf(b)];
        expect(Math.atan(top / layer.at)).toBeLessThanOrEqual((layer.tilt * Math.PI) / 180 + 1e-9);
      }
      const tallest = Math.max(...cols.map((c) => c.top));
      const span = cols.length * ((2 * Math.PI * LAYERS[0].at) / SLICES);
      expect(span / tallest).toBeGreaterThan(3);
    }
  });

  it('make ranges, not cones: many summits and saddles', () => {
    const key = ranged.reduce((best, k) =>
      horizonMountains(k, look).length > horizonMountains(best, look).length ? k : best,
    );
    const step = (2 * Math.PI) / SLICES;
    const byLayer = LAYERS.map(() => Array(SLICES).fill(0));
    for (const { top, b } of columns(horizonMountains(key, look)))
      byLayer[layerOf(b)][Math.round((angleOf(b) + 2 * Math.PI) / step) % SLICES] = top;
    const summits = byLayer.flatMap((row) =>
      row.filter((t, i) => t > 0 && t > (row[i - 1] ?? 0) && t >= (row[i + 1] ?? 0)),
    );
    expect(summits.length).toBeGreaterThan(6);
  });

  it('point each range the way it lies on the planet', () => {
    for (const key of ranged.slice(0, 8)) {
      const boxes = horizonMountains(key, look);
      for (const m of nearbyMountains(key).filter(
        (t) => Math.hypot(t.dx * W, t.dy * H) < LAYERS.at(-1).real,
      )) {
        const want = Math.atan2(m.dy * H, m.dx * W);
        const off = (b) => {
          const turn = angleOf(b) - want;
          return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))); // the angle between, -π…π
        };
        expect(Math.min(...boxes.map(off))).toBeLessThan(0.5);
      }
    }
  });

  it('wear forest at the foot, rock above and snow on top, paler the farther they stand', () => {
    const boxes = ranged.flatMap((k) => horizonMountains(k, look));
    const snowcapped = ranged.some((k) => {
      const bands = new Map();
      for (const b of horizonMountains(k, look))
        bands.set(b.x + ',' + b.z, (bands.get(b.x + ',' + b.z) ?? 0) + 1);
      return [...bands.values()].some((n) => n === 3); // forest, rock and snow
    });
    expect(boxes.some((b) => b.y === 0)).toBe(true);
    expect(snowcapped).toBe(true);
    const sky = '#' + look.sky.toString(16).padStart(6, '0');
    const meanGap = (i) => {
      const list = boxes.filter((b) => layerOf(b) === i && b.y > 0);
      return list.reduce((s, b) => s + hexGap(b.c, sky), 0) / list.length;
    };
    expect(meanGap(0)).toBeGreaterThan(meanGap(LAYERS.length - 1));
  });

  it('keep deserts snowless; the same every visit; ridges fixed to the planet', () => {
    const desert = biomeLook('desert');
    for (const key of ranged.slice(0, 5)) {
      const boxes = horizonMountains(key, desert);
      const bands = new Map();
      for (const b of boxes) bands.set(b.x + ',' + b.z, (bands.get(b.x + ',' + b.z) ?? 0) + 1);
      expect(Math.max(...bands.values())).toBeLessThanOrEqual(2);
    }
    expect(horizonMountains(ranged[1], look)).toEqual(horizonMountains(ranged[1], look));
    expect(ridges('road/planet', 10, 50, 1600)).toBeCloseTo(ridges('road/planet', 1610, 50, 1600), 9); // wraps round
  });

  it('show nothing where there is no planet round the street', () => {
    expect(horizonMountains('a-street-of-its-own@gen', look)).toEqual([]);
  });
});
