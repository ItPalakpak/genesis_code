import { describe, it, expect } from 'vitest';
import { snapshot, restore, SAVE_VERSION } from './save.js';
import { keyP, mk, W, H, SPAN, MIDDLE, TIERS, BASE } from './world.js';
import { makeStreet, PEOPLE } from './street.js';
import { decorate } from './custom.js';
import { homeSteps, cosmosId } from './beyondMap.js';
import { newChronicle, record, advance } from './story.js';
import { newMe } from './avatar.js';
import { ORIGINAL, addMultiverse, addRealm, editRealm, deleteRealm, realmKey, buildView } from './realms.js';

const worldOf = (s) => ({
  path: s.path,
  eye: s.eye || { x: 20, y: 13 },
  views: s.views,
  root: s.root || ORIGINAL,
  multiverses: s.multiverses || [ORIGINAL],
  realms: s.realms || {},
});

// Same starting path as main.js.
const startPath = () => [
  { x: 12, y: 8, n: 'universe' },
  { x: 25, y: 14, n: 'galaxy cluster' },
  { x: 19, y: 9, n: 'star' },
  { x: 23, y: 12, n: 'planet' },
];
const hero = () => ({
  name: 'Aren the Wanderer',
  t: 10,
  x: 20,
  y: 13,
  st: { pow: 60, spd: 55, dur: 50, int: 70, cha: 65 },
  at: { root: ORIGINAL, path: startPath() },
});

function playedState() {
  const path = startPath(),
    key = keyP(path),
    blank = { realms: {} },
    views = { root: buildView(blank, ORIGINAL, []), [key]: buildView(blank, ORIGINAL, path) };
  Object.assign(views[key].npcs[0], { x: 3, y: 4, t: 20, rel: -2, tx: 5, ty: 6 });
  views[key].npcs[0].st.pow = 99;
  return { path, hero: { ...hero(), t: 14, x: 7, y: 9 }, views, key };
}

const roundTrip = (s) => restore(JSON.parse(JSON.stringify(snapshot(worldOf(s), s.hero))));
const validSave = () => {
  const s = playedState();
  return JSON.parse(JSON.stringify(snapshot(worldOf(s), s.hero)));
};

describe('snapshot and restore', () => {
  it('round-trips path, hero and changed characters through JSON', () => {
    const s = playedState(),
      r = roundTrip(s);
    expect(r.path.map(({ x, y }) => ({ x, y }))).toEqual(startPath().map(({ x, y }) => ({ x, y })));
    // The labels hard-coded in main.js's start path don't match steps 2-4 (cosmic void / nebula / deep space);
    // they are never shown, and restore recomputes them from the real maps.
    expect(r.path.map((p) => p.n)).toEqual(['universe', 'cosmic void', 'nebula', 'deep space']);
    expect(r.hero).toEqual({ x: 7, y: 9, t: 14, st: s.hero.st, at: { root: ORIGINAL, path: r.path } });
    expect(r.views[s.key].npcs).toEqual(s.views[s.key].npcs);
    const fresh = buildView({ realms: {} }, ORIGINAL, []);
    expect(r.views.root.g).toEqual(fresh.g);
    expect(r.views.root.npcs).toEqual(fresh.npcs);
  });

  it('recomputes path tile names instead of trusting the file', () => {
    const data = validSave();
    data.path[0].n = '<img src=x onerror=alert(1)>';
    expect(restore(data).path[0].n).toBe('universe');
  });

  it('only stores numbers, not names or factions', () => {
    const text = JSON.stringify(validSave());
    expect(text).not.toContain('Aren');
    expect(text).not.toContain('"n"');
    expect(validSave().version).toBe(SAVE_VERSION);
  });
});

const custom = (o = {}) =>
  decorate(
    {
      name: '<b>Rex</b>',
      col: '#123abc',
      f: -1,
      t: 20,
      x: 2,
      y: 3,
      rel: 1,
      tx: null,
      ty: null,
      st: { pow: 9, spd: 9, dur: 9, int: 9, cha: 9 },
      ...o,
    },
    'ignored',
  );
