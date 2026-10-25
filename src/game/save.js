// Save format v3: only what changes during play. Maps, names, factions and dossiers of generated characters are
// rebuilt from seeds. The only text a save holds is player-made character names and realm names/descriptions,
// checked on load (checkCustom / checkRealmInput) and always escaped (or set as textContent) on display.
// v1 (no custom characters) and v2 (no multiverses or realm records) still load.
import { TIERS, W, H, gen } from './world.js';
import { checkCustom, decorate, MAX_CUSTOM, STATS } from './custom.js';
import {
  ORIGINAL,
  KINDS,
  TOP,
  MAX_MULTIVERSES,
  parseKey,
  seedKey,
  buildView,
  isErased,
  checkRealmInput,
} from './realms.js';
export const SAVE_VERSION = 3;
const MAX_RECORDS = 5000;
const MAX_DEPTH = 5;
const body = (c) => ({ x: c.x, y: c.y, t: c.t, st: { ...c.st } });
const moves = (n) => ({ rel: n.rel, tx: n.tx, ty: n.ty });

// `world` is the game state: path, views, root, multiverses, realms.
export function snapshot(world, hero) {
  const { path, views } = world;
  const vs = {},
    custom = {};
  for (const k in views) {
    const ns = views[k].npcs;
    vs[k] = ns.filter((n) => !n.custom).map((n) => ({ ...body(n), ...moves(n) }));
    const cs = ns
      .filter((n) => n.custom)
      .map((n) => ({ name: n.name, col: n.col, f: n.f, ...body(n), ...moves(n) }));
    if (cs.length) custom[k] = cs;
  }
  return {
    version: SAVE_VERSION,
    path: path.map((p) => ({ x: p.x, y: p.y })),
    hero: body(hero),
    views: vs,
    custom,
    root: world.root,
    multiverses: [...world.multiverses],
    realms: JSON.parse(JSON.stringify(world.realms)),
  };
}

const fail = (m) => {
  throw new Error('Save rejected: ' + m + '.');
};
const obj = (v, what) =>
  v && typeof v == 'object' && !Array.isArray(v) ? v : fail(what + ' is missing or not an object');
const int = (v, lo, hi, what) =>
  Number.isInteger(v) && v >= lo && v <= hi
    ? v
    : fail(what + ' must be a whole number from ' + lo + ' to ' + hi);
const cell = (p, what) => (
  obj(p, what),
  { x: int(p.x, 0, W - 1, what + '.x'), y: int(p.y, 0, H - 1, what + '.y') }
);
const readBody = (b, what) => ({
  ...cell(b, what),
  t: int(b.t, 0, TIERS.length - 1, what + '.t'),
  st: Object.fromEntries(STATS.map((k) => [k, int(obj(b.st, what + '.st')[k], 0, 99, what + '.st.' + k)])),
});
// tx == null means "no target". Saves made before the arrival fix can still hold a stale ty, so ignore it.
const target = (n, what) =>
  n.tx == null
    ? { tx: null, ty: null }
    : { tx: int(n.tx, 0, W - 1, what + '.tx'), ty: int(n.ty, 0, H - 1, what + '.ty') };
const readMoves = (n, what) => ({ rel: int(n.rel, -3, 3, what + '.rel'), ...target(n, what) });

function readPath(p, world) {
  if (!Array.isArray(p) || p.length > MAX_DEPTH) fail('path must be a list of up to ' + MAX_DEPTH + ' steps');
  const path = p.map((s, i) => cell(s, 'path[' + i + ']'));
  if (isErased(world, world.root, path)) fail('path goes through an erased realm');
  // Tile names are recomputed from the parent map, not read from the file.
  path.forEach((s, i) => {
    s.n = gen(MAX_DEPTH - i, seedKey(world.realms, world.root, path.slice(0, i)))[s.y * W + s.x].n;
  });
  return path;
}

const KEY = /^(?:(mv\d{1,4}):)?(root|\d+,\d+(?:\/\d+,\d+){0,4})$/;

