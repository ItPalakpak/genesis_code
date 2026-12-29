import { describe, it, expect } from 'vitest';
import { gen, hs, W, H, NAMES } from './world.js';
import { GROUND } from './space.js';
import { streetLook } from './streetLook.js';
import { streetLift, roadHeightAt, mountainStreet } from './mountainRoutes.js';
import { BODY, groundHeights, streetSolids } from './solids.js';
import { alongPath } from './motion.js';
import { streetTerrain, isSoft } from './streetTerrain.js';
import { TIDE_MAX } from './tide.js';

const PARK = { n: NAMES.grass, c: '#5aa64a' };
const SEA = { n: NAMES.water, c: '#3668a8' };
const ROAD = { n: NAMES.road, c: '#4a4a52' };
const flat = (pick) => Array.from({ length: W * H }, (_, i) => pick(i % W, Math.floor(i / W)));
const terrainOf = (g, groundOf = groundHeights({ g, seed: 's' }), more = {}) =>
  streetTerrain([{ dx: 0, dy: 0, g, groundOf, ...more }], 'p1/planet/3,4');

// Streets on mountain tiles, with their terraces, as the game builds them
const mountainStreets = [];
for (let i = 0; i < 4160 && mountainStreets.length < 4; i += 11) {
  const seed = `p${1 + Math.floor(i / 1040)}/planet/${i % W},${Math.floor((i % 1040) / W)}`;
  if (!streetLift(seed)?.some((h) => h > 3)) continue;
  const look = streetLook(seed, 'earthlike', NAMES.mtn);
  const view = { L: 0, seed, look, g: mountainStreet(gen(0, seed), seed, look, true) };
  const groundOf = groundHeights(view, streetLift(seed), roadHeightAt(seed));
  mountainStreets.push({
    view,
    groundOf,
    terrain: streetTerrain([{ dx: 0, dy: 0, g: view.g, groundOf }], seed),
  });
}

