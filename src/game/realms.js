// Realm records: the player's edits on top of the generated world (hybrid model). Generated realms need no storage;
// a record only exists for a realm the player named, described, added on a tile, or erased.
//
// Keys: a realm is identified by its multiverse and zoom path. The original multiverse keeps the old bare keys
// ('root', '12,8', '12,8/25,14'…) so existing saves and maps stay identical; added multiverses are prefixed ('mv2:root').
// Seeds: same as the key, except a realm re-made with "Add realm" carries '@gen', so its whole subtree is regenerated.
import {
  keyP,
  stepKey,
  MANY_MARK,
  mk,
  gen,
  placeName,
  P,
  NAMES,
  W,
  H,
  SPAN,
  MIDDLE,
  LAND_ROWS,
  cellRow,
  windowBase,
  streetFrame,
} from './world.js';
import { interchangeLand, clearUnderHighways, HIGHWAY_FROM } from './highways.js';
import { airportLand } from './airports.js';
import { portLand, isPortBasin, hasPorts } from './ports.js';
import { markPavedBeyond, trimRoadStubs } from './roads.js';
import { layCountryRoads } from './countryLand.js';
import { widenCorners } from './corners.js';
import { addCarParks } from './parking.js';
import { addFields } from './fields.js';
import { addParks } from './urbanParks.js';
import { addVenues } from './venues.js';
import { addMegas } from './megaSites.js';
import { addBusStops } from './busStops.js';
import { addRoadside } from './roadside.js';
import { clearSpot, settle } from './obstacles.js';
import { withPeaks, SYSTEM_ROW } from './space.js';
import { mountainStreet } from './mountainRoutes.js';
import { cableLand } from './cableCar.js';
import { getPlanetSea } from './coastalLine.js';
import { addCamp, addRuin } from './wilds.js';
import { clearOfTrees } from './treeRoom.js';
import { streetLook, dressStreet, wildStreet, tagLiquid, blendBiomes, TRAIL } from './streetLook.js';
import { layTrails, withoutRoads } from './trails.js';
import { civLevel, isCivSetting } from './civilization.js';
import { factionsFor, linkParents } from './factions.js';
import { planetType, tintPlanet, oceanTileMode } from './planetTypes.js';
import { heldBy, heldIn, indexOf, childWord } from './subRealms.js';
import {
  isBeyondRoot,
  beyondLayer,
  beyondRoot,
  homeSteps,
  stackOfRoot,
  cosmosId,
  isHomeChain,
  STEPS_TO_COSMOS,
} from './beyondMap.js';

export const ORIGINAL = 'root';
// Where multiverse `root` sits past the Multiverse: { stack, steps } (beyondMap.js). A multiverse found in a Reality
// (`world.cosmoses[id]`) remembers it; any other one sits at its own stack's home.
export function frameOf(world, root) {
  const found = world.cosmoses?.[root];
  return found ? { stack: found.stack, steps: found.steps } : { stack: root, steps: homeSteps(root) };
}
// The seed key of the Reality that multiverse `root` floats in.
function realityKeyOf(world, root) {
  const { stack, steps } = frameOf(world, root);
  return seedKey(world.realms, beyondRoot(stack), steps.slice(0, -1));
}
export const TOP = 5; // layer index of a multiverse
export const NAME_MAX = 40;
export const DESC_MAX = 240;
export const MAX_MULTIVERSES = 12;
const ERASED_TILE = { c: '#2b2723', n: 'erased', erased: true };

// Tile kinds a player can give an added realm, by the layer of the map it sits on (Street maps have no realms below).
export const KINDS = {
  5: ['universe'],
  4: ['clus', 'fil', 'void'],
  3: ['star', 'dust', 'space'],
  2: ['planet', 'sun', 'belt', 'orbit', 'space'],
  1: ['forest', 'hills', 'mtn', 'ocean', 'sand', 'ice'],
};

const fail = (m) => {
  throw new Error(m);
};
const prefix = (root) => (root === ORIGINAL ? '' : root + ':');

