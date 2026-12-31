import { describe, it, expect } from 'vitest';
import { W } from './world.js';
import { ORIGINAL, realmKey, buildView, addMultiverse, addRealm, deleteRealm, realmName } from './realms.js';
import { search, indexPlaces, MAX_RESULTS } from './search.js';

const START = [
  { x: 12, y: 8 },
  { x: 25, y: 14 },
  { x: 19, y: 9 },
  { x: 23, y: 12 },
];
const hero = { name: 'Aren the Wanderer', hero: 1, f: -1, t: 10, at: { root: ORIGINAL, path: START } };

function world() {
  const w = { root: ORIGINAL, small: true, multiverses: [ORIGINAL], realms: {}, views: {}, path: START };
  for (const p of [[], START]) w.views[realmKey(ORIGINAL, p)] = buildView(w, ORIGINAL, p);
  return w;
}
const find = (w, q) => search(w, hero, q);

// A Type I planet in the starting star system, and a street on it where a highway crossing becomes an interchange,
// with subway and elevated stations and landmark buildings (found by search over its streets).
const PLANET = START.slice(0, 3).concat({ x: 25, y: 0 });
const STREET = PLANET.concat({ x: 12, y: 13 });
function cityWorld() {
  const w = { root: ORIGINAL, small: true, multiverses: [ORIGINAL], realms: {}, views: {}, path: STREET };
  for (const p of [PLANET, STREET]) w.views[realmKey(ORIGINAL, p)] = buildView(w, ORIGINAL, p);
  return w;
}

describe('search: places in visited realms', () => {
  const w = cityWorld();
  const places = (q) => find(w, q).filter((r) => r.type === 'Place');

  it('lists the places of indexed realms, and always those of the realm the player is in', () => {
    const away = { ...cityWorld(), path: START }; // standing somewhere else: nothing indexed yet
    expect(find(away, 'interchange')).toEqual([]);
    expect(indexPlaces(away, Infinity)).toBe(0);
    expect(find(away, 'interchange').length).toBeGreaterThan(0);
    expect(indexPlaces(away, Infinity)).toBe(0); // nothing left to do
    expect(find(cityWorld(), 'interchange').length).toBeGreaterThan(0); // standing on the street itself
    expect(indexPlaces(cityWorld(), 0)).toBe(2); // no time: both views still waiting
  });

  it('finds interchanges, stations and landmark buildings on a visited street, with the tile to land on', () => {
    for (const q of ['interchange', 'station', 'observatory', 'twin towers']) {
      const found = places(q);
      expect(found.length).toBeGreaterThan(0);
      for (const r of found) {
        expect(r.path).toEqual(STREET);
        expect(r.tile.x).toBeGreaterThanOrEqual(0);
        expect(r.tile.x).toBeLessThan(W);
        expect(r.tile.y).toBeGreaterThanOrEqual(0);
        expect(r.tile.y).toBeLessThan(26);
        expect(r.trail).toContain(realmName(w, ORIGINAL, STREET));
      }
    }
    expect(places('interchange')[0].name).toBe('Interchange');
  });

  it('finds bases and spaceports on a visited planet', () => {
    indexPlaces(w, Infinity);
    expect(places('spaceport')[0]).toMatchObject({ name: 'Spaceport', path: PLANET });
    expect(places('base').some((r) => r.name === 'Base')).toBe(true);
  });

  it('finds the buildings of an airport on a street of a Type I planet', () => {
    const w2 = {
      root: ORIGINAL,
      small: true,
      multiverses: [ORIGINAL],
      realms: { [realmKey(ORIGINAL, START)]: { civ: 1 } },
      views: {},
      path: START,
    };
    const terminal = START.concat({ x: 20, y: 10 }); // the street with the airport terminal (airports.test.js)
    for (const p of [START, terminal]) w2.views[realmKey(ORIGINAL, p)] = buildView(w2, ORIGINAL, p);
    indexPlaces(w2, Infinity);
    const placesIn = (q) => find(w2, q).filter((r) => r.type === 'Place');
    expect(placesIn('airport terminal')[0]).toMatchObject({ name: 'Airport terminal' });
  });

  it('finds no transport in natural realms', () => {
    expect(find(world(), 'interchange')).toEqual([]); // the starting planet has no civilization
  });

  it('finds the ruins and the camp of a natural street', () => {
    const street = START.concat({ x: 30, y: 14 }); // with a camp
    const old = START.concat({ x: 30, y: 20 }); // with an arch
    const w = { root: ORIGINAL, small: true, multiverses: [ORIGINAL], realms: {}, views: {}, path: street };
    for (const p of [street, old]) w.views[realmKey(ORIGINAL, p)] = buildView(w, ORIGINAL, p);
    indexPlaces(w, Infinity);
    expect(find(w, 'ruined arch')[0]).toMatchObject({ name: 'Ruined arch', path: old });
    for (const q of ['campfire', 'tent']) expect(find(w, q)[0]).toMatchObject({ path: street });
  });
});

