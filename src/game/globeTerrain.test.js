import { describe, it, expect } from 'vitest';
import { W, H, NAMES, gen } from './world.js';
import { withPeaks, globeUp, globeSurface, planetHeight } from './space.js';
import { PLANET_TYPES } from './planetTypes.js';
import { SEA_LEVEL, globeGrid, globeTerrain, globeTile, layerRadius } from './globeTerrain.js';

const SEEDS = ['p1', 'p2', '20,13/20,13/20,13/20,13'];
const planet = (seed) => withPeaks(gen(1, seed), seed);
const eachTile = (visit) => {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) visit(x, y);
};

describe('smooth planet ground', () => {
  it('stands at every tile centre exactly where the block globe does, with the sea over ocean tiles', () => {
    for (const seed of SEEDS) {
      const g = planet(seed);
      const { heightAt, tileTop } = globeTerrain(g, seed);
      eachTile((x, y) => {
        const cell = g[y * W + x];
        const h = heightAt(x, y);
        expect(tileTop(x, y)).toBeCloseTo(Math.max(h, SEA_LEVEL), 8);
        if (y < 3 || y >= H - 3) return; // evened out by the poles
        if (cell.n === NAMES.ocean) expect(h).toBeLessThan(SEA_LEVEL);
        else expect(layerRadius(h)).toBeCloseTo(globeSurface(cell), 8);
      });
      expect(layerRadius(SEA_LEVEL)).toBeCloseTo(globeSurface({ n: NAMES.ocean }), 10);
    }
  });

  it('joins up round the back and meets at one height at each pole', () => {
    const { heightAt } = globeTerrain(planet('p1'), 'p1');
    for (let y = 0; y < H; y += 0.37) expect(heightAt(W - 0.3, y)).toBeCloseTo(heightAt(-0.3, y), 8);
    for (const pole of [-0.5, H - 0.5])
      for (let x = 0; x < W; x += 3.3) expect(heightAt(x, pole)).toBeCloseTo(heightAt(0, pole), 8);
  });

  it('has no sudden steps', () => {
    const { heightAt } = globeTerrain(planet('p2'), 'p2');
    for (let y = -0.5; y < H - 0.51; y += 0.23)
      for (let x = 0; x < W; x += 0.29)
        expect(Math.abs(heightAt(x + 0.001, y) - heightAt(x, y))).toBeLessThan(0.1);
  });

  it('leaves no puddles inland and no islets in the open sea', () => {
    const land = Array.from({ length: W * H }, (_, i) => ({ n: i % 7 ? NAMES.sand : NAMES.mtn, h: 13 }));
    const sea = land.map(() => ({ n: NAMES.ocean }));
    const [dry, wet] = [globeTerrain(land, 's'), globeTerrain(sea, 's')];
    for (let y = -0.5; y <= H - 0.5; y += 0.31)
      for (let x = 0; x < W; x += 0.31) {
        expect(dry.heightAt(x, y)).toBeGreaterThan(SEA_LEVEL);
        expect(wet.heightAt(x, y)).toBeLessThan(SEA_LEVEL);
      }
  });

  it('levels the ground under a built-on tile', () => {
    const g = planet('p1');
    const i = g.findIndex((c, k) => c.n === NAMES.hills && k > 3 * W);
    const [x, y] = [i % W, Math.floor(i / W)];
    const { heightAt } = globeTerrain(g, 'p1', new Set([i]));
    for (const [a, b] of [
      [-0.3, -0.3],
      [0.3, 0.2],
      [0, 0.35],
    ])
      // prettier-ignore
      expect(heightAt(x + a, y + b)).toBeCloseTo(planetHeight(g[i]), 8);
  });

  it('gives beaches, snow on high peaks and the tile colour elsewhere', () => {
    const { colours } = PLANET_TYPES.earthlike;
    const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    const g = Array.from({ length: W * H }, () => ({ n: NAMES.mtn, c: '#888888', h: 13 }));
    const colourAt = globeTerrain(g, 's').painter(colours, rgb);
    const near = (h, c) => colourAt(5, 13, h).forEach((v, i) => expect(v).toBeCloseTo(rgb(c)[i]));
    near(12.9, colours[NAMES.ice][0]);
    near(5, '#888888');
    near(SEA_LEVEL, colours[NAMES.sand][0]);
  });

  it('keeps a lone tile of another kind in its own colour', () => {
    const { colours } = PLANET_TYPES.earthlike;
    const g = Array.from({ length: W * H }, () => ({ n: NAMES.forest, c: '#000000' }));
    g[13 * W + 5] = { n: NAMES.hills, c: '#ffffff' };
    const rgb = (c) => [parseInt(c.slice(1, 3), 16) / 255, 0, 0];
    expect(globeTerrain(g, 's').painter(colours, rgb)(5, 13, 4)[0]).toBeGreaterThan(0.8);
  });
});

describe('globeTile', () => {
  it('finds the tile under any point above it', () => {
    eachTile((x, y) => {
      const up = globeUp(x, y);
      expect(globeTile({ x: up.x * 9, y: up.y * 9, z: up.z * 9 })).toEqual({ x, y });
    });
  });
  it('stays on the map at the poles', () => {
    expect(globeTile({ x: 0, y: 5, z: 0 }).y).toBe(0);
    expect(globeTile({ x: 0, y: -5, z: 0 }).y).toBe(H - 1);
  });
});

describe('globeGrid', () => {
  it('is closed (every edge has two sides) and faces outward', () => {
    const { spots, index } = globeGrid(2);
    const edges = new Map();
    const at = spots.map(({ x, y }) => globeUp(x, y));
    for (let i = 0; i < index.length; i += 3) {
      const t = index.slice(i, i + 3);
      t.forEach((a, k) => edges.set(`${a},${t[(k + 1) % 3]}`, true));
      const [a, b, c] = t.map((k) => at[k]);
      const [p, q] = [b, c].map((v) => [v.x - a.x, v.y - a.y, v.z - a.z]);
      const n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
      expect(n[0] * a.x + n[1] * a.y + n[2] * a.z).toBeGreaterThan(0);
    }
    for (const e of edges.keys()) expect(edges.has(e.split(',').reverse().join(','))).toBe(true);
  });
  it('has a corner at every tile centre', () => {
    const centres = new Set(globeGrid().spots.map((s) => `${s.x},${s.y}`));
    eachTile((x, y) => expect(centres.has(`${x},${y}`)).toBe(true));
  });
});
