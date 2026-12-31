import { describe, it, expect } from 'vitest';
import { LAYERS, mk } from './world.js';
import {
  POWER_SYSTEMS,
  powerSystem,
  systemsFor,
  factionsFor,
  linkParents,
  UNALIGNED_COLOUR,
} from './factions.js';
import { ORIGINAL, buildView } from './realms.js';
import { STACK, LAYER_RANK } from './lore.js';
import { homeSteps } from './beyondMap.js';

const freshWorld = () => ({ root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {}, path: [] });
const START = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 23, y: 12 },
];

describe('power systems', () => {
  it('have unique ids and a range inside the universe stack', () => {
    expect(new Set(POWER_SYSTEMS.map((p) => p.id)).size).toBe(POWER_SYSTEMS.length);
    for (const p of POWER_SYSTEMS) {
      expect(STACK[p.from]).toBeDefined();
      expect(STACK[p.ceiling]).toBeDefined();
      expect(p.from).toBeLessThanOrEqual(p.ceiling);
    }
  });

  it('only offer systems whose range holds the layer', () => {
    expect(systemsFor(0).map((p) => p.id)).toEqual(['system', 'cultivation', 'bloodline', 'mana']);
    expect(systemsFor(5).map((p) => p.id)).toEqual([
      'bloodline',
      'mana',
      'origin',
      'edicts',
      'extremity',
      'existence',
    ]);
    expect(systemsFor(3).some((p) => p.id === 'system')).toBe(false);
    LAYERS.forEach((_, L) => expect(systemsFor(L).length).toBeGreaterThanOrEqual(L <= 5 ? 3 : 1)); // past the Cosmos fewer reach
  });

  it('look up by id, and an unknown id gives null', () => {
    expect(powerSystem('edicts').name).toBe('Nomological Edicts');
    expect(powerSystem('nope')).toBeNull();
  });
});

describe('factionsFor', () => {
  it('gives every layer 3 factions with distinct names and colours, each training a system that reaches it', () => {
    LAYERS.forEach((_, L) => {
      for (let i = 0; i < 20; i++) {
        const fac = factionsFor(L, `k${L}/${i}`);
        expect(fac).toHaveLength(3);
        expect(new Set(fac.map((f) => f.n)).size).toBe(3);
        expect(new Set(fac.map((f) => f.c)).size).toBe(3);
        for (const f of fac) expect(powerSystem(f.ps).ceiling).toBeGreaterThanOrEqual(LAYER_RANK[L]);
      }
    });
  });

  it('is the same for the same key and differs between keys', () => {
    expect(factionsFor(2, 'a/b')).toEqual(factionsFor(2, 'a/b'));
    expect(factionsFor(2, 'a/b').map((f) => f.n)).not.toEqual(factionsFor(2, 'a/c').map((f) => f.n));
  });

  it('names a faction with a word from its own system', () => {
    for (let i = 0; i < 30; i++)
      for (const f of factionsFor(1, 'w' + i))
        expect(
          f.novel ? f.n.startsWith(f.novel) : powerSystem(f.ps).words.some((w) => f.n.split(' ').includes(w)),
        ).toBe(true);
  });
});

describe('linkParents', () => {
  it('swears some factions to the layer above, preferring a patron of the same system', () => {
    let sworn = 0,
      free = 0,
      kin = 0;
    for (let i = 0; i < 60; i++) {
      const upper = factionsFor(3, 'u' + i);
      for (const f of linkParents(factionsFor(2, 'l' + i), upper, 3, 'l' + i)) {
        if (!f.parent) {
          free++;
          continue;
        }
        sworn++;
        expect(f.parent.L).toBe(3);
        expect(upper.map((u) => u.n)).toContain(f.parent.n);
        if (upper.some((u) => u.ps === f.ps)) expect(f.parent.ps).toBe(f.ps);
        expect(powerSystem(f.parent.ps).ceiling).toBeGreaterThanOrEqual(powerSystem(f.ps).ceiling);
        if (f.parent.ps === f.ps) kin++;
      }
    }
    expect(sworn).toBeGreaterThan(0);
    expect(free).toBeGreaterThan(0);
    expect(kin).toBeGreaterThan(0);
  });
});

describe('membership in mk', () => {
  it('leaves some NPCs without a faction, in grey, with a system that reaches their layer', () => {
    let alone = 0;
    LAYERS.forEach((_, L) => {
      for (let i = 0; i < 30; i++) {
        const v = mk(L, `m${L}/${i}`);
        for (const n of v.npcs) {
          expect(powerSystem(n.ps).ceiling).toBeGreaterThanOrEqual(L);
          if (n.f < 0) {
            alone++;
            expect(n.col).toBe(UNALIGNED_COLOUR);
          } else expect(n.ps).toBe(v.fac[n.f].ps);
        }
      }
    });
    expect(alone).toBeGreaterThan(0);
  });
});

describe('buildView', () => {
  it('links factions to the layer above, the top to its Reality', () => {
    const world = freshWorld();
    const reality = buildView(world, '^root', homeSteps('root').slice(0, -1)).fac.map((f) => f.n);
    expect(
      buildView(world, ORIGINAL, []).fac.every((f) => f.parent === null || reality.includes(f.parent.n)),
    ).toBe(true);
    const parents = START.flatMap((_, d) => buildView(world, ORIGINAL, START.slice(0, d + 1)).fac)
      .map((f) => f.parent)
      .filter(Boolean);
    expect(parents.length).toBeGreaterThan(0);
  });

  it('names parents exactly as the parent realm names its factions', () => {
    const world = freshWorld();
    const upper = buildView(world, ORIGINAL, START.slice(0, 2));
    const lower = buildView(world, ORIGINAL, START.slice(0, 3));
    for (const f of lower.fac) if (f.parent) expect(upper.fac.map((u) => u.n)).toContain(f.parent.n);
  });
});

describe('powerOf', () => {
  it('gives a member their faction system, the hero none, and an unaligned custom none', async () => {
    const { powerOf, hero } = await import('./state.js');
    const view = mk(1, 'p');
    expect(powerOf(hero, view)).toBeNull();
    expect(powerOf({ f: 0, custom: 1 }, view).id).toBe(view.fac[0].ps);
    expect(powerOf({ f: -1, custom: 1 }, view)).toBeNull();
    const alone = { f: -1, ps: 'extremity' };
    expect(powerOf(alone, view).name).toBe('Extremity');
  });
});

describe('linkParents ceilings', () => {
  it('never swears a faction to a patron who cannot perceive as far', () => {
    const fac = [{ n: 'Tovi Haven', ps: 'extremity', parent: null }];
    const upper = [{ n: 'Tothuzel Guild', ps: 'system' }];
    for (let i = 0; i < 20; i++)
      expect(linkParents(structuredClone(fac), upper, 1, 'c' + i)[0].parent).toBeNull();
  });
});
