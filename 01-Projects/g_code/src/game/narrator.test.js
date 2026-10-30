import { describe, it, expect } from 'vitest';
import { newChronicle, record, advance } from './story.js';
import { narrate, roman, AMBIENT_GAP, PAIR_GAP } from './narrator.js';

const PEOPLE = {
  hero: {
    name: 'Aren the Wanderer',
    trait: 'Curious',
    goal: 'To see every layer of existence',
    faction: 'Wanderer',
    motto: '',
    tier: 'City Block level',
    hero: true,
  },
  drave: {
    name: 'Drave',
    trait: 'Ruthless',
    goal: 'To surpass their own tier',
    faction: 'Golden Empire',
    motto: 'Strength is the only law',
    tier: 'Mountain level',
  },
  sel: {
    name: 'Selun',
    trait: 'Gentle',
    goal: 'To protect a secret',
    faction: 'Silent Concord',
    motto: 'All paths lead home',
    tier: 'Town level',
  },
  ka: {
    name: 'Kavi',
    trait: 'Proud',
    goal: 'To avenge an ancient betrayal',
    faction: 'Crimson Dominion',
    motto: 'We remember everything',
    tier: 'City level',
  },
};
const look = {
  char: (id) => PEOPLE[id],
  place: () => ({
    name: 'Veto Prime',
    layer: 1,
    layerName: 'Planet',
    factions: ['Golden Empire', 'Silent Concord', 'Crimson Dominion'],
  }),
};
const fight = (winner, loser, extra = {}) => ({
  kind: 'fight',
  a: winner,
  b: loser,
  winner,
  loser,
  gap: 1,
  big: false,
  cause: 'brawl',
  ...extra,
});

// Records a beat and narrates it, like the game will.
const play = (ch, beat) => narrate(ch, record(ch, beat), look);
const tags = (blocks) => blocks.flatMap((b) => b.tags || []);
const texts = (blocks) => blocks.filter((b) => b.type === 'p').map((b) => b.text);

const ALL_KINDS = [
  { kind: 'begin', layer: 1 },
  { kind: 'arrive', a: 'hero', layer: 1 },
  fight('drave', 'sel'),
  fight('hero', 'drave', { cause: 'challenge', big: true, gap: 4 }),
  fight('drave', 'hero', { cause: 'hunt' }),
  { kind: 'talk', a: 'hero', b: 'sel', rel: 1 },
  { kind: 'talk', a: 'hero', b: 'sel', rel: 2 },
  { kind: 'talk', a: 'hero', b: 'drave', rel: -1 },
  { kind: 'provoke', a: 'hero', b: 'ka', rel: -1 },
  { kind: 'provoke', a: 'hero', b: 'ka', rel: -2 },
  { kind: 'empower', a: 'hero', b: 'sel', tier: 14 },
  { kind: 'possess', a: 'hero', b: 'drave' },
  { kind: 'release', a: 'drave', b: 'hero' },
  { kind: 'order', a: 'hero', b: 'sel', obeyed: true },
  { kind: 'order', a: 'hero', b: 'ka', obeyed: false },
  { kind: 'newcomer', a: 'sel', b: 'hero' },
  { kind: 'ambient', faction: 1, flavour: 0 },
  { kind: 'world', action: 'add-realm', name: 'Lantern Row' },
  { kind: 'world', action: 'rename-realm', name: 'Lantern Row', before: 'Ordra Ward' },
  { kind: 'world', action: 'erase-realm', name: 'Lantern Row' },
  { kind: 'world', action: 'new-multiverse', name: 'Second Sky' },
  { kind: 'world', action: 'erase-multiverse', name: 'Second Sky' },
];

