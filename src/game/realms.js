// Realm records: the player's edits on top of the generated world (hybrid model). Generated realms need no storage;
// a record only exists for a realm the player named, described, added on a tile, or erased.
//
// Keys: a realm is identified by its multiverse and zoom path. The original multiverse keeps the old bare keys
// ('root', '12,8', '12,8/25,14'…) so existing saves and maps stay identical; added multiverses are prefixed ('mv2:root').
// Seeds: same as the key, except a realm re-made with "Add realm" carries '@gen', so its whole subtree is regenerated.
import { keyP, mk, gen, placeName, P, NAMES, W, H, streetFrame } from './world.js';
import { interchangeLand, clearUnderHighways, HIGHWAY_FROM } from './highways.js';
import { airportLand } from './airports.js';
import { portLand, isPortBasin, hasPorts } from './ports.js';
import { trimRoadStubs } from './roads.js';
import { addCarParks } from './parking.js';
import { addFields } from './fields.js';
import { clearSpot, settle } from './obstacles.js';
import { withPeaks } from './space.js';
import { mountainStreet } from './mountainRoutes.js';
import { cableLand } from './cableCar.js';
import { getPlanetSea } from './coastalLine.js';
import { addCamp, addRuin } from './wilds.js';
import { clearOfTrees } from './treeRoom.js';
import { streetLook, dressStreet, seaField, wildStreet, tagLiquid, blendBiomes } from './streetLook.js';
import { civLevel, isCivSetting } from './civilization.js';
import { factionsFor, linkParents } from './factions.js';
import { planetType, tintPlanet, oceanTileMode } from './planetTypes.js';

export const ORIGINAL = 'root';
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

export const realmKey = (root, path) => prefix(root) + keyP(path);

export function parseKey(key) {
  const i = key.indexOf(':');
  const root = i < 0 ? ORIGINAL : key.slice(0, i);
  const rest = i < 0 ? key : key.slice(i + 1);
  const path =
    rest === 'root'
      ? []
      : rest.split('/').map((step) => {
          const [x, y] = step.split(',').map(Number);
          return { x, y };
        });
  return { root, path };
}

export function seedKey(realms, root, path) {
  const steps = path.map((p, i) => {
    const gen = realms[realmKey(root, path.slice(0, i + 1))]?.gen;
    return p.x + ',' + p.y + (gen ? '@' + gen : '');
  });
  return prefix(root) + (steps.length ? steps.join('/') : 'root');
}

const layerOf = (path) => TOP - path.length;

// The path with each step's (cosmetic) tile name from the generated parent map, as zoomIn records it.
export function withTileNames(world, root, path) {
  return path.map((s, i) => ({
    x: s.x,
    y: s.y,
    n: gen(TOP - i, seedKey(world.realms, root, path.slice(0, i)))[s.y * W + s.x].n,
  }));
}

export function realmName(world, root, path) {
  return (
    world.realms[realmKey(root, path)]?.name || placeName(layerOf(path), seedKey(world.realms, root, path))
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
    const i = tile.y * W + tile.x;
    if (rec.deleted) view.g[i] = ERASED_TILE;
    else if (rec.kind) view.g[i] = { c: P[rec.kind][0], n: NAMES[rec.kind] };
  }
}

// A street's planet type, the kind of planet tile it sits on (after the type's flooding, or as the player made it)
// and the planet's map.
function streetSetting(world, root, path) {
  const planet = path.slice(0, -1),
    tile = path[path.length - 1];
  const typeName = planetType(realmKey(root, planet));
  const g = getPlanetSea(seedKey(world.realms, root, planet), W * W).planetG; // cached: every street asks
  const kind = world.realms[realmKey(root, path)]?.kind;
  return { typeName, tileN: kind ? NAMES[kind] : g[tile.y * W + tile.x].n, planetG: g };
}

