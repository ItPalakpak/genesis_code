import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NAMES, W, H, rng } from './world.js';
import { state, hero, currentView } from './state.js';
import { tick } from './sim.js';
import { solidsOf } from './solids.js';
import { tileCost } from './paths.js';
import { newChronicle } from './story.js';
import {
  nextActivity,
  stepMotion,
  flightHeight,
  canFly,
  swims,
  idle,
  flyTo,
  LENGTH,
  goalScore,
  remember,
} from './behaviour.js';

state.small = true; // streets of one cell (realms.js): these tests set people on exact tiles of it

const water = { n: NAMES.water },
  land = { n: NAMES.grass },
  beach = { n: NAMES.sand }; // open land with no trees, for hand-made streets

describe('choosing what to do next', () => {
  it('never does the same kind of thing twice in a row', () => {
    const r = rng(7);
    const c = { name: 'Vilundra', ps: 'ki', act: { kind: 'walk' } };
    expect(nextActivity(c, 0, r, { street: true, goal: { x: 3, y: 3 } }).kind).not.toBe('walk');
    c.act = { kind: 'idle' };
    expect(nextActivity(c, 0, r, { street: true, goal: { x: 3, y: 3 } }).kind).not.toBe('idle');
  });

  it('only flies for those whose power lets them, and only on the street', () => {
    expect(canFly({ ps: 'mana' })).toBe(true);
    expect(canFly({ ps: 'ki' })).toBe(false);
    const r = rng(1);
    const kinds = new Set();
    for (let i = 0; i < 50; i++)
      kinds.add(
        nextActivity({ name: 'A', ps: 'mana', act: { kind: 'idle' } }, 0, r, {
          street: true,
          goal: { x: 1, y: 1 },
        }).kind,
      );
    expect(kinds).toContain('fly');
    for (let i = 0; i < 50; i++)
      expect(
        nextActivity({ name: 'A', ps: 'mana', act: { kind: 'idle' } }, 0, r, {
          street: false,
          goal: { x: 1, y: 1 },
        }).kind,
      ).not.toBe('fly');
  });

  it('gives every activity an end', () => {
    const r = rng(3);
    for (let i = 0; i < 30; i++) {
      const a = idle(10, r);
      expect(a.until).toBeGreaterThan(10);
      expect(a.until - 10).toBeLessThanOrEqual(LENGTH.idle[1]);
    }
    expect(flyTo(0, 1, 1).until).toBe(LENGTH.takeoff);
  });
});

describe('how a step is taken', () => {
  it('wades in, swims, climbs out, or rows, depending on the character and the water', () => {
    const swimmer = ['Aren', 'Vilundra', 'Siveor', 'Kadra', 'Lunzelex'].map((name) => ({ name })).find(swims);
    const rower = ['Aren', 'Vilundra', 'Siveor', 'Kadra', 'Lunzelex']
      .map((name) => ({ name }))
      .find((c) => !swims(c));
    expect(stepMotion(swimmer, land, water, 'walk')).toBe('wadeIn');
    expect(stepMotion(swimmer, water, water, 'walk')).toBe('swim');
    expect(stepMotion(swimmer, water, land, 'walk')).toBe('climbOut');
    expect(stepMotion(rower, land, water, 'walk')).toBe('row');
    expect(stepMotion(swimmer, land, land, 'run')).toBe('run');
    expect(stepMotion(swimmer, water, water, 'fly')).toBe('fly');
  });

  it('rises on take-off, cruises, and comes down to land', () => {
    const c = { act: { kind: 'fly', phase: 'takeoff', start: 0, until: 2 } };
    expect(flightHeight(c, 0)).toBe(0);
    expect(flightHeight(c, 1)).toBeCloseTo(0.5, 5);
    expect(flightHeight(c, 2)).toBe(1);
    c.act = { kind: 'fly', phase: 'land', start: 10, until: 12 };
    expect(flightHeight(c, 10)).toBe(1);
    expect(flightHeight(c, 12)).toBe(0);
    expect(flightHeight({ act: { kind: 'walk' } }, 5)).toBe(0);
  });
});

