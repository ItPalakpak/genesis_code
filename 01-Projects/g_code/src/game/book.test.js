import { describe, it, expect } from 'vitest';
import { newChronicle, record, advance } from './story.js';
import { newBook, tellNew, MAX_PAGES } from './book.js';

const look = {
  char: (id) => ({
    name: id === 'hero' ? 'Aren the Wanderer' : id,
    trait: 'Proud',
    goal: 'To outlive the stars',
    faction: 'Golden Empire',
    tier: 'Town level',
    hero: id === 'hero',
  }),
  place: () => ({
    name: 'Veto Prime',
    layer: 1,
    layerName: 'Planet',
    factions: ['A', 'B', 'C'],
    scale: 'fits',
  }),
};
const world = () => ({ chronicle: newChronicle(), book: newBook() });

describe('tellNew', () => {
  it('narrates only beats not told yet, and remembers how far it got', () => {
    const w = world();
    record(w.chronicle, { kind: 'begin', layer: 1 });
    const first = tellNew(w, look);
    expect(first.beats).toBe(1);
    expect(first.blocks[0]).toMatchObject({ type: 'chapter', number: 1 });
    expect(tellNew(w, look)).toEqual({ blocks: [], beats: 0 });
    record(w.chronicle, { kind: 'talk', a: 'hero', b: 'sel', rel: 1 });
    const second = tellNew(w, look);
    expect(second.beats).toBe(1);
    expect(w.book.told).toBe(w.chronicle.seq);
    expect(w.book.pages).toEqual([...first.blocks, ...second.blocks]);
  });

  it('reports new beats even when pacing folds them into nothing', () => {
    const w = world();
    const fight = {
      kind: 'fight',
      a: 'x',
      b: 'y',
      winner: 'x',
      loser: 'y',
      gap: 1,
      big: false,
      cause: 'brawl',
    };
    for (let i = 0; i < 6; i++) advance(w.chronicle);
    record(w.chronicle, fight);
    tellNew(w, look);
    for (let i = 0; i < 6; i++) advance(w.chronicle);
    record(w.chronicle, fight);
    record(w.chronicle, fight); // same pair again at once, nothing new: folded
    const out = tellNew(w, look);
    expect(out.beats).toBe(2);
  });

  it('keeps only the newest MAX_PAGES blocks', () => {
    const w = world();
    for (let i = 0; i < MAX_PAGES + 20; i++) {
      record(w.chronicle, { kind: 'world', action: 'add-realm', name: 'Realm ' + i });
      tellNew(w, look);
    }
    expect(w.book.pages).toHaveLength(MAX_PAGES);
    expect(w.book.pages.at(-1).text).toContain(`Realm ${MAX_PAGES + 19}`);
  });
});
