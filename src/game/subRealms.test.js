import { describe, it, expect, beforeEach } from 'vitest';
import { gen, rng, hs, W, H, MAX_BODIES, keyP } from './world.js';
import {
  heldBy,
  heldIn,
  stepBy,
  stepAt,
  randomIndex,
  readPlace,
  sayCount,
  grouped,
  childWord,
  indexOf,
} from './subRealms.js';
import { parseKey, realmKey, realmName, manyHere, manyIn } from './realms.js';
import { state, hero } from './state.js';
import { zoomIn, zoomOut, browse, browseTo, browseRandom, manyHere as manyHereNow } from './actions.js';
import { snapshot, restore } from './save.js';
import { homeSteps } from './beyondMap.js';

const START = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 23, y: 12 },
];
const reset = () => {
  state.root = 'root';
  state.path = START.map((s) => ({ ...s }));
  state.views = {};
  state.realms = {};
  state.cosmoses = {};
  state.multiverses = ['root'];
  state.controlled = null;
  state.view = null;
  hero.at = { root: 'root', path: START.map((s) => ({ ...s })) };
};

describe('how many realms a tile holds', () => {
  const totals = (L, seed) => heldIn(L, gen(L, seed), seed, W);
  it('holds thousands to quintillions at every level, the number not fixed by the level', () => {
    for (const L of [3, 4, 5, 6, 9, 16, 24]) {
      const all = [];
      for (let i = 0; i < 120; i++) all.push(totals(L, `size${L}:${i}`));
      for (const n of all) expect(n >= 1000n && n < 10n ** 20n).toBe(true);
      expect(all.some((n) => n < 10n ** 6n)).toBe(true); // some only thousands
      expect(all.some((n) => n > 10n ** 15n)).toBe(true); // some quadrillions or more
    }
  });
  it('is the same every time and differs from tile to tile', () => {
    const g = gen(3, 'root-galaxy');
    expect(heldBy(3, g[0], 'root-galaxy', 0, 0)).toBe(heldBy(3, g[0], 'root-galaxy', 0, 0));
    const counts = new Set(g.slice(0, 40).map((c, x) => heldBy(3, c, 'root-galaxy', x, 0)));
    expect(counts.size).toBeGreaterThan(30);
  });
  it('holds nothing in a sun or a closed tile, one realm below the Galaxy and in a hidden realm', () => {
    expect(heldBy(3, { n: 'sun' }, 's', 0, 0)).toBe(0n);
    expect(heldBy(4, { n: 'cosmic void', closed: true }, 's', 0, 0)).toBe(0n);
    expect(heldBy(2, { n: 'planet' }, 's', 0, 0)).toBe(1n);
    expect(heldBy(1, { n: 'forest' }, 's', 0, 0)).toBe(1n);
    expect(heldBy(3, { n: 'hidden star', kind: 'secret', secret: true }, 's', 0, 0)).toBe(1n);
  });
  it('rolls each level past the Multiverse up to the Megaverses its own size too', () => {
    const steps = homeSteps('root');
    const sizes = steps.map((_, d) => manyIn(state, '^root', steps.slice(0, d)).count);
    for (const n of sizes) expect(n >= 1000n && n < 10n ** 20n).toBe(true);
    expect(new Set(sizes.map((n) => n.toString().length)).size).toBeGreaterThan(5);
  });
});

describe('numbers', () => {
  it('says them as people do', () => {
    expect(sayCount(184_000_000_000n)).toBe('184 billion');
    expect(sayCount(3_680_000_000_000_000n)).toBe('3.68 quadrillion');
    expect(sayCount(5_112_334_001n)).toBe('5.11 billion');
    expect(sayCount(999_999n)).toBe('999,999');
    expect(sayCount(10n ** 72n)).toBe('1 trevigintillion');
    expect(grouped(3482110002n)).toBe('3,482,110,002');
  });
  it('reads a typed place from 1, and refuses one outside the tile', () => {
    expect(readPlace('1', 10n)).toBe(0n);
    expect(readPlace('3,482', 10000n)).toBe(3481n);
    expect(readPlace('0', 10n)).toBe(null);
    expect(readPlace('11', 10n)).toBe(null);
    expect(readPlace('abc', 10n)).toBe(null);
  });
  it('steps round the tile and picks any place at random', () => {
    expect(stepBy({ x: 1, y: 2 }, -1, 5n)).toEqual({ x: 1, y: 2, k: '4' });
    expect(stepBy({ x: 1, y: 2, k: '4' }, 1, 5n)).toEqual({ x: 1, y: 2 });
    expect(stepAt({ x: 1, y: 2, k: '4', n: 'star' }, 0n)).toEqual({ x: 1, y: 2, n: 'star' });
    const r = rng(hs('pick'));
    for (let i = 0; i < 50; i++) {
      const n = randomIndex(10n ** 40n, r);
      expect(n >= 0n && n < 10n ** 40n).toBe(true);
    }
  });
  it('names what a map holds', () => {
    expect(childWord(3)).toBe('star systems');
    expect(childWord(4)).toBe('galaxies');
    expect(childWord(5, false)).toBe('universe');
    expect(childWord(7)).toBe('Realities');
    expect(childWord(9)).toBe('Havens of Extremity');
  });
});

