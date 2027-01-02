// Life on a whole street (street.js, ground.js): real ones, 440 × 286 tiles.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { W, H, SPAN, MIDDLE, NAMES, rng } from './world.js';
import { state, hero, currentView, lookAt, characterAt, tileOf } from './state.js';
import { ORIGINAL, buildView, editRealm } from './realms.js';
import { solidsWithin, streetSolids } from './solids.js';
import { tick, sendTo } from './sim.js';
import { move, possess, release, enter } from './actions.js';
import { findPath } from './paths.js';
import { groundOf } from './ground.js';
import { PEOPLE, STREET, makeStreet, readyAround, gather } from './street.js';
import { holderAt, territoryOf, seatsOf, streetClaims } from './territory.js';
import { search, indexPlaces } from './search.js';
import { newChronicle } from './story.js';

const pathOf = (...steps) => steps.map(([x, y]) => ({ x, y }));
const STAR = pathOf([12, 8], [25, 14], [19, 9]);
const TOWN = STAR.concat(pathOf([25, 0], [31, 15])); // a city street of a Type I planet, with an interchange
const WILD = STAR.concat(pathOf([23, 12], [20, 10])); // woods and hills
const WET = STAR.concat(pathOf([23, 12], [20, 13])); // a coast

const go = (path) => {
  Object.assign(state, {
    small: false,
    path,
    root: ORIGINAL,
    multiverses: [ORIGINAL],
    realms: {},
    views: {},
  });
  Object.assign(state, {
    controlled: hero,
    selected: null,
    picked: null,
    frame: 0,
    chronicle: newChronicle(),
  });
  Object.assign(hero, { step: null, act: null, hurt: 0 });
  state.view = currentView();
  enter(20, 13);
  return state.view.street;
};
const readyAll = (street) => {
  for (let n = 0; n < 400; n++) readyAround(street, 50, hero);
};
// Puts the hero on the road or trail nearest to where they are that people walk on (a zebra crossing, not a car park): those lead
// somewhere.
const onOpenGround = ({ ground }) => {
  for (let r = 0; r < 60; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const [x, y] = [hero.x + dx, hero.y + dy];
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || ground.cost(x, y) !== 1) continue;
        const { n, label } = ground.cell(x, y);
        if (n === NAMES.road && label !== 'car park')
          return Object.assign(hero, { x, y, step: null, act: null });
      }
};
// An open tile near (x, y) that the hero can walk to, and the way there.
const wayNear = (ground, x, y) => {
  for (let r = 0; r < 10; r++)
    for (let k = -r; k <= r; k++) {
      const to = { x: x + k, y: y + r };
      const way = ground.cost(to.x, to.y) === 1 && findPath(state.view, hero, to);
      if (way) return way;
    }
  return null;
};
beforeEach(() => vi.spyOn(Math, 'random').mockImplementation(rng(7)));
afterEach(() => vi.restoreAllMocks());

describe('getting the ground ready', () => {
  it('gives the same ground a little at a time as all at once, and none before it is done', () => {
    const [bitByBit, atOnce] = [0, 1].map(() =>
      buildView({ root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {} }, ORIGINAL, TOWN),
    );
    let calls = 1;
    let solids = solidsWithin(bitByBit, bitByBit.civ, 0);
    expect(solids).toBeNull();
    for (; !solids && calls < 5000; calls++) solids = solidsWithin(bitByBit, bitByBit.civ, 0);
    const same = streetSolids(atOnce, atOnce.civ);
    expect(solids).not.toBe(same);
    for (let i = 0; i < W * H; i++) {
      expect(solids.spot(i)).toEqual(same.spot(i));
      expect(solids.skyAt(i)).toBe(same.skyAt(i));
    }
  });

  it('starts with the cell the player is nearest to', () => {
    const street = go(WILD);
    const { ground, sight } = street;
    const [ox, oy] = [sight.i * W, sight.j * H];
    const firstReady = (player) => {
      const next = [[1, 0], [-1, 0], [0, 1], [0, -1]]; // prettier-ignore
      for (let n = 0; n < 200; n++) {
        readyAround(street, 50, player);
        const done = next.find(([di, dj]) => ground.isReady(ox + di * W, oy + dj * H));
        if (done) return done;
      }
      return null;
    };
    expect(firstReady({ x: ox + W - 1, y: oy + H / 2 })).toEqual([1, 0]);
  });
});