// Places nothing can live in, so there is no realm inside them to enter.
const UNINHABITABLE = new Set([NAMES.sun]);
// Whether a tile has a realm inside it you can zoom into.
// Closed tiles (the medium between realms past the Multiverse, anomalies, megastructures) hold nothing to enter either.
export const canEnter = (cell) => !cell.erased && !cell.closed && !UNINHABITABLE.has(cell.n);

export const realmKey = (root, path) => prefix(root) + keyP(path);

// A street is SPAN × SPAN cells of land (world.js). A path's last step may say which one it is about: { x, y, i, j }, i and
// j counting from the street's west and north edge (its middle cell when left out). Outside 0 … SPAN − 1 they reach
// into the streets round it: that land as the street at (x, y) sees it.
export const cellOf = ({ x, y, i = MIDDLE, j = MIDDLE }) => ({
  col: mod(x * SPAN + i, W * SPAN),
  row: y * SPAN + j,
});
const mod = (v, n) => ((v % n) + n) % n;
// The step to the cell itself, in the street that it is part of. `world.small` (tests that replay an exact street): the
// planet is one of a single cell to a map tile (world.js), so a street is one cell and its step stays as it is.
export function homeStep(step, small = false) {
  if (small) return step;
  const { col, row } = cellOf(step);
  const [i, j] = [col % SPAN, mod(row, SPAN)];
  const home = { x: Math.floor(col / SPAN), y: Math.floor(row / SPAN) };
  return i === MIDDLE && j === MIDDLE ? home : { ...home, i, j };
}
// A path past the Multiverse (root '^…', beyondMap.js) never ends on a street.
const homePath = (path, small, root) =>
  path.length < TOP || isBeyondRoot(root) ? path : path.slice(0, -1).concat(homeStep(path.at(-1), small));
// What a view is known by: its realm's key, and on a street which cell when it is not the middle one.
export function placeKey(root, path) {
  const home = homePath(path, false, root);
  const { i, j } = home.at(-1) ?? {};
  return realmKey(root, home) + (i === undefined ? '' : `~${i},${j}`);
}

export function parseKey(key) {
  const i = key.indexOf(':');
  const root = i < 0 ? ORIGINAL : key.slice(0, i);
  const rest = i < 0 ? key : key.slice(i + 1);
  const path =
    rest === 'root'
      ? []
      : rest.split('/').map((step) => {
          const [place, k] = step.split(MANY_MARK);
          const [x, y, i, j] = place.split(/[,~]/).map(Number);
          const at = i === undefined ? { x, y } : { x, y, i, j };
          return k ? { ...at, k } : at;
        });
  return { root, path };
}

export function seedKey(realms, root, path) {
  const steps = path.map((p, i) => {
    const gen = realms[realmKey(root, path.slice(0, i + 1))]?.gen;
    return stepKey(p) + (gen ? '@' + gen : '');
  });
  return prefix(root) + (steps.length ? steps.join('/') : 'root');
}

// The layer of the realm at `path`: down from the Multiverse in a multiverse, down from the Megaverses past it.
export const layerAt = (root, path) => (isBeyondRoot(root) ? beyondLayer(path) : TOP - path.length);
const layerOf = (path, root) => layerAt(root, path);

// The path with each step's (cosmetic) tile name from the generated parent map, as zoomIn records it.
export function withTileNames(world, root, path) {
  return path.map((s, i) => ({
    ...(s.i === undefined ? {} : { i: s.i, j: s.j }),
    ...(s.k && { k: s.k }),
    x: s.x,
    y: s.y,
    n: gen(layerAt(root, path.slice(0, i)), seedKey(world.realms, root, path.slice(0, i)))[s.y * W + s.x].n,
  }));
}

export function realmName(world, root, path) {
  // a Reality's tile holds a Cosmos, which is a multiverse with a name of its own
  if (isBeyondRoot(root) && path.length === STEPS_TO_COSMOS) {
    const stack = stackOfRoot(root);
    const own = isHomeChain(stack, path);
    return realmName(world, own ? stack : cosmosId(stack, path), []);
  }
  return (
    world.realms[realmKey(root, path)]?.name ||
    placeName(layerOf(path, root), seedKey(world.realms, root, path))
  );
}

