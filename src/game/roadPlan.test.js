import { describe, expect, it } from 'vitest';
import { SQUARE, planSquare } from './roadPlan.js';

const country = () => false;
const town = () => true;
const plan = (n, inTown = country, isKept = () => false) => planSquare({ seed: `plan${n}`, inTown, isKept });
const PLANS = Array.from({ length: 60 }, (_, n) => plan(n, n % 3 ? country : town));

// The arms at junction (x, y) of a square, the main roads round it left out.
const isOpen = (p, axis, road, m) =>
  road > 0 && road < SQUARE && m >= 0 && m < SQUARE && p[axis][road * SQUARE + m];
const armsOf = (p, x, y) =>
  [isOpen(p, 'x', x, y - 1), isOpen(p, 'x', x, y), isOpen(p, 'y', y, x - 1), isOpen(p, 'y', y, x)].map(
    Boolean,
  );
const inside = Array.from({ length: SQUARE - 1 }, (_, k) => k + 1).flatMap((y) =>
  Array.from({ length: SQUARE - 1 }, (_, k) => [k + 1, y]),
);
const share = (p) =>
  (p.x.reduce((a, b) => a + b) + p.y.reduce((a, b) => a + b)) / (2 * (SQUARE - 1) * SQUARE);

describe('planSquare', () => {
  it('leaves no road ending between junctions', () => {
    for (const p of PLANS)
      for (const [x, y] of inside) expect(armsOf(p, x, y).filter(Boolean).length).not.toBe(1);
  });

  it('leaves no road cut off from the main roads', () => {
    for (const p of PLANS) {
      const seen = new Set();
      const open = [];
      for (let k = 0; k <= SQUARE; k++) open.push([k, 0], [k, SQUARE], [0, k], [SQUARE, k]);
      while (open.length) {
        const [x, y] = open.pop();
        if (seen.has(`${x},${y}`)) continue;
        seen.add(`${x},${y}`);
        const [n, s, w, e] = armsOf(p, x, y);
        if (n) open.push([x, y - 1]);
        if (s) open.push([x, y + 1]);
        if (w) open.push([x - 1, y]);
        if (e) open.push([x + 1, y]);
      }
      for (const [x, y] of inside)
        if (armsOf(p, x, y).some(Boolean)) expect(seen.has(`${x},${y}`)).toBe(true);
    }
  });

  it('has few roads in the country and most of them in town, with gaps in both', () => {
    for (const [n, p] of PLANS.entries()) {
      if (n % 3) expect(share(p)).toBeLessThan(0.45);
      else expect(share(p)).toBeGreaterThan(0.6);
      expect(share(p)).toBeLessThan(0.95);
      expect(share(p)).toBeGreaterThan(0);
    }
  });

  it('makes bends, Ts, crossings and roads that run on alone', () => {
    const count = { bend: 0, alone: 0, tee: 0, cross: 0 };
    for (const p of PLANS)
      for (const [x, y] of inside) {
        const [n, s, w, e] = armsOf(p, x, y);
        const arms = [n, s, w, e].filter(Boolean).length;
        if (arms === 2) count[n === s ? 'alone' : 'bend']++;
        if (arms === 3) count.tee++;
        if (arms === 4) count.cross++;
      }
    for (const [kind, n] of Object.entries(count)) expect(n, kind).toBeGreaterThan(40);
  });

  it('keeps the roads it must, and plans the same square the same way', () => {
    const isKept = (axis, road) => axis === 'y' && road === 4;
    for (let n = 0; n < 20; n++) {
      const p = plan(n, country, isKept);
      for (let m = 0; m < SQUARE; m++) expect(p.y[4 * SQUARE + m]).toBe(1);
      expect(plan(n, country, isKept)).toEqual(p);
    }
  });
});
