import { describe, it, expect } from 'vitest';
import { W, H, NAMES, streetFrame } from './world.js';
import {
  nearbyMountains,
  horizonTerrain,
  groundLift,
  underDrawn,
  HORIZON_REACH,
  TERRAIN,
  MOUNTAIN_HEIGHT,
  LAND_Y,
  SEA_Y,
  UNDER,
} from './mountains.js';
import { OUTER_HALF } from './viewRange.js';
import { streetLift } from './mountainRoutes.js';
import { biomeLook, withPeaks } from './space.js';
import { getPlanetSea } from './coastalLine.js';

const look = biomeLook('alpine');
const keys = Array.from({ length: 80 }, (_, i) => `road/planet/${(i * 7) % 40},${2 + ((i * 3) % 22)}`);
const ranged = keys.filter((k) => nearbyMountains(k).length > 0);
const busiest = ranged.reduce((best, k) =>
  nearbyMountains(k).length > nearbyMountains(best).length ? k : best,
);
const points = (t) =>
  Array.from({ length: t.positions.length / 3 }, (_, k) => ({
    x: t.positions[k * 3],
    y: t.positions[k * 3 + 1],
    z: t.positions[k * 3 + 2],
    rise: t.rise[k],
    c: [0, 1, 2].map((n) => Math.round(t.colours[k * 3 + n] * 255)),
  }));
const rgbOf = (hex) => [16, 8, 0].map((s) => (parseInt(hex.slice(1), 16) >> s) & 255);
// the planet tiles under the street's terrain, as the game sees them
function planetAround(key) {
  const f = streetFrame(key);
  const g = withPeaks(getPlanetSea(f.base, f.wrap).planetG, f.base);
  const kind = (gx, gy) => {
    const py = Math.floor(gy / H);
    return py < 0 || py >= H ? null : g[py * W + (((Math.floor(gx / W) % W) + W) % W)].n;
  };
  return { cx: f.gx0 + W / 2, cy: f.gy0 + H / 2, kind };
}
const terrain = horizonTerrain(busiest, look);
const all = points(terrain);

