import { describe, it, expect } from 'vitest';
import { keyP, mk, W, NAMES, SPAN, MIDDLE } from './world.js';
import { withPeaks } from './space.js';
import {
  ORIGINAL,
  KINDS,
  realmKey,
  parseKey,
  seedKey,
  realmName,
  buildView,
  addMultiverse,
  deleteMultiverse,
  addRealm,
  editRealm,
  deleteRealm,
  isErased,
  checkRealmInput,
  neighbourStreets,
  homeStep,
  cellView,
} from './realms.js';

const START = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 23, y: 12 },
];
const freshWorld = () => ({ root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {}, path: [] });
const tileOf = (view, t) => view.g[t.y * W + t.x];

describe('keys and seeds', () => {
  it('leave the original multiverse exactly as before (same keys, seeds and names)', () => {
    const w = freshWorld();
    for (let d = 0; d <= START.length; d++) {
      const path = START.slice(0, d);
      expect(realmKey(ORIGINAL, path)).toBe(keyP(path));
      expect(seedKey(w.realms, ORIGINAL, path)).toBe(keyP(path));
    }
    expect(START.map((_, d) => realmName(w, ORIGINAL, START.slice(0, d + 1)))).toEqual([
      'Mardra Universe',
      'Exor Veil',
      'Exdrathu Expanse',
      'Veto Prime',
    ]);
    expect(realmName(w, ORIGINAL, [])).toBe('Osmontian'); // the setting's name for the default world
  });

  it('round-trips keys through parseKey', () => {
    for (const [root, path] of [
      [ORIGINAL, []],
      [ORIGINAL, START],
      ['mv2', []],
      ['mv2', START.slice(0, 2)],
    ]) {
      expect(parseKey(realmKey(root, path))).toEqual({ root, path });
    }
  });
});

describe('multiverses', () => {
  it('adds a new multiverse with its own world and optional name', () => {
    const w = freshWorld();
    const id = addMultiverse(w, { name: '', desc: '' });
    expect(id).toBe('mv2');
    expect(w.multiverses).toEqual([ORIGINAL, 'mv2']);
    expect(realmName(w, id, [])).not.toBe('Osmontian');
    expect(buildView(w, id, []).g).not.toEqual(buildView(w, ORIGINAL, []).g);
    const named = addMultiverse(w, { name: 'Home Cosmos', desc: 'Mine' });
    expect(named).toBe('mv3');
    expect(realmName(w, named, [])).toBe('Home Cosmos');
  });

  it('deletes a multiverse with everything inside it, but never the last one', () => {
    const w = freshWorld();
    const id = addMultiverse(w, { name: 'Gone', desc: '' });
    w.views[realmKey(id, [])] = buildView(w, id, []);
    addRealm(w, id, [], { x: 1, y: 1 }, { name: 'Inner', desc: '', kind: 'universe' });
    deleteMultiverse(w, id);
    expect(w.multiverses).toEqual([ORIGINAL]);
    expect(Object.keys(w.views).filter((k) => k.startsWith(id + ':'))).toEqual([]);
    expect(Object.keys(w.realms).filter((k) => k.startsWith(id + ':'))).toEqual([]);
    expect(() => deleteMultiverse(w, ORIGINAL)).toThrow(/last multiverse/);
  });
});