describe('the people of a street', () => {
  it('are forty, each once: ten in the middle, the rest all over it, the same on every visit', () => {
    const world = { root: ORIGINAL, multiverses: [ORIGINAL], realms: {}, views: {} };
    const { npcs, fac } = makeStreet(world, ORIGINAL, TOWN);
    expect(npcs).toHaveLength(PEOPLE);
    expect(new Set(npcs.map((c) => c.id)).size).toBe(PEOPLE);
    for (const c of npcs) {
      expect(c.x >= 0 && c.x < STREET.w && c.y >= 0 && c.y < STREET.h).toBe(true);
      expect(c.f < fac.length).toBe(true);
    }
    const cells = new Set(npcs.map((c) => Math.floor(c.x / W) + ',' + Math.floor(c.y / H)));
    expect(cells.size).toBeGreaterThan(20);
    expect(
      npcs.slice(0, 10).every((c) => Math.floor(c.x / W) === MIDDLE && Math.floor(c.y / H) === MIDDLE),
    ).toBe(true);
    expect(makeStreet(world, ORIGINAL, TOWN).npcs).toEqual(npcs);
  });

  it.each([
    ['town', TOWN],
    ['woods', WILD],
    ['coast', WET],
  ])(
    'live on all of it: nobody shares a tile, stands in a wall or stops for good (%s)',
    (_, path) => {
      const street = go(path);
      const { ground } = street;
      const from = new Map(street.npcs.map((c) => [c, [c.x, c.y]]));
      const cells = new Set();
      let crossings = 0;
      const was = new Map();
      for (let t = 0; t < 700; t++) {
        readyAround(street, 20, hero);
        tick(1);
        const taken = new Set();
        for (const c of street.npcs) {
          expect(c.x >= 0 && c.x < STREET.w && c.y >= 0 && c.y < STREET.h).toBe(true);
          const cell = Math.floor(c.x / W) + ',' + Math.floor(c.y / H);
          if (c.awake && was.get(c) && was.get(c) !== cell) crossings++;
          was.set(c, c.awake && cell);
          if (!c.awake || c.act?.kind === 'fly') continue;
          cells.add(cell);
          expect(ground.isReady(c.x, c.y)).toBe(true);
          expect(ground.cost(c.x, c.y), `${c.name} at ${c.x},${c.y}`).toBeLessThan(Infinity);
          expect(taken.has(c.x + ',' + c.y), `${c.name} at ${c.x},${c.y}`).toBe(false);
          taken.add(c.x + ',' + c.y);
        }
      }
      expect(cells.size).toBeGreaterThan(3); // not only the cell in sight
      expect(crossings).toBeGreaterThan(0);
      const stayed = street.npcs.filter((c) => Math.hypot(c.x - from.get(c)[0], c.y - from.get(c)[1]) < 1);
      expect(stayed.length).toBeLessThan(PEOPLE / 4);
    },
    60000,
  );

  it('hunt the hero from the far end of the street, and find them', () => {
    const street = go(WILD);
    readyAll(street);
    const hunter = street.npcs[20];
    Object.assign(hunter, { x: 3, y: 3, rel: -2, awake: false, t: 0, hurt: 0 });
    let near = Infinity;
    for (let t = 0; t < 900 && near > 1; t++) {
      tick(1);
      near = Math.min(near, Math.max(Math.abs(hunter.x - hero.x), Math.abs(hunter.y - hero.y)));
    }
    expect(near).toBeLessThanOrEqual(1);
  }, 60000);
});

describe('ways across a street', () => {
  it('lead over the edges between cells, tile by tile, where people can walk', () => {
    const street = go(TOWN);
    readyAll(street);
    const { ground } = street;
    onOpenGround(street);
    const { x, y } = hero;
    let over = 0;
    for (const [dx, dy] of [
      [45, 0],
      [-45, 0],
      [0, 28],
      [0, -28],
      [40, 25],
    ]) {
      const way = wayNear(ground, x + dx, y + dy);
      if (!way) continue;
      let at = { x, y };
      for (const next of way) {
        expect(Math.max(Math.abs(next.x - at.x), Math.abs(next.y - at.y))).toBe(1);
        expect(ground.canPass(at.x, at.y, next.x, next.y)).toBe(true);
        if (
          Math.floor(at.x / W) !== Math.floor(next.x / W) ||
          Math.floor(at.y / H) !== Math.floor(next.y / H)
        )
          over++;
        at = next;
      }
    }
    expect(over).toBeGreaterThan(2);
  }, 30000);

  it('take someone the player sends to the next cell there', () => {
    const street = go(WILD);
    readyAll(street);
    onOpenGround(street);
    const [c, ...others] = street.npcs;
    for (const o of others) Object.assign(o, { x: 2, y: 2, awake: false, rel: 0 }); // nobody in the way
    Object.assign(c, wayNear(street.ground, hero.x + 3, hero.y).at(-1));
    Object.assign(c, { rel: 3, act: null, step: null });
    const edge = (MIDDLE + 1) * W;
    const end = wayNear(street.ground, edge + 6, hero.y).at(-1);
    sendTo(c, end.x, end.y);
    const goal = { x: c.act.x, y: c.act.y };
    expect(goal.x).toBeGreaterThanOrEqual(edge);
    let isThere = false;
    for (let t = 0; t < 240 && !isThere; t++) {
      tick(1);
      isThere = c.x === goal.x && c.y === goal.y;
    }
    expect(isThere).toBe(true);
  }, 30000);
});