// True when this realm, or any realm above it, has been erased.
export function isErased(world, root, path) {
  return path.some((_, i) => world.realms[realmKey(root, path.slice(0, i + 1))]?.deleted);
}

// Records of realms that sit directly on this view's map.
function childRecords(world, root, path) {
  const parentKey = realmKey(root, path);
  const out = [];
  for (const [key, rec] of Object.entries(world.realms)) {
    const k = parseKey(key);
    if (
      k.root === root &&
      k.path.length === path.length + 1 &&
      realmKey(root, k.path.slice(0, -1)) === parentKey
    ) {
      out.push({ tile: k.path[k.path.length - 1], rec });
    }
  }
  return out;
}

// Paints erased tiles and the kind of added realms onto the generated map.
function decorate(world, view, root, path) {
  view.baseG ||= view.g; // a view made by plain mk() has no decorations yet
  view.g = view.baseG.slice();
  for (const { tile, rec } of childRecords(world, root, path)) {
    if (tile.k) continue; // one of the tile's many others (subRealms.js): the tile still holds the rest
    const i = tile.y * W + tile.x;
    if (rec.deleted) view.g[i] = ERASED_TILE;
    else if (rec.kind) view.g[i] = { c: P[rec.kind][0], n: NAMES[rec.kind] };
  }
}

// The map of a realm above the streets, without making its people.
export function realmMap(world, root, path) {
  const key = realmKey(root, path);
  if (world.views?.[key]) return world.views[key].g;
  const map = gen(layerOf(path, root), seedKey(world.realms, root, path));
  const view = { g: layerOf(path, root) === 1 ? tintPlanet(map, planetType(key)) : map };
  decorate(world, view, root, path);
  return view.g;
}

// The realms of the tile the realm at `path` lies in (subRealms.js): { count, index, word, where }, or null for
// the Megaverses, which lie in nothing. A multiverse's tile is its tile in the Reality round it.
export function manyHere(world, root, path) {
  if (path.length) return manyAt(world, root, path.slice(0, -1), path.at(-1));
  if (isBeyondRoot(root)) return null;
  const { stack, steps } = frameOf(world, root);
  return manyAt(world, beyondRoot(stack), steps.slice(0, -1), steps.at(-1));
}
function manyAt(world, root, parent, step) {
  const L = layerAt(root, parent);
  const cell = realmMap(world, root, parent)[step.y * W + step.x];
  return {
    count: heldBy(L, cell, seedKey(world.realms, root, parent), step.x, step.y),
    index: indexOf(step),
    word: childWord(L, false),
    where: realmName(world, root, parent),
  };
}
// How many realms the map of the realm at `path` holds in all, and what they are called; for a star system its
// planets and companion stars (the tiles between them are empty space); null on a planet or a street.
export function manyIn(world, root, path) {
  const L = layerAt(root, path);
  const g = realmMap(world, root, path);
  if (L === 2) {
    const off = (i) => Math.hypot((i % W) - W / 2, (Math.floor(i / W) - H / 2) * SYSTEM_ROW) > 2.2;
    return {
      planets: g.filter((c) => c.n === NAMES.planet).length,
      companions: g.filter((c, i) => c.n === NAMES.sun && off(i)).length,
    };
  }
  if (L < 3) return null;
  return { count: heldIn(L, g, seedKey(world.realms, root, path), W), word: childWord(L) };
}

// The tile a realm sits on, on the map one layer up.
function tileAbove(world, root, path) {
  const { x, y } = path.at(-1);
  return realmMap(world, root, path.slice(0, -1))[y * W + x];
}