describe('realms on a map', () => {
  it('adds a realm on a tile: new name, the chosen kind on the parent map, a fresh interior', () => {
    const w = freshWorld();
    const parent = START.slice(0, 1); // a Universe map
    const tile = { x: 5, y: 6 };
    const before = buildView(w, ORIGINAL, parent.concat(tile));
    w.views[realmKey(ORIGINAL, parent)] = buildView(w, ORIGINAL, parent);
    addRealm(w, ORIGINAL, parent, tile, { name: 'New Galaxy', desc: 'Made by me', kind: 'clus' });
    expect(realmName(w, ORIGINAL, parent.concat(tile))).toBe('New Galaxy');
    expect(tileOf(w.views[realmKey(ORIGINAL, parent)], tile).n).toBe(NAMES.clus);
    expect(buildView(w, ORIGINAL, parent.concat(tile)).g).not.toEqual(before.g);
  });

  it('refuses a kind that does not belong to the map layer', () => {
    const w = freshWorld();
    expect(() => addRealm(w, ORIGINAL, [], { x: 1, y: 1 }, { name: 'X', desc: '', kind: 'forest' })).toThrow(
      /Kind/,
    );
    expect(KINDS[5]).toEqual(['universe']);
  });

  it('cannot add inside a Street (nothing below it)', () => {
    const w = freshWorld();
    const street = [...START, { x: 1, y: 1 }];
    expect(() =>
      addRealm(w, ORIGINAL, street, { x: 2, y: 2 }, { name: 'X', desc: '', kind: 'road' }),
    ).toThrow(/Street/);
  });

  it('edits name and description and renames the cached view and its residents', () => {
    const w = freshWorld();
    const path = START.slice(0, 2);
    const key = realmKey(ORIGINAL, path);
    w.views[key] = buildView(w, ORIGINAL, path);
    editRealm(w, ORIGINAL, path, { name: '  Renamed Veil ', desc: 'Notes' });
    expect(w.realms[key]).toMatchObject({ name: 'Renamed Veil', desc: 'Notes' });
    expect(w.views[key].name).toBe('Renamed Veil');
    expect(w.views[key].npcs.every((n) => n.home === 'Renamed Veil')).toBe(true);
    expect(buildView(w, ORIGINAL, path).npcs[0].home).toBe('Renamed Veil');
  });

  it('deletes a realm: its tile is erased, its contents and sub-realm edits are gone', () => {
    const w = freshWorld();
    const parent = START.slice(0, 1);
    const target = START.slice(0, 2);
    w.views[realmKey(ORIGINAL, parent)] = buildView(w, ORIGINAL, parent);
    w.views[realmKey(ORIGINAL, target)] = buildView(w, ORIGINAL, target);
    editRealm(w, ORIGINAL, START.slice(0, 3), { name: 'Deep', desc: '' });
    deleteRealm(w, ORIGINAL, target);
    expect(isErased(w, ORIGINAL, target)).toBe(true);
    expect(isErased(w, ORIGINAL, START.slice(0, 3))).toBe(true); // inside an erased realm
    expect(tileOf(w.views[realmKey(ORIGINAL, parent)], START[1]).erased).toBe(true);
    expect(w.views[realmKey(ORIGINAL, target)]).toBeUndefined();
    expect(w.realms[realmKey(ORIGINAL, START.slice(0, 3))]).toBeUndefined();
  });

  it('adding a realm on an erased tile brings it back, fresh', () => {
    const w = freshWorld();
    const target = START.slice(0, 2);
    deleteRealm(w, ORIGINAL, target);
    addRealm(w, ORIGINAL, START.slice(0, 1), START[1], { name: 'Reborn', desc: '', kind: 'void' });
    expect(isErased(w, ORIGINAL, target)).toBe(false);
    expect(realmName(w, ORIGINAL, target)).toBe('Reborn');
  });

  it('deleting the top of a multiverse deletes the multiverse', () => {
    const w = freshWorld();
    const id = addMultiverse(w, { name: '', desc: '' });
    deleteRealm(w, id, []);
    expect(w.multiverses).toEqual([ORIGINAL]);
  });

  it('keeps generated maps untouched when nothing is edited', () => {
    // an earthlike planet: generated tiles, the mountains only given their heights
    expect(buildView(freshWorld(), ORIGINAL, START).g).toEqual(withPeaks(mk(1, keyP(START)).g, keyP(START)));
  });
});

describe('checkRealmInput', () => {
  it('trims and accepts a normal name and a multi-line description', () => {
    expect(checkRealmInput({ name: ' Aster ', desc: 'Line one\nLine two' })).toEqual({
      name: 'Aster',
      desc: 'Line one\nLine two',
    });
  });

  for (const [what, input] of [
    ['an empty name', { name: '  ', desc: '' }],
    ['a name over 40 characters', { name: 'x'.repeat(41), desc: '' }],
    ['a control character in the name', { name: 'A\tB', desc: '' }],
    ['a description over 240 characters', { name: 'A', desc: 'x'.repeat(241) }],
    ['a control character in the description', { name: 'A', desc: 'bad\u0007' }],
  ]) {
    it('rejects ' + what, () => {
      expect(() => checkRealmInput(input)).toThrow();
    });
  }

  it('allows an empty name when the name is optional (new multiverse)', () => {
    expect(checkRealmInput({ name: '', desc: '' }, { nameOptional: true })).toEqual({ name: '', desc: '' });
  });
});

describe('character ids', () => {
  it('gives generated characters a stable id per realm and position', () => {
    const w = freshWorld();
    const ids = buildView(w, ORIGINAL, START).npcs.map((n) => n.id);
    expect(ids).toEqual([0, 1, 2, 3, 4, 5].map((i) => `${keyP(START)}#${i}`));
    expect(buildView(w, ORIGINAL, START).npcs.map((n) => n.id)).toEqual(ids);
  });
});

