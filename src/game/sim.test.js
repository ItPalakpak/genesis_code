import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { W, H, NAMES } from './world.js';
import { state, hero, currentView } from './state.js';
import { fight, tick, HURT_TICKS } from './sim.js';
import { PACE } from './motion.js';
import { newChronicle } from './story.js';

state.small = true; // streets of one cell (realms.js): these tests set people on exact tiles of it

beforeEach(() => {
  state.path = [];
  state.views = {};
  state.view = currentView();
  Object.assign(hero, { x: 20, y: 13, t: 10 });
  state.controlled = hero;
  state.frame = 0;
  state.chronicle = newChronicle();
});

// The street at the end of the starting path, with the view switched to it.
const START_STREET = () => {
  state.path = [
    { x: 12, y: 8 },
    { x: 25, y: 14 },
    { x: 19, y: 9 },
    { x: 23, y: 12 },
    { x: 8, y: 8 },
  ];
  state.view = currentView();
  return state.view;
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a hunt', () => {
  const hunted = (hunterTier) => {
    const hunter = state.view.npcs[0];
    Object.assign(hunter, { t: hunterTier, rel: -3 });
    fight(hunter, hero, 'hunt');
    return hunter.rel;
  };

  it('ends when the hunter wins: they have had their revenge', () => {
    expect(hunted(hero.t + 5)).toBe(-1);
  });

  it('ends when the hunter is beaten decisively', () => {
    expect(hunted(hero.t - 5)).toBe(-1);
  });

  it('goes on after a close loss', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0); // equal tiers: the first named (the hunter) loses
    expect(hunted(hero.t)).toBe(-3);
  });

  it('is not settled by a fight about something else', () => {
    const hunter = state.view.npcs[0];
    Object.assign(hunter, { t: hero.t + 5, rel: -3 });
    fight(hunter, hero, 'challenge');
    expect(hunter.rel).toBe(-3);
  });
});

describe('fight', () => {
  it('sends the loser running away from the winner instead of moving them at once', () => {
    const [a, b] = state.view.npcs;
    Object.assign(a, { x: 10, y: 10, t: 10, tx: null, ty: null });
    Object.assign(b, { x: 11, y: 10, t: 15 });
    fight(a, b);
    expect([a.x, a.y]).toEqual([10, 10]);
    expect(a.act.kind).toBe('run');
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
    const before = Math.max(Math.abs(hero.x - 10), Math.abs(hero.y - 20));
    tick(1);
    expect(Math.max(Math.abs(hero.x - npc.x), Math.abs(hero.y - npc.y))).toBe(before - 1); // one step closer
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
    for (let k = 0; k < 4; k++) {
      tick(1);
      expect(npc.tx === null).toBe(npc.ty === null); // a save needs both or neither
    }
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
    for (let k = 0; k < 6; k++) tick(1); // they square up, trade blows, then the fight is settled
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

describe('routes on a street', () => {
  it('walks round a building wall through its gap instead of through it', () => {
    const view = START_STREET();
    expect(view.L).toBe(0);
    // a hand-made street: open ground (sand, so no trees grow in the way), a wall of buildings at x = 10 with a gap at y = 20
    view.g = Array.from({ length: W * H }, () => ({ n: NAMES.sand, c: '#d8c48a' }));
    for (let y = 0; y < H; y++) if (y !== 20) view.g[y * W + 10] = { n: NAMES.bld, c: '#8a5a44' };
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const npc = view.npcs[0];
    Object.assign(npc, { x: 8, y: 5, tx: 12, ty: 5, rel: 0, hurt: 0, step: null, fleeing: false });
    const visited = [];
    for (let k = 0; k < 80 && npc.tx != null; k++) {
      tick(1);
      visited.push(view.g[npc.y * W + npc.x].n);
    }
    expect([npc.x, npc.y]).toEqual([12, 5]);
    expect(visited).not.toContain(NAMES.bld);
  });
});

describe('nobody walks through anybody', () => {
  // everyone but flyers cruising overhead (taking off or landing, they are near the ground and keep their tile)
  const walkers = () =>
    state.view.npcs.concat(hero).filter((c) => !(c.act?.kind === 'fly' && c.act.phase === 'cruise'));

  it('never puts two characters on one tile, however long they wander', () => {
    START_STREET();
    state.busy = new Set();
    for (let i = 0; i < 400; i++) {
      tick(2);
      const seen = new Set();
      for (const c of walkers()) {
        const key = c.x + ',' + c.y;
        expect(seen.has(key)).toBe(false);
        seen.add(key);
      }
    }
  });

  it('keeps everyone off tiles a vehicle or passer-by is on', () => {
    START_STREET();
    // pretend the whole map is under traffic but the tiles people already stand on
    const free = new Set(walkers().map((c) => c.y * W + c.x));
    state.busy = new Set([...Array(W * H).keys()].filter((i) => !free.has(i)));
    const where = new Map(walkers().map((c) => [c, c.x + ',' + c.y]));
    const flew = new Set();
    for (let i = 0; i < 50; i++) {
      tick(2);
      for (const c of where.keys()) if (c.act?.kind === 'fly') flew.add(c); // flyers pass over the traffic
    }
    for (const [c, at] of where) if (!flew.has(c)) expect(c.x + ',' + c.y).toBe(at);
    state.busy = new Set();
  });
});