describe('smooth street ground', () => {
  it('keeps level land level right up to roads and to the shore', () => {
    const g = flat((x) => (x < 10 ? PARK : x < 20 ? SEA : x < 22 ? ROAD : PARK));
    const { walkAt } = terrainOf(g);
    for (let x = 0.01; x < 9.99; x += 0.17) expect(walkAt(x, 5.3)).toBeCloseTo(GROUND, 8);
    for (let x = 22.01; x < 30; x += 0.17) expect(walkAt(x, 5.3)).toBeCloseTo(GROUND, 8);
    expect(walkAt(20.5, 5.5)).toBeNull(); // the road is not part of it
  });

  it('slopes under water inside the water tile, leaving its middle free for boats', () => {
    const g = flat((x) => (x < 10 ? PARK : SEA));
    const { heightAt, walkAt } = terrainOf(g);
    for (let y = 1; y < 20; y += 0.13) {
      expect(heightAt(10.001, y)).toBeCloseTo(GROUND, 1);
      expect(heightAt(10.35, y)).toBeLessThan(1);
      expect(walkAt(10.5, y)).toBe(1); // on the water, not the bed
      for (let x = 10; x < 13; x += 0.05)
        expect(heightAt(x + 0.05, y)).toBeLessThanOrEqual(heightAt(x, y) + 1e-9);
    }
  });

  it('has a gentle beach where sand meets the sea, which the tide covers and bares', () => {
    const SAND = { n: NAMES.sand, c: '#e0cc90', label: 'beach' };
    const { heightAt, walkAt, isBared, floatAt } = terrainOf(
      flat((x) => (x < 10 ? SAND : { ...SEA, label: 'open sea' })),
    );
    for (let y = 1; y < 20; y += 0.37) {
      const edgeAt = (level) => {
        let x = 10;
        while (heightAt(x, y) > level) x += 0.01;
        return x - 10;
      };
      expect(edgeAt(1 - TIDE_MAX) - edgeAt(1 + TIDE_MAX)).toBeGreaterThan(0.6); // tiles of sand: about 2 m
      for (let x = 10; x < 13; x += 0.05)
        expect(heightAt(x + 0.05, y)).toBeLessThanOrEqual(heightAt(x, y) + 1e-9);
      expect(isBared(10.5, y, -TIDE_MAX)).toBe(true);
      expect(isBared(10.5, y, 0)).toBe(false);
      expect([floatAt(9.5, y, 0), floatAt(10.5, y, -TIDE_MAX), floatAt(12.5, y, -TIDE_MAX)]).toEqual([
        0, 0, 1,
      ]);
      expect(walkAt(10.5, y, TIDE_MAX)).toBeCloseTo(1 + TIDE_MAX, 8);
      expect(walkAt(12.5, y, -TIDE_MAX)).toBeCloseTo(1 - TIDE_MAX, 8);
    }
  });

  it('keeps a canal at its level, sloping into the sea without a step', () => {
    const g = flat((x) => ({ ...SEA, label: x < 10 ? 'canal' : 'open sea' }));
    const { walkAt } = terrainOf(g);
    expect(walkAt(5.5, 5.5, 0.4)).toBe(1);
    expect(walkAt(15.5, 5.5, 0.4)).toBeCloseTo(1.4, 8);
    for (let x = 8; x < 13; x += 0.05)
      expect(Math.abs(walkAt(x + 0.05, 5.5, 0.4) - walkAt(x, 5.5, 0.4))).toBeLessThan(0.03);
  });

  it('tells the waves how far land is and where the sea is sheltered, the same from either street', () => {
    const sea = { ...SEA, label: 'open sea' };
    const { coastAt } = terrainOf(flat((x) => (x < 10 ? PARK : x < 30 ? sea : { ...sea, label: 'canal' })));
    expect(coastAt(10, 5)).toEqual({ far: 0, open: 1 });
    expect(coastAt(13, 5)).toEqual({ far: 3, open: 1 });
    expect(coastAt(30, 5).open).toBe(0.5); // where a canal meets the sea
    expect(coastAt(35, 5).open).toBe(0);
    const [g, east] = [flat(() => sea), flat((x) => (x < 2 ? sea : PARK))];
    const groundOf = groundHeights({ g, seed: 's' });
    const [a, b] = [[{ dx: 0, dy: 0, g }, { dx: 1, dy: 0, g: east }], [{ dx: -1, dy: 0, g }, { dx: 0, dy: 0, g: east }]] // prettier-ignore
      .map((streets) => streetTerrain(streets.map((s) => ({ ...s, groundOf })), 'p1/planet/3,4')); // prettier-ignore
    for (const x of [-3, -1, 0, 1]) expect(a.coastAt(W + x, 9)).toEqual(b.coastAt(x, 9));
    expect(b.coastAt(0, 9).far).toBe(2);
  });

  it('has no wider seams between water tiles on a beach than on a bank', () => {
    const shore = (label, land) =>
      terrainOf(flat((x, y) => (hs(`t${x},${y}`) % 3 ? { ...SEA, label } : { ...PARK, n: land })));
    const widest = ({ tileAt, heightIn }) => {
      let gap = 0;
      for (let y = 1; y < H - 1; y++)
        for (let x = 1; x < W - 2; x++) {
          const [a, b] = [tileAt(x, y), tileAt(x + 1, y)];
          if (!a.water || !b.water) continue;
          for (const v of [0.1, 0.5, 0.9])
            gap = Math.max(gap, Math.abs(heightIn(a, x + 1, y + v) - heightIn(b, x + 1, y + v)));
        }
      return gap;
    };
    expect(widest(shore('open sea', NAMES.sand))).toBeLessThanOrEqual(widest(shore('canal', NAMES.grass)));
  });

  it('passes through every tile middle at the height things stand at, with no gap between tiles', () => {
    expect(mountainStreets).toHaveLength(4);
    for (const { view, groundOf, terrain } of mountainStreets)
      view.g.forEach((cell, i) => {
        if (!isSoft(cell)) return;
        const [x, y] = [i % W, Math.floor(i / W)];
        const t = terrain.tileAt(x, y);
        if (t.land) expect(terrain.heightIn(t, x + 0.5, y + 0.5)).toBeCloseTo(groundOf[i], 8);
        const east = terrain.tileAt(x + 1, y);
        if (!t.land || !east?.land) return;
        for (const v of [0, 0.3, 0.5, 0.8, 1])
          expect(terrain.heightIn(t, x + 1, y + v)).toBeCloseTo(terrain.heightIn(east, x + 1, y + v), 8);
      });
  });

  it('is level under a fountain or a crop, and open where the ground is dug out', () => {
    const { view, groundOf } = mountainStreets[0];
    const i = view.g.findIndex(
      (c, k) => isSoft(c) && k % W > 1 && groundOf[k] !== groundOf[k - 1] && isSoft(view.g[k - 1]),
    );
    const [x, y] = [i % W, Math.floor(i / W)];
    const street = { dx: 0, dy: 0, g: view.g, groundOf };
    const padded = streetTerrain([{ ...street, pads: new Set([i]) }], view.seed);
    for (const [dx, dy] of [
      [0.15, 0.5],
      [0.85, 0.2],
      [0.5, 0.85],
    ])
      // prettier-ignore
      expect(padded.heightAt(x + dx, y + dy)).toBeCloseTo(groundOf[i], 8);
    expect(
      streetTerrain([{ ...street, shut: new Set([i]) }], view.seed).heightAt(x + 0.5, y + 0.5),
    ).toBeNull();
  });

  it('meets the next street without a step', () => {
    const g = flat((x, y) => ((x + y) % 5 ? PARK : SEA));
    const groundOf = groundHeights({ g, seed: 's' });
    const { heightAt } = streetTerrain([{ dx: 0, dy: 0, g, groundOf }, { dx: 1, dy: 0, g, groundOf }], 'p1/planet/3,4'); // prettier-ignore
    for (let y = 0.5; y < H; y += 1) expect(heightAt(W - 1e-6, y)).toBeCloseTo(heightAt(W + 1e-6, y), 2);
  });
});

