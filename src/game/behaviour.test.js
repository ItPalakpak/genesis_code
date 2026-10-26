import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NAMES, W, H, rng } from './world.js';
import { state, hero, currentView } from './state.js';
import { tick } from './sim.js';
import { newChronicle } from './story.js';
import { nextActivity, stepMotion, flightHeight, canFly, swims, idle, flyTo, LENGTH } from './behaviour.js';

const water = { n: NAMES.water },
  land = { n: NAMES.grass };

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
    const c = state.view.npcs[0];
    Object.assign(c, { ps: 'mana', rel: 0, hurt: 0, step: null, x: 5, y: 5 });
    c.act = flyTo(state.frame, 15, 5);
    const phases = [];
    for (let k = 0; k < 60 && c.act.kind === 'fly'; k++) {
      tick(1);
      if (c.act.kind === 'fly' && phases.at(-1) !== c.act.phase) phases.push(c.act.phase);
    }
    expect(phases).toEqual(['takeoff', 'cruise', 'land'].slice(phases[0] === 'takeoff' ? 0 : 1));
    expect(c.act.kind).toBe('idle');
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