describe('search', () => {
  it('finds multiverses, visited realms, the realms on seen map tiles, and characters', () => {
    const w = world();
    const npc = w.views[realmKey(ORIGINAL, START)].npcs[0];
    const tileRealm = realmName(w, ORIGINAL, [{ x: 0, y: 0 }]); // a tile of the seen top map
    expect(find(w, 'drathu')[0]).toMatchObject({ type: 'Multiverse', name: 'Drathu Multiverse' });
    expect(find(w, 'veto prime')[0]).toMatchObject({ type: 'Realm', name: 'Veto Prime', path: START });
    expect(find(w, tileRealm).some((r) => r.name === tileRealm && r.type === 'Realm')).toBe(true);
    expect(find(w, npc.name).some((r) => r.type === 'Character' && r.char === npc)).toBe(true);
    expect(find(w, 'aren')[0]).toMatchObject({ type: 'Character', char: hero, path: START });
  });

  it('includes player-made multiverses and realms, and finds them by description too', () => {
    const w = world();
    addMultiverse(w, { name: 'Second Sky', desc: '' });
    addRealm(
      w,
      ORIGINAL,
      [],
      { x: 3, y: 3 },
      { name: 'Hidden Realm', desc: 'where the lanterns float', kind: 'universe' },
    );
    expect(find(w, 'second')[0]).toMatchObject({ type: 'Multiverse', root: 'mv2', path: [] });
    expect(find(w, 'lanterns')[0]).toMatchObject({ name: 'Hidden Realm', path: [{ x: 3, y: 3 }] });
  });

  it('leaves out erased realms and everything inside them', () => {
    const w = world();
    const outside = { ...hero, at: { root: ORIGINAL, path: [] } }; // the game moves him out first (wanderer.js)
    const erased = START.slice(0, 1);
    deleteRealm(w, ORIGINAL, erased);
    expect(search(w, outside, 'veto prime')).toEqual([]);
    const inside = (r) => r.path.length >= 1 && r.path[0].x === erased[0].x && r.path[0].y === erased[0].y;
    expect(search(w, outside, 'ra').filter(inside)).toEqual([]);
    // Generated names repeat (other tiles are also called "Mardra Universe"), so check by path, not by name.
  });

  it('ranks exact and starts-with matches first and shows a path trail', () => {
    const w = world();
    const results = find(w, 'veto prime');
    expect(results[0].name).toBe('Veto Prime');
    expect(results[0].trail).toBe(
      'Drathu Multiverse ▸ Mardra Universe ▸ Exor Veil ▸ Exdrathu Expanse ▸ Veto Prime',
    );
  });

  it('returns nothing for an empty or one-letter query, and at most MAX_RESULTS', () => {
    const w = world();
    expect(find(w, '')).toEqual([]);
    expect(find(w, ' a ')).toEqual([]);
    expect(find(w, 'an').length).toBeLessThanOrEqual(MAX_RESULTS);
  });

  it('does not list realms below a Street map (there are none)', () => {
    const w = world();
    const street = [...START, { x: 1, y: 1 }];
    w.views[realmKey(ORIGINAL, street)] = buildView(w, ORIGINAL, street);
    const results = find(w, 'ar');
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((r) => r.path.length <= 5)).toBe(true);
    expect(W).toBe(40);
  });
});