// A street's planet type, the kind of planet tile it sits on (after the type's flooding, or as the player made it)
// and the sea round it.
function streetSetting(world, root, path) {
  const planet = path.slice(0, -1);
  const typeName = planetType(realmKey(root, planet));
  const { base, col, row } = landOf(world, root, path);
  const { planetG, sea } = getPlanetSea(base, W * W); // cached: every street asks
  const tileN = planetG[cellRow(base, row * H) * W + (col % W)].n;
  return { typeName, tileN, sea, base, col, row };
}

// The window of land (world.js) of the street at `path`, and the planet-wide cell the path is about.
function landOf(world, root, path) {
  const planet = seedKey(world.realms, root, path.slice(0, -1));
  const step = path.at(-1);
  if (world.small) return { base: planet, col: step.x, row: step.y };
  return { base: windowBase(planet, step, madeNear(world, root, path)), ...cellOf(step) };
}
// The tiles near a street that the player gave a kind of land of their own: as far as its window of land reaches.
const NEAR = { x: 2, y: 2 };
function madeNear(world, root, path) {
  if (!Object.values(world.realms).some((rec) => rec.kind)) return [];
  const { x, y } = path.at(-1);
  const made = [];
  for (let dy = -NEAR.y; dy <= NEAR.y; dy++)
    for (let dx = -NEAR.x; dx <= NEAR.x; dx++) {
      const tile = { x: mod(x + dx, W), y: y + dy };
      const kind = world.realms[realmKey(root, path.slice(0, -1).concat(tile))]?.kind;
      if (kind) made.push({ ...tile, kind });
    }
  return made;
}
const landSeed = ({ base, col, row }) => `${base}/${col % W},${row}`;

// A street's ground: the generated map dressed for its planet (coast, parks, canals), grown wild on a natural planet
// or cleared round interchanges; before road stubs are trimmed. Cached: a street's neighbours ask for it too.
const groundCache = new Map();
function streetGround(world, root, path) {
  const seed = landSeed(landOf(world, root, path));
  const home = homePath(path, world.small, root);
  const civ = civLevel(root, home, world.realms);
  const id = [seed, civ].join('|'); // a civilization set by the player changes the ground
  if (groundCache.has(id)) return groundCache.get(id);
  const { typeName, tileN, sea: coast, base, col, row } = streetSetting(world, root, path);
  // a port's basin is open water: no floating or underwater city there
  const basin = tileN === NAMES.ocean && hasPorts(civ) && isPortBasin(base, col % W, row);
  const oceanMode = tileN !== NAMES.ocean ? null : basin ? 'open' : seaMode(world, root, home, civ);
  const look = streetLook(lookKey(root, path, col, row), typeName, tileN, oceanMode);
  const sea = basin ? null : coast; // ships need a port's basin clear to its edge
  const isWild = civ === null && !world.small; // its own trails, not a grid of roads (trails.js)
  const layout = gen(0, seed);
  let g = tagLiquid(dressStreet(isWild ? withoutRoads(layout, seed) : layout, seed, look, sea), look);
  if (civ === null) g = wildStreet(g, look);
  if (isWild) g = layTrails(g, seed, look, TRAIL);
  else if (civ >= HIGHWAY_FROM) g = interchangeLand(g, seed, look, civ); // no buildings under the ramps
  if (civ !== null) g = layCountryRoads(g, seed, look, civ);
  g = mountainStreet(g, seed, look, civ === null); // roads go round mountains or wind up them; towns stop at 50 blocks
  if (civ === null) g = addRuin(addCamp(g, seed), seed, look);
  if (civ !== null) g = cableLand(g, seed, look); // nothing stands in a cable car's way
  g = addCarParks(g, seed, civ);
  if (civ !== null) g = addBusStops(g, streetFrame(seed)); // the lots behind the bus stops, paved
  if (civ !== null) g = addRoadside(g, streetFrame(seed)); // gas stations, motels, truck stops… along the main roads
  if (civ !== null) g = addParks(g, seed, look, civ); // the open middles of town blocks
  if (civ !== null) g = addVenues(g, seed, civ); // stadiums, arenas and race tracks in some blocks' middles
  if (civ !== null) g = addFields(g, seed, look); // farmland outside the cities; nobody farms a natural planet
  g = addMegas(g, seed, civ); // the ground of the towers and world trees in some big blocks' middles
  g = airportLand(g, seed, civ); // an airfield's slice clears whatever was there
  g = portLand(g, seed, civ, look); // a port's yard and basin, likewise
  if (groundCache.size > 400) groundCache.delete(groundCache.keys().next().value);
  const ground = { g, look };
  groundCache.set(id, ground);
  return ground;
}