const withCustom = () => {
  const s = playedState();
  s.views[s.key].npcs.push(custom(), custom({ name: 'Two', f: 0 }));
  return s;
};

describe('custom characters (v2)', () => {
  it('round-trips custom characters after the generated ones', () => {
    const s = withCustom(),
      r = roundTrip(s),
      npcs = r.views[s.key].npcs;
    expect(npcs).toHaveLength(8);
    expect(npcs.slice(0, 6)).toEqual(s.views[s.key].npcs.slice(0, 6));
    expect(npcs[6]).toMatchObject({
      name: '<b>Rex</b>',
      col: '#123abc',
      f: -1,
      t: 20,
      x: 2,
      y: 3,
      rel: 1,
      custom: 1,
    });
    expect(npcs[7]).toMatchObject({ name: 'Two', f: 0 });
  });

  it('sets home to the real view name, not whatever the file says', () => {
    const s = withCustom(),
      r = roundTrip(s);
    expect(r.views[s.key].npcs[6].home).toBe(mk(1, s.key).name);
  });

  it('saves custom characters apart from the generated list', () => {
    const s = withCustom(),
      data = snapshot(worldOf(s), s.hero);
    expect(data.views[s.key]).toHaveLength(6);
    expect(data.custom[s.key]).toHaveLength(2);
    expect(Object.keys(data.custom)).toEqual([s.key]);
  });

  it('loads saves written before the arrival fix (tx null, ty left set) as "no target"', () => {
    const data = validSave();
    Object.assign(data.views.root[0], { tx: null, ty: 7 });
    expect(restore(data).views.root.npcs[0]).toMatchObject({ tx: null, ty: null });
  });

  // A street of the planet in playedState, somebody on it moved about, and what is saved of it.
  const withStreet = () => {
    const s = playedState();
    const path = [...s.path, { x: 6, y: 11 }];
    const key = keyP(path);
    s.views[key] = makeStreet({ realms: {}, views: {} }, ORIGINAL, path);
    Object.assign(s.views[key].npcs[8], { x: 402, y: 203, t: 9 });
    Object.assign(s.views[key].npcs[33], { x: 7, y: 280, t: 11 });
    return { key, path, data: JSON.parse(JSON.stringify(snapshot(worldOf(s), s.hero))) };
  };

  it('saves all forty people of a street, where they are on it, and loads them back', () => {
    const { key, data } = withStreet();
    expect(data.views[key]).toHaveLength(PEOPLE);
    const { npcs } = restore(data).views[key];
    expect(npcs[8]).toMatchObject({ x: 402, y: 203, t: 9 });
    expect(npcs[33]).toMatchObject({ x: 7, y: 280, t: 11 });
    data.views[key][0].x = W * SPAN;
    expect(() => restore(data)).toThrow(/must be a whole number from 0 to 439/);
  });

  // `count` people of the small street an old save knows, in its own tiles
  const old = (version, count) => {
    const { key, path, data } = withStreet();
    data.version = version;
    data.views[key] = data.views[key].slice(0, count).map((c, i) => ({ ...c, x: 3 + i, y: 5, tx: 9, ty: 6 }));
    return { key, path, data };
  };

  it('loads a v32 street with ten people into its middle cell; the other thirty start fresh', () => {
    const { key, path, data } = old(32, 10);
    const { npcs } = restore(data).views[key];
    const fresh = makeStreet({ realms: {}, views: {} }, ORIGINAL, path).npcs;
    const [cx, cy] = [MIDDLE * W, MIDDLE * H];
    expect(npcs).toHaveLength(PEOPLE);
    expect(npcs[2]).toMatchObject({ name: fresh[2].name, x: cx + 5, y: cy + 5, tx: cx + 9, ty: cy + 6 });
    expect(npcs.slice(10).map((c) => [c.name, c.x, c.y])).toEqual(
      fresh.slice(10).map((c) => [c.name, c.x, c.y]),
    );
  });

  it('loads a v9 street with six people, and refuses six in a later save', () => {
    const { key, data } = old(9, 6);
    expect(restore(data).views[key].npcs).toHaveLength(PEOPLE);
    data.version = 10;
    expect(() => restore(data)).toThrow(/must list 10 characters/);
  });

  it('still loads a v10 save (made before interchange land became park)', () => {
    const data = validSave();
    data.version = 10;
    expect(restore(data).views.root.npcs).toHaveLength(6);
  });

  it('still loads a version 1 save (no custom list)', () => {
    const data = validSave();
    delete data.custom;
    data.version = 1;
    expect(restore(data).views.root.npcs).toHaveLength(6);
  });

  const withData = () => {
    const s = withCustom();
    return JSON.parse(JSON.stringify(snapshot(worldOf(s), s.hero)));
  };
  const badCustom = [
    [
      'an empty name',
      (d) => {
        d.custom[Object.keys(d.custom)[0]][0].name = '';
        return d;
      },
    ],
    [
      'a bad colour',
      (d) => {
        d.custom[Object.keys(d.custom)[0]][0].col = 'url(x)';
        return d;
      },
    ],
    [
      'a stat of 0',
      (d) => {
        d.custom[Object.keys(d.custom)[0]][0].st.pow = 0;
        return d;
      },
    ],
    [
      'too many in one view',
      (d) => {
        const k = Object.keys(d.custom)[0];
        d.custom[k] = Array(7).fill(d.custom[k][0]);
        return d;
      },
    ],
    [
      'a missing custom object in v2',
      (d) => {
        delete d.custom;
        return d;
      },
    ],
  ];
  for (const [name, make] of badCustom) {
    it('rejects ' + name, () => {
      expect(() => restore(make(withData()))).toThrow(/^Save rejected: /);
    });
  }
});

