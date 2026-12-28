// Talk, Provoke, Challenge, Empower, Possess and Release in the awkward moments: mid-walk, mid-fight, mid-flight,
// while possessing someone, and at the limits.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { groundOf } from './ground.js';
import { state, hero, currentView, isHeroHere } from './state.js';
import { ORIGINAL } from './realms.js';
import { TIERS, W, H, rng } from './world.js';
import { snapshot, restore } from './save.js';
import { newChronicle } from './story.js';
import { newBook, tellNew } from './book.js';
import { makeLook } from './storyLook.js';
import { tick, HURT_TICKS } from './sim.js';
import { walkTo, flyTo, fightWith } from './behaviour.js';
import {
  talk,
  provoke,
  challenge,
  empower,
  possess,
  release,
  clickTile,
  move,
  zoomIn,
  goTo,
} from './actions.js';

state.small = true; // streets of one cell (realms.js): these tests set people on exact tiles of it

const ACTIONS = { talk, provoke, challenge, empower, possess };
const quiet = () => vi.spyOn(Math, 'random').mockReturnValue(0.99); // no brawls, no flavour lines
const run = (ticks) => {
  for (let i = 0; i < ticks; i++) tick(1);
};
const at = (c, x, y, more = {}) =>
  Object.assign(c, { x, y, act: null, step: null, hurt: 0, rel: 0, ...more });

let a, b;
beforeEach(() => {
  Object.assign(state, {
    path: [],
    root: ORIGINAL,
    multiverses: [ORIGINAL],
    realms: {},
    views: {},
    controlled: hero,
    selected: null,
    hover: null,
    picked: null,
    frame: 0,
    chronicle: newChronicle(),
    book: newBook(),
  });
  state.view = currentView();
  at(hero, 20, 13, { t: 10 });
  [a, b] = state.view.npcs;
  state.view.npcs.forEach((c, i) => at(c, 2 + i * 6, 2)); // apart from each other and from the hero
});
afterEach(() => vi.restoreAllMocks());

const take = (c) => {
  state.selected = c;
  possess();
};

describe('a possessed character', () => {
  it('moves only when the player moves them', () => {
    quiet();
    a.act = walkTo(0, 30, 20);
    take(a);
    const from = [a.x, a.y];
    run(30);
    expect([a.x, a.y]).toEqual(from);
    move(1, 0);
    expect([a.x, a.y]).toEqual([from[0] + 1, from[1]]);
  });

  it('does not chase themselves when they were hunting', () => {
    quiet();
    a.rel = -3;
    take(a);
    run(10);
    expect([a.x, a.y]).toEqual([2, 2]);
  });

  it('lands first when taken over in mid-air, and cannot walk while going up or down', () => {
    quiet();
    a.act = flyTo(0, 30, 20);
    take(a);
    move(1, 0);
    expect([a.x, a.y]).toEqual([2, 2]);
    run(12);
    expect(a.act).toBeNull();
    move(1, 0);
    expect(a.x).toBe(3);
  });

  it('goes back to their own life on release', () => {
    take(a);
    release();
    vi.spyOn(Math, 'random').mockImplementation(rng(7));
    run(40);
    expect([a.x, a.y]).not.toEqual([2, 2]);
  });

  it('is fought by a hunter of their own faction, and winning ends that hunt', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.01);
    b.f = a.f = 0;
    at(b, a.x + 1, a.y, { rel: -3, t: 20 });
    a.t = 10;
    take(a);
    run(8);
    expect(state.chronicle.beats.some((x) => x.kind === 'fight' && x.cause === 'hunt')).toBe(true);
    expect(b.rel).toBe(-1);
  });
});

describe('provoking someone until they hunt you', () => {
  it('makes them come over and attack, then lets it go once they have won', () => {
    vi.spyOn(Math, 'random').mockImplementation(rng(3));
    for (const c of state.view.npcs.slice(1)) c.away = true; // only the two of them
    at(a, 14, 13, { t: 29 });
    state.selected = a;
    provoke();
    provoke();
    expect(a.rel).toBe(-2);
    run(60);
    expect(state.chronicle.beats.some((x) => x.kind === 'fight' && x.cause === 'hunt')).toBe(true);
    expect(a.rel).toBe(-1);
  });
});

describe('the hero', () => {
  it('recovers from being hurt', () => {
    quiet();
    Object.assign(a, { t: 29 });
    state.selected = a;
    challenge();
    expect(hero.hurt).toBe(HURT_TICKS);
    run(HURT_TICKS);
    expect(hero.hurt).toBe(0);
  });

  it('runs from a lost fight like anyone else while someone else is controlled', () => {
    quiet();
    take(a);
    a.t = 29;
    state.selected = hero;
    challenge();
    expect(hero.act.kind).toBe('run');
    run(HURT_TICKS);
    expect(hero.hurt).toBe(0);
  });

  it('leaves a fight behind when changing realm', () => {
    quiet();
    a.act = fightWith(0, hero, Math.random, true);
    hero.act = fightWith(0, a, Math.random, false);
    zoomIn();
    expect(hero.act).toBeNull();
  });
});

describe('challenging someone who is busy', () => {
  it('does not freeze the one they were fighting', () => {
    quiet();
    at(b, a.x + 1, a.y);
    a.act = fightWith(0, b, Math.random, true);
    b.act = fightWith(0, a, Math.random, false);
    state.selected = a;
    challenge();
    run(8);
    expect(b.act?.kind).not.toBe('fight');
  });

  it('leaves a flyer in the air to land by themselves', () => {
    quiet();
    a.act = { ...flyTo(0, 30, 20), phase: 'cruise', until: 100 };
    state.selected = a;
    challenge();
    expect(a.act.kind).toBe('fly');
  });
});