describe('search: everything else', () => {
  const things = (w, q) => find(w, q).filter((r) => r.type === 'Thing');

  it('finds the smallest things on a street by kind, with a count and a tile', () => {
    const w = cityWorld();
    for (const q of ['fountain', 'street lamp', 'manhole', 'zebra crossing', 'palm tree', 'highway sign'])
      expect(things(w, q)[0], q).toMatchObject({
        path: STREET,
        tile: expect.any(Object),
        count: expect.any(Number),
      });
  });

  it('understands plurals, and other words for a thing', () => {
    const w = cityWorld();
    expect(things(w, 'fountains')[0].name).toBe('Fountain'); // lamps and benches stand only in town parks now
    expect(things(w, 'street lamps')[0].name).toBe('Street lamp');
    const crossing = things(w, 'crosswalk')[0];
    expect(crossing.name).toBe('Zebra crossing');
    expect(crossing.why).toContain('crosswalk');
  });

  it('finds factions by name and motto, at their seat', () => {
    const w = cityWorld();
    const fac = w.views[realmKey(ORIGINAL, STREET)].fac[0];
    for (const q of [fac.n, fac.m]) {
      const hit = find(w, q).find((r) => r.type === 'Faction' && r.name === fac.n);
      expect(hit).toMatchObject({ path: STREET, tile: { x: expect.any(Number), y: expect.any(Number) } });
    }
  });

  it('finds characters by goal, by what they are to you and by mixed words, and says why', () => {
    const w = world();
    const npc = w.views[realmKey(ORIGINAL, START)].npcs[0];
    npc.rel = -2;
    const by = (q) => find(w, q).find((r) => r.char === npc);
    expect(by(npc.goal).why).toBe(`Goal: ${npc.goal}`);
    expect(by('hunting you').why).toBe('Hunting you');
    expect(by(`${npc.name} ${npc.trait}`)).toBeTruthy();
  });

  it('narrows down by the name of the realm, and lists the realm you are in first', () => {
    const w = cityWorld();
    const other = PLANET.concat({ x: 1, y: 5 });
    w.views[realmKey(ORIGINAL, other)] = buildView(w, ORIGINAL, other);
    indexPlaces(w, Infinity);
    expect(things(w, 'fountain')).toHaveLength(2);
    expect(things(w, 'fountain')[0].path).toEqual(STREET);
    const named = things(w, `fountain ${w.views[realmKey(ORIGINAL, other)].name}`);
    expect(named.map((r) => r.path)).toEqual([other]);
  });

  it('finds realms by planet type and civilization', () => {
    const w = cityWorld();
    expect(find(w, 'desert planet').some((r) => r.type === 'Realm' && r.path.length === 4)).toBe(true);
    expect(find(w, 'planetary civilization').length).toBeGreaterThan(0);
  });

  it('finds the story by chapter title and by its words, showing them', () => {
    const w = world();
    const text = 'x '.repeat(100) + 'the lanterns went out over the harbour ' + 'y '.repeat(100);
    const page = { type: 'p', text };
    w.book = { pages: [{ type: 'chapter', number: 2, title: 'The Oath' }, page] };
    expect(find(w, 'the oath')[0]).toMatchObject({ type: 'Story', name: 'The Oath' });
    const hit = find(w, 'lanterns went')[0];
    expect(hit).toMatchObject({ type: 'Story', name: 'Chapter II', page });
    expect(hit.why).toContain('lanterns went out');
  });

  it('finds what is moving about right now, in the realm you are in', () => {
    const live = [{ name: 'Taxi', tile: { x: 1, y: 2 }, count: 3, also: 'vehicle' }];
    expect(search(world(), hero, 'taxi', live)[0]).toMatchObject({ type: 'Thing', path: START, count: 3 });
  });

  it('lists a realm afresh when its map changes', () => {
    const w = { ...world(), path: [] };
    const count = () => things(w, 'membrane').find((r) => r.name === 'Membrane').count;
    const before = count();
    const i = w.views[realmKey(ORIGINAL, [])].g.findIndex((c) => c.n === 'membrane');
    deleteRealm(w, ORIGINAL, [{ x: i % W, y: Math.floor(i / W) }]);
    expect(count()).toBe(before - 1);
  });
});