describe('restore rejects bad files', () => {
  const bad = [
    ['not an object', () => null],
    ['a list instead of an object', () => []],
    ['an unknown version', (d) => ({ ...d, version: SAVE_VERSION + 1 })],
    ['a path step off the grid', (d) => ({ ...d, path: [{ x: 40, y: 0 }] })],
    ['a path deeper than Street', (d) => ({ ...d, path: Array(6).fill({ x: 1, y: 1 }) })],
    ['a tier above the ladder', (d) => ({ ...d, hero: { ...d.hero, t: d.tiers.length } })],
    ['a ladder that is not a list of ids', (d) => ({ ...d, tiers: [1, 2] })],
    ['a stat above 99', (d) => ({ ...d, hero: { ...d.hero, st: { ...d.hero.st, pow: 100 } } })],
    ['a fractional position', (d) => ({ ...d, hero: { ...d.hero, x: 1.5 } })],
    ['a view key that is not a zoom path', (d) => ({ ...d, views: { __proto__x: [] } })],
    ['the wrong number of characters', (d) => ({ ...d, views: { root: d.views.root.slice(1) } })],
    [
      'a relation out of range',
      (d) => {
        d.views.root[0].rel = 9;
        return d;
      },
    ],
    [
      'half a move target',
      (d) => {
        d.views.root[0].tx = 3;
        d.views.root[0].ty = null;
        return d;
      },
    ],
  ];
  for (const [name, make] of bad) {
    it(name, () => {
      expect(() => restore(make(validSave()))).toThrow(/^Save rejected: /);
    });
  }
});