describe('walking on the smooth slopes', () => {
  // Not quite never: the ways are worked out on the tiles' own heights (solids.js), so on a steep wild slope someone may
  // brush a bush at the edge of the next tile.
  it('takes almost nobody (under 1 step in 100) against a trunk or bush', () => {
    let steps = 0,
      hits = 0;
    for (const { view, terrain } of mountainStreets) {
      const solids = streetSolids(view, null);
      for (let i = 0; i < view.g.length; i += 3)
        for (const j of [i + 1, i + W]) {
          if (j >= view.g.length || (j === i + 1 && j % W === 0)) continue;
          if (![i, j].every((k) => isSoft(view.g[k]) && view.g[k].n !== NAMES.water)) continue;
          if (Math.abs(solids.standing(i) - solids.standing(j)) >= 3) continue; // a cliff: walkers go round
          if (!solids.spot(i) || !solids.spot(j)) continue; // a trunk fills the tile: nobody walks onto it
          const path = solids.canPass(i, j) && solids.route(i, j)?.path;
          if (!path) continue;
          steps++;
          const isHit = Array.from({ length: 11 }, (_, k) => alongPath(path, k / 10)).some(([x, z]) => {
            const feet = terrain.walkAt(x, z);
            return feet !== null && solids.touches(x, z, feet, feet + BODY.tall, true);
          });
          if (isHit) hits++;
        }
    }
    expect(steps).toBeGreaterThan(300);
    expect(hits / steps).toBeLessThan(0.01);
  });
});