describe('keys', () => {
  it('leave the first realm of a tile as it always was, and name the others', () => {
    expect(keyP(START)).toBe('12,8/25,14/19,9/23,12');
    const path = [
      { x: 12, y: 8, k: '4430000000000' },
      { x: 3, y: 4 },
    ];
    const key = realmKey('mv2', path);
    expect(key).toBe('mv2:12,8§4430000000000/3,4');
    expect(parseKey(key)).toEqual({ root: 'mv2', path });
    expect(parseKey('12,8/25,14/19,9/23,12/1,2~3,4').path.at(-1)).toEqual({ x: 1, y: 2, i: 3, j: 4 });
  });
  it('give every realm of a tile its own name and map', () => {
    const a = [
      { x: 12, y: 8 },
      { x: 25, y: 14 },
    ];
    const b = [
      { x: 12, y: 8 },
      { x: 25, y: 14, k: '77' },
    ];
    expect(realmName(state, 'root', a)).not.toBe(realmName(state, 'root', b));
    expect(realmName(state, 'root', b)).toBe(realmName(state, 'root', b));
    expect(gen(3, realmKey('root', b))).not.toEqual(gen(3, realmKey('root', a)));
  });
});

describe('star systems', () => {
  it('hold at most 100 bodies round one giant sun, and keep the planets of their four first orbits', () => {
    let most = 0;
    for (let i = 0; i < 400; i++) {
      const seed = 'system' + i;
      const g = gen(2, seed);
      const off = (j) => Math.hypot((j % W) - 20, (Math.floor(j / W) - 13) / 0.7) > 2.2;
      const bodies = g.filter((c, j) => c.n === 'planet' || (c.n === 'sun' && off(j))).length;
      most = Math.max(most, bodies);
      expect(bodies).toBeLessThanOrEqual(MAX_BODIES);
      expect(g[13 * W + 20].n).toBe('sun');
      // the planets of the old four orbits
      const r = rng(hs(seed));
      for (const q of [5, 8, 11, 14])
        if (r() < 0.85) {
          const a = r() * 6.28;
          const [x, y] = [Math.round(20 + q * Math.cos(a)), Math.round(13 + q * 0.7 * Math.sin(a))];
          if (y >= 0 && y < H) expect(g[y * W + x].n).toBe('planet');
        }
    }
    expect(most).toBeGreaterThan(80);
  });
});

describe('moving among the realms of a tile', () => {
  beforeEach(reset);
  it('goes on, back, to a number and at random, and forgets the realm left behind', () => {
    zoomOut();
    zoomOut(); // a galaxy, in a tile of its universe
    const first = state.view.name;
    const many = manyHereNow();
    expect(many.count > 1n).toBe(true);
    expect(many.index).toBe(0n);
    hero.at = { root: 'root', path: [] }; // Aren is elsewhere
    const line = browse(1);
    expect(line).toContain('No. 2 of');
    expect(state.path.at(-1).k).toBe('1');
    expect(state.view.name).not.toBe(first);
    expect(Object.keys(state.views).some((k) => k === '12,8/25,14')).toBe(false); // the one left behind
    browse(-1);
    expect(state.view.name).toBe(first);
    expect(state.path.at(-1).k).toBeUndefined();
    expect(browseTo('0')).toContain('no such galaxy');
    browseTo(grouped(many.count));
    expect(indexOf(state.path.at(-1))).toBe(many.count - 1n);
    browseRandom();
    expect(indexOf(state.path.at(-1)) < many.count).toBe(true);
    zoomIn();
    expect(state.path.length).toBe(3);
    expect(manyHere(state, state.root, state.path).count > 1n).toBe(true);
  });
  it('keeps the realm Aren is in', () => {
    zoomOut();
    zoomOut();
    hero.at = { root: 'root', path: state.path.slice() };
    browse(1);
    expect(Object.keys(state.views)).toContain('12,8/25,14');
  });
  it('moves from a multiverse to the others of its Reality tile, and back to the same one', () => {
    state.path = [];
    const home = realmName(state, 'root', []);
    browse(3);
    expect(state.root).toMatch(/^c/);
    expect(state.cosmoses[state.root].steps.at(-1).k).toBe('3');
    const other = state.root;
    browse(-3);
    expect(state.root).toBe('root');
    expect(realmName(state, 'root', [])).toBe(home);
    expect(state.cosmoses[other]).toBeUndefined(); // nothing of it was kept
  });
  it('saves and loads where you are among them', () => {
    zoomOut();
    browse(5);
    const data = JSON.parse(JSON.stringify(snapshot(state, hero)));
    expect(data.path.at(-1).k).toBe('5');
    const back = restore(data);
    expect(back.path.at(-1).k).toBe('5');
    expect(back.path.length).toBe(3);
  });
  it('refuses a save with another realm of a tile where a tile holds only one', () => {
    const data = JSON.parse(JSON.stringify(snapshot(state, hero)));
    data.path[3].k = '2'; // a planet of a star system
    expect(() => restore(data)).toThrow(/\.k must be/);
  });
});
