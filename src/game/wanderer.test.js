// Aren on his own: he moves by himself, travels between realms, is found by search, and is only held while possessed.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { state, hero, currentView, characters, isHeroHere, gaze } from './state.js';
import { ORIGINAL } from './realms.js';
import { W, H, rng } from './world.js';
import { tick } from './sim.js';
import { newChronicle } from './story.js';
import { newBook, tellNew } from './book.js';
import { makeLook } from './storyLook.js';
import { search } from './search.js';
import { snapshot, restore } from './save.js';
import { groundOf } from './ground.js';
import { talk, provoke, challenge, empower, possess, release, move, zoomIn, zoomOut, goTo, deleteRealmAt, addMultiverse, deleteMultiverse } from './actions.js'; // prettier-ignore

const STREET = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 23, y: 12 },
  { x: 20, y: 10 },
];
const PLANET = STREET.slice(0, 4);
const steps = (path) => path.map(({ x, y }) => ({ x, y }));

function go(path) {
  Object.assign(state, {
    small: false,
    path: steps(path),
    root: ORIGINAL,
    multiverses: [ORIGINAL],
    realms: {},
    views: {},
    controlled: null,
    selected: null,
    hover: null,
    picked: null,
    frame: 0,
    chronicle: newChronicle(),
    book: newBook(),
  });
  state.view = currentView();
  const [x, y] = state.view.street ? [220, 143] : [20, 13];
  state.eye = { x, y };
  Object.assign(hero, { x, y, t: 10, rel: 0, hurt: 0, step: null, act: null, awake: false, stay: 1e6 });
  hero.at = { root: ORIGINAL, path: steps(path) };
}
const run = (ticks) => {
  for (let i = 0; i < ticks; i++) tick(1);
};
beforeEach(() => vi.spyOn(Math, 'random').mockImplementation(rng(5)));
afterEach(() => vi.restoreAllMocks());

