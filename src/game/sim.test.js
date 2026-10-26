import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { W, H } from './world.js';
import { state, hero, currentView } from './state.js';
import { fight, tick, HURT_TICKS } from './sim.js';
import { PACE } from './motion.js';
import { newChronicle } from './story.js';

beforeEach(() => {
  state.path = [];
  state.views = {};
  state.view = currentView();
  Object.assign(hero, { x: 20, y: 13, t: 10 });
  state.controlled = hero;
  state.frame = 0;
  state.chronicle = newChronicle();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('fight', () => {
  it('sends the loser running away from the winner instead of moving them at once', () => {
    const [a, b] = state.view.npcs;
    Object.assign(a, { x: 10, y: 10, t: 10, tx: null, ty: null });
    Object.assign(b, { x: 11, y: 10, t: 15 });
    fight(a, b);
    expect([a.x, a.y]).toEqual([10, 10]);
    expect(a.fleeing).toBe(true);
    expect(a.tx).toBeLessThan(10); // away from b, who stands to the east
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    tick(1);
    expect(a.x).toBe(9);
    expect(a.step.ticks).toBe(PACE.run);
  });

  it('hurts the loser, keeps them on the map and names both sides', () => {
    const [a, b] = state.view.npcs;
    a.t = 10;
    Object.assign(b, { x: 0, y: 0, t: 15 }); // b always wins a gap of 5
    const line = fight(a, b);
    expect(a.hurt).toBe(HURT_TICKS);
    expect(a.x).toBeGreaterThanOrEqual(0);
    expect(a.x).toBeLessThan(W);
    expect(a.y).toBeGreaterThanOrEqual(0);
    expect(a.y).toBeLessThan(H);
    expect(line).toContain(a.name);
    expect(line).toContain(b.name);
  });
});

describe('tick', () => {
  it('at tempo 0 only advances the frame', () => {
    const before = JSON.stringify(state.view.npcs);
    expect(tick(0)).toEqual([]);
    expect(state.frame).toBe(1);
    expect(JSON.stringify(state.view.npcs)).toBe(before);
  });

  it('a hunting character steps toward the controlled character, at a run', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99); // no wandering, fights or flavour lines
    const npc = Object.assign(state.view.npcs[0], { x: 10, y: 20, rel: -2, hurt: 0 });
    tick(1);
    expect([npc.x, npc.y]).toEqual([11, 19]);
    expect(npc.step.ticks).toBe(PACE.run);
  });

  it('finishes a walking step before taking the next one', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const npc = Object.assign(state.view.npcs[0], { x: 10, y: 20, rel: 2, hurt: 0, tx: 14, ty: 20 });
    tick(1);
    expect(npc.x).toBe(11);
    tick(1); // half-way through a two-tick walking step
    expect(npc.x).toBe(11);
    tick(1);
    expect(npc.x).toBe(12);
  });

  it('clears the whole move target on arrival, so the next save still loads', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const npc = Object.assign(state.view.npcs[0], { x: 10, y: 20, rel: 2, hurt: 0, tx: 11, ty: 21 });
    tick(1);
    expect([npc.x, npc.y, npc.tx, npc.ty]).toEqual([11, 21, null, null]);
  });

  it('a hurt character sits out one tick per point of hurt', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const npc = Object.assign(state.view.npcs[0], { x: 10, y: 20, rel: -2, hurt: 2 });
    tick(1);
    expect([npc.x, npc.y, npc.hurt]).toEqual([10, 20, 1]);
  });
});

describe('story beats from the simulation', () => {
  it('records each fight with winner, loser and cause', () => {
    const [a, b] = state.view.npcs;
    a.t = 10;
    b.t = 15;
    fight(a, b);
    expect(state.chronicle.beats.at(-1)).toMatchObject({
      kind: 'fight',
      winner: b.id,
      loser: a.id,
      gap: 5,
      big: true,
      cause: 'brawl',
    });
  });

  it('marks a hunter attacking the hero as a hunt', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.01); // every adjacent rival pair fights
    const npc = Object.assign(state.view.npcs[0], { x: hero.x + 1, y: hero.y, rel: -2, hurt: 5 });
    tick(1);
    expect(
      state.chronicle.beats.some(
        (b) => b.kind === 'fight' && b.cause === 'hunt' && [b.a, b.b].includes(npc.id),
      ),
    ).toBe(true);
  });

  it('advances story time only while the world runs', () => {
    tick(0);
    expect(state.chronicle.tick).toBe(0);
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    tick(1);
    expect(state.chronicle.tick).toBe(1);
  });
});