describe('narrate', () => {
  it('writes clean prose for every kind of beat (no undefined, null or empty sentences)', () => {
    const ch = newChronicle();
    for (const beat of ALL_KINDS) {
      for (let i = 0; i < AMBIENT_GAP + 1; i++) advance(ch); // let pacing allow everything
      for (const b of play(ch, beat)) {
        const t = b.type === 'chapter' ? b.title : b.text;
        expect(t, JSON.stringify(beat)).toMatch(/\S/);
        expect(t, JSON.stringify(beat)).not.toMatch(/undefined|null|NaN|\[object|\{|\}/);
      }
    }
  });

  it('is deterministic: the same story twice gives the same words', () => {
    const run = () => {
      const ch = newChronicle();
      return ALL_KINDS.flatMap((b) => (advance(ch), play(ch, b)));
    };
    expect(run()).toEqual(run());
  });

  it('opens a numbered chapter when the story begins and on every arrival', () => {
    const ch = newChronicle();
    const first = play(ch, { kind: 'begin', layer: 1 });
    expect(first[0]).toMatchObject({ type: 'chapter', number: 1 });
    expect(first[0].title).toMatch(/\S/);
    const next = play(ch, { kind: 'arrive', a: 'hero', layer: 1 });
    expect(next[0]).toMatchObject({ type: 'chapter', number: 2 });
    expect(roman(14)).toBe('XIV');
  });

  it('numbers chapters past fifty with C, D and M', () => {
    expect(roman(89)).toBe('LXXXIX');
    expect(roman(94)).toBe('XCIV');
    expect(roman(449)).toBe('CDXLIX');
    expect(roman(568)).toBe('DLXVIII');
    expect(roman(1994)).toBe('MCMXCIV');
  });
});

describe('callbacks from memory', () => {
  it('marks revenge when the loser of an earlier fight wins this one', () => {
    const ch = newChronicle();
    play(ch, fight('drave', 'ka'));
    advance(ch);
    advance(ch);
    advance(ch);
    expect(tags(play(ch, fight('ka', 'drave')))).toContain('revenge');
  });

  it('marks a repeated defeat and counts it', () => {
    const ch = newChronicle();
    for (let i = 0; i < 2; i++) {
      play(ch, fight('drave', 'sel'));
      for (let j = 0; j < PAIR_GAP; j++) advance(ch);
    }
    const third = play(ch, fight('drave', 'sel'));
    expect(tags(third)).toContain('again');
    expect(texts(third).join(' ')).toMatch(/third/);
  });

  it("speaks in the winner's trait voice", () => {
    const ch = newChronicle();
    expect(tags(play(ch, fight('drave', 'sel')))).toContain('voice:Ruthless');
  });

  it('notes an arc reaching a new stage, and opens a chapter when it peaks', () => {
    const ch = newChronicle();
    const spark = play(ch, { kind: 'provoke', a: 'hero', b: 'ka', rel: -1 });
    expect(tags(spark)).toContain('arc:rivalry:spark');
    let peak = [];
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) advance(ch);
      peak = play(ch, fight('hero', 'ka'));
    }
    expect(tags(peak)).toContain('arc:rivalry:reckoning');
    expect(peak.some((b) => b.type === 'chapter')).toBe(true);
  });

  it("lets an alliance deepen: trust reveals the listener's goal", () => {
    const ch = newChronicle();
    const trust = play(ch, { kind: 'talk', a: 'hero', b: 'sel', rel: 1 });
    expect(tags(trust)).toContain('arc:alliance:trust');
    expect(texts(trust).join(' ')).toMatch(/protect a secret/);
  });
});

describe('pacing', () => {
  it('writes at most one quiet scene per AMBIENT_GAP ticks', () => {
    const ch = newChronicle();
    for (let i = 0; i < AMBIENT_GAP; i++) advance(ch);
    expect(play(ch, { kind: 'ambient', faction: 0, flavour: 0 })).not.toEqual([]);
    advance(ch);
    expect(play(ch, { kind: 'ambient', faction: 1, flavour: 1 })).toEqual([]);
  });

  it('folds a flurry of background fights into a summary instead of a wall of text', () => {
    const ch = newChronicle();
    const out = [];
    for (let i = 0; i < 6; i++) out.push(play(ch, fight('drave', i % 2 ? 'sel' : 'ka')));
    expect(out.filter((b) => b.length).length).toBeLessThan(6);
    for (let i = 0; i < AMBIENT_GAP; i++) advance(ch);
    expect(tags(play(ch, { kind: 'ambient', faction: 0, flavour: 0 }))).toContain('summary');
  });

  it('summarises repeat fights between the same two instead of retelling each one', () => {
    const ch = newChronicle();
    // First let the rivalry reach its peak (arc changes are always told), then one more ordinary fight.
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < PAIR_GAP; j++) advance(ch);
      expect(play(ch, fight('drave', 'hero', { cause: 'hunt' }))).not.toEqual([]);
    }
    const repeats = [];
    for (let i = 0; i < 3; i++) {
      advance(ch);
      repeats.push(play(ch, fight('drave', 'hero', { cause: 'hunt' })));
    }
    expect(repeats).toEqual([[], [], []]);
    for (let i = 0; i < PAIR_GAP; i++) advance(ch);
    const next = play(ch, fight('drave', 'hero', { cause: 'hunt' }));
    expect(tags(next)).toContain('summary');
    expect(texts(next).join(' ')).toMatch(/[Tt]hree more times/);
  });

  it('lets the hero carry repeated defeats: dread at the third loss to the same foe', () => {
    const ch = newChronicle();
    let third = [];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < PAIR_GAP; j++) advance(ch);
      third = play(ch, fight('drave', 'hero', { cause: 'hunt' }));
    }
    expect(tags(third)).toContain('dread:3');
  });

  it('never repeats the same sentence back to back', () => {
    const ch = newChronicle();
    let previous = '';
    for (let i = 0; i < 12; i++) {
      for (let j = 0; j < PAIR_GAP; j++) advance(ch);
      const now = texts(play(ch, fight(i % 2 ? 'drave' : 'ka', 'sel'))).join(' ');
      expect(now).not.toBe(previous);
      previous = now;
    }
  });
});
