import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TIERS, BASE, W, H, MIDDLE, SPAN } from './world.js';
import { state, hero, currentView, lookAt } from './state.js';
import { MAX_CUSTOM } from './custom.js';
import { ORIGINAL, isErased } from './realms.js';
import { homeSteps } from './beyondMap.js';
import { newChronicle } from './story.js';
import { NATURAL } from './civilization.js';
import {
  move,
  zoomIn,
  canEnter,
  zoomOut,
  glideIn,
  glideOut,
  arrive,
  jumpTo,
  clickTile,
  talk,
  empower,
  challenge,
  possess,
  release,
  addCustom,
  canAddCustom,
  scaleNote,
  switchMultiverse,
  addMultiverse,
  deleteMultiverse,
  addRealmOnTile,
  editRealmAt,
  deleteRealmAt,
  describeRealm,
  targetTile,
  goTo,
  streetAt,
  goToStreet,
  lookFrom,
} from './actions.js';

state.small = true; // streets of one cell (realms.js): these tests set people on exact tiles of it

const someone = () => ({
  name: 'Rex',
  col: '#123456',
  f: 0,
  t: 12,
  st: { pow: 50, spd: 50, dur: 50, int: 50, cha: 50 },
});

beforeEach(() => {
  state.path = [];
  state.root = ORIGINAL;
  state.multiverses = [ORIGINAL];
  state.realms = {};
  state.views = {};
  state.view = currentView();
  Object.assign(hero, { x: 20, y: 13, t: 10 });
  state.controlled = hero;
  state.selected = null;
  state.hover = null;
  state.picked = null;
  state.chronicle = newChronicle();
});

describe('zooming', () => {
  it("climbs out of the multiverse into the novel's stack, up to the Megaverses and no further", () => {
    expect(zoomOut()).toContain('Osmontian Reality');
    expect(state.root).toBe('^root');
    for (let k = 0; k < 30 && state.path.length; k++) zoomOut();
    expect(state.view.L).toBe(24);
    expect(zoomOut()).toMatch(/^Already at the topmost realm: the Megaverses/);
    for (const step of homeSteps('root')) {
      state.hover = step; // back down the home chain, to the multiverse it began in
      zoomIn();
    }
    expect(state.root).toBe(ORIGINAL);
    expect(state.view.L).toBe(5);
    state.hover = null;
    zoomOut();
    while (state.path.length > 2) zoomOut();
    for (let k = 0; k < 17; k++) zoomIn(); // down the middle every time: another Cosmos of the stack
    expect(state.view.L).toBe(5);
    expect(state.cosmoses[state.root]).toMatchObject({ stack: 'root' });
  });

  it('dives into the hovered tile and puts the hero in the centre', () => {
    state.hover = { x: 3, y: 4 };
    Object.assign(hero, { x: 0, y: 0 });
    expect(zoomIn()).toContain(`arrives in ${state.view.name}`);
    expect(state.path).toHaveLength(1);
    expect(state.path[0]).toMatchObject({ x: 3, y: 4 });
    expect([hero.x, hero.y]).toEqual([20, 13]);
    expect(state.view.L).toBe(4);
  });

  it('refuses to enter a sun: nothing can live inside one', () => {
    for (let i = 0; i < 3; i++) {
      state.hover = { x: 3, y: 4 };
      zoomIn();
    }
    expect(state.view.L).toBe(2); // Multiverse → Universe → Galaxy → Star System
    state.hover = { x: 20, y: 13 };
    expect(state.view.g[13 * 40 + 20].n).toBe('sun');
    expect(zoomIn()).toMatch(/sun/i);
    expect(state.path).toHaveLength(3);
    expect(canEnter(state.view.g[13 * 40 + 20])).toBe(false);
    expect(canEnter(state.view.g[0])).toBe(true); // deep space at the corner
  });

  it('comes back out to the tile it entered', () => {
    state.hover = { x: 3, y: 4 };
    zoomIn();
    zoomOut();
    expect([hero.x, hero.y, state.path.length]).toEqual([3, 4, 0]);
  });

  it('jumps up several layers at once, landing where zooming out step by step would', () => {
    const dive = () => {
      for (const [x, y] of [
        [3, 4],
        [7, 8],
        [11, 12],
      ]) {
        state.hover = { x, y };
        zoomIn();
      }
    };
    dive();
    zoomOut();
    zoomOut();
    const stepwise = { path: [...state.path], at: [hero.x, hero.y], view: state.view.name };
    zoomOut(); // back to the top, then dive again and jump
    dive();
    expect(jumpTo(1)).toContain(`arrives in ${stepwise.view}`);
    expect({ path: [...state.path], at: [hero.x, hero.y], view: state.view.name }).toEqual(stepwise);
  });

  it('jumping to the current layer, or past it, changes nothing', () => {
    state.hover = { x: 3, y: 4 };
    zoomIn();
    const before = state.view;
    expect(jumpTo(1)).toBeNull();
    expect(jumpTo(5)).toBeNull();
    expect(state.view).toBe(before);
  });

  it('stops at Street', () => {
    state.path = [1, 2, 3, 4, 5].map((x) => ({ x, y: 1 }));
    state.view = currentView();
    expect(zoomIn()).toBe('Street is the finest layer in this prototype.');
  });
});

