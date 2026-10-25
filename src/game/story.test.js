import { describe, it, expect } from 'vitest';
import { newChronicle, record, advance, threadKey, MAX_BEATS, MAX_TENSION } from './story.js';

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

describe('chronicle basics', () => {
  it('starts empty, calm, at chapter 1', () => {
    expect(newChronicle()).toMatchObject({
      tick: 0,
      chapter: 1,
      tension: 0,
      beats: [],
      memory: {},
      threads: {},
    });
  });

  it('stamps beats with the current tick and keeps only the newest MAX_BEATS', () => {
    const ch = newChronicle();
    advance(ch);
    expect(record(ch, { kind: 'ambient' }).t).toBe(1);
    for (let i = 0; i < MAX_BEATS + 10; i++) record(ch, { kind: 'ambient', n: i });
    expect(ch.beats).toHaveLength(MAX_BEATS);
    expect(ch.beats.at(-1).n).toBe(MAX_BEATS + 9);
  });

  it('does not use randomness (narration must stay reproducible)', () => {
    const real = Math.random;
    Math.random = () => {
      throw new Error('random used');
    };
    try {
      const ch = newChronicle();
      record(ch, fight('a', 'b'));
      advance(ch);
    } finally {
      Math.random = real;
    }
  });
});

describe('memory', () => {
  it('remembers wins, losses, insults, talks and empowerments per character', () => {
    const ch = newChronicle();
    record(ch, fight('a', 'b'));
    record(ch, fight('a', 'b'));
    record(ch, { kind: 'provoke', a: 'b', b: 'a', rel: -1 });
    record(ch, { kind: 'talk', a: 'hero', b: 'c', rel: 1 });
    record(ch, { kind: 'empower', a: 'hero', b: 'c', tier: 13 });
    expect(ch.memory.a).toMatchObject({ wins: { b: 2 }, insults: { b: 1 } });
    expect(ch.memory.b).toMatchObject({ losses: { a: 2 } });
    expect(ch.memory.c).toMatchObject({ talks: { hero: 1 }, empowered: 1 });
  });

  it("counts the hero's arrivals and the layers seen", () => {
    const ch = newChronicle();
    record(ch, { kind: 'arrive', a: 'hero', layer: 1 });
    record(ch, { kind: 'arrive', a: 'hero', layer: 0 });
    record(ch, { kind: 'arrive', a: 'hero', layer: 1 });
    expect(ch.memory.hero).toMatchObject({ arrivals: 3, layers: [1, 0] });
  });
});

describe('threads (arcs)', () => {
  it('a rivalry grows from spark to feud to reckoning, and reports each new stage once', () => {
    const ch = newChronicle();
    const key = threadKey('rivalry', 'a', 'b');
    expect(threadKey('rivalry', 'b', 'a')).toBe(key);
    const first = record(ch, { kind: 'provoke', a: 'a', b: 'b', rel: -1 });
    expect(first.arcs).toEqual([{ key, kind: 'rivalry', stage: 'spark' }]);
    expect(record(ch, fight('a', 'b')).arcs).toEqual([]);
    expect(record(ch, fight('b', 'a')).arcs).toEqual([{ key, kind: 'rivalry', stage: 'feud' }]);
    record(ch, fight('a', 'b'));
    const last = record(ch, fight('a', 'b'));
    expect(last.arcs).toEqual([{ key, kind: 'rivalry', stage: 'reckoning' }]);
    expect(ch.threads[key]).toMatchObject({ kind: 'rivalry', a: 'a', b: 'b', stage: 'reckoning' });
  });

  it('an alliance follows trust: 1 trust, 2 ally, 3 oath', () => {
    const ch = newChronicle();
    const stages = [1, 2, 3].map(
      (rel) => record(ch, { kind: 'talk', a: 'hero', b: 'c', rel }).arcs[0]?.stage,
    );
    expect(stages).toEqual(['trust', 'ally', 'oath']);
  });

  it("an ascent marks repeated empowerment, and the journey marks the hero's travels", () => {
    const ch = newChronicle();
    const ascent = [];
    for (let i = 0; i < 6; i++)
      ascent.push(record(ch, { kind: 'empower', a: 'hero', b: 'c', tier: 10 + i }).arcs[0]?.stage);
    expect(ascent.filter(Boolean)).toEqual(['stirring', 'rising', 'apotheosis']);
    const journey = [];
    for (let i = 0; i < 12; i++)
      journey.push(record(ch, { kind: 'arrive', a: 'hero', layer: i % 6 }).arcs[0]?.stage);
    expect(journey.filter(Boolean)).toEqual(['setting out', 'far from home', 'lost among worlds']);
  });
});

describe('tension', () => {
  it('rises with conflict (big fights more), falls with talk, and decays each tick', () => {
    const ch = newChronicle();
    record(ch, fight('a', 'b'));
    const afterFight = ch.tension;
    record(ch, fight('a', 'b', { big: true }));
    expect(ch.tension - afterFight).toBeGreaterThan(afterFight);
    const beforeTalk = ch.tension;
    record(ch, { kind: 'talk', a: 'hero', b: 'c', rel: 1 });
    expect(ch.tension).toBeLessThan(beforeTalk);
    const beforeTick = ch.tension;
    advance(ch);
    expect(ch.tension).toBeLessThan(beforeTick);
  });

  it('stays between 0 and MAX_TENSION', () => {
    const ch = newChronicle();
    for (let i = 0; i < 100; i++) record(ch, fight('a', 'b', { big: true }));
    expect(ch.tension).toBe(MAX_TENSION);
    for (let i = 0; i < 50; i++) record(ch, { kind: 'talk', a: 'x', b: 'y', rel: 0 });
    for (let i = 0; i < 500; i++) advance(ch);
    expect(ch.tension).toBe(0);
  });
});
