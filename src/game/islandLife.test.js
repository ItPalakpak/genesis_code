import { describe, it, expect } from 'vitest';
import { skyIslands, dressSkyIsland } from './skyIslands.js';
import { islandLife, carAt, walkerAt, flyerAt, animalAt, BEAT } from './islandLife.js';
import { CELL } from './islandLand.js';
import { VEHICLES } from './traffic.js';
import { SKY_VEHICLES } from './skyTraffic.js';
import { ANIMALS } from './animals.js';
import { streetLook } from './streetLook.js';
import { NAMES } from './world.js';

const look = streetLook('d', 'earthlike', NAMES.hills);
const isles = ['s1', 's2', 's3', 's4'].map((k) => skyIslands(k, 'jungle')[0]);
const lifeOf = (isle, civ) => {
  const dressed = dressSkyIsland(isle, look, civ);
  return { ...islandLife(isle.seed, dressed, look, civ), dressed };
};
const lives = isles.flatMap((isle) => [0, 1, 3, 5].map((civ) => lifeOf(isle, civ)));

// Whether two turned rectangles { x, z, yaw, l, w } touch (separating axes).
function touch(a, b) {
  const axes = [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2];
  const half = ({ yaw, l, w }, axis) =>
    (Math.abs(Math.cos(yaw - axis)) * l + Math.abs(Math.sin(yaw - axis)) * w) / 2;
  return axes.every((axis) => {
    const gap = Math.abs((a.x - b.x) * Math.cos(axis) + (a.z - b.z) * Math.sin(axis));
    return gap < half(a, axis) + half(b, axis);
  });
}
// The pairs that touch, looking only at neighbours.
function crashes(list) {
  const squares = Map.groupBy(list, (v) => Math.floor(v.x / 8) + ',' + Math.floor(v.z / 8));
  let count = 0;
  for (const v of list)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const o of squares.get(Math.floor(v.x / 8) + i + ',' + (Math.floor(v.z / 8) + j)) ?? [])
          if (o.id > v.id && touch(v, o)) count++;
  return count;
}
// Whether a place lies in a flat shape of corners [x, z].
const isInside = (points, { x, z }) =>
  points.reduce((is, [x1, z1], i) => {
    const [x2, z2] = points[(i + 1) % points.length];
    return z1 > z !== z2 > z && x < x1 + ((z - z1) * (x2 - x1)) / (z2 - z1) ? !is : is;
  }, false);
const carsAt = ({ cars }, t) =>
  cars.map((car, id) => ({
    id,
    ...carAt(car, t),
    l: VEHICLES[car.type].size[0],
    w: VEHICLES[car.type].size[2],
  }));

describe('cars on a sky island', () => {
  it('drive on every civilized island, and none on a natural one', () => {
    for (const life of lives) expect(life.cars.length).toBeGreaterThan(20);
    expect(lifeOf(isles[0], null).cars).toHaveLength(0);
  });

  it('never touch one another, straight on or turning', () => {
    // every junction repeats its beat, but who is there changes from beat to beat
    for (const life of lives)
      for (let t = 0; t < BEAT * 6; t += 0.13) expect(crashes(carsAt(life, t))).toBe(0);
  });

  it('stay on the asphalt, well inside the island', () => {
    for (const life of lives) {
      const { roads } = life.dressed.land;
      const curves = life.dressed.flats.filter((f) => f.level === 2 && f.points);
      const strips = roads.map(({ a, b, dir, width }) => {
        const [x, z] = [(a - 0.5) * CELL, (b - 0.5) * CELL];
        const h = width / 2;
        return dir === 1 ? [x - h, x + CELL + h, z - h, z + h] : [x - h, x + h, z - h, z + CELL + h];
      });
      for (const { x, z } of carsAt(life, 7.3))
        expect(
          strips.some(([x0, x1, z0, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1) || curves.some((f) => isInside(f.points, { x, z })), // prettier-ignore
        ).toBe(true);
    }
  });

  it('move on smoothly: no jumps, no spinning round, round after round', () => {
    const step = 0.05;
    for (const car of lives[2].cars.slice(0, 80))
      for (let t = 0; t < 60; t += step) {
        const [a, b] = [carAt(car, t), carAt(car, t + step)];
        expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(0.45);
        // and nobody rolls back to keep the timetable
        expect((b.x - a.x) * Math.cos(a.yaw) + (b.z - a.z) * Math.sin(a.yaw)).toBeGreaterThan(-1e-6);
        const turn = Math.abs(Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)));
        expect(turn).toBeLessThan(0.35);
      }
  });
});