describe('save v3: multiverses and realm records', () => {
  const edited = () => {
    const s = { ...playedState(), root: ORIGINAL, multiverses: [ORIGINAL], realms: {} };
    addMultiverse(s, { name: 'Second Sky', desc: 'Notes' });
    addRealm(s, ORIGINAL, [], { x: 1, y: 2 }, { name: 'Added U', desc: '', kind: 'universe', civ: 4 });
    addRealm(s, ORIGINAL, [], { x: 3, y: 4 }, { name: 'Wild U', desc: '', kind: 'universe', civ: 'natural' });
    editRealm(s, ORIGINAL, s.path.slice(0, 2), { name: 'Renamed Galaxy', desc: 'Line\nTwo' });
    deleteRealm(s, ORIGINAL, [{ x: 30, y: 20 }]);
    return s;
  };
  const dataOf = (s) => JSON.parse(JSON.stringify(snapshot(worldOf(s), s.hero)));

  it('round-trips multiverses, the current one and realm records', () => {
    const s = edited();
    const r = restore(dataOf(s));
    expect([r.root, r.multiverses]).toEqual([ORIGINAL, [ORIGINAL, 'mv2']]);
    expect(r.realms).toEqual(s.realms);
    expect(r.realms[realmKey(ORIGINAL, [{ x: 1, y: 2 }])].civ).toBe(4);
  });

  it('rejects a realm record with a civilization that does not exist', () => {
    const data = dataOf(edited());
    data.realms[realmKey(ORIGINAL, [{ x: 1, y: 2 }])].civ = 7;
    expect(() => restore(data)).toThrow(/Civilization/);
  });

  it('rebuilds a saved view under its record name, with residents homed there', () => {
    const s = edited();
    editRealm(s, ORIGINAL, s.path, { name: 'Home Planet', desc: '' }); // s.path is the saved Planet view
    const v = restore(dataOf(s)).views[s.key];
    expect(v.name).toBe('Home Planet');
    expect(v.npcs.every((n) => n.home === 'Home Planet')).toBe(true);
  });

  it('loads a v2 save as one original multiverse with no records', () => {
    const data = dataOf(playedState());
    data.version = 2;
    delete data.root;
    delete data.multiverses;
    delete data.realms;
    const r = restore(data);
    expect([r.root, r.multiverses, r.realms]).toEqual([ORIGINAL, [ORIGINAL], {}]);
  });

  const bad = [
    ['an unknown current multiverse', (d) => ({ ...d, root: 'mv9' })],
    ['a bad multiverse id', (d) => ({ ...d, multiverses: [ORIGINAL, 'evil'] })],
    ['duplicate multiverse ids', (d) => ({ ...d, multiverses: [ORIGINAL, ORIGINAL] })],
    ['a record for an unknown multiverse', (d) => ({ ...d, realms: { 'mv7:root': { name: 'X' } } })],
    ['a record key that is not a path', (d) => ({ ...d, realms: { __proto__x: { name: 'X' } } })],
    ['a realm name over 40 characters', (d) => ({ ...d, realms: { '1,1': { name: 'x'.repeat(41) } } })],
    ['a kind that does not fit the layer', (d) => ({ ...d, realms: { '1,1': { kind: 'forest', gen: 1 } } })],
    ['erasing the top of a multiverse', (d) => ({ ...d, realms: { root: { deleted: true } } })],
    ['deleted set to something other than true', (d) => ({ ...d, realms: { '1,1': { deleted: 'yes' } } })],
    [
      'a path through an erased realm',
      (d) => ({ ...d, realms: { [realmKey(ORIGINAL, d.path.slice(0, 1))]: { deleted: true } } }),
    ],
  ];
  for (const [name, make] of bad) {
    it('rejects ' + name, () => {
      expect(() => restore(make(dataOf(edited())))).toThrow(/^Save rejected: /);
    });
  }
});

describe('character ids after loading', () => {
  it('rebuilds the same ids for generated and custom characters', () => {
    const s = withCustom();
    s.views[s.key].npcs.forEach((n, i) => (n.id = n.custom ? `${s.key}#c${i - 6}` : `${s.key}#${i}`));
    const r = roundTrip(s);
    expect(r.views[s.key].npcs.map((n) => n.id)).toEqual(s.views[s.key].npcs.map((n) => n.id));
  });
});

