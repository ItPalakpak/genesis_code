import { describe, it, expect } from 'vitest';
import { gen, NAMES, W, streetFrame } from './world.js';
import { streetRoads, roadKind } from './roads.js';
import { hasPattern } from './pixelPatterns.js';

const KEYS = ['road/planet/3,5', 'road/planet/12,9', 'road/planet/30,14'];
const tileOf = (b) => ({ x: Math.floor(b.x), y: Math.floor(b.z) });
const isPaint = (b) => b.c === '#f2f2ee';

describe('roadKind', () => {
  it('finds lanes and junctions from planet-wide coordinates', () => {
    expect(roadKind(4, 0)).toEqual({ dir: 'ns', lane: 0 });
    expect(roadKind(5, 0)).toEqual({ dir: 'ns', lane: 1 });
    expect(roadKind(0, 4)).toEqual({ dir: 'ew', lane: 0 });
    expect(roadKind(4, 4)).toEqual({ dir: 'junction', lane: -1 });
    expect(roadKind(0, 0)).toBeNull();
  });
});

describe('streetRoads', () => {
  it('builds drawable boxes of real size near their own tile, the same every visit', () => {
    for (const key of KEYS) {
      const g = gen(0, key);
      const { boxes } = streetRoads(g, key);
      expect(boxes.length).toBeGreaterThan(0);
      for (const b of boxes) {
        expect(hasPattern(b.mat)).toBe(true);
        expect(b.c).toMatch(/^#[0-9a-f]{6}$/i);
        for (const v of [b.w, b.h, b.d]) expect(v).toBeGreaterThan(0);
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.x).toBeLessThanOrEqual(W);
      }
      expect(streetRoads(g, key)).toEqual(streetRoads(g, key));
    }
  });

  it('paints a dashed centre line on lane 0 and zebra crossings next to junctions, never inside one', () => {
    for (const key of KEYS) {
      const g = gen(0, key);
      const { gx0, gy0 } = streetFrame(key);
      const paint = streetRoads(g, key).boxes.filter(isPaint);
      expect(paint.length).toBeGreaterThan(0);
      for (const b of paint) {
        // a dash sits on the line between lanes, so its centre may fall on the edge of the next tile
        const x = b.w < b.d && Number.isInteger(b.x) ? b.x - 1 : Math.floor(b.x);
        const y = b.d < b.w && Number.isInteger(b.z) ? b.z - 1 : Math.floor(b.z);
        expect(g[y * W + x].n).toBe(NAMES.road);
        expect(roadKind(gx0 + x, gy0 + y).dir).not.toBe('junction');
      }
    }
  });

  it('lines the road with 1 m kerbed sidewalks on land, never on the road or water', () => {
    for (const key of KEYS) {
      const g = gen(0, key);
      const kerbs = streetRoads(g, key).boxes.filter((b) => b.c === '#b9b6ad');
      expect(kerbs.length).toBeGreaterThan(0);
      for (const b of kerbs) {
        const { x, y } = tileOf(b);
        expect([NAMES.road, NAMES.water]).not.toContain(g[y * W + x].n);
        expect(Math.min(b.w, b.d)).toBeCloseTo(1 / 3, 5);
        expect(b.h).toBeCloseTo(0.05, 5);
      }
    }
  });

  it('turns a lane with water beside it into a pier, with posts down into the water', () => {
    let found = 0;
    for (let i = 0; i < 40 && !found; i++) {
      const key = `road/planet/${i},${(i * 7) % 26}`;
      const g = gen(0, key);
      const { piers, boxes } = streetRoads(g, key);
      for (const p of piers) {
        expect(g[p].n).toBe(NAMES.road);
        found++;
      }
      if (found) expect(boxes.some((b) => b.y < 0)).toBe(true);
    }
    expect(found).toBeGreaterThan(0);
  });
});