describe('actions on another character', () => {
  it('need someone other than the controlled character', () => {
    expect(talk()).toBe('Select another character first.');
    state.selected = hero;
    expect(talk()).toBe('Select another character first.');
  });

  it('talk raises trust up to 3', () => {
    const npc = (state.selected = state.view.npcs[0]);
    for (let i = 0; i < 5; i++) talk();
    expect(npc.rel).toBe(3);
  });

  it('empower stops at the top tier and stats stop at 99', () => {
    const npc = (state.selected = state.view.npcs[0]);
    for (let i = 0; i < TIERS.length + 10; i++) empower();
    expect(npc.t).toBe(TIERS.length - 1);
    expect(Object.values(npc.st).every((v) => v === 99)).toBe(true);
  });

  it('possess and release move control', () => {
    const npc = (state.selected = state.view.npcs[0]);
    possess();
    expect(state.controlled).toBe(npc);
    release();
    expect(state.controlled).toBeNull();
  });
});

describe('clicking the map', () => {
  it('selects a character on the tile', () => {
    const npc = state.view.npcs[0];
    clickTile(npc.x, npc.y);
    expect(state.selected).toBe(npc);
  });

  it('sends a trusting selected character to an empty tile, but not an untrusting one', () => {
    const npc = (state.selected = state.view.npcs[0]);
    const empty = { x: 39, y: 25 };
    expect(clickTile(empty.x, empty.y)).toContain('does not move');
    npc.rel = 2;
    expect(clickTile(empty.x, empty.y)).toContain('strides off');
    expect([npc.tx, npc.ty]).toEqual([39, 25]);
  });
});

describe('dragging the 3D view (Google Earth style)', () => {
  it('makes the tile in the middle of the view the one the keys move on from, with nobody possessed', () => {
    state.controlled = null;
    state.eye = { x: 20, y: 13 };
    lookFrom(7, 4);
    expect(state.eye).toEqual({ x: 7, y: 4 });
    move(1, 0);
    expect(state.eye).toEqual({ x: 8, y: 4 });
    lookFrom(-5, 999); // a hit past the edge stays on the map
    expect(state.eye).toEqual({ x: 0, y: H - 1 });
  });

  it('leaves the eye alone while someone is possessed: the camera follows them', () => {
    state.controlled = hero;
    state.eye = { x: 20, y: 13 };
    lookFrom(3, 3);
    expect(state.eye).toEqual({ x: 20, y: 13 });
  });
});