// Every cell of an ocean tile goes by what the planet's map has there (floating or underwater cities, open sea).
function seaMode(world, root, home, civ) {
  const planet = home.slice(0, -1);
  const { x, y } = home.at(-1);
  const key = realmKey(root, planet);
  const map = tintPlanet(gen(1, seedKey(world.realms, root, planet)), planetType(key));
  const mode = oceanTileMode(map, x, y, key, civ);
  return mode === 'land' ? 'open' : mode;
}
const lookKey = (root, path, col, row) => `${realmKey(root, path.slice(0, -1))}/${col},${row}`;

// The ground of the street dx, dy streets from the one at `path` (the planet wraps east-west), or null past a pole
// or where it was erased.
function groundBeside(world, root, path, dx, dy) {
  const at = pathBeside(world, root, path, dx, dy);
  return at && streetGround(world, root, at).g;
}
function pathBeside(world, root, path, dx, dy) {
  const { x, y, i = MIDDLE, j = MIDDLE } = path.at(-1);
  const step = world.small ? { x: mod(x + dx, W), y: y + dy } : { x, y, i: i + dx, j: j + dy };
  const row = world.small ? step.y : cellOf(step).row;
  if (row < 0 || row >= (world.small ? H : LAND_ROWS)) return null;
  const at = path.slice(0, -1).concat(step);
  return isErased(world, root, homePath(at, world.small, root)) ? null : at;
}

// The look of the street dx, dy streets from the one at `path`, or null where there is none (as groundBeside), without
// building its ground.
export function lookBeside(world, root, path, dx, dy) {
  const at = pathBeside(world, root, path, dx, dy);
  if (!at) return null;
  const { typeName, tileN, col, row } = streetSetting(world, root, at);
  return streetLook(lookKey(root, at, col, row), typeName, tileN);
}