describe('save v4: the story', () => {
  const told = () => {
    const s = playedState();
    const chronicle = newChronicle();
    advance(chronicle);
    record(chronicle, { kind: 'begin', layer: 1, place: s.key, placeName: 'Veto Prime' });
    record(chronicle, {
      kind: 'talk',
      a: 'hero',
      b: s.views[s.key].npcs[0].id,
      aName: 'Aren',
      bName: 'Marvi',
      rel: 1,
    });
    chronicle.narration = {
      recent: ['meet:0'],
      lastAmbient: -1000,
      fightTimes: [],
      pending: 0,
      pairs: {},
      opened: true,
    };
    const book = {
      pages: [
        { type: 'chapter', number: 1, title: 'The Wanderer' },
        { type: 'p', text: 'It began, as such stories do, with a traveller.', tags: ['arrival'] },
      ],
      told: chronicle.seq,
    };
    return { ...s, chronicle, book };
  };
  const dataOf = (s) =>
    JSON.parse(JSON.stringify(snapshot({ ...worldOf(s), chronicle: s.chronicle, book: s.book }, s.hero)));

  it('round-trips the chronicle and the pages', () => {
    const s = told();
    const r = restore(dataOf(s));
    expect(r.story.chronicle).toEqual(JSON.parse(JSON.stringify(s.chronicle)));
    expect(r.story.book).toEqual(s.book);
  });

  it('loads a v4 save (from before the terrain fix) with its story', () => {
    const s = told();
    const data = dataOf(s);
    data.version = 4;
    expect(restore(data).story.book).toEqual(s.book);
  });

  it('loads a v5 save (from before streets followed their planet) with its story', () => {
    const s = told();
    const data = dataOf(s);
    data.version = 5;
    expect(restore(data).story.book).toEqual(s.book);
  });

  it('loads a v8 save (from before natural streets) with its story', () => {
    const s = told();
    const data = dataOf(s);
    data.version = 8;
    expect(restore(data).story.book).toEqual(s.book);
  });

  it('loads a v7 save (from before two-lane roads) with its story', () => {
    const s = told();
    const data = dataOf(s);
    data.version = 7;
    expect(restore(data).story.book).toEqual(s.book);
  });

  it('loads a v6 save (from before streets were seamless) with its story', () => {
    const s = told();
    const data = dataOf(s);
    data.version = 6;
    expect(restore(data).story.book).toEqual(s.book);
  });

  it('loads a v13 save (from before random-size road blocks) with its story', () => {
    const s = told();
    const data = dataOf(s);
    data.version = 13;
    expect(restore(data).story.book).toEqual(s.book);
  });

  it('loads a v14 save (from before more east-west highways) with its story', () => {
    const s = told();
    const data = dataOf(s);
    data.version = 14;
    expect(restore(data).story.book).toEqual(s.book);
  });

  it('loads a v15 save (from before road stubs were trimmed) with its story', () => {
    const s = told();
    const data = dataOf(s);
    data.version = 15;
    expect(restore(data).story.book).toEqual(s.book);
  });

  it('loads a v16 save (from before car parks) with its story', () => {
    const s = told();
    const data = dataOf(s);
    data.version = 16;
    expect(restore(data).story.book).toEqual(s.book);
  });

  it('loads every older save version from v17 on with its story', () => {
    const s = told();
    for (let version = 17; version < SAVE_VERSION; version++) {
      const data = dataOf(s);
      data.version = version;
      expect(restore(data).story.book).toEqual(s.book);
    }
  });

  it('loads a v3 save with no story (the game starts a new chronicle)', () => {
    const data = dataOf(told());
    data.version = 3;
    delete data.story;
    expect(restore(data).story).toBeNull();
  });

  const bad = [
    ['pages that are not a list', (d) => (d.story.book.pages = 'x')],
    ['a page of an unknown type', (d) => d.story.book.pages.push({ type: 'script', text: 'x' })],
    [
      'a paragraph over 4000 characters',
      (d) => d.story.book.pages.push({ type: 'p', text: 'x'.repeat(4001) }),
    ],
    [
      'a chapter without a whole number',
      (d) => d.story.book.pages.push({ type: 'chapter', number: 1.5, title: 'T' }),
    ],
    ['too many pages', (d) => (d.story.book.pages = Array(500).fill({ type: 'p', text: 'x' }))],
    ['tension out of range', (d) => (d.story.chronicle.tension = 400)],
    ['a negative beat counter', (d) => (d.story.chronicle.seq = -1)],
    ['beats that are not objects', (d) => (d.story.chronicle.beats = [1, 2])],
    ['memory that is not an object', (d) => (d.story.chronicle.memory = [])],
  ];
  for (const [name, mutate] of bad) {
    it('rejects ' + name, () => {
      const d = dataOf(told());
      mutate(d);
      expect(() => restore(d)).toThrow(/^Save rejected: /);
    });
  }
});