describe('the cell in sight', () => {
  it('follows whoever the player controls, on the same street', () => {
    const street = go(TOWN);
    const far = street.npcs.at(-1);
    state.selected = far;
    possess();
    const cell = { i: Math.floor(far.x / W), j: Math.floor(far.y / H) };
    expect(street.sight).toEqual(cell);
    expect(state.view.street).toBe(street);
    const { x, y } = tileOf(far);
    expect(x >= 0 && x < W && y >= 0 && y < H).toBe(true);
    expect(characterAt(x, y)).toBe(far);
    release();
    expect(street.sight).toEqual(cell); // the view stays where they were let go
  });

  it('lets the hero walk a long way: many cells, one street, the same people', () => {
    const street = go(WILD);
    for (const c of street.npcs) Object.assign(c, { x: 2, y: 2 }); // nobody in the way
    const people = street.npcs;
    const seen = new Set();
    for (let leg = 0; leg < 3; leg++) {
      readyAll(street);
      onOpenGround(street);
      for (const next of wayNear(street.ground, hero.x + 38, hero.y) ?? []) {
        state.frame += 1;
        move(next.x - hero.x, next.y - hero.y);
        expect([hero.x, hero.y]).toEqual([next.x, next.y]);
        seen.add(state.path.at(-1).i ?? MIDDLE);
        expect(state.view.street).toBe(street);
        expect(state.view.npcs).toBe(people);
      }
    }
    expect(seen.size).toBeGreaterThan(2);
  }, 30000);

  it('forgets the land of a street left behind, not its people', () => {
    const street = go(TOWN);
    street.npcs[3].t = 17;
    state.path = WILD;
    state.view = currentView();
    expect(street.cells.size).toBe(0);
    state.path = TOWN;
    state.view = currentView();
    expect(state.view.street).toBe(street);
    expect(street.npcs[3].t).toBe(17);
    lookAt(hero);
  });
});

describe('what the whole street shares', () => {
  it('is held by its factions, each with a seat and land round it, across cell edges', () => {
    const street = go(TOWN);
    const seats = seatsOf(street);
    expect(seats).toHaveLength(3);
    seats.forEach((s, f) => {
      const view = street.cellAt(Math.floor(s.x / W), Math.floor(s.y / H));
      expect(holderAt(view, s.x - view.origin[0], s.y - view.origin[1])).toBe(f);
    });
    const [a, b] = [street.cellAt(4, 5), street.cellAt(5, 5)];
    let same = 0;
    for (let y = 0; y < H; y++) {
      expect(holderAt(a, W, y)).toBe(holderAt(b, 0, y)); // asked past the edge, or in the next cell
      same += territoryOf(a).owner[y * W + W - 1] === territoryOf(b).owner[y * W];
    }
    expect(same).toBeGreaterThan(H * 0.8); // borders run on
    const { share } = territoryOf(a);
    expect(share).toEqual(territoryOf(b).share);
    // the smooth map draws the borders from the claims: the lowest holds the land, if within reach
    const { scoreAt } = streetClaims(street);
    for (let i = 0; i < W * H; i += 7) {
      const [x, y] = [a.origin[0] + (i % W), a.origin[1] + Math.floor(i / W)];
      if (seats.some((s) => s.x === x && s.y === y)) continue;
      const scores = seats.map((_, f) => scoreAt(f, x, y));
      const least = Math.min(...scores);
      const owner = territoryOf(a).owner[i];
      if (owner < 0) expect(least).toBeGreaterThan(1);
      else expect(scores[owner]).toBe(least);
    }
    for (const s of share) expect(s).toBeGreaterThan(0.02);
  });

  it('is found by search: people anywhere, and things in every cell that was made', () => {
    const street = go(TOWN);
    const world = state;
    const far = street.npcs.at(-1);
    expect(search(world, hero, far.name).some((r) => r.char === far)).toBe(true);
    for (const f of street.fac)
      expect(search(world, hero, f.n)[0]).toMatchObject({ type: 'Faction', name: f.n });
    street.cellAt(5, 2); // where its interchange is
    gather(street);
    while (indexPlaces(world, 50));
    const [found] = search(world, hero, 'interchange');
    expect(found).toMatchObject({ type: 'Place', name: 'Interchange' });
    expect(found.path.at(-1)).toMatchObject({ x: 31, y: 15, i: 5, j: 2 });
  }, 30000);

  it('takes a new name everywhere', () => {
    const street = go(WILD);
    editRealm(state, ORIGINAL, WILD, { name: 'Long Meadow', desc: '' });
    expect(state.view.name).toBe('Long Meadow');
    expect(street.npcs.every((c) => c.home === 'Long Meadow')).toBe(true);
    expect(street.cellAt(0, 0).name).toBe('Long Meadow');
  });
});

it('covers every kind of ground without a gap', () => {
  const street = go(WET);
  readyAll(street);
  const ground = groundOf(state.view);
  const kinds = new Set();
  for (let x = MIDDLE * W - 40; x < MIDDLE * W + 80; x++) kinds.add(ground.cell(x, MIDDLE * H + 13).n);
  expect(kinds.has(undefined)).toBe(false);
  expect(ground.cell(-1, 5)).toBeUndefined();
  expect(ground.cost(SPAN * W, 5)).toBe(Infinity);
}, 20000);
