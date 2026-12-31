import { describe, it, expect } from 'vitest';
import {
  checkLore,
  LORE,
  TIERS,
  BASE_TIERS,
  STACK,
  LAYER_RANK,
  BEYOND,
  POWER,
  tierIndex,
  tierNow,
  legacyTier,
  racesAt,
  HOME_NAME,
} from './lore.js';

const copy = () => structuredClone(LORE);

describe('the setting file (lore/infiniteMana.js)', () => {
  it('has no problems', () => {
    expect(checkLore(LORE)).toEqual([]);
  });

  it('follows the novel to chapter 6189 and names the default world Osmontian', () => {
    expect(LORE.upTo).toBe(6189);
    expect(HOME_NAME).toBe('Osmontian');
  });

  it('holds the whole ladder in order, from Unawakened to Megaversal', () => {
    expect(TIERS[0].id).toBe('unawakened');
    expect(TIERS.at(-1).id).toBe('megaversal');
    expect(TIERS.map((t) => t.stage)).toEqual(LORE.stages.flatMap((s) => s.tiers.map(() => s.id)));
    expect(tierIndex('f')).toBe(BASE_TIERS[0]);
  });

  it('plays its six layers on rising levels of the stack, and frames the rest above', () => {
    expect(LAYER_RANK.slice(0, 6).map((r) => STACK[r].id)).toEqual([
      'street',
      'world',
      'realm',
      'galaxy',
      'universe',
      'cosmos',
    ]);
    expect(LAYER_RANK.slice(6).map((r) => STACK[r].id)).toEqual(BEYOND.map((level) => level.id)); // zoomed out into
    expect(BEYOND[0].id).toBe('reality');
    expect(BEYOND.at(-1).id).toBe('megaverses');
  });

  it('has someone living and training on every layer', () => {
    LAYER_RANK.forEach((rank) => {
      expect(racesAt(rank).length).toBeGreaterThan(0);
      expect(POWER.filter((p) => p.from <= rank && rank <= p.ceiling).length).toBeGreaterThan(0);
    });
  });

  it('maps the old 30-step scale onto the ladder without going down', () => {
    const order = Object.keys(LORE.legacy).map(legacyTier);
    expect(order).toHaveLength(30);
    order.forEach((t, i) => i && expect(t).toBeGreaterThanOrEqual(order[i - 1]));
  });
});

describe('checkLore catches mistakes in an edited file', () => {
  it.each([
    ['a tier id used twice', (s) => s.stages[0].tiers.push({ id: 'f', name: 'Copy' }), /"f" is used twice/],
    ['a layer base that is not a tier', (s) => (s.layers[2].base = 'nope'), /layer 2 names tier "nope"/],
    ['a system ceiling off the stack', (s) => (s.systems[0].ceiling = 'nowhere'), /not a level of the stack/],
    ['a mark that is not a ladder', (s) => s.systems[0].marks.push('nope'), /"nope", which is not a ladder/],
    ['a race range upside down', (s) => (s.races[0].from = 'megaverses'), /race "human" starts above/],
    ['bases that do not rise', (s) => (s.layers[3].base = 'f'), /above the layer below's/],
    ['a legacy code to a missing tier', (s) => (s.legacy['9-C'] = 'gone'), /legacy code 9-C/],
    ['a renamed tier still on the ladder', (s) => (s.renamed.f = 'e'), /renamed "f" is still on the ladder/],
    ['no name for the default world', (s) => (s.home.name = ' '), /default world needs a name/],
  ])('%s', (_, change, problem) => {
    const s = copy();
    change(s);
    expect(checkLore(s).join('; ')).toMatch(problem);
  });
});

describe('tierNow', () => {
  it('finds an id, follows a renamed one, and gives -1 for one that is gone', () => {
    expect(tierNow('epic')).toBe(tierIndex('epic'));
    expect(tierNow('never-was')).toBe(-1);
    LORE.renamed['old-epic'] = 'epic';
    try {
      expect(tierNow('old-epic')).toBe(tierIndex('epic'));
    } finally {
      delete LORE.renamed['old-epic'];
    }
  });
});