describe('custom characters', () => {
  it('gives custom characters stable ids in the order they were added', () => {
    addCustom(someone());
    addCustom(someone());
    expect(state.view.npcs.slice(6).map((n) => n.id)).toEqual(['root#c0', 'root#c1']);
  });

  it('adds one on the controlled tile and selects it', () => {
    expect(addCustom(someone())).toContain('Rex of the');
    expect(state.selected).toMatchObject({ name: 'Rex', x: 20, y: 13, custom: 1, home: state.view.name });
  });

  it('throws the form message for bad input and adds nothing', () => {
    expect(() => addCustom({ ...someone(), name: '' })).toThrow(/Name must be/);
    expect(state.view.npcs).toHaveLength(6);
  });

  it('allows at most MAX_CUSTOM per view', () => {
    for (let i = 0; i < MAX_CUSTOM; i++) addCustom(someone());
    expect(canAddCustom()).toBe(false);
  });
});

describe('scaleNote', () => {
  it('compares the controlled tier with the layer base', () => {
    hero.t = BASE[state.view.L];
    expect(scaleNote()).toBe('Fits this layer.');
    hero.t = BASE[state.view.L] - 2;
    expect(scaleNote()).toBe('Tiny at this scale.');
    hero.t = BASE[state.view.L] + 4;
    expect(scaleNote()).toBe('Towers over this layer.');
  });
});

describe('realm editing', () => {
  const dive = (...tiles) => {
    for (const [x, y] of tiles) {
      state.hover = { x, y };
      zoomIn();
    }
    state.hover = null;
  };

  it('adds a multiverse and moves you to its top, with a different world', () => {
    const startName = state.view.name;
    expect(addMultiverse({ name: 'Second Sky', desc: '' })).toContain('Second Sky');
    expect([state.root, state.path.length, state.view.name]).toEqual(['mv2', 0, 'Second Sky']);
    switchMultiverse(ORIGINAL);
    expect(state.view.name).toBe(startName);
  });

  it('deleting the multiverse you are in moves you to the first one left', () => {
    addMultiverse({ name: 'Temp', desc: '' });
    deleteMultiverse('mv2');
    expect([state.root, state.multiverses]).toEqual([ORIGINAL, [ORIGINAL]]);
    expect(() => deleteMultiverse(ORIGINAL)).toThrow(/last multiverse/);
  });

  it('adds a realm on a tile of the current map; zooming in enters it under its new name', () => {
    addRealmOnTile({ x: 2, y: 3 }, { name: 'Made Here', desc: '', kind: 'universe' });
    state.hover = { x: 2, y: 3 };
    expect(zoomIn()).toContain('arrives in Made Here');
  });

  it('edits the current realm name', () => {
    dive([3, 4]);
    editRealmAt(state.path, { name: 'Renamed', desc: '' });
    expect(state.view.name).toBe('Renamed');
  });

  it('erasing the realm you are in moves you up onto its erased tile, which cannot be entered', () => {
    dive([3, 4], [5, 6]);
    const doomed = state.path.slice(0, 1);
    expect(deleteRealmAt(doomed)).toContain('was erased');
    expect(state.path).toEqual([]);
    expect([hero.x, hero.y]).toEqual([3, 4]);
    expect(isErased(state, ORIGINAL, doomed)).toBe(true);
    state.hover = { x: 3, y: 4 };
    expect(zoomIn()).toBe('That realm was erased; there is nothing left to enter.');
  });

  it('erasing a realm on the map you are viewing keeps you where you are', () => {
    dive([3, 4]);
    const tile = state.path.concat({ x: 9, y: 9 });
    deleteRealmAt(tile);
    expect(state.path).toHaveLength(1);
  });
});

