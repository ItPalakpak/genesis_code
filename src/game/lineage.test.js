import { describe, it, expect } from 'vitest';
import { mk, LAYERS } from './world.js';
import { LADDERS, LAYER_RANK, racesAt, POWER } from './lore.js';
import { laddersFor, markLines } from './lineage.js';

describe('lineage', () => {
  it('gives everyone a race that lives on their layer and steps on the ladders their system carries', () => {
    LAYERS.forEach((_, L) => {
      for (let i = 0; i < 10; i++)
        for (const n of mk(L, `lin${L}/${i}`, { map: false }).npcs) {
          expect(racesAt(LAYER_RANK[L]).map((r) => r.id)).toContain(n.race);
          const ladders = laddersFor(n.ps, n.race, LAYER_RANK[L]).map((l) => l.id);
          expect(Object.keys(n.marks).sort()).toEqual([...ladders].sort());
          for (const [id, step] of Object.entries(n.marks))
            expect(step).toBeLessThan(LADDERS.find((l) => l.id === id).steps.length);
          expect(typeof n.infinite).toBe('boolean');
        }
    });
  });

  it('is the same for the same key', () => {
    const pick = (v) => v.npcs.map((n) => [n.race, n.marks, n.infinite]);
    expect(pick(mk(3, 'a/b'))).toEqual(pick(mk(3, 'a/b')));
  });

  it('gives Traits from the Galaxy layer up, and Infinite Mana only to Mana users', () => {
    for (const n of mk(1, 'p', { map: false }).npcs) expect(n.marks.trait).toBeUndefined();
    for (const n of mk(3, 'g', { map: false }).npcs) expect(n.marks.trait).toBeDefined();
    let infinite = 0;
    for (let i = 0; i < 400; i++)
      for (const n of mk(0, 'inf' + i, { map: false }).npcs) {
        if (n.infinite) infinite++;
        if (n.infinite) expect(n.ps).toBe('mana');
      }
    expect(infinite).toBeLessThan(40);
    expect(POWER.find((p) => p.id === 'mana').infinite).toBeGreaterThan(0);
  });

  it('writes marks as dossier lines', () => {
    expect(markLines({ bloodline: 2, halo: 0 })).toEqual(['Bloodline: Rare', 'Ascendancy Halo: White']);
    expect(markLines({ nope: 1 })).toEqual([]);
  });
});
