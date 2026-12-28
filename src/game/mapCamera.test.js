import { describe, it, expect } from 'vitest';
import { W, H, T, SPAN, MIDDLE } from './world.js';
import { mapCamera, tileAtShare, cellsInView, clampZoom } from './mapCamera.js';

const STREET = { w: W * SPAN, h: H * SPAN };
const middle = { x: 220, y: 143 };

describe('the camera of the 2D map', () => {
  it('shows a whole street zoomed out, and one cell at T pixels a tile zoomed in', () => {
    const out = mapCamera(STREET, 0, middle);
    expect([out.x, out.y]).toEqual([0, 0]);
    expect(out.w).toBeCloseTo(STREET.w, 6);
    expect(out.h).toBeCloseTo(STREET.h, 6);
    expect(cellsInView(out)).toHaveLength(SPAN * SPAN);
    const near = mapCamera(STREET, 1, middle);
    expect(near.scale).toBeCloseTo(T, 6);
    expect(near.w).toBeCloseTo(W, 6);
    expect(cellsInView(near).length).toBeLessThanOrEqual(4);
  });

  it('keeps who it follows in the middle, but never shows past the edge of the street', () => {
    const cam = mapCamera(STREET, 1, { x: 300, y: 100 });
    expect(cam.x + cam.w / 2).toBeCloseTo(300.5, 6);
    expect(cam.y + cam.h / 2).toBeCloseTo(100.5, 6);
    for (const zoom of [0, 0.3, 0.7, 1])
      for (const focus of [
        { x: 0, y: 0 },
        { x: 439, y: 285 },
        { x: 439, y: 0 },
      ]) {
        const c = mapCamera(STREET, zoom, focus);
        expect(c.x).toBeGreaterThanOrEqual(-1e-6);
        expect(c.y).toBeGreaterThanOrEqual(-1e-6);
        expect(c.x + c.w).toBeLessThanOrEqual(STREET.w + 1e-6);
        expect(c.y + c.h).toBeLessThanOrEqual(STREET.h + 1e-6);
        for (const { i, j } of cellsInView(c)) expect(i >= 0 && j >= 0 && i < SPAN && j < SPAN).toBe(true);
      }
  });

  it('leaves the other maps as they are, however far the street was zoomed', () => {
    for (const zoom of [0, 0.5, 1])
      expect(mapCamera({ w: W, h: H }, zoom, { x: 3, y: 3 })).toEqual({ scale: T, x: 0, y: 0, w: W, h: H });
  });

  it('gives the tile under the pointer at every zoom', () => {
    for (const zoom of [0, 0.4, 1]) {
      const cam = mapCamera(STREET, zoom, middle);
      expect(tileAtShare(cam, 0.5, 0.5, STREET)).toEqual(middle);
      const corner = tileAtShare(cam, 1, 1, STREET);
      expect(corner.x).toBeLessThan(STREET.w);
      expect(corner.x - Math.floor(cam.x + cam.w)).toBeLessThanOrEqual(0);
    }
  });

  it('takes any saved zoom', () => {
    expect([clampZoom(-3), clampZoom(0.4), clampZoom(9), clampZoom(NaN)]).toEqual([0, 0.4, 1, 0]);
    expect(MIDDLE).toBe(5);
  });
});
