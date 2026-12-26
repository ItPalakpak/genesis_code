import { describe, it, expect } from 'vitest';
import { gen, W, NAMES, streetFrame, cityStreetAt } from './world.js';
import { addFields, fieldBoxes, fieldTile, CROPS, CROPS_BY_BIOME, FIELD_MAX } from './fields.js';
import { biomeLook } from './space.js';

const KEYS = Array.from({ length: 60 }, (_, i) => `road/planet/${(i * 7) % 40},${3 + (i % 20)}`);
const fieldsOf = (g) => {
  // each field is a rectangle of one crop and direction: find them by flood over equal neighbours
  const seen = new Set();
  const out = [];
  g.forEach((cell, i) => {
    if (!cell.crop || seen.has(i)) return;
    const stack = [i];
    const tiles = [];
    seen.add(i);
    while (stack.length) {
      const j = stack.pop();
      tiles.push(j);
      const x = j % W;
      for (const k of [j - 1, j + 1, j - W, j + W]) {
        if (k < 0 || k >= g.length || seen.has(k)) continue;
        if ((k === j - 1 && x === 0) || (k === j + 1 && x === W - 1)) continue;
        if (g[k].crop === cell.crop && g[k].cropDir === cell.cropDir) {
          seen.add(k);
          stack.push(k);
        }
      }
    }
    const xs = tiles.map((t) => t % W),
      ys = tiles.map((t) => Math.floor(t / W));
    out.push({
      crop: cell.crop,
      w: Math.max(...xs) - Math.min(...xs) + 1,
      h: Math.max(...ys) - Math.min(...ys) + 1,
    });
  });
  return out;
};

describe('crop fields', () => {
  const look = biomeLook('temperate');
  const results = KEYS.map((key) => {
    const g = gen(0, key);
    return { key, g, dressed: addFields(g, key, look) };
  });

  it("lay fields of the biome's crops only on open park land, changing nothing else", () => {
    let fields = 0;
    for (const { g, dressed } of results)
      dressed.forEach((cell, i) => {
        if (!cell.crop) return expect(cell).toBe(g[i]);
        fields++;
        expect(g[i].n).toBe(NAMES.grass);
        expect(g[i].label).toBeUndefined();
        expect(cell.n).toBe(NAMES.grass); // still walkable park
        expect(CROPS_BY_BIOME.temperate).toContain(cell.crop);
        expect(cell.label).toBe(CROPS[cell.crop].label);
      });
    expect(fields).toBeGreaterThan(0);
  });

  it('come in many sizes, from 2 × 2 up to the largest', () => {
    const fields = results.flatMap(({ dressed }) => fieldsOf(dressed));
    expect(new Set(fields.map((f) => f.w + 'x' + f.h)).size).toBeGreaterThan(5);
    expect(new Set(fields.map((f) => f.crop)).size).toBeGreaterThan(3);
    for (const f of fields) {
      expect(Math.min(f.w, f.h)).toBeGreaterThanOrEqual(2);
      expect(f.w).toBeLessThanOrEqual(FIELD_MAX.w * 2); // two touching fields of one crop can read as one
    }
  });

  it('stay out of city streets and lands that grow nothing, and are the same every visit', () => {
    for (const { key, g, dressed } of results) {
      const f = streetFrame(key);
      if (cityStreetAt(f.base, f.gx0 + W / 2, f.gy0 + g.length / W / 2)) expect(dressed).toBe(g);
    }
    for (const biome of ['snowy', 'volcanic', 'toxic']) {
      const g = gen(0, KEYS[0]);
      expect(addFields(g, KEYS[0], biomeLook(biome))).toBe(g);
    }
    expect(addFields(gen(0, KEYS[1]), KEYS[1], look)).toEqual(results[1].dressed);
  });

  it('leave a lane beside the rows and the pavement of a road free', () => {
    const g = Array.from({ length: W * 3 }, () => ({ n: NAMES.grass, crop: 'wheat', cropDir: 'x' }));
    const lane = fieldTile(g, 5, 1, 'k');
    expect(lane.length).toBeGreaterThan(0);
    for (const b of lane) expect(b.z + b.d / 2).toBeLessThanOrEqual(0.65);
    g[1 * W + 6] = { n: NAMES.road };
    for (const b of fieldTile(g, 5, 1, 'k')) expect(b.x + b.w / 2).toBeLessThanOrEqual(0.5);
  });

  it('grow every crop as boxes inside its tile', () => {
    for (const crop of Object.keys(CROPS)) {
      const boxes = fieldBoxes(crop, 'k:3,4');
      expect(boxes.length).toBeGreaterThan(0);
      for (const b of boxes) {
        expect(b.u - b.wu / 2).toBeGreaterThanOrEqual(0);
        expect(b.u + b.wu / 2).toBeLessThanOrEqual(1);
        expect(b.v - b.wv / 2).toBeGreaterThanOrEqual(0);
        expect(b.v + b.wv / 2).toBeLessThanOrEqual(1);
        expect(b.y + b.h).toBeLessThan(1); // under a storey
      }
    }
  });
});