describe('an order to a trusting character', () => {
  for (const [how, act] of [
    ['idle', { kind: 'idle', phase: 'stand', start: 0, until: 3 }],
    ['walking somewhere else', walkTo(0, 2, 20)],
  ])
    it(`is carried out by one who is ${how}`, () => {
      quiet();
      Object.assign(a, { rel: 2, act: { ...act } });
      state.selected = a;
      clickTile(8, 6);
      const places = [];
      for (let i = 0; i < 40; i++) {
        tick(1);
        places.push(a.x + ',' + a.y);
      }
      expect(places).toContain('8,6');
    });
});

describe('limits and refusals', () => {
  it('release with nobody possessed says so and records nothing', () => {
    release(); // Aren
    const { length } = state.chronicle.beats;
    expect(release()).toMatch(/not possessing/i);
    expect(state.chronicle.beats).toHaveLength(length);
  });

  it('empower with nothing left to raise says so and records nothing', () => {
    a.t = TIERS.length - 1;
    for (const k in a.st) a.st[k] = 99;
    state.selected = a;
    const { length } = state.chronicle.beats;
    expect(empower()).toMatch(/no higher/i);
    expect(state.chronicle.beats).toHaveLength(length);
  });

  it('every action refuses with nobody selected, or with the controlled character selected', () => {
    for (const [name, act] of Object.entries(ACTIONS))
      for (const who of [null, hero]) {
        state.selected = who;
        expect(act(), name).toBe('Select another character first.');
      }
    expect(state.chronicle.beats).toEqual([]);
  });
});

describe('the story told for each action', () => {
  const look = makeLook(state, hero);
  const told = () => tellNew(state, look).blocks.map((x) => x.text ?? x.title);
  const targets = { member: () => a, independent: () => Object.assign(b, { f: -1 }), hero: () => hero };
  for (const [who, target] of Object.entries(targets))
    it(`reads properly with ${who} as the target, at every relation`, () => {
      const c = target();
      if (c.hero) take(a);
      told();
      for (let n = 0; n < 40; n++)
        for (const act of [
          talk,
          talk,
          talk,
          talk,
          provoke,
          provoke,
          provoke,
          provoke,
          provoke,
          provoke,
          challenge,
          empower,
        ]) {
          state.selected = c;
          act();
          const text = told().join(' ');
          expect(text).not.toMatch(/undefined|null|NaN|the (whole )?(Independent|Wanderer)\b/);
          if (c.hero) expect(text).not.toMatch(/was hunting them/); // the hero hunts nobody
        }
    });
});

describe('opening a search result in the realm you are already in', () => {
  it('selects the character without moving anyone or ending a possession', () => {
    take(a);
    at(hero, 5, 5);
    const beats = state.chronicle.beats.length;
    goTo(ORIGINAL, [], b);
    expect(state.selected).toBe(b);
    expect(state.controlled).toBe(a);
    expect([hero.x, hero.y]).toEqual([5, 5]);
    expect(state.chronicle.beats).toHaveLength(beats);
  });

  it('puts whoever is controlled beside a place found there, and marks its tile', () => {
    take(a);
    const beats = state.chronicle.beats.length;
    goTo(ORIGINAL, [], null, { x: 30, y: 9 });
    expect([a.x, a.y]).toEqual([30, 9]);
    expect(state.controlled).toBe(a);
    expect(state.picked).toEqual({ x: 30, y: 9 });
    expect(state.chronicle.beats).toHaveLength(beats);
  });
});

describe('any actions in any order, on every layer', () => {
  beforeEach(() => (state.small = false)); // a real street, all of it
  afterEach(() => (state.small = true));
  const DEEP = [
    { x: 12, y: 8 },
    { x: 25, y: 14 },
    { x: 19, y: 9 },
    { x: 11, y: 6 },
    { x: 0, y: 5 },
  ];
  for (let depth = 0; depth <= 5; depth++)
    it(`leave everyone able to carry on, ${depth} layers down`, () => {
      const r = rng(depth + 1);
      vi.spyOn(Math, 'random').mockImplementation(r);
      const any = (list) => list[Math.floor(r() * list.length)];
      state.path = DEEP.slice(0, depth);
      state.view = currentView();
      const people = () => [hero, ...state.view.npcs.filter((c) => !c.away)];
      const stuck = new Map(); // how long each has been in one fight
      for (let i = 0; i < 600; i++) {
        state.selected = any(people());
        any([...Object.values(ACTIONS), release, () => move(any([-1, 0, 1]), any([-1, 0, 1]))])();
        if (r() < 0.2) clickTile(Math.floor(r() * W), Math.floor(r() * H));
        tick(1);
        for (const c of people().filter((o) => o !== hero || isHeroHere())) {
          const { w, h } = groundOf(state.view);
          expect(c.x >= 0 && c.x < w && c.y >= 0 && c.y < h).toBe(true);
          expect(Math.abs(c.rel) <= 3 && c.t < TIERS.length && c.hurt >= 0).toBe(true);
          const same = c.act?.kind === 'fight' && stuck.get(c)?.act === c.act;
          stuck.set(c, { act: c.act, ticks: same ? stuck.get(c).ticks + 1 : 0 });
          expect(stuck.get(c).ticks, `${c.name} frozen in a fight`).toBeLessThan(10);
        }
      }
      expect(hero.act?.kind).not.toBe('fly'); // he has no power to fly with
      expect(() => restore(JSON.parse(JSON.stringify(snapshot(state, hero))))).not.toThrow();
    }, 60000); // hundreds of world steps with everyone finding their way
});