// A realm's view. On a street: of one of its cells, with the street's name and factions; the people of the middle cell
// are those the street has always had.
export function buildView(world, root, where) {
  const path = homePath(where, world.small, root);
  const realmSeed = seedKey(world.realms, root, path);
  const isStreet = layerOf(path, root) === 0;
  const view = mk(layerOf(path, root), realmSeed, { map: !isStreet });
  const seed = isStreet ? landSeed(landOf(world, root, where)) : realmSeed;
  if (path.at(-1)?.i !== undefined) view.npcs = []; // a street's people: street.js
  view.seed = seed;
  const from = path.length && view.L >= 1 && view.L <= 4 ? tileAbove(world, root, path) : null;
  if (from?.kind) view.from = from.kind; // a hidden realm, or a system whose star a Dyson sphere cages
  const key = world.small ? realmKey(root, path) : placeKey(root, path);
  if (path.length || (view.L === TOP && !isBeyondRoot(root))) {
    // a multiverse's factions swear to those of the Reality round it, as any realm's to the one above
    const upperL = view.L + 1;
    const upperKey = path.length ? seedKey(world.realms, root, path.slice(0, -1)) : realityKeyOf(world, root);
    linkParents(view.fac, factionsFor(upperL, upperKey), upperL, realmSeed);
  }
  // Same key as the 3D view, so the 2D and 3D maps agree.
  if (view.L === 0) {
    const { g, look } = streetGround(world, root, where);
    view.look = look;
    const civ = (view.civ = civLevel(root, path, world.realms));
    // no road stops short in a block, even where the cut is in the street next door (a trail may end at the shore)
    view.g =
      civ === null && !world.small
        ? g
        : trimRoadStubs(g, seed, look, (dx, dy) => groundBeside(world, root, where, dx, dy));
    if (civ !== null && !world.small) {
      const beside = new Map(); // the grounds next door, each asked for once
      const cellAt = (x, y) => {
        const [dx, dy] = [Math.floor(x / W), Math.floor(y / H)];
        const id = dx + ',' + dy;
        if (!beside.has(id)) beside.set(id, dx || dy ? groundBeside(world, root, where, dx, dy) : g);
        return beside.get(id)?.[(y - dy * H) * W + x - dx * W] ?? null;
      };
      view.g = widenCorners(view.g, seed, look, cellAt);
      view.g = markPavedBeyond(view.g, cellAt); // no kerb along a road that a port next door paved over
    }
    view.g = blendBiomes(view.g, seed, look, (dx, dy) => lookBeside(world, root, where, dx, dy));
    // last, when every road and lawn is where it stays: plants, lamps and crops keep clear of the highways
    view.g = clearUnderHighways(view.g, seed, civ);
    view.g = clearOfTrees(view.g, seed, civ);
  }
  if (view.L === 1) view.g = withPeaks(tintPlanet(view.g, planetType(key)), seed);
  view.baseG = view.g;
  decorate(world, view, root, path);
  view.name = realmName(world, root, path);
  const taken = new Set();
  view.npcs.forEach((npc, i) => {
    Object.assign(npc, clearSpot(view, npc.x, npc.y, taken)); // nobody starts inside a tree or in someone's place
    taken.add(npc.y * W + npc.x);
    npc.home = view.name;
    npc.id = `${key}#${i}`; // stable across reloads: the story chronicle remembers characters by id
  });
  settle(view); // nobody on a runway or in a harbour basin
  return view;
}

function redecorateParent(world, root, path) {
  const parent = path.slice(0, -1);
  const view = world.views[realmKey(root, parent)];
  if (view) decorate(world, view, root, parent);
}

// Whether realm key `k` lies inside the realm at `path` (not the realm itself).
function insideOf(root, path) {
  const key = realmKey(root, path);
  return (k) => {
    const p = parseKey(k);
    if (p.root !== root || p.path.length <= path.length) return false;
    return realmKey(root, p.path.slice(0, path.length)) === key;
  };
}

// Removes a realm's cached view and everything below it (views and records). The realm's own record is kept.
function dropSubtree(world, root, path) {
  const inside = insideOf(root, path);
  dropViews(world, root, path);
  for (const k of Object.keys(world.realms)) if (inside(k)) delete world.realms[k];
}

// After moving on to another realm of the same tile (subRealms.js): the one left behind and everything inside it
// are forgotten, views and all, so browsing a billion star systems never fills the memory or the save. Kept: where
// any of `keep` ({ root, path }) is, views with the player's own characters, and the player's records. A multiverse
// found in a Reality is forgotten too once nothing of it is left.
export function forgetLeft(world, left, keep) {
  const { root, path } = left;
  const inside = insideOf(root, path);
  const key = realmKey(root, path);
  const isIn = (k) => k.replace(/~.*$/, '') === key || inside(k);
  const kept = keep.some((at) => at.root === root && isIn(realmKey(root, at.path)));
  const mine = Object.entries(world.views).some(([k, v]) => isIn(k) && v.npcs?.some((n) => n.custom));
  if (kept || mine) return;
  dropViews(world, root, path);
  const found = world.cosmoses?.[root];
  if (!path.length && found && !keep.some((at) => at.root === root) && !hasRecords(world, root))
    delete world.cosmoses[root];
}
const hasRecords = (world, root) => Object.keys(world.realms).some((k) => parseKey(k).root === root);

// Removes the cached views of a realm and everything inside it; their records stay.
function dropViews(world, root, path) {
  const inside = insideOf(root, path);
  const key = realmKey(root, path);
  const isIt = (k) => k.replace(/~.*$/, '') === key; // any cell of a street
  for (const k of Object.keys(world.views)) if (isIt(k) || inside(k)) delete world.views[k];
}

