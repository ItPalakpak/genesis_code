// Save format v2: only what changes during play. Maps, names, factions and dossiers of generated characters are
// rebuilt from seeds. The only text a save holds is player-made character names, checked by checkCustom on load
// and always escaped (or set as textContent) on display.
import { TIERS, W, H, gen, keyP, mk } from './world.js';
import { checkCustom, decorate, MAX_CUSTOM, STATS } from './custom.js';
export const SAVE_VERSION = 2;
const MAX_DEPTH = 5;
const body = (c) => ({ x: c.x, y: c.y, t: c.t, st: { ...c.st } });
const moves = (n) => ({ rel: n.rel, tx: n.tx, ty: n.ty });

export function snapshot(path, hero, views) {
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

function readPath(p) {
  if (!Array.isArray(p) || p.length > MAX_DEPTH) fail('path must be a list of up to ' + MAX_DEPTH + ' steps');
  const path = p.map((s, i) => cell(s, 'path[' + i + ']'));
  // Tile names are recomputed from the parent map, not read from the file.
  path.forEach((s, i) => {
    s.n = gen(MAX_DEPTH - i, keyP(path.slice(0, i)))[s.y * W + s.x].n;
  });
  return path;
}

function readViewKey(key) {
  if (key === 'root') return 0;
  if (!/^\d+,\d+(\/\d+,\d+){0,4}$/.test(key)) fail('view key "' + key.slice(0, 40) + '" is not a zoom path');
  key.split('/').forEach((s, i) => {
    const [x, y] = s.split(',').map(Number);
    cell({ x, y }, 'view key step ' + i);
  });
  return key.split('/').length;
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

// Throws before touching anything, so a bad file never half-loads. Version 1 saves have no custom characters.
export function restore(data) {
  obj(data, 'save');
  if (data.version !== 1 && data.version !== SAVE_VERSION) fail('unknown save version ' + data.version);
  const path = readPath(data.path),
    hero = readBody(obj(data.hero, 'hero'), 'hero'),
    views = {};
  const getView = (key) => views[key] || (views[key] = mk(MAX_DEPTH - readViewKey(key), key));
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
  return { path, hero, views };
}