describe('realm panel helpers', () => {
  it("targets the picked tile, or the controlled character's tile when nothing is picked", () => {
    expect(targetTile()).toEqual({ x: hero.x, y: hero.y });
    state.picked = { x: 4, y: 5 };
    expect(targetTile()).toEqual({ x: 4, y: 5 });
  });

  it('forgets the picked tile when you change map', () => {
    state.picked = { x: 4, y: 5 };
    state.hover = { x: 4, y: 5 };
    zoomIn();
    expect(state.picked).toBeNull();
  });

  it('describes a realm: name, description, layer, civilization, and whether it can be edited', () => {
    addRealmOnTile({ x: 2, y: 3 }, { name: 'Mine', desc: 'Notes here', kind: 'universe' });
    expect(describeRealm([{ x: 2, y: 3 }])).toEqual({
      L: 4,
      kind: 'a Universe',
      name: 'Mine',
      desc: 'Notes here',
      layer: 'Universe',
      novel: 'Universe',
      civ: expect.stringMatching(/civilization/),
      civAbout: expect.any(String),
      civSet: 'random',
      erased: false,
      edited: true,
    });
    deleteRealmAt([{ x: 2, y: 3 }]);
    expect(describeRealm([{ x: 2, y: 3 }])).toMatchObject({ erased: true, layer: 'Universe' });
    expect(describeRealm([])).toMatchObject({
      layer: 'Multiverse',
      novel: 'Cosmos',
      erased: false,
      edited: false,
    });
  });
});

describe("setting a realm's civilization", () => {
  it('makes a new realm the civilization chosen, and re-sets it on edit', () => {
    addRealmOnTile({ x: 2, y: 3 }, { name: 'Forge', desc: '', kind: 'universe', civ: 4 });
    expect(describeRealm([{ x: 2, y: 3 }])).toMatchObject({
      civSet: 4,
      civ: expect.stringMatching(/^Type IV/),
    });
    editRealmAt([{ x: 2, y: 3 }], { name: 'Forge', desc: '', civ: 'natural' });
    expect(describeRealm([{ x: 2, y: 3 }])).toMatchObject({ civSet: 'natural', civ: NATURAL.label });
    editRealmAt([{ x: 2, y: 3 }], { name: 'Forge', desc: '', civ: 'random' });
    expect(describeRealm([{ x: 2, y: 3 }]).civSet).toBe('random');
    expect(() => addRealmOnTile({ x: 2, y: 3 }, { name: 'Bad', kind: 'universe', civ: 9 })).toThrow(
      /Civilization/,
    );
  });

  it('rebuilds the realm you stand in when its civilization changes, keeping you there', () => {
    const before = state.view;
    editRealmAt(state.path, { name: state.view.name, desc: '', civ: 1 });
    expect(state.view).not.toBe(before);
    expect(state.controlled).toBe(hero);
    const same = state.view;
    editRealmAt(state.path, { name: 'Renamed only', desc: '', civ: 1 });
    expect(state.view).toBe(same); // a rename alone keeps the view and its people
    expect(state.view.name).toBe('Renamed only');
  });
});

describe('goTo (search results)', () => {
  it('opens a realm anywhere: sets multiverse and path, with tile names, and enters it', () => {
    const target = [
      { x: 3, y: 4 },
      { x: 5, y: 6 },
    ];
    const line = goTo(ORIGINAL, target);
    expect(state.path.map(({ x, y }) => ({ x, y }))).toEqual(target);
    expect(state.path.every((s) => typeof s.n === 'string' && s.n)).toBe(true);
    expect(line).toContain(`arrives in ${state.view.name}`);
  });

  it('switches multiverse when the result is in another one', () => {
    addMultiverse({ name: 'Second Sky', desc: '' });
    switchMultiverse(ORIGINAL);
    goTo('mv2', []);
    expect([state.root, state.view.name]).toEqual(['mv2', 'Second Sky']);
  });

  it('selects a character after opening its realm', () => {
    const npc = state.view.npcs[2];
    goTo(ORIGINAL, [], npc);
    expect(state.selected).toBe(npc);
  });

  it('arrives at a given tile, as when opening a place found by search', () => {
    goTo(ORIGINAL, [{ x: 3, y: 4 }], null, { x: 7, y: 9 });
    expect([hero.x, hero.y]).toEqual([7, 9]);
  });

  it('refuses an erased realm', () => {
    deleteRealmAt([{ x: 3, y: 4 }]);
    expect(goTo(ORIGINAL, [{ x: 3, y: 4 }])).toBe('That realm was erased; there is nothing left to open.');
  });
});