describe('saves on the wide land of a street', () => {
  const STREET = [[12, 8], [25, 14], [19, 9], [23, 12], [20, 10]].map(([x, y]) => ({ x, y })); // prettier-ignore
  const KEY = realmKey(ORIGINAL, STREET);
  const saved = (heroAt) => {
    const world = {
      root: ORIGINAL,
      multiverses: [ORIGINAL],
      realms: {},
      views: {},
      path: STREET,
      eye: heroAt,
    };
    world.views[KEY] = makeStreet(world, ORIGINAL, STREET);
    const at = { root: ORIGINAL, path: STREET };
    const hero = { ...heroAt, at, t: 10, st: { pow: 60, spd: 55, dur: 50, int: 70, cha: 65 } };
    return JSON.parse(JSON.stringify(snapshot(world, hero)));
  };

  it('come back with the hero where they were, looking at that cell', () => {
    const back = restore(saved({ x: 2 * W + 4, y: 9 * H + 5 }));
    expect(back.path.at(-1)).toMatchObject({ x: 20, y: 10, i: 2, j: 9 });
    expect(back.hero).toMatchObject({ x: 84, y: 239 });
  });

  it('made on the small street put the hero in the middle', () => {
    const data = { ...saved({ x: 4, y: 5 }), version: 32 };
    data.views[KEY] = data.views[KEY].slice(0, 10).map((c) => ({ ...c, x: 1, y: 1 }));
    const back = restore(data);
    expect(back.path.at(-1).i).toBeUndefined();
    expect(back.hero).toMatchObject({ x: MIDDLE * W + 4, y: MIDDLE * H + 5 });
  });

  it('of v33 keep the cell the hero was on and the people of the middle; other cells had passing ones', () => {
    const data = { ...saved({ x: 4, y: 5 }), version: 33 };
    data.path[4] = { x: 20, y: 10, i: 2, j: 9 };
    const ten = data.views[KEY].slice(0, 10).map((c) => ({ ...c, x: 1, y: 1 }));
    data.views = { [KEY]: ten, [`${KEY}~2,9`]: ten };
    const back = restore(data);
    expect(back.hero).toMatchObject({ x: 84, y: 239 });
    expect(Object.keys(back.views)).toEqual([KEY]);
    expect(back.views[KEY].npcs).toHaveLength(PEOPLE);
  });

  it('are refused with a place off the street, or a view of one cell', () => {
    expect(() => restore(saved({ x: W * SPAN, y: 5 }))).toThrow(/^Save rejected: /);
    const data = saved({ x: 4, y: 5 });
    data.views[`${KEY}~2,9`] = data.views[KEY];
    expect(() => restore(data)).toThrow(/^Save rejected: /);
  });
});