describe('people on a sky island', () => {
  it('keep to the pavement: never on a road, never in a building', () => {
    for (const life of lives) {
      const { flats, boxes } = life.dressed;
      const roads = flats.filter((f) => f.level === 2);
      const walls = boxes.filter((b) => b.part === 'building' && b.y - b.sy / 2 < 1);
      const near = (list) => Map.groupBy(list, (f) => Math.round(f.x / 32) + ',' + Math.round(f.z / 32));
      const [roadsBy, wallsBy] = [near(roads), near(walls)];
      const around = (by, x, z) =>
        [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => by.get(Math.round(x / 32) + i + ',' + (Math.round(z / 32) + j)) ?? [])); // prettier-ignore
      const isIn = ({ x, z, sx, sz, points }, p) =>
        points ? isInside(points, p) : Math.abs(p.x - x) < sx / 2 && Math.abs(p.z - z) < sz / 2;
      for (const walk of life.walks)
        for (const person of walk.people) {
          const p = walkerAt(walk, person, 11);
          expect(around(roadsBy, p.x, p.z).some((f) => isIn(f, p))).toBe(false);
          expect(around(wallsBy, p.x, p.z).some((f) => isIn(f, p))).toBe(false);
        }
    }
  });

  it('are out in number where there is a town', () => {
    for (const life of lives)
      expect(life.walks.reduce((sum, w) => sum + w.people.length, 0)).toBeGreaterThan(20);
  });
});

describe('flying cars and herds', () => {
  it('fly from Type II on, over every roof, clear of one another', () => {
    expect(lifeOf(isles[0], 1).flyers).toHaveLength(0);
    const life = lifeOf(isles[1], 5);
    const roof = Math.max(...life.dressed.boxes.map((b) => b.y + b.sy / 2));
    for (let t = 0; t < 40; t += 0.5) {
      const list = life.flyers.map((v, id) => ({ id, ...flyerAt(v, t), l: SKY_VEHICLES[v.type].size[0], w: SKY_VEHICLES[v.type].size[2] })); // prettier-ignore
      for (const v of list) expect(v.y).toBeGreaterThan(roof);
      for (const level of Map.groupBy(list, (v) => v.y).values()) expect(crashes(level)).toBe(0);
    }
  });

  it('fly on without a jump', () => {
    for (const v of lifeOf(isles[1], 3).flyers)
      for (let t = 0; t < 120; t += 0.1) {
        const [a, b] = [flyerAt(v, t), flyerAt(v, t + 0.1)];
        expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(0.9);
      }
  });

  it("graze natural islands with the biome's animals, none walking into another", () => {
    const { animals } = lifeOf(isles[1], null);
    expect(animals.length).toBeGreaterThan(5);
    for (let t = 0; t < 30; t += 1) {
      const at = animals.map((a) => ({ ...animalAt(a, t), reach: ANIMALS[a.kind].reach }));
      at.forEach((a, i) => {
        for (const b of at.slice(i + 1))
          expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(a.reach + 0.05);
      });
    }
  });
});

describe('winding roads on a sky island', () => {
  it('carry cars round their curves, off the old straight line', () => {
    let off = 0;
    for (const life of lives) {
      const { winds } = life.dressed.land;
      for (const car of life.cars)
        for (let t = 0; t < BEAT * 8; t += BEAT / 2) {
          const { x, z } = carAt(car, t);
          for (const w of winds) {
            const [u, v] = w.axis === 'x' ? [x, z - w.at] : [z, x - w.at];
            if (u > w.a0 && u < w.a1 && Math.abs(v) > 3 && Math.abs(v) < Math.abs(w.aside) + 3) off++;
          }
        }
    }
    expect(off).toBeGreaterThan(20);
  });

  it('keep trees, woods and farms off them', () => {
    for (const life of lives) {
      const { land, plants, boxes } = life.dressed;
      for (const p of plants) expect(land.isOnWinding(p.x, p.z, 0.5, 0.5)).toBe(false);
      for (const b of boxes)
        if (b.part === 'woods' || b.part === 'building') expect(land.isOnWinding(b.x, b.z, b.sx / 2 - 0.05, b.sz / 2 - 0.05)).toBe(false); // prettier-ignore
    }
  });
});