describe('horizon terrain', () => {
  it("comes from the planet's real mountain tiles round the street", () => {
    expect(ranged.length).toBeGreaterThan(5);
    for (const m of nearbyMountains(busiest)) {
      expect(Math.max(Math.abs(m.dx), Math.abs(m.dy))).toBeLessThanOrEqual(HORIZON_REACH);
      expect(m.h).toBeGreaterThanOrEqual(6);
    }
  });

  it('reaches from under the drawn streets out past where the haze turns to sky, as one closed mesh', () => {
    const { rings, segments, inner, outer } = TERRAIN;
    expect(all.length).toBe(rings * segments);
    expect(terrain.index.length).toBe((rings - 1) * segments * 6);
    expect(terrain.index.every((k) => k < all.length)).toBe(true);
    const reach = all.map((p) => Math.hypot(p.x, p.z));
    expect(reach.reduce((a, b) => Math.min(a, b))).toBeCloseTo(inner, 3);
    expect(reach.reduce((a, b) => Math.max(a, b))).toBeCloseTo(outer, 0);
  });

  it('runs just under the drawn streets, and flat at ground or sea level on every tile but mountains and hills', () => {
    const planet = planetAround(busiest);
    for (const p of all) {
      if (underDrawn(p.x, p.z)) {
        expect(p.y).toBeCloseTo(UNDER + p.rise, 4); // below the streets' terraced ground (2 + rounded lift)
        continue;
      }
      const gx = planet.cx + p.x,
        gy = planet.cy + p.z;
      const kind = planet.kind(gx, gy);
      if (kind !== NAMES.mtn && kind !== NAMES.hills) {
        // no slope spills onto flat tiles, where the far land lays roads, highways and railways
        expect(p.rise).toBe(0);
        expect(p.y).toBeCloseTo(planet.kind(gx, gy) === NAMES.ocean ? SEA_Y : LAND_Y, 5);
      }
    }
  });

  it('faces every triangle up, so the mountains are solid from outside, never seen from within', () => {
    const P = terrain.positions;
    const v = (k) => [P[k * 3], P[k * 3 + 1], P[k * 3 + 2]];
    for (let t = 0; t < terrain.index.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((n) => v(terrain.index[t + n]));
      const [u, w] = [b.map((x, i) => x - a[i]), c.map((x, i) => x - a[i])];
      expect(u[2] * w[0] - u[0] * w[2]).toBeGreaterThan(0); // the normal's y: up
    }
  });

  it('raises mountains where the planet has them, as tall as real distant ranges and no taller', () => {
    expect(all.every((p) => p.rise <= MOUNTAIN_HEIGHT)).toBe(true);
    const planet = planetAround(busiest);
    // past the drawn streets and the terrain's inner hole, so the mesh has points all round the tile's middle
    const out = (m) =>
      (Math.abs(m.dx * W) > OUTER_HALF.x || Math.abs(m.dy * H) > OUTER_HALF.z) &&
      Math.hypot(m.dx * W, m.dy * H) > TERRAIN.inner + 14;
    const tall = nearbyMountains(busiest).filter(out);
    expect(tall.length).toBeGreaterThan(0);
    let highest = 0;
    for (const m of tall) {
      const tx = m.dx * W,
        tz = m.dy * H; // the tile's middle, from the street's middle
      const around = all.filter((p) => Math.hypot(p.x - tx, p.z - tz) < 14);
      // every mountain tile rises; a thin strip of them only as a low ridge, as high as it is wide lets it
      expect(Math.max(...around.map((p) => p.rise))).toBeGreaterThan(3);
      highest = Math.max(highest, ...around.map((p) => p.rise));
    }
    expect(highest).toBeGreaterThan(40); // the wide ranges stand tall
    expect(planet).toBeTruthy();
  });

  it('shapes ranges into summits and saddles, not even domes', () => {
    const { segments } = TERRAIN;
    let summits = 0;
    all.forEach((p, k) => {
      if (p.rise < 10) return;
      const ring = Math.floor(k / segments),
        j = k % segments;
      const around = [
        all[ring * segments + ((j + 1) % segments)],
        all[ring * segments + ((j + segments - 1) % segments)],
        all[k + segments],
        all[k - segments],
      ].filter(Boolean);
      if (around.every((q) => q.rise < p.rise)) summits++;
    });
    expect(summits).toBeGreaterThan(5);
  });

  it('wears forest, rock and snow on the heights, sea and land colours on the flats', () => {
    const heights = ranged
      .slice(0, 8)
      .flatMap((k) => points(horizonTerrain(k, look)).filter((p) => p.rise > 2));
    const colours = new Set(heights.map((p) => p.c.join()));
    expect(colours.has(rgbOf(look.peakColour).join())).toBe(true); // snow on the tallest summits
    expect(colours.has(rgbOf(look.rock).join())).toBe(true);
    const desert = biomeLook('desert');
    const dry = points(horizonTerrain(busiest, desert));
    expect(dry.some((p) => p.rise > 2 && p.c.join() === rgbOf(desert.peakColour).join())).toBe(false);
  });

  it('is the same every visit, and absent where there is no planet round the street', () => {
    expect(horizonTerrain(ranged[1], look).positions).toEqual(horizonTerrain(ranged[1], look).positions);
    expect(horizonTerrain('a-street-of-its-own@gen', look)).toBeNull();
  });
});

describe('ground lift', () => {
  const mountainStreets = keys.filter((k) => streetLift(k));
  const flatStreet = keys.find((k) => !streetLift(k));

  it('lifts only streets on mountain tiles, in whole blocks, and leaves the rest (hills too) untouched', () => {
    expect(mountainStreets.length).toBeGreaterThan(0);
    expect(flatStreet).toBeDefined();
    for (const key of mountainStreets.slice(0, 10)) {
      const lift = streetLift(key);
      const f = streetFrame(key);
      const kind = planetAround(key).kind;
      lift.forEach((v, i) => {
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(MOUNTAIN_HEIGHT);
        const n = kind(f.gx0 + (i % W) + 0.5, f.gy0 + Math.floor(i / W) + 0.5);
        if (n !== NAMES.mtn) expect(v).toBe(0);
      });
    }
  });

  it('is fixed to the planet: the same ground from any street, running on unbroken across street seams', () => {
    const key = mountainStreets[0];
    const f = streetFrame(key);
    const east = key.replace(/(\d+),(\d+)$/, (_, x, y) => `${Number(x) + 1},${y}`);
    const here = streetLift(key) ?? new Int16Array(W * H),
      next = streetLift(east) ?? new Int16Array(W * H);
    for (let y = 0; y < H; y++) expect(Math.abs(here[y * W + W - 1] - next[y * W])).toBeLessThanOrEqual(6);
    for (let i = 0; i < 20; i++) {
      const [gx, gy] = [f.gx0 + i * 3.3, f.gy0 + i * 1.7];
      expect(groundLift(f.base, gx, gy)).toBe(groundLift(f.base, gx, gy));
    }
    expect(streetLift('a-street-of-its-own@gen')).toBeNull();
  });
});