// eslint-disable-next-line no-control-regex -- rejecting control characters is the point
const CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f]/; // everything except \n

export function checkRealmInput(input, { nameOptional = false } = {}) {
  const name = typeof input?.name === 'string' ? input.name.trim() : '';
  const desc = typeof input?.desc === 'string' ? input.desc.trim() : '';
  if ((!name && !nameOptional) || name.length > NAME_MAX) fail(`Name must be 1 to ${NAME_MAX} characters.`);
  // eslint-disable-next-line no-control-regex -- rejecting control characters is the point
  if (/[\u0000-\u001f\u007f]/.test(name)) fail('Name cannot contain control characters.');
  if (desc.length > DESC_MAX) fail(`Description can be at most ${DESC_MAX} characters.`);
  if (CONTROL.test(desc)) fail('Description cannot contain control characters.');
  // civilization: left out (or 'random') to keep the rolled one, else 'natural' or a level 0–5
  const civ = input?.civ === undefined || input.civ === 'random' ? undefined : input.civ;
  if (civ !== undefined && !isCivSetting(civ))
    fail('Civilization must be random, natural or Type 0 to Type V.');
  return { name, desc, civ };
}

const textFields = ({ name, desc, civ }) => ({
  ...(name ? { name } : {}),
  ...(desc ? { desc } : {}),
  ...(civ !== undefined ? { civ } : {}),
});

export function addMultiverse(world, input) {
  if (world.multiverses.length >= MAX_MULTIVERSES)
    fail(`There can be at most ${MAX_MULTIVERSES} multiverses.`);
  const clean = checkRealmInput(input, { nameOptional: true });
  const used = new Set(world.multiverses);
  let n = 2;
  while (used.has('mv' + n)) n++;
  const id = 'mv' + n;
  world.multiverses.push(id);
  const fields = textFields(clean);
  if (Object.keys(fields).length) world.realms[realmKey(id, [])] = fields;
  return id;
}

export function deleteMultiverse(world, id) {
  if (!world.multiverses.includes(id)) fail('That multiverse does not exist.');
  if (world.multiverses.length === 1) fail('You cannot delete the last multiverse.');
  const mine = (k) => parseKey(k).root === id;
  for (const k of Object.keys(world.views)) if (mine(k)) delete world.views[k];
  for (const k of Object.keys(world.realms)) if (mine(k)) delete world.realms[k];
  world.multiverses = world.multiverses.filter((m) => m !== id);
}

// Creates (or re-creates) the realm on `tile` of the map at `path`. Its interior is regenerated from a new seed.
export function addRealm(world, root, path, tile, input) {
  const layer = layerOf(path, root);
  if (layer === 0) fail('A Street is the finest layer; there is nothing below it to add.');
  if (!KINDS[layer]) fail('Realms past the Multiverse grow by themselves; nothing can be added there.');
  if (isErased(world, root, path)) fail('This realm was erased.');
  if (!KINDS[layer].includes(input?.kind)) fail('Kind must be one of: ' + KINDS[layer].join(', ') + '.');
  const clean = checkRealmInput(input);
  const childPath = path.concat({ x: tile.x, y: tile.y });
  const key = realmKey(root, childPath);
  const gen = (world.realms[key]?.gen || 0) + 1;
  dropSubtree(world, root, childPath);
  world.realms[key] = { ...textFields(clean), kind: input.kind, gen };
  redecorateParent(world, root, childPath);
  return key;
}

// Renames, re-describes or re-sets the civilization of a realm. A new civilization changes what stands in it and in
// every realm inside it, so their cached views are dropped (built afresh on the next visit; their records stay).
// Returns whether it did.
export function editRealm(world, root, path, input) {
  if (isErased(world, root, path)) fail('This realm was erased.');
  const clean = checkRealmInput(input);
  const key = realmKey(root, path);
  const rec = { ...world.realms[key] };
  const civBefore = rec.civ;
  delete rec.name; // an emptied description must not survive from the old record
  delete rec.desc;
  delete rec.civ;
  world.realms[key] = { ...rec, ...textFields(clean) };
  if (civBefore !== clean.civ) {
    dropViews(world, root, path);
    return true;
  }
  const view = world.views[key];
  if (view) {
    view.name = clean.name;
    for (const npc of view.npcs) npc.home = clean.name;
    view.cells?.forEach((cell) => (cell.name = clean.name)); // a street's (street.js)
  }
  return false;
}