// A view or realm key: optional 'mvN:' multiverse prefix + zoom path. Returns { root, path }.
function readKey(key, multiverses) {
  if (!KEY.test(key)) fail('key "' + key.slice(0, 40) + '" is not a zoom path');
  const parsed = parseKey(key);
  if (!multiverses.includes(parsed.root)) fail('key "' + key.slice(0, 40) + '" names an unknown multiverse');
  parsed.path.forEach((step, i) => cell(step, 'key step ' + i));
  return parsed;
}

function readMultiverses(list) {
  if (!Array.isArray(list) || !list.length || list.length > MAX_MULTIVERSES)
    fail('multiverses must be a list of 1 to ' + MAX_MULTIVERSES);
  for (const id of list) if (id !== ORIGINAL && !/^mv\d{1,4}$/.test(id)) fail('multiverse id is not valid');
  if (new Set(list).size !== list.length) fail('multiverse ids must be unique');
  return [...list];
}

function readRealms(records, multiverses) {
  const entries = Object.entries(obj(records, 'realms'));
  if (entries.length > MAX_RECORDS) fail('too many realm records');
  const out = {};
  for (const [key, rec] of entries) {
    const what = 'realm ' + key.slice(0, 40);
    const { path } = readKey(key, multiverses);
    obj(rec, what);
    const clean = {};
    let text;
    try {
      text = checkRealmInput(rec, { nameOptional: true });
    } catch (e) {
      fail(what + ': ' + e.message.replace(/\.$/, ''));
    }
    if (text.name) clean.name = text.name;
    if (text.desc) clean.desc = text.desc;
    if (rec.deleted !== undefined) {
      if (rec.deleted !== true || !path.length) fail(what + ': only a realm below the top can be erased');
      clean.deleted = true;
    }
    if (rec.kind !== undefined) {
      if (!path.length || !KINDS[TOP - path.length + 1].includes(rec.kind))
        fail(what + ': kind is not valid here');
      clean.kind = rec.kind;
    }
    if (rec.gen !== undefined) clean.gen = int(rec.gen, 1, 1e6, what + '.gen');
    out[key] = clean;
  }
  return out;
}

function readCustom(c, what, home) {
  obj(c, what);
  let clean;
  try {
    clean = checkCustom(c);
  } catch (e) {
    fail(what + ': ' + e.message.replace(/\.$/, ''));
  }
  return decorate({ ...clean, ...readBody(c, what), ...readMoves(c, what), st: clean.st }, home);
}

// Throws before touching anything, so a bad file never half-loads.
export function restore(data) {
  obj(data, 'save');
  if (![1, 2, SAVE_VERSION].includes(data.version)) fail('unknown save version ' + data.version);
  const v3 = data.version >= 3;
  const multiverses = v3 ? readMultiverses(data.multiverses) : [ORIGINAL];
  const root = v3 ? data.root : ORIGINAL;
  if (!multiverses.includes(root)) fail('root must be one of the multiverses');
  const realms = v3 ? readRealms(data.realms, multiverses) : {};
  const world = { root, multiverses, realms, views: {} };
  const path = readPath(data.path, world);
  const hero = readBody(obj(data.hero, 'hero'), 'hero');
  const views = world.views;
  const getView = (key) => {
    if (views[key]) return views[key];
    const k = readKey(key, multiverses);
    if (isErased(world, k.root, k.path)) fail('view ' + key + ' is inside an erased realm');
    return (views[key] = buildView(world, k.root, k.path));
  };
  for (const [key, npcs] of Object.entries(obj(data.views, 'views'))) {
    const v = getView(key);
    if (!Array.isArray(npcs) || npcs.length !== v.npcs.length)
      fail('view ' + key + ' must list ' + v.npcs.length + ' characters');
    npcs.forEach((n, i) => {
      const what = 'view ' + key + ' character ' + i;
      obj(n, what);
      Object.assign(v.npcs[i], readBody(n, what), readMoves(n, what));
    });
  }
  if (data.version > 1)
    for (const [key, list] of Object.entries(obj(data.custom, 'custom'))) {
      const v = getView(key);
      if (!Array.isArray(list) || list.length > MAX_CUSTOM)
        fail('custom characters in ' + key + ' must be a list of up to ' + MAX_CUSTOM);
      v.npcs.push(...list.map((c, i) => readCustom(c, 'custom character ' + i + ' in ' + key, v.name)));
    }
  return { path, hero, views, root, multiverses, realms };
}