describe('a living street', () => {
  const STREET = [
    { x: 12, y: 8 },
    { x: 25, y: 14 },
    { x: 19, y: 9 },
    { x: 23, y: 12 },
    { x: 8, y: 8 },
  ];
  beforeEach(() => {
    state.path = STREET;
    state.views = {};
    state.view = currentView();
    state.controlled = hero;
    Object.assign(hero, { x: 0, y: 0 });
    state.frame = 0;
    state.chronicle = newChronicle();
  });
  afterEach(() => vi.restoreAllMocks());

  it('keeps everyone changing what they do: no activity runs on past its end', () => {
    const changes = new Map();
    const last = new Map();
    for (let k = 0; k < 300; k++) {
      tick(1);
      for (const c of state.view.npcs) {
        const a = c.act;
        if (!a) continue;
        if (last.get(c) !== a) changes.set(c, (changes.get(c) ?? 0) + 1);
        last.set(c, a);
        expect(state.frame).toBeLessThanOrEqual(a.until + LENGTH.walkLimit); // nothing outstays its end by much
      }
    }
    for (const c of state.view.npcs) expect(changes.get(c)).toBeGreaterThan(3);
  });

  it('flies a flyer up, over and down: take-off, cruise, landing, then on its feet', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99); // nobody picks a fight
    const c = state.view.npcs[0];
    Object.assign(c, { ps: 'mana', rel: 0, hurt: 0, step: null, x: 5, y: 5 });
    const { openSky } = solidsOf(state.view);
    const to = state.view.g.findIndex(
      (_, i) => i % W > 14 && i % W < 24 && openSky(i) && tileCost(state.view, i) === 1,
    );
    c.act = flyTo(state.frame, to % W, Math.floor(to / W));
    const phases = [];
    for (let k = 0; k < 60 && c.act.kind === 'fly'; k++) {
      tick(1);
      if (c.act.kind === 'fly' && phases.at(-1) !== c.act.phase) phases.push(c.act.phase);
    }
    expect(phases).toEqual(['takeoff', 'cruise', 'land'].slice(phases[0] === 'takeoff' ? 0 : 1));
    expect(c.act.kind).toBe('idle');
  });

  it('lands a flyer boxed in over a taken tile by flying on past the crowd to a free one', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99); // nobody picks a fight
    state.view.g = Array.from({ length: W * H }, () => beach);
    const [c, ...rest] = state.view.npcs;
    // the hero stands below the flyer in the corner; resting characters fill every tile beside it
    const crowd = [
      [1, 0],
      [0, 1],
      [1, 1],
    ];
    rest.forEach((o, i) => {
      const [x, y] = crowd[i] ?? [30 + i, 20];
      Object.assign(o, { x, y, step: null, hurt: 99, rel: 0, act: idle(0, () => 0) });
    });
    Object.assign(c, { ps: 'mana', rel: 0, hurt: 0, step: null, x: 0, y: 0 });
    c.act = { ...flyTo(0, 0, 0), phase: 'cruise', until: 0 };
    for (let k = 0; k < 20 && c.act.kind === 'fly'; k++) tick(1);
    expect(c.act.kind).toBe('idle'); // it came down
    expect([hero, ...rest].some((o) => o.x === c.x && o.y === c.y)).toBe(false); // on a tile of its own
  });

  it('settles a fight after an exchange: the loser runs, then catches their breath', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.01); // free rivals side by side always fight
    const [a, b] = state.view.npcs.filter((n, i, all) => all.findIndex((m) => m.f !== n.f || n.f < 0) >= 0);
    Object.assign(a, { x: 10, y: 10, t: 10, f: 0, rel: 0, hurt: 0, act: null, step: null });
    Object.assign(b, { x: 11, y: 10, t: 15, f: 1, rel: 0, hurt: 0, act: null, step: null });
    const seen = [];
    for (let k = 0; k < 20; k++) {
      tick(1);
      if (seen.at(-1) !== a.act?.kind) seen.push(a.act?.kind);
    }
    expect(seen.slice(0, 2)).toEqual(['fight', 'run']);
    expect(state.chronicle.beats.some((beat) => beat.kind === 'fight')).toBe(true);
    expect([a.x, a.y]).not.toEqual([10, 10]);
    expect(a.x).toBeGreaterThanOrEqual(0);
    expect(a.x).toBeLessThan(W);
    expect(a.y).toBeLessThan(H);
  });
});

describe('going on, not back', () => {
  it('rules out heading straight back and returning to places just left', () => {
    const c = { x: 10, y: 10, heading: { x: 1, y: 0 }, recent: [{ x: 4, y: 10 }] };
    expect(goalScore(c, { x: 16, y: 10 })).toBeGreaterThan(goalScore(c, { x: 10, y: 16 })); // on beats sideways
    expect(goalScore(c, { x: 4, y: 12 })).toBe(-Infinity); // straight back
    expect(goalScore(c, { x: 4, y: 12 }, false)).toBe(-Infinity); // and it is a place just left
    expect(goalScore(c, { x: 10, y: 16 }, false)).toBeGreaterThan(-Infinity);
  });

  it('remembers where each journey left from and which way it went', () => {
    const c = {};
    remember(c, { x: 0, y: 0 }, { x: 3, y: 4 });
    expect(c.heading).toEqual({ x: 0.6, y: 0.8 });
    expect(c.recent).toEqual([{ x: 0, y: 0 }]);
    for (let i = 1; i < 9; i++) remember(c, { x: i, y: 0 }, { x: i + 1, y: 0 });
    expect(c.recent.length).toBeLessThanOrEqual(4);
  });
});

