import { describe, it, expect } from 'vitest';
import { W, H } from './world.js';
import { nearbyMountains, horizonMountains, HORIZON, HORIZON_REACH, PEAK_HEIGHT } from './mountains.js';
import { biomeLook } from './space.js';

const FAR_LIMIT = 400; // the street camera's far plane
const CAMERA_OUT = 90; // how far the camera can be from the street's middle
const look = biomeLook('alpine');
const keys = Array.from({ length: 80 }, (_, i) => `road/planet/${(i * 7) % 40},${2 + ((i * 3) % 22)}`);
const ranged = keys.filter((k) => nearbyMountains(k).length > 0);

describe('horizon mountains', () => {
  it("come from the planet's real mountain tiles round the street", () => {
    expect(ranged.length).toBeGreaterThan(5);
    for (const key of ranged.slice(0, 10))
      for (const m of nearbyMountains(key)) {
        expect(Math.max(Math.abs(m.dx), Math.abs(m.dy))).toBeLessThanOrEqual(HORIZON_REACH);
        expect(m.h).toBeGreaterThanOrEqual(6);
      }
  });

  it('stand on a ring past the fog and inside what the camera can see from anywhere', () => {
    for (const key of ranged.slice(0, 10)) {
      const boxes = horizonMountains(key, look);
      expect(boxes.length).toBeGreaterThan(0);
      for (const b of boxes) {
        const d = Math.hypot(b.x - W / 2, b.z - H / 2);
        expect(d).toBeGreaterThan(HORIZON.near - 10);
        expect(d + b.w / 2 + CAMERA_OUT).toBeLessThan(FAR_LIMIT);
        expect(b.y + b.h).toBeLessThanOrEqual(PEAK_HEIGHT.max + 0.01);
      }
    }
  });

  it('point each range the way it lies on the planet', () => {
    const key = ranged[0];
    const boxes = horizonMountains(key, look);
    for (const m of nearbyMountains(key)) {
      const want = Math.atan2(m.dy * H, m.dx * W);
      const off = (b) => {
        const turn = Math.atan2(b.z - H / 2, b.x - W / 2) - want;
        return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))); // the angle between, -π…π
      };
      expect(Math.min(...boxes.map(off))).toBeLessThan(0.6);
    }
  });

  it('cap the big peaks with snow and fade into the sky; the same every visit', () => {
    const boxes = ranged.flatMap((k) => horizonMountains(k, look));
    expect(new Set(boxes.map((b) => b.c)).size).toBeGreaterThan(5);
    expect(boxes.some((b) => b.y > 30)).toBe(true);
    expect(horizonMountains(ranged[1], look)).toEqual(horizonMountains(ranged[1], look));
  });

  it('show nothing where the planet has no mountains round the street, or no planet at all', () => {
    const flat = keys.find((k) => nearbyMountains(k).length === 0);
    expect(flat).toBeDefined();
    expect(horizonMountains(flat, look)).toEqual([]);
    expect(horizonMountains('a-street-of-its-own@gen', look)).toEqual([]);
  });
});