// A street's ground: the generated map dressed for its planet (coast, parks, canals), grown wild on a natural planet
// or cleared round interchanges; before road stubs are trimmed. Cached: a street's neighbours ask for it too.
const groundCache = new Map();
function streetGround(world, root, path) {
  const seed = seedKey(world.realms, root, path);
  const key = realmKey(root, path);
  const civ = civLevel(root, path, world.realms);
  // a civilization or a kind of land set by the player changes the ground
  const id = [key, seed, civ, world.realms[key]?.kind].join('|');
  if (groundCache.has(id)) return groundCache.get(id);
  const { typeName, tileN, planetG } = streetSetting(world, root, path);
  const tile = path[path.length - 1];
  // a port's basin is open water: no floating or underwater city there
  const basin = tileN === NAMES.ocean && hasPorts(civ) && isPortBasin(streetFrame(seed).base, tile.x, tile.y);
  const oceanMode =
    tileN !== NAMES.ocean
      ? null
      : basin
        ? 'open'
        : oceanTileMode(planetG, tile.x, tile.y, realmKey(root, path.slice(0, -1)), civ);
  const look = streetLook(key, typeName, tileN, oceanMode);
  // ships need a port's basin clear to its edge, and a street with a layout of its own ('@gen') is no part of the
  // planet's coast: neither follows the planet-wide coastline
  const sea = basin || !streetFrame(seed).wrap ? null : seaField(planetG);
  let g = tagLiquid(dressStreet(gen(0, seed), seed, look, sea), look);
  if (civ === null) g = wildStreet(g, look);
  else if (civ >= HIGHWAY_FROM) g = interchangeLand(g, seed, look, civ); // no buildings under the ramps
  g = mountainStreet(g, seed, look, civ === null); // roads go round mountains or wind up them; towns stop at 50 blocks
  if (civ === null) g = addRuin(addCamp(g, seed), seed, look);
  if (civ !== null) g = cableLand(g, seed, look); // nothing stands in a cable car's way
  g = addCarParks(g, seed, civ);
  if (civ !== null) g = addFields(g, seed, look); // farmland outside the cities; nobody farms a natural planet
  g = airportLand(g, seed, civ); // an airfield's slice clears whatever was there
  g = portLand(g, seed, civ, look); // a port's yard and basin, likewise
  if (groundCache.size > 400) groundCache.delete(groundCache.keys().next().value);
  const ground = { g, look };
  groundCache.set(id, ground);
  return ground;
}

// The ground of the street dx, dy streets from the one at `path` (the planet wraps east-west), or null past a pole
// or where it was erased.
function groundBeside(world, root, path, dx, dy) {
  const at = pathBeside(world, root, path, dx, dy);
  return at && streetGround(world, root, at).g;
}
function pathBeside(world, root, path, dx, dy) {
  const { x, y } = path[path.length - 1];
  if (y + dy < 0 || y + dy >= H) return null;
  const at = path.slice(0, -1).concat({ x: (((x + dx) % W) + W) % W, y: y + dy });
  return isErased(world, root, at) ? null : at;
}

// The look of the street dx, dy streets from the one at `path`, or null where there is none (as groundBeside), without
// building its ground.
function lookBeside(world, root, path, dx, dy) {
  const at = pathBeside(world, root, path, dx, dy);
  if (!at) return null;
  const { typeName, tileN } = streetSetting(world, root, at);
  return streetLook(realmKey(root, at), typeName, tileN);
}

export function buildView(world, root, path) {
  const seed = seedKey(world.realms, root, path);
  const view = mk(layerOf(path), seed);
  const key = realmKey(root, path);
  if (path.length) {
    const upperL = view.L + 1;
    linkParents(view.fac, factionsFor(upperL, seedKey(world.realms, root, path.slice(0, -1))), upperL, seed);
  }
  // Same key as the 3D view, so the 2D and 3D maps agree.
  if (view.L === 0) {
    const { g, look } = streetGround(world, root, path);
    view.look = look;
    // no road stops short in a block, even where the cut is in the street next door; a street with its own layout
    // ('@gen', re-added by the player) has no neighbours to line up with
    const own = seed.includes('@gen');
    view.g = trimRoadStubs(g, seed, look, own ? null : (dx, dy) => groundBeside(world, root, path, dx, dy));
    view.g = blendBiomes(view.g, seed, look, (dx, dy) => lookBeside(world, root, path, dx, dy));
    // last, when every road and lawn is where it stays: plants, lamps and crops keep clear of the highways
    const civ = civLevel(root, path, world.realms);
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

// Removes the cached views of a realm and everything inside it; their records stay.
function dropViews(world, root, path) {
  const inside = insideOf(root, path);
  delete world.views[realmKey(root, path)];
  for (const k of Object.keys(world.views)) if (inside(k)) delete world.views[k];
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
  const layer = layerOf(path);
  if (layer === 0) fail('A Street is the finest layer; there is nothing below it to add.');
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
const PASSING = 160; // all the streets one view draws (viewRange.js), and some of the last one's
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
    yield { dx, dy, key, path: at, view: world.views[key] || passingView(world, root, at, key) };
}

// Where the streets at `offsets` [{ dx, dy }] from the one at `path` are, without making them: [{ dx, dy, key, path,
// view }], `view` being null for one that is not made yet. Offsets with no street are left out.
export function streetsBeside(world, root, path, offsets) {
  return offsets.flatMap(({ dx, dy }) => {
    const at = pathBeside(world, root, path, dx, dy);
    if (!at) return [];
    const key = realmKey(root, at);
    return [{ dx, dy, key, path: at, view: world.views[key] ?? passingViews(world).get(key) ?? null }];
  });
}