describe('Aren, free', () => {
  it.each([
    ['a planet', PLANET],
    ['a street', STREET],
  ])('walks about by himself on %s, on open ground', (_, path) => {
    go(path);
    const seen = new Set();
    for (let i = 0; i < 200; i++) {
      tick(1);
      seen.add(hero.x + ',' + hero.y);
      if (hero.awake) expect(groundOf(state.view).cost(hero.x, hero.y)).toBeLessThan(Infinity);
    }
    expect(seen.size).toBeGreaterThan(8);
  });

  it('settles where there is room to walk, not on a ledge between cliffs', () => {
    const STEEP = PLANET.concat({ x: 39, y: 18 }); // a mountainside, seen in the browser 2026-12-28
    go(STEEP);
    state.path = STEEP.slice(0, 4).concat({ x: 39, y: 18, i: 6, j: 7 });
    state.view = currentView();
    Object.assign(hero, { x: 241, y: 207, awake: false });
    const seen = new Set();
    for (let i = 0; i < 200; i++) {
      tick(1);
      seen.add(hero.x + ',' + hero.y);
    }
    expect(seen.size).toBeGreaterThan(8);
  });

  it('does not answer to the keys: they move the view', () => {
    go(PLANET);
    tick(0);
    const at = [hero.x, hero.y];
    move(1, 0);
    expect(state.eye).toEqual({ x: 21, y: 13 });
    expect([hero.x, hero.y]).toEqual(at);
  });

  it('stays behind when the player zooms, and is there when they come back', () => {
    go(PLANET);
    state.hover = { x: 20, y: 10 };
    zoomIn();
    expect(isHeroHere()).toBe(false);
    expect(characters()).not.toContain(hero);
    zoomOut();
    expect(characters()).toContain(hero);
    expect(state.chronicle.beats.some((b) => b.kind === 'arrive')).toBe(false);
  });

  it('travels through every layer while nobody watches, never into a sun or the sea', () => {
    go(PLANET);
    zoomOut();
    const layers = new Set();
    for (let n = 0; n < 150; n++) {
      hero.stay = 1;
      tick(1);
      const { path } = hero.at;
      layers.add(path.length);
      const size = path.length === 5 ? { w: 440, h: 286 } : { w: W, h: H };
      expect(hero.x >= 0 && hero.x < size.w && hero.y >= 0 && hero.y < size.h).toBe(true);
      const beat = state.chronicle.beats.findLast((b) => b.kind === 'wander');
      expect(beat).toMatchObject({ a: 'hero', layer: 5 - path.length });
    }
    expect([...layers].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(Object.keys(state.views).length).toBeLessThan(4); // his travels build no realms
    const text = tellNew(state, makeLook(state, hero)).blocks.map((b) => b.text ?? b.title).join(' '); // prettier-ignore
    expect(text).toMatch(/Aren/);
    expect(text).not.toMatch(/undefined|null|NaN/);
  });

  it('walks out of sight before he leaves a street the player looks at', () => {
    go(STREET);
    const { street } = state.view;
    for (const j of [4, 5, 6]) for (const i of [4, 5, 6]) street.ground.need(i, j); // as the 3D view makes ready
    run(5);
    hero.stay = 1;
    let was = null;
    for (let i = 0; i < 1500 && isHeroHere(); i++) {
      was = Math.hypot(hero.x - state.eye.x, hero.y - state.eye.y);
      tick(1);
    }
    expect(isHeroHere()).toBe(false);
    expect(was).toBeGreaterThan(34);
  });

  it('is hunted by nobody while nobody is possessed', () => {
    go(PLANET);
    const [a] = state.view.npcs;
    a.rel = -3;
    run(100);
    expect(state.chronicle.beats.some((b) => b.cause === 'hunt')).toBe(false);
  });
});

describe('possessing Aren', () => {
  const take = () => {
    state.selected = hero;
    possess();
  };

  it('holds him still but for the keys, and he comes along through the layers', () => {
    go(PLANET);
    tick(0);
    take();
    const { x, y } = hero;
    hero.stay = 1;
    run(30);
    expect([hero.x, hero.y, isHeroHere()]).toEqual([x, y, true]);
    state.hover = { x: 20, y: 10 };
    expect(zoomIn()).toContain('arrives in');
    expect(state.controlled).toBe(hero);
    expect(hero.at.path).toHaveLength(5);
  });

  it('release sets him free where he stands, and the view stays there', () => {
    go(PLANET);
    tick(0);
    take();
    const { x, y } = hero;
    expect(release()).toContain(`You let ${hero.name} go`);
    expect(state.controlled).toBeNull();
    expect(gaze()).toEqual({ x, y });
    run(60);
    expect([hero.x, hero.y]).not.toEqual([x, y]);
    expect(release()).toMatch(/not possessing/);
  });
});

describe('with nobody possessed', () => {
  it('talk, provoke and challenge ask for someone to act through; empower works', () => {
    go(PLANET);
    const npc = (state.selected = state.view.npcs[0]);
    for (const act of [talk, provoke, challenge]) expect(act()).toMatch(/Possess someone first/);
    expect(state.chronicle.beats).toEqual([]);
    const { t } = npc;
    empower();
    expect(npc.t).toBe(t + 1);
  });
});

describe('searching for Aren', () => {
  it('finds the realm he is in and goes to him there, on the right part of a street', () => {
    go(PLANET);
    hero.at = { root: ORIGINAL, path: steps(STREET) };
    Object.assign(hero, { x: 60, y: 40, awake: false });
    zoomOut();
    const [found] = search(state, hero, 'aren');
    expect(found).toMatchObject({ char: hero, root: ORIGINAL });
    goTo(found.root, found.path, found.char);
    expect(state.selected).toBe(hero);
    expect(characters()).toContain(hero);
    expect(hero.awake).toBe(true);
    expect(Math.hypot(state.eye.x - hero.x, state.eye.y - hero.y)).toBeLessThan(25);
    expect(state.view.origin).toEqual([W, H]);
  });

  it('looks at him on a planet too, not at its middle', () => {
    go(PLANET);
    Object.assign(hero, { x: 3, y: 9 });
    zoomOut();
    goTo(ORIGINAL, hero.at.path, hero);
    expect(Math.hypot(state.eye.x - 3, state.eye.y - 9)).toBeLessThan(2);
  });

  it('turns the view to him in the realm on screen', () => {
    go(STREET);
    Object.assign(hero, { x: 60, y: 40 });
    goTo(ORIGINAL, state.path, hero);
    expect(state.eye).toEqual({ x: 60, y: 40 });
    expect(hero.awake).toBe(true);
  });
});

describe('when his realm is erased', () => {
  it('he stands on the map above it', () => {
    go(PLANET);
    hero.at = { root: ORIGINAL, path: steps(STREET) };
    deleteRealmAt(steps(PLANET));
    expect(steps(hero.at.path)).toEqual(steps(PLANET.slice(0, 3)));
    expect([hero.x, hero.y]).toEqual([23, 12]);
  });

  it('or in the first multiverse left', () => {
    go([]);
    addMultiverse({ name: 'Temp', desc: '' });
    hero.at = { root: 'mv2', path: [] };
    deleteMultiverse('mv2');
    expect(hero.at).toEqual({ root: ORIGINAL, path: [] });
  });
});

describe('a save', () => {
  it('keeps where he is and what the player looks at, apart', () => {
    go(PLANET);
    hero.at = { root: ORIGINAL, path: steps(STREET) };
    Object.assign(hero, { x: 300, y: 200 });
    state.eye = { x: 5, y: 6 };
    const back = restore(JSON.parse(JSON.stringify(snapshot(state, hero))));
    expect(back.eye).toEqual({ x: 5, y: 6 });
    expect(back.path).toHaveLength(4);
    expect(back.hero).toMatchObject({ x: 300, y: 200, at: { root: ORIGINAL } });
    expect(steps(back.hero.at.path)).toEqual(steps(STREET));
  });

  it('from before he went his own way puts him where the player was', () => {
    go(PLANET);
    const old = JSON.parse(JSON.stringify(snapshot(state, hero)));
    delete old.eye;
    delete old.hero.at;
    const back = restore({ ...old, version: 34 });
    expect(back.eye).toEqual({ x: 20, y: 13 });
    expect(back.hero.at.path).toEqual(back.path);
  });

  it('naming a realm for him that cannot be is refused', () => {
    go(PLANET);
    const data = JSON.parse(JSON.stringify(snapshot(state, hero)));
    data.hero.at.root = 'mv9';
    expect(() => restore(data)).toThrow(/hero.at.root/);
  });
});