// Erases a realm and everything inside it. Erasing the top of a multiverse deletes that multiverse.
export function deleteRealm(world, root, path) {
  if (!path.length) return deleteMultiverse(world, root);
  const key = realmKey(root, path);
  const gen = world.realms[key]?.gen;
  dropSubtree(world, root, path);
  world.realms[key] = { deleted: true, ...(gen ? { gen } : {}) };
  redecorateParent(world, root, path);
}

// Neighbouring streets nobody has visited, kept for a while: the picture and the traffic both ask for the two dozen round
// a street, and most are still there after a walk next door. They only depend on the player's realm edits.
const PASSING = 400; // all the land one view draws (viewRange.js), the rest of the street, and some of the last one's
const passing = { edits: '', views: new Map() };
function passingViews(world) {
  const edits = JSON.stringify(world.realms);
  if (passing.edits !== edits) Object.assign(passing, { edits, views: new Map() });
  return passing.views;
}
export function keepPassing(world, key, view) {
  const views = passingViews(world);
  views.delete(key); // put back as the newest
  views.set(key, view);
  if (views.size > PASSING) views.delete(views.keys().next().value);
  return view;
}
const passingView = (world, root, path, key) =>
  keepPassing(world, key, passingViews(world).get(key) ?? buildView(world, root, path));

// The streets round a street, `ring` tiles out on its planet (1 = the 8 neighbours, 2 = the 16 beyond): each with
// its offset in streets (dx, dy) and its view. A street already visited gives its own view (characters where they
// were); any other is built and never stored in `views`, so looking around adds nothing to the save. The planet wraps
// east-west; past the poles, and on erased tiles, there is no street.
export const neighbourStreets = (world, root, path, ring = 1) => [...eachNeighbour(world, root, path, ring)];

// The same, one at a time: each may take ~30 ms to make.
export function* eachNeighbour(world, root, path, ring) {
  const offsets = [];
  for (let dy = -ring; dy <= ring; dy++)
    for (let dx = -ring; dx <= ring; dx++)
      if (Math.max(Math.abs(dx), Math.abs(dy)) === ring) offsets.push({ dx, dy });
  for (const { dx, dy, key, path: at } of streetsBeside(world, root, path, offsets))
    yield { dx, dy, key, path: at, view: visited(world, key) ?? passingView(world, root, at, key) };
}

// On a small planet a visited street's own view; else a street (street.js) is no view of its own.
const visited = (world, key) => (world.small ? world.views[key] : undefined);
// One cell of land, made or still remembered.
export const cellView = (world, root, path) => passingView(world, root, path, placeKey(root, path));
export const isCellMade = (world, root, path) => passingViews(world).has(placeKey(root, path));

// Where the streets at `offsets` [{ dx, dy }] from the one at `path` are, without making them: [{ dx, dy, key, path,
// view }], `view` being null for one that is not made yet. Offsets with no street are left out.
export function streetsBeside(world, root, path, offsets) {
  return offsets.flatMap(({ dx, dy }) => {
    const at = pathBeside(world, root, path, dx, dy);
    if (!at) return [];
    // land of the next street goes by this one's window: the visited view of that street may differ
    const { x, y } = at.at(-1);
    const home = homeStep(at.at(-1), world.small);
    const isOwn = home.x === x && home.y === y;
    const key = world.small ? realmKey(root, at) : placeKey(root, at) + (isOwn ? '' : `<${x},${y}`);
    return [{ dx, dy, key, path: at, view: visited(world, key) ?? passingViews(world).get(key) ?? null }];
  });
}