describe('at the water', () => {
  const STREET = [
    { x: 12, y: 8 },
    { x: 25, y: 14 },
    { x: 19, y: 9 },
    { x: 23, y: 12 },
    { x: 8, y: 8 },
  ];
  // a hand-made shore: land for x < 10, water from x = 10 to 14, land again from x = 15
  const shore = () => {
    state.path = STREET;
    state.views = {};
    state.view = currentView();
    state.view.g = Array.from({ length: W * H }, (_, i) => (i % W >= 10 && i % W <= 14 ? water : beach));
    state.controlled = hero;
    Object.assign(hero, { x: 0, y: 0 });
    state.frame = 0;
    state.chronicle = newChronicle();
    return state.view;
  };
  afterEach(() => vi.restoreAllMocks());

  it('stops at the edge, wades in, swims across, climbs out, then shakes off', () => {
    const view = shore();
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const c = view.npcs.map((n) => n).find((n) => swims(n));
    Object.assign(c, { x: 8, y: 5, rel: 0, hurt: 0, step: null, ps: 'ki', f: 0 });
    for (const other of view.npcs)
      if (other !== c) Object.assign(other, { x: 39, y: 25, rel: 0, act: idle(0, () => 0.99) });
    c.act = { kind: 'walk', phase: 'go', start: 0, until: 200, x: 18, y: 5 };
    const events = [];
    for (let k = 0; k < 80 && c.act.kind === 'walk'; k++) {
      tick(1);
      const what =
        c.act.hold?.why ?? (c.step && state.frame - c.step.at < c.step.ticks ? c.step.motion : null);
      if (what && events.at(-1) !== what) events.push(what);
    }
    const order = ['edge', 'wadeIn', 'swim', 'climbOut', 'shake'].map((e) => events.indexOf(e));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('has a rower stop at the edge and step into the boat', () => {
    const view = shore();
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const c = view.npcs.find((n) => !swims(n));
    Object.assign(c, { x: 9, y: 5, rel: 0, hurt: 0, step: null, ps: 'ki', f: 0 });
    for (const other of view.npcs)
      if (other !== c) Object.assign(other, { x: 39, y: 25, rel: 0, act: idle(0, () => 0.99) });
    c.act = { kind: 'walk', phase: 'go', start: 0, until: 200, x: 12, y: 5 };
    tick(1);
    expect(c.act.hold?.why).toBe('edge');
    expect(c.x).toBe(9);
    tick(1);
    tick(1);
    expect(c.step.motion).toBe('row');
  });
});

describe('a long walk round a street', () => {
  afterEach(() => vi.restoreAllMocks());

  it('never sets off back to where the previous journey began', () => {
    state.path = [
      { x: 12, y: 8 },
      { x: 25, y: 14 },
      { x: 19, y: 9 },
      { x: 23, y: 12 },
      { x: 8, y: 8 },
    ];
    state.views = {};
    state.view = currentView();
    state.controlled = hero;
    Object.assign(hero, { x: 0, y: 0 });
    state.frame = 0;
    state.chronicle = newChronicle();
    for (const c of state.view.npcs) c.rel = 0; // no hunters for this one
    const journeys = new Map();
    const lastAct = new Map();
    for (let k = 0; k < 400; k++) {
      tick(1);
      for (const c of state.view.npcs) {
        const a = c.act;
        if (!a || lastAct.get(c) === a) continue;
        lastAct.set(c, a);
        if (a.kind !== 'walk' && a.kind !== 'fly') continue;
        const list = journeys.get(c) ?? [];
        list.push({ from: c.recent?.at(-1), to: { x: a.x, y: a.y } });
        journeys.set(c, list);
      }
    }
    let checked = 0;
    for (const list of journeys.values())
      for (let i = 1; i < list.length; i++) {
        const before = list[i - 1].from;
        if (!before) continue;
        expect(Math.hypot(list[i].to.x - before.x, list[i].to.y - before.y)).toBeGreaterThanOrEqual(3);
        checked++;
      }
    expect(checked).toBeGreaterThan(5);
  });
});