describe('story beats from actions', () => {
  const last = () => state.chronicle.beats.at(-1);

  it('records talk, provoke and empower with who did it to whom', () => {
    const npc = (state.selected = state.view.npcs[0]);
    talk();
    expect(last()).toMatchObject({
      kind: 'talk',
      a: 'hero',
      b: npc.id,
      aName: hero.name,
      bName: npc.name,
      rel: 1,
    });
    empower();
    expect(last()).toMatchObject({ kind: 'empower', b: npc.id, tier: npc.t });
  });

  it('records a challenge as a fight caused by the player', () => {
    state.selected = state.view.npcs[0];
    challenge();
    expect(last()).toMatchObject({ kind: 'fight', cause: 'challenge', a: 'hero', b: state.view.npcs[0].id });
  });

  it('records arrivals with the layer, and the place on every beat', () => {
    state.hover = { x: 3, y: 4 };
    zoomIn();
    expect(last()).toMatchObject({ kind: 'arrive', a: 'hero', layer: 4, placeName: state.view.name });
  });

  it('records world changes', () => {
    addMultiverse({ name: 'Story Sky', desc: '' });
    expect(
      state.chronicle.beats.some(
        (b) => b.kind === 'world' && b.action === 'new-multiverse' && b.name === 'Story Sky',
      ),
    ).toBe(true);
  });
});

describe('going to a neighbouring street', () => {
  beforeEach(() => Object.assign(state, { small: false, views: {} }));
  afterEach(() => Object.assign(state, { small: true, views: {} }));
  const START = [
    { x: 12, y: 8 },
    { x: 25, y: 14 },
    { x: 19, y: 9 },
    { x: 23, y: 12 },
  ];
  const onStreet = (x, y) => {
    state.path = START.concat({ x, y });
    state.view = currentView();
  };

  it('walks to other land of the same street, and lands on the tile that was double-clicked', () => {
    onStreet(10, 5);
    const name = state.view.name;
    goToStreet(1, -1, 5, 9);
    expect(state.path[4]).toMatchObject({ x: 10, y: 5, i: MIDDLE + 1, j: MIDDLE - 1 });
    expect(state.view.name).toBe(name);
    expect([hero.x, hero.y]).toEqual([(MIDDLE + 1) * W + 5, (MIDDLE - 1) * H + 9]); // its place on the whole street
    goToStreet(-1, 1, 5, 9); // and back to the middle, where the street's people are
    expect(state.path[4]).toEqual({ x: 10, y: 5 });
  });

  it('walks into the street next door past the last of its land', () => {
    onStreet(10, 5);
    const name = streetAt(MIDDLE + 1, -MIDDLE - 1).name;
    expect(name).not.toBe(state.view.name);
    const line = goToStreet(MIDDLE + 1, -MIDDLE - 1, 3, 7);
    expect(state.path[4]).toMatchObject({ x: 11, y: 4, i: 0, j: SPAN - 1 });
    expect(Math.hypot(hero.x - 3, hero.y - (SPAN - 1) * H - 7)).toBeLessThan(3); // there, or beside the tree that stands there
    expect(state.path.slice(0, 4)).toEqual(START);
    expect(state.view.name).toBe(name);
    expect(line).toContain(name);
  });

  it('lets the hero walk off the edge of the land in view onto the next, and no one else', () => {
    onStreet(10, 5);
    state.controlled = hero;
    const { street } = state.view;
    const stand = (c, x, y) => {
      const { i, j } = { i: Math.floor(x / W), j: Math.floor(y / H) };
      street.ground.need(i, j);
      Object.assign(c, { x, y, step: null, act: null, awake: true });
      state.controlled = c;
      lookAt(c);
    };
    // a row where nothing stands on either side of the edge between two cells
    const edge = (MIDDLE + 1) * W;
    street.ground.need(MIDDLE + 1, MIDDLE);
    const y = Array.from({ length: H }, (_, k) => MIDDLE * H + k).find((row) =>
      street.ground.canPass(edge - 1, row, edge, row),
    );
    stand(hero, edge - 1, y);
    move(1, 0);
    expect(hero.x).toBe(edge);
    expect(state.path[4]).toMatchObject({ x: 10, y: 5, i: MIDDLE + 1, j: MIDDLE });
    expect(state.view.street).toBe(street);
    // off the street's own west edge: the hero into the next one, nobody else
    const [other] = street.npcs;
    stand(other, 0, 5 * H + 8);
    move(-1, 0);
    expect(other.x).toBe(0);
    expect(state.path[4]).toMatchObject({ x: 10, y: 5, i: 0, j: 5 });
    stand(hero, 0, 5 * H + 8);
    move(-1, 0);
    expect(state.path[4]).toMatchObject({ x: 9, y: 5, i: SPAN - 1, j: 5 });
    expect(state.view.street).not.toBe(street);
  });

  it('wraps round the planet east-west', () => {
    onStreet(39, 5);
    goToStreet(MIDDLE + 1, 0, 0, 0);
    expect(state.path[4]).toMatchObject({ x: 0, y: 5 });
  });

  it('refuses past the poles, onto erased streets and away from the street layer', () => {
    onStreet(10, 0);
    const [up, east] = [-MIDDLE - 1, MIDDLE + 1];
    expect(streetAt(0, up)).toBeNull();
    expect(goToStreet(0, up, 0, 0)).toBe('There is no street over there to go to.');
    expect(state.path[4]).toMatchObject({ x: 10, y: 0 });
    deleteRealmAt(START.concat({ x: 11, y: 0 }));
    onStreet(10, 0);
    expect(streetAt(east, 0)).toBeNull();
    state.path = START;
    state.view = currentView();
    expect(streetAt(1, 0)).toBeNull();
  });
});