describe('streets are dressed for their planet and tile', () => {
  const parks = (view) =>
    view.g.filter((c) => c.n === NAMES.grass && !c.camp && c.label !== 'camp').map((c) => c.c);

  it("tints a street's parks from its own look, or near an edge from the street next door", () => {
    const at = (x, i, j) =>
      buildView(freshWorld(), ORIGINAL, START.concat({ x, y: 5, i: MIDDLE + i, j: MIDDLE + j })).look.park;
    for (let x = 0; x < 40; x += 13) {
      const view = buildView(freshWorld(), ORIGINAL, START.concat({ x, y: 5 }));
      expect(view.look).toBeDefined();
      const middle = view.g[13 * 40 + 20];
      if (middle.n === NAMES.grass) expect(view.look.park).toContain(middle.c);
      const round = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].flatMap((dy) => at(x, dx, dy)));
      expect(parks(view).every((c) => round.includes(c))).toBe(true);
    }
  }, 20000); // builds dozens of streets

  it('gives a street on an ocean tile a sea, and leaves the planet layer alone', () => {
    const planet = buildView(freshWorld(), ORIGINAL, START);
    expect(planet.g).toEqual(planet.baseG);
    const i = planet.g.findIndex((c) => c.n === NAMES.ocean);
    expect(i).toBeGreaterThanOrEqual(0);
    const street = buildView(freshWorld(), ORIGINAL, START.concat({ x: i % 40, y: Math.floor(i / 40) }));
    expect(street.look.sea).toBe(true);
    const water = street.g.filter((c) => c.n === NAMES.water).length / street.g.length;
    expect(water).toBeGreaterThan(0.5);
  });
});

describe('neighbourStreets', () => {
  const street = START.concat({ x: 10, y: 5 });

  it('gives the 8 streets round a street and the 16 beyond, each offset once', () => {
    const w = freshWorld();
    for (const [ring, count] of [
      [1, 8],
      [2, 16],
    ]) {
      const list = neighbourStreets(w, ORIGINAL, street, ring);
      expect(list).toHaveLength(count);
      expect(new Set(list.map((n) => n.dx + ',' + n.dy)).size).toBe(count);
      for (const n of list) {
        expect(Math.max(Math.abs(n.dx), Math.abs(n.dy))).toBe(ring);
        expect(homeStep(n.path.at(-1))).toEqual({ x: 10, y: 5, i: MIDDLE + n.dx, j: MIDDLE + n.dy });
        expect(n.view.L).toBe(0);
      }
    }
  });

  it('remembers the streets it built, until the player edits a realm', () => {
    const w = freshWorld();
    const east = (world) =>
      neighbourStreets(world, ORIGINAL, street, 1).find((n) => n.dx === 1 && n.dy === 0).view;
    const first = east(w);
    expect(east(w)).toBe(first);
    expect(w.views).toEqual({}); // still nothing added to the save
    editRealm(w, ORIGINAL, street, { name: 'Changed Row', desc: '' });
    expect(east(w).name).toBe('Changed Row');
    expect(east(freshWorld()).name).toBe(first.name);
  });

  it('wraps east-west round the planet and stops at the poles', () => {
    const w = freshWorld();
    const corner = START.concat({ x: 39, y: 0, i: SPAN - 1, j: 0 });
    const east = neighbourStreets(w, ORIGINAL, corner, 1);
    expect(east).toHaveLength(5); // no row above the north pole
    const next = east.find((n) => n.dx === 1 && n.dy === 0).path[4];
    expect(homeStep(next)).toEqual({ x: 0, y: 0, i: 0, j: 0 });
  });

  it('remembers land it made without storing it, and skips erased tiles', () => {
    const w = freshWorld();
    const here = START.concat({ x: 10, y: 5, i: 0, j: MIDDLE }); // the street's west edge
    const visited = START.concat({ x: 10, y: 5, i: 1, j: MIDDLE });
    const own = cellView(w, ORIGINAL, visited);
    deleteRealm(w, ORIGINAL, START.concat({ x: 9, y: 5 }));
    const list = neighbourStreets(w, ORIGINAL, here, 1);
    expect(neighbourStreets(w, ORIGINAL, here, 1).find((n) => n.dx === 1 && n.dy === 0).view).toBe(
      list.find((n) => n.dx === 1 && n.dy === 0).view,
    );
    expect(list.find((n) => n.dx === 1 && n.dy === 0).view.g).toEqual(own.g);
    expect(list.some((n) => n.dx === -1)).toBe(false);
    expect(w.views).toEqual({});
  });
});
