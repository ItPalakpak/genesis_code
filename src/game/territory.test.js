import { describe, it, expect } from 'vitest';
import { LAYERS, mk, NAMES, W, H } from './world.js';
import { territory, claimable, claims } from './territory.js';

const views = () => LAYERS.flatMap((_, L) => Array.from({ length: 10 }, (_, i) => mk(L, `t${L}/${i}`)));

describe('territory', () => {
  it('gives every faction land, with its seat on a claimable tile it holds', () => {
    for (const v of views()) {
      const { owner, seats, share } = territory(v);
      expect(owner).toHaveLength(W * H);
      expect(seats).toHaveLength(3);
      share.forEach((s, f) => {
        expect(s).toBeGreaterThan(0);
        const seat = seats[f];
        expect(claimable(v.g[seat.y * W + seat.x])).toBe(true);
        expect(owner[seat.y * W + seat.x]).toBe(f);
      });
    }
  });

  it('counts shares that match the map and leave some land unclaimed', () => {
    let unclaimed = 0;
    for (const v of views()) {
      const { owner, share } = territory(v);
      share.forEach((s, f) => expect(s).toBeCloseTo(owner.filter((o) => o === f).length / (W * H), 10));
      unclaimed += owner.filter((o) => o < 0).length;
    }
    expect(unclaimed).toBeGreaterThan(0);
  });

  it('is the same for the same realm and differs between realms', () => {
    expect(territory(mk(1, 'a'))).toEqual(territory(mk(1, 'a')));
    expect(territory(mk(1, 'a')).owner).not.toEqual(territory(mk(1, 'b')).owner);
  });

  it("agrees with the claims the smooth map is drawn from, at every tile's middle but a seat's", () => {
    for (const v of views()) {
      const { owner, seats } = territory(v);
      const { scoreAt } = claims(v);
      v.g.forEach((cell, i) => {
        const [x, y] = [i % W, Math.floor(i / W)];
        if (!claimable(cell) || seats.some((s) => s.x === x && s.y === y)) return;
        const scores = seats.map((_, f) => scoreAt(f, x, y));
        const least = Math.min(...scores);
        if (owner[i] < 0) expect(least).toBeGreaterThan(1);
        else expect(scores[owner[i]]).toBe(least);
      });
    }
  });

  it('never claims suns or erased tiles', () => {
    const v = mk(2, 'sun-system');
    v.g = v.g.map((c, i) => (i % 7 === 0 ? { c: '#000', n: 'erased', erased: true } : c));
    const { owner } = territory(v);
    v.g.forEach((cell, i) => {
      if (cell.erased || cell.n === NAMES.sun) expect(owner[i]).toBe(-1);
    });
    expect(v.g.some((c) => c.n === NAMES.sun)).toBe(true);
  });
});
