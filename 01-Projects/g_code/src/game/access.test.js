import { describe, it, expect, beforeEach } from 'vitest';
import { W } from './world.js';
import { state, hero, currentView, characters } from './state.js';
import { ORIGINAL, realmKey, buildView } from './realms.js';
import { obstacles, clearSpot } from './obstacles.js';
import { move, PRIVATE_NOTE } from './actions.js';
import { snapshot, restore } from './save.js';
import { makeCrowd, stepCrowd, spotOf } from './crowd.js';

// The starting planet made Type I: its airport (runway street 20,7; terminal street 20,10) and its east-west port
// (basin street 34,10) are laid out (game/airports.test.js, game/ports.test.js).
const PLANET = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 23, y: 12 },
];
const RUNWAY = PLANET.concat({ x: 20, y: 7 });
const TERMINAL = PLANET.concat({ x: 20, y: 10 });
const BASIN = PLANET.concat({ x: 34, y: 10 });
const world = () => ({
  root: ORIGINAL,
  multiverses: [ORIGINAL],
  realms: { [realmKey(ORIGINAL, PLANET)]: { civ: 1 } },
  views: {},
});
const viewAt = (path) => buildView(world(), ORIGINAL, path);

describe('private premises at airports and ports', () => {
  it('closes the airside and the docks to everyone, but not the terminal or the car park', () => {
    const v = viewAt(TERMINAL);
    const solid = obstacles(v);
    let open = 0;
    v.g.forEach((cell, i) => {
      if (cell.private) expect(solid.has(i)).toBe(true);
      if (cell.airport === 'terminal' || cell.airport === 'parking') {
        expect(cell.private).toBe(false);
        open++;
      }
    });
    expect(open).toBeGreaterThan(0);
    expect(v.g.some((c) => c.airport === 'apron' && c.private)).toBe(true);
  });

  it('keeps every character off private ground: on the terminal street they stand in public places', () => {
    const v = viewAt(TERMINAL);
    const here = v.npcs.filter((c) => !c.away);
    expect(here.length).toBe(v.npcs.length); // there is room for them all
    for (const c of here) expect(v.g[c.y * W + c.x].private).toBeFalsy();
  });

  it('sends the characters of a street that is all runway or all harbour away, keeping them for the save', () => {
    for (const path of [RUNWAY, BASIN]) {
      const v = viewAt(path);
      expect(v.g.every((c) => c.private)).toBe(true);
      expect(v.npcs).toHaveLength(10);
      expect(v.npcs.every((c) => c.away)).toBe(true);
    }
  });

  it('leaves no one away on a natural planet, where there is no airport', () => {
    const v = buildView({ ...world(), realms: {} }, ORIGINAL, RUNWAY);
    expect(v.npcs.some((c) => c.away)).toBe(false);
  });
});

describe('the hero at the fence', () => {
  beforeEach(() => {
    Object.assign(state, { root: ORIGINAL, multiverses: [ORIGINAL], realms: world().realms, views: {} });
    state.path = TERMINAL;
    state.view = currentView();
    state.controlled = hero;
  });

  it('is turned back with a note when stepping onto private ground', () => {
    const v = state.view;
    // a public tile with a private one right above it: the car park's edge or the terminal's apron side
    const i = v.g.findIndex((c, k) => !c.private && k >= W && v.g[k - W].private && !obstacles(v).has(k));
    expect(i).toBeGreaterThan(-1);
    Object.assign(hero, { x: i % W, y: Math.floor(i / W), step: null, act: null });
    expect(move(0, -1)).toBe(PRIVATE_NOTE);
    expect(hero.step ?? null).toBe(null);
  });

  it('does not list characters who are away', () => {
    state.path = RUNWAY;
    state.view = currentView();
    expect(characters()).toEqual([hero]);
  });
});

describe('saves made before the airports', () => {
  it('move a character saved on what is now private ground to a free tile', () => {
    Object.assign(state, { root: ORIGINAL, multiverses: [ORIGINAL], realms: world().realms, views: {} });
    state.path = TERMINAL;
    state.view = currentView();
    const v = state.view;
    const apron = v.g.findIndex((c) => c.airport === 'apron');
    const data = JSON.parse(JSON.stringify(snapshot(state, hero)));
    const saved = data.views[realmKey(ORIGINAL, TERMINAL)][0];
    Object.assign(saved, { x: apron % W, y: Math.floor(apron / W) });
    data.version = 21;
    const r = restore(data);
    const c = r.views[realmKey(ORIGINAL, TERMINAL)].npcs[0];
    expect(r.views[realmKey(ORIGINAL, TERMINAL)].g[c.y * W + c.x].private).toBeFalsy();
    expect(clearSpot(r.views[realmKey(ORIGINAL, TERMINAL)], c.x, c.y)).toEqual({ x: c.x, y: c.y });
  });
});

describe('passers-by at an airport', () => {
  it('never walk onto private ground, even where the road grid ran before the airport', () => {
    let seen = 0;
    for (const path of [TERMINAL, PLANET.concat({ x: 20, y: 9 }), PLANET.concat({ x: 21, y: 11 })]) {
      const v = viewAt(path);
      const crowd = makeCrowd(v.g, v.seed, 1);
      for (let t = 0; t < 120; t += 0.25) {
        stepCrowd(crowd, t, 0.25);
        for (const p of crowd.people) {
          const at = spotOf(crowd, p);
          if (at.x < 0 || at.y < 0 || at.x >= W || at.y >= 26) continue;
          seen++;
          expect(v.g[Math.floor(at.y) * W + Math.floor(at.x)].private).toBeFalsy();
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});
