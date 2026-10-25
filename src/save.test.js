import { describe, it, expect } from 'vitest';
import { snapshot, restore, SAVE_VERSION } from './save.js';
import { keyP, mk } from './world.js';

// Same starting path as main.js.
const startPath = () => [{ x: 12, y: 8, n: 'universe' }, { x: 25, y: 14, n: 'galaxy cluster' }, { x: 19, y: 9, n: 'star' }, { x: 23, y: 12, n: 'planet' }];
const hero = () => ({ name: 'Aren the Wanderer', t: 10, x: 20, y: 13, st: { pow: 60, spd: 55, dur: 50, int: 70, cha: 65 } });

function playedState() {
  const path = startPath(), key = keyP(path), views = { root: mk(5, 'root'), [key]: mk(1, key) };
  Object.assign(views[key].npcs[0], { x: 3, y: 4, t: 20, rel: -2, tx: 5, ty: 6 });
  views[key].npcs[0].st.pow = 99;
  return { path, hero: { ...hero(), t: 14, x: 7, y: 9 }, views, key };
}

const roundTrip = s => restore(JSON.parse(JSON.stringify(snapshot(s.path, s.hero, s.views))));
const validSave = () => { const s = playedState(); return JSON.parse(JSON.stringify(snapshot(s.path, s.hero, s.views))); };

describe('snapshot and restore', () => {
  it('round-trips path, hero and changed characters through JSON', () => {
    const s = playedState(), r = roundTrip(s);
    expect(r.path.map(({ x, y }) => ({ x, y }))).toEqual(startPath().map(({ x, y }) => ({ x, y })));
    // The labels hard-coded in main.js's start path don't match steps 2-4 (cosmic void / nebula / deep space);
    // they are never shown, and restore recomputes them from the real maps.
    expect(r.path.map(p => p.n)).toEqual(['universe', 'cosmic void', 'nebula', 'deep space']);
    expect(r.hero).toEqual({ x: 7, y: 9, t: 14, st: s.hero.st });
    expect(r.views[s.key].npcs).toEqual(s.views[s.key].npcs);
    expect(r.views.root).toEqual(mk(5, 'root'));
  });

  it('recomputes path tile names instead of trusting the file', () => {
    const data = validSave();
    data.path[0].n = '<img src=x onerror=alert(1)>';
    expect(restore(data).path[0].n).toBe('universe');
  });

  it('only stores numbers, not names or factions', () => {
    const text = JSON.stringify(validSave());
    expect(text).not.toContain('Aren');
    expect(text).not.toContain('"n"');
    expect(validSave().version).toBe(SAVE_VERSION);
  });
});

describe('restore rejects bad files', () => {
  const bad = [
    ['not an object', () => null],
    ['a list instead of an object', () => []],
    ['an unknown version', d => ({ ...d, version: 2 })],
    ['a path step off the grid', d => ({ ...d, path: [{ x: 40, y: 0 }] })],
    ['a path deeper than Street', d => ({ ...d, path: Array(6).fill({ x: 1, y: 1 }) })],
    ['a tier above High Multiverse', d => ({ ...d, hero: { ...d.hero, t: 30 } })],
    ['a stat above 99', d => ({ ...d, hero: { ...d.hero, st: { ...d.hero.st, pow: 100 } } })],
    ['a fractional position', d => ({ ...d, hero: { ...d.hero, x: 1.5 } })],
    ['a view key that is not a zoom path', d => ({ ...d, views: { __proto__x: [] } })],
    ['the wrong number of characters', d => ({ ...d, views: { root: d.views.root.slice(1) } })],
    ['a relation out of range', d => { d.views.root[0].rel = 9; return d; }],
    ['half a move target', d => { d.views.root[0].tx = 3; d.views.root[0].ty = null; return d; }],
  ];
  for (const [name, make] of bad) {
    it(name, () => {
      expect(() => restore(make(validSave()))).toThrow(/^Save rejected: /);
    });
  }
});