describe('describing a realm', () => {
  it("names the realm's civilization on the Kardashev scale, or says it has none, and explains it", () => {
    const { civ, civAbout } = describeRealm([{ x: 12, y: 8 }]);
    expect(civ).toMatch(/^(Type (0|I|II|III|IV|V) · [a-z-]+ civilization|No civilization · natural)$/);
    expect(civAbout.length).toBeGreaterThan(20);
  });
});

describe('passing through by wheel', () => {
  const beats = () => state.chronicle.beats.filter((b) => b.kind === 'arrive').length;

  it('changes realm without telling the story until the player rests', () => {
    expect(glideIn({ x: 12, y: 8 })).toBe(null);
    expect(state.path).toHaveLength(1);
    expect(state.view.L).toBe(4);
    expect(beats()).toBe(0);
    expect(arrive()).toContain(state.view.name);
    expect(beats()).toBe(1);
  });

  it('comes out on the tile it went in by', () => {
    glideIn({ x: 12, y: 8 });
    expect(glideOut()).toBe(null);
    expect(state.path).toEqual([]);
    expect(Math.abs(hero.x - 12) + Math.abs(hero.y - 8)).toBeLessThan(4);
    expect(glideOut()).toBe(null); // on out of the multiverse, into the Reality round it
    expect(state.root).toBe('^root');
    expect(state.view.L).toBe(6);
  });

  it('refuses what cannot be entered and stays put', () => {
    state.path = [
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: 3, y: 3 },
    ];
    state.view = currentView();
    const i = state.view.g.findIndex((c) => c.n === 'sun');
    expect(i).toBeGreaterThanOrEqual(0);
    const before = state.view;
    expect(glideIn({ x: i % 40, y: Math.floor(i / 40) })).toMatch(/sun/);
    expect(state.view).toBe(before);
    expect(state.path).toHaveLength(3);
  });
});