describe('tiers in saves (v52: by id)', () => {
  const at = (id) => TIERS.findIndex((t) => t.id === id);

  it('keeps the ids of the ladder the tier numbers count on', () => {
    expect(validSave().tiers).toEqual(TIERS.map((t) => t.id));
  });

  it('reads saves of v51 and older on the old 30-step scale', () => {
    const data = validSave();
    data.version = 51;
    delete data.tiers;
    data.hero.t = 10; // City Block, where Aren started
    data.views[keyP(startPath())][0].t = 29; // High Multiverse, the old top
    const r = restore(data);
    expect(r.hero.t).toBe(at('b'));
    expect(r.views[keyP(startPath())].npcs[0].t).toBe(at('cosmic-filament'));
  });

  it('maps every old layer base tier to the new one', () => {
    const OLD_BASE = [6, 12, 18, 21, 24, 27];
    OLD_BASE.forEach((old, L) => {
      const data = validSave();
      data.version = 51;
      data.hero.t = old;
      expect(restore(data).hero.t).toBe(BASE[L]);
    });
  });

  it('keeps a level when the ladder grows, and drops one that is gone to the tier below it', () => {
    const data = validSave();
    data.tiers = ['made-up-low', ...data.tiers.slice(0, 5), 'gone-tier', ...data.tiers.slice(5)];
    data.hero.t = data.tiers.indexOf('epic');
    expect(restore(data).hero.t).toBe(at('epic'));
    data.hero.t = data.tiers.indexOf('gone-tier');
    expect(restore(data).hero.t).toBe(4); // the tier saved just below it
    data.hero.t = 0;
    expect(restore(data).hero.t).toBe(0);
  });
});

describe('saves past the Multiverse (v52)', () => {
  const steps = homeSteps('root');
  const other = steps.map((s, k) => (k === steps.length - 1 ? { x: (s.x + 3) % W, y: s.y } : s));
  const id = cosmosId('root', other);
  const save = (root, path) => {
    const s = playedState();
    const world = {
      ...worldOf(s),
      root,
      path,
      views: {},
      cosmoses: { [id]: { stack: 'root', steps: other } },
    };
    return JSON.parse(JSON.stringify(snapshot(world, s.hero))); // Aren stays in his multiverse
  };

  it('round-trips a place in the stack above the multiverses', () => {
    const r = restore(save('^root', steps.slice(0, 5)));
    expect(r.root).toBe('^root');
    expect(r.path.map(({ x, y }) => ({ x, y }))).toEqual(steps.slice(0, 5).map(({ x, y }) => ({ x, y })));
  });

  it('round-trips another Cosmos found in the Reality, and refuses one that is not listed', () => {
    const r = restore(save(id, []));
    expect(r.root).toBe(id);
    expect(r.cosmoses[id]).toEqual({ stack: 'root', steps: other });
    const bad = save(id, []);
    bad.cosmoses = {};
    expect(() => restore(bad)).toThrow(/^Save rejected: /);
  });

  it('refuses a path deeper than the stack allows', () => {
    const bad = save('^root', steps.slice(0, 5));
    bad.path = [...steps, ...steps].map(({ x, y }) => ({ x, y }));
    expect(() => restore(bad)).toThrow(/^Save rejected: /);
  });
});

describe('save v56: your own character', () => {
  const withMe = (me) => {
    const s = playedState();
    return JSON.parse(JSON.stringify(snapshot({ ...worldOf(s), me }, s.hero)));
  };
  const look = { ...newMe().look, name: 'Rex', outfit: 'cape', hairstyle: 'spiky', accent: '#AA0000' };

  it('keeps the look and the camera', () => {
    const r = restore(withMe({ look, cam: 'first' }));
    expect(r.me).toEqual({ look: { ...look, accent: '#aa0000' }, cam: 'first' });
  });

  it('gives older saves the default character', () => {
    const data = withMe({ look, cam: 'first' });
    data.version = 55;
    delete data.me;
    expect(restore(data).me).toEqual(newMe());
  });

  it('saves the default when the game has none yet', () => {
    const s = playedState();
    expect(snapshot(worldOf(s), s.hero).me).toEqual(newMe());
  });

  const bad = [
    ['no character', (d) => delete d.me],
    ['a name too long', (d) => (d.me.look.name = 'x'.repeat(25))],
    ['an unknown outfit', (d) => (d.me.look.outfit = 'bikini armour of doom')],
    ['a colour that is not one', (d) => (d.me.look.top = 'red; background:url(x)')],
    ['an unknown camera', (d) => (d.me.cam = 'drone')],
  ];
  for (const [name, spoil] of bad) {
    it('rejects ' + name, () => {
      const data = withMe({ look, cam: 'third' });
      spoil(data);
      expect(() => restore(data)).toThrow(/^Save rejected: /);
    });
  }
});
