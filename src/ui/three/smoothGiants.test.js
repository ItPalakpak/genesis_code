import { describe, it, expect } from 'vitest';
import { GIANT_CUBE, GIANT_FORMS, giantSize } from '../../game/space.js';
import { giantShapes } from './smoothGiants.js';

const HEAD = 0.63; // blocks people need above the ground (solids.js HEADROOM)

// Each kind in several sizes, on its own on level ground: its foot covers the tiles round its own, people may walk on
// all the others
describe('smooth giant trees', () => {
  it('stand clear of people, inside the size of their block giant, with a trunk on their own foot', () => {
    const wrong = new Set();
    for (const kind of Object.keys(GIANT_FORMS))
      for (let n = 0; n < 12; n++) {
        const seed = `giant${n}`;
        const { height, reachCubes, foot } = giantSize(kind, seed);
        const clearTo = (x, z) => (Math.max(Math.abs(x), Math.abs(z)) <= foot + 0.5 ? -Infinity : HEAD);
        const { lit, glowing } = giantShapes({ kind, seed, giant: { dx: 0, dz: 0, foot, clearTo, sunk: 0 } });
        const shapes = [...lit, ...glowing];
        expect(shapes.length, kind).toBeGreaterThan(0);
        for (const shape of shapes) {
          const at = shape.getAttribute('position');
          for (let i = 0; i < at.count; i++) {
            const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
            if (![x, y, z].every(Number.isFinite)) wrong.add(kind + ' broken');
            if (Math.hypot(x, z) > (reachCubes + 1.5) * Math.SQRT2) wrong.add(kind + ' too wide');
            if (y > height + 2) wrong.add(kind + ' too tall');
            // a hair of a round root may lean over the edge of its foot, as the cubes' roots do
            const over = clearTo(x * GIANT_CUBE, z * GIANT_CUBE);
            const isRoot = y < 2.6 && Math.max(Math.abs(x), Math.abs(z)) * GIANT_CUBE <= foot + 0.75;
            if (y * GIANT_CUBE < over - 1e-6 && !isRoot) wrong.add(kind + ' in the way');
          }
        }
      }
    expect([...wrong]).toEqual([]);
  });
});
