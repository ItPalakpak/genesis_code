// Save format v3: only what changes during play. Maps, names, factions and dossiers of generated characters are
// rebuilt from seeds. The only text a save holds is player-made character names and realm names/descriptions,
// checked on load (checkCustom / checkRealmInput) and always escaped (or set as textContent) on display.
// v1 (no custom characters) and v2 (no multiverses or realm records) still load.
// v5 has the same fields as v4; it marks saves made after the 2026-10-26 terrain fix (no more striped maps).
// A v4 save loads unchanged: only the ground under its realms looks different.
// v6 has the same fields as v5; it marks saves made after streets started following their planet (2026-10-26):
// a street on an ocean tile became sea, so a v5 save's characters there may now stand on water.
// v7 has the same fields as v6; streets became windows onto one seamless planet-wide layout (2026-10-26), so
// every street's ground changed and a v6 save's characters may stand on a building or in a canal until they move.
// v8 has the same fields as v7; roads became two lanes wide (2026-10-26), so every street's ground changed again.
// v9 has the same fields as v8; streets on planets with no civilization became wild land and trails (2026-10-26).
// v10 has the same fields as v9; streets got ten generated people instead of six (2026-10-26). A v9 street with six
// loads: its six keep their saved state and the four new ones start where the street makes them.
// v11 has the same fields as v10; building lots round highway interchanges on Type I+ streets became park
// (2026-10-26), so a v10 save's characters there may stand on grass where a building was.
// v12 has the same fields as v11; every second road became a four-lane main road (2026-10-26), so every street's
// ground changed and a v11 save's characters may stand on a road or a lot until they move.
// v13 has the same fields as v12; highway interchanges became stacks whose land (60 × 60 tiles) is cleared of
// buildings and of every street but the two main roads under the highways (2026-10-26).
// v14 has the same fields as v13; road blocks became 16, 32 or 64 tiles picked at random and every eighth road a
// main road (2026-10-30), so every street's ground changed and a v13 save's characters may stand on a road or a lot
// until they move.
// v15 has the same fields as v14; east-west highways run over every eighth road instead of every sixteenth
// (2026-10-30), so more interchanges clear their land and a v14 save's characters may stand in a new park.
// v16 has the same fields as v15; road stubs cut short by the coast, gardens or interchange land are taken back to
// their junction as grass verges (2026-10-30), so a v15 save's characters may stand on a verge where a road was.
// v17 has the same fields as v16; some lots facing a road became car parks (2026-10-30), so a v16 save's characters
// may stand in a car park where a building was.
// v18 has the same fields as v17; roads in city streets got one lane more each side (2026-11-01), so a v17 save's
// characters on a city street may stand on a road where a lot or sidewalk was.
// v19 has the same fields as v18; streets grew big and giant trees (wide trunks block the tiles round them), new
// plant kinds and crop fields outside the cities (2026-11-01), so a v18 save's characters may stand in a field or
// beside a trunk where open park was. A v19 realm record may also carry `civ` (a civilization the player set:
// 'natural' or a level 0–5; game/civilization.js).
// v20 has the same fields as v19; lava and acid seas and canals turned solid and frozen seas walkable (2026-11-02),
// and open lava/acid seas got rock islets. Anyone a save puts in lava or acid is moved to the nearest safe tile.
// v21 has the same fields as v20; streets on mountains rose in terraces, towns stopped at 50 blocks (above:
// mountainside), steep roads became stairways and ponds on slopes went (2026-11-02), so a v20 save's characters may
// stand where a tree now grows; they move to the nearest free tile.
// v22 has the same fields as v21; airports and sea ports were laid out on civilized planets (2026-11-04), clearing
// the land inside their fences, so a v21 save's characters may stand on an airfield where a block stood.
// v23 has the same fields as v22; coastlines run on into sea streets, ponds on natural mountains and lamps, benches and
// fountains on natural land went, and an ocean world's city roads moved to its dry cities (2026-12-26), so a v22
// save's characters may stand where a tree now grows; they move to the nearest free tile.
// v24 has the same fields as v23; roads and trails on mountains go round the foot or wind up in climbs instead of
// straight over (2026-12-27), so a v23 save's characters may stand where a tree now grows; they move to the nearest
// free tile.
// v25 has the same fields as v24; highways go round mountains instead of ending there (2026-12-27) and buildings
// under the detours gave way to park, so a v24 save's characters may stand where a tree now grows; they move to the
// nearest free tile.
// v26 has the same fields as v25; cable cars went up over mountains on civilized planets (2026-12-27) and the way
// under them was cleared of buildings and trees, so a v25 save's characters may stand in a tower's place; they move to
// the nearest free tile.
// v28 has the same fields as v27; interchange spirals became twice as wide (2026-12-27) and the land under them was
// cleared anew, so a v27 save's characters may stand where a tree now grows; they move to the nearest free tile.
// v29 has the same fields as v28; natural streets got camps (2026-12-27), so a v28 save's characters may stand in a
// tent; they move to the nearest free tile.
// v30 has the same fields as v29; natural streets got ruins (2026-12-27), so a v29 save's characters may stand in a wall.
// v31 has the same fields as v30; plants near ramps and highways moved (2026-12-27), so characters may stand in a tree.
// v32 has the same fields as v31; highway corners and T-junctions at the coast became wider and the land under them was
// cleared anew (2026-12-28; on its own branch this was also called v29), so characters may stand where a tree now grows.
import { TIERS, W, H, SPAN, NPCS, npcCount, liquidOf, UNSAFE_LIQUIDS } from './world.js';
import { clearSpot } from './obstacles.js';
import { makeStreet, cornerOf, cellAtTile, STREET } from './street.js';
import { checkCustom, decorate, MAX_CUSTOM, STATS } from './custom.js';
import { tierNow, legacyTier } from './lore.js';
import { isBeyondRoot, stackOfRoot, STEPS_TO_COSMOS } from './beyondMap.js';
import { K_TEXT, holdsMany } from './subRealms.js';
import { checkLook, newMe, CAMERAS } from './avatar.js';
import {
  ORIGINAL,
  KINDS,
  TOP,
  MAX_MULTIVERSES,
  parseKey,
  withTileNames,
  buildView,
  isErased,
  checkRealmInput,
  realmKey,
  homeStep,
} from './realms.js';
// v33: a street became 11 × 11 cells of land (2026-12-28). A path's last step and a view's key may name a cell; older saves
// stand on the middle one, where the street's people are. All land is new, so characters may stand in a tree or a wall.
// v34: a street's people stand on street tiles (0-439, 0-285) and there are 40 of them (2026-12-28). Older saves list the ten
// of its middle cell, in that cell's tiles; the other thirty start fresh. The people v33 gave every other cell are gone.
// v35: Aren goes his own way (2026-12-28): `hero.at` is the realm he is in, `eye` the tile the player looks at. In older saves he
// is where the player is.
// v36 has the same fields as v35; roads got gaps and bends and natural trails wind (2026-12-28), so all land with roads or trails is
// new. Nobody is left in a wall or a tree: people get a place to stand when someone looks at their street (street.js wake).
// v37 has the same fields as v36; towns and suburbs grew, with more roads and buildings, and lakes and ponds went from 4-5% of the land
// to 1-2% (2026-12-29), so land is new again; people get a place as in v36.
// v38 has the same fields as v37; highways got ramps to the ground roads along the way (2026-12-29) and the land under them was cleared.
// v39 has the same fields as v38; street corners got wider curves and the lots there made room (2026-12-29).
// v40 has the same fields as v39; most street corners grew to 12 m curves and the lots there made room (2026-12-29).
// v41 has the same fields as v40; lakes lost their sea ports, and some got a small ferry harbour (2026-12-29).
// v42 has the same fields as v41; main roads grew to 6 to 12 lanes in towns and cities and the lots there made room (2026-12-29).
// v43 has the same fields as v42; winding roads took the place of the right-angled side roads out of town, and the lots there moved (2026-12-29).
// v44 has the same fields as v43; highways grew to 6 to 12 lanes in towns and cities, and lots and ramps there moved (2026-12-29).
// v45 has the same fields as v44; roads that only turn (an L) got the 12 m curve inside too, and the lots there made room (2026-12-29).
// v46 has the same fields as v45; fountains went from about one park tile in twenty to 1 to 3 a street block (2026-12-30).
// v47 has the same fields as v46; sea ports and airports got port highways of 8 to 10 lanes to the nearest highway, the lots along
// them made room, and ports and airports that no such road can reach went (2026-12-30).
// v48 has the same fields as v47; port highways end in a station at the gate, where vehicles drop off, turn round and pick up, and the lots
// and ports there moved (2026-12-30).
// v49 has the same fields as v48; every corner where roads meet has the 12 m curve, an L with crossings and sky islands' too, and the lots there made room (2026-12-30).
// v50 has the same fields as v49; buildings stand only along roads, the middles of town blocks are parks, and lamps and benches
// stand only along their walkways (2026-12-31).
// v51 has the same fields as v50; corners keep off roads taken back to their junction and meet a narrower arm at its own edge, and the
// lots there moved (2026-12-31).
// v52 adds `tiers`, the ids of the tier ladder the save's tier numbers count on: G_Code's tiers became the novel's
// (lore/infiniteMana.js, 2026-12-31). A save's tiers are read by id, so a ladder that grows later keeps everyone's
// level; v51 and older count on the old 30-step scale and are read through the setting's `legacy` codes.

// v53 has the same fields as v52; mountains rise as real ones do (foothills, rounded summits, hills, plateaus, volcanoes,
// snow and ice caps), climbs and towns on them moved and cable cars went where roads now reach (2026-12-31).

// v53 has the same fields as v52; stadiums, arenas and race tracks took some blocks' middles, bus stops and roadside stops (gas
// stations, motels, truck stops…) some lots along the main roads, and sky lifts' bottom stations keep off them (2026-12-31).

// v54 has the same fields as v53; mountains' feet wind, so their foot roads and the land where they rise moved (2027-01-01).
// v55: a step may say which of its tile's many realms it is (`k`, subRealms.js; keys 'x,y§k'), and star systems hold up
// to 100 bodies, so their maps changed (2027-01-01).
// v56 adds `me`, the player's own character: its look from the character maker (avatar.js checkLook) and the camera
// it is seen through ('third' or 'first'). Older saves get the default look (2027-01-01).
export const SAVE_VERSION = 56;
// The old 30-step scale, by index, for saves made before v52.
const LEGACY_CODES = [
  '11-C',
  '11-B',
  '11-A',
  '10-C',
  '10-B',
  '10-A',
  '9-C',
  '9-B',
  '9-A',
  '8-C',
  '8-B',
  '8-A',
  '7-C',
  '7-B',
  '7-A',
  '6-C',
  '6-B',
  '6-A',
  '5-C',
  '5-B',
  '5-A',
  '4-C',
  '4-B',
  '4-A',
  '3-C',
  '3-B',
  '3-A',
  '2-C',
  '2-B',
  '2-A',
];
const MAX_TIERS = 1000;
const MAX_RECORDS = 5000;
const MAX_PAGES = 150; // same as game/book.js
const MAX_STORY_BEATS = 200; // same as game/story.js
const MAX_TEXT = 4000;
const MAX_DEPTH = 5;
// Where someone a save puts in lava or acid stands instead (the nearest safe tile); anyone else stays put.
const outOfLava = (v, c) => (UNSAFE_LIQUIDS.has(liquidOf(v.g[c.y * W + c.x])) ? clearSpot(v, c.x, c.y) : {});
// The ground changed in v21 and v23 to v32: anyone an older save puts where a tree now grows (or in lava) moves to
// the nearest free tile.
const placed = (v, c, version) => (version < 34 ? clearSpot(v, c.x, c.y) : outOfLava(v, c));
const body = (c) => ({ x: c.x, y: c.y, t: c.t, st: { ...c.st } });
const moves = (n) => ({ rel: n.rel, tx: n.tx, ty: n.ty });

const bare = (path) =>
  path.map(({ x, y, i, j, k }) => ({ x, y, ...(i !== undefined && { i, j }), ...(k && { k }) }));

const meOf = ({ look, cam }) => ({ look: { ...look }, cam });

// `world` is the game state: path, eye, views, root, multiverses, realms, me.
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
    tiers: TIERS.map((t) => t.id),
    path: bare(path),
    eye: { x: world.eye.x, y: world.eye.y },
    hero: { ...body(hero), at: { root: hero.at.root, path: bare(hero.at.path) } },
    views: vs,
    custom,
    root: world.root,
    multiverses: [...world.multiverses],
    cosmoses: JSON.parse(JSON.stringify(world.cosmoses ?? {})),
    realms: JSON.parse(JSON.stringify(world.realms)),
    me: meOf(world.me ?? newMe()),
    // v4: the story so far. Pages are shown with textContent, so their text can't inject HTML.
    story: world.chronicle
      ? JSON.parse(JSON.stringify({ chronicle: world.chronicle, book: world.book }))
      : null,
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
const MAP = { w: W, h: H };
const cell = (p, what, { w, h } = MAP) => (
  obj(p, what),
  { x: int(p.x, 0, w - 1, what + '.x'), y: int(p.y, 0, h - 1, what + '.y') }
);
// A saved tier number → today's tier. Set by restore() for the save it reads (its version and `tiers`).
let tierOf = (t, what) => int(t, 0, TIERS.length - 1, what);
function tierReader(data) {
  if (data.version < 52)
    return (t, what) => legacyTier(LEGACY_CODES[int(t, 0, LEGACY_CODES.length - 1, what)]);
  const ids = data.tiers;
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > MAX_TIERS ||
    ids.some((id) => typeof id !== 'string')
  )
    fail('tiers must be a list of up to ' + MAX_TIERS + ' tier ids');
  return (t, what) => {
    // a tier taken out of the ladder since: the nearest one below it that is still there
    for (let i = int(t, 0, ids.length - 1, what); i >= 0; i--) {
      const now = tierNow(ids[i]);
      if (now >= 0) return now;
    }
    return 0;
  };
}
const readBody = (b, what, size) => ({
  ...cell(b, what, size),
  t: tierOf(b.t, what + '.t'),
  st: Object.fromEntries(STATS.map((k) => [k, int(obj(b.st, what + '.st')[k], 0, 99, what + '.st.' + k)])),
});
// tx == null means "no target". Saves made before the arrival fix can still hold a stale ty, so ignore it.
const target = (n, what, { w, h } = MAP) =>
  n.tx == null
    ? { tx: null, ty: null }
    : { tx: int(n.tx, 0, w - 1, what + '.tx'), ty: int(n.ty, 0, h - 1, what + '.ty') };
const readMoves = (n, what, size) => ({ rel: int(n.rel, -3, 3, what + '.rel'), ...target(n, what, size) });
// From the tiles of a street's cell with its corner at [ox, oy] to those of the whole street.
const onStreet = (c, [ox, oy]) => ({
  ...c,
  x: c.x + ox,
  y: c.y + oy,
  ...(c.tx != null && { tx: c.tx + ox, ty: c.ty + oy }),
});

// Which cell of a street (realms.js placeKey), only ever on a path's last step.
// Which of its tile's many realms (subRealms.js), only on a step onto a map from the Galaxy up.
const readK = (s, many, what) => {
  if (s.k === undefined) return {};
  if (!many || typeof s.k !== 'string' || !K_TEXT.test(s.k))
    fail(what + '.k must be a whole number as text, on a step from a galaxy, universe or larger map');
  return { k: s.k };
};
const readStep = (s, isStreet, what, many = false) => ({
  ...cell(s, what),
  ...readK(s, many, what),
  ...(isStreet && s.i !== undefined
    ? { i: int(s.i, 0, SPAN - 1, what + '.i'), j: int(s.j, 0, SPAN - 1, what + '.j') }
    : {}),
});

// The realm Aren is in: the one the player looks at in saves from before he went his own way.
function readPlace(data, world, path) {
  if (data.version < 35) return { root: world.root, path };
  const { root, path: his } = obj(obj(data.hero, 'hero').at, 'hero.at');
  if (!world.multiverses.includes(root) && !world.cosmoses?.[root])
    fail('hero.at.root must be one of the multiverses');
  return { root, path: readPath(his, { ...world, root }) };
}

function readPath(p, world) {
  const beyond = isBeyondRoot(world.root);
  const most = beyond ? STEPS_TO_COSMOS - 1 : MAX_DEPTH;
  if (!Array.isArray(p) || p.length > most) fail('path must be a list of up to ' + most + ' steps');
  const path = p.map((s, i) =>
    readStep(s, !beyond && i === MAX_DEPTH - 1, 'path[' + i + ']', isMany(beyond, i)),
  );
  if (isErased(world, world.root, path)) fail('path goes through an erased realm');
  return withTileNames(world, world.root, path); // tile names are recomputed, not read from the file
}

// A step of a key: its tile, perhaps with which of the tile's realms it is (v55, '§k'); readStep checks where.
const S = '\\d+,\\d+(?:§[1-9]\\d{0,99})?';
const KEY = new RegExp(
  `^(?:(mv\\d{1,4}|c[0-9a-z]{1,9}):)?(root|${S}(?:\\/${S}){0,4}|${S}(?:\\/${S}){4}~\\d+,\\d+)$`,
);
// Past the Multiverse (v52): '^' + a multiverse, then up to 18 steps down from the Megaverses.
const BEYOND_KEY = new RegExp(`^\\^(root|mv\\d{1,4}):(root|${S}(?:\\/${S}){0,17})$`);
// Whether step i of a path lies on a map from the Galaxy up (in a multiverse: the first three; past it: all).
const isMany = (beyond, i) => beyond || holdsMany(TOP - i);
// Which roots a save may name: its multiverses, the ones found in a Reality, and the stacks past them.
const isKnownRoot = (root, multiverses, cosmoses) =>
  multiverses.includes(root) ||
  Boolean(cosmoses[root]) ||
  (isBeyondRoot(root) && multiverses.includes(stackOfRoot(root)));

// A view or realm key: optional 'mvN:' multiverse prefix + zoom path. Returns { root, path }.
function readKey(key, multiverses, cosmoses = {}) {
  const beyond = BEYOND_KEY.test(key);
  if (!beyond && !KEY.test(key)) fail('key "' + key.slice(0, 40) + '" is not a zoom path');
  const parsed = parseKey(key);
  if (!isKnownRoot(parsed.root, multiverses, cosmoses))
    fail('key "' + key.slice(0, 40) + '" names an unknown multiverse');
  parsed.path.forEach((step, i) =>
    readStep(step, !beyond && i === MAX_DEPTH - 1, 'key step ' + i, isMany(beyond, i)),
  );
  return parsed;
}

// The multiverses found in a Reality: id → { stack, steps (the 19 tiles down to it), secret? }.
function readCosmoses(list, multiverses) {
  const entries = Object.entries(obj(list ?? {}, 'cosmoses'));
  if (entries.length > MAX_RECORDS) fail('too many cosmoses');
  const out = {};
  for (const [id, c] of entries) {
    const what = 'cosmos ' + id.slice(0, 20);
    if (!/^c[0-9a-z]{1,9}$/.test(id)) fail(what + ' has no valid id');
    obj(c, what);
    if (!multiverses.includes(c.stack)) fail(what + ' names an unknown multiverse');
    if (!Array.isArray(c.steps) || c.steps.length !== STEPS_TO_COSMOS)
      fail(what + ' needs its ' + STEPS_TO_COSMOS + ' steps');
    out[id] = {
      stack: c.stack,
      steps: c.steps.map((st, i) => ({
        ...cell(st, what + ' step ' + i),
        ...readK(st, true, what + ' step ' + i),
      })),
      ...(c.secret === true && { secret: true }),
    };
  }
  return out;
}

function readMultiverses(list) {
  if (!Array.isArray(list) || !list.length || list.length > MAX_MULTIVERSES)
    fail('multiverses must be a list of 1 to ' + MAX_MULTIVERSES);
  for (const id of list) if (id !== ORIGINAL && !/^mv\d{1,4}$/.test(id)) fail('multiverse id is not valid');
  if (new Set(list).size !== list.length) fail('multiverse ids must be unique');
  return [...list];
}

function readRealms(records, multiverses, cosmoses = {}) {
  const entries = Object.entries(obj(records, 'realms'));
  if (entries.length > MAX_RECORDS) fail('too many realm records');
  const out = {};
  for (const [key, rec] of entries) {
    const what = 'realm ' + key.slice(0, 40);
    const { path } = readKey(key, multiverses, cosmoses);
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
    if (text.civ !== undefined) clean.civ = text.civ;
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

function readCustom(c, what, home, id, size) {
  obj(c, what);
  let clean;
  try {
    clean = checkCustom({ ...c, t: 0 }); // its tier is read (by the save's ladder) in readBody
  } catch (e) {
    fail(what + ': ' + e.message.replace(/\.$/, ''));
  }
  return decorate(
    { ...clean, ...readBody(c, what, size), ...readMoves(c, what, size), st: clean.st, id },
    home,
  );
}

const finite = (v, lo, hi, what) =>
  typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi
    ? v
    : fail(what + ' must be a number from ' + lo + ' to ' + hi);
const text = (v, what) =>
  typeof v === 'string' && v.length <= MAX_TEXT
    ? v
    : fail(what + ' must be text up to ' + MAX_TEXT + ' characters');

function readPage(b, i) {
  const what = 'story page ' + i;
  obj(b, what);
  if (b.type === 'chapter')
    return {
      type: 'chapter',
      number: int(b.number, 1, 1e6, what + '.number'),
      title: text(b.title, what + '.title'),
    };
  if (b.type === 'p') {
    const tags = Array.isArray(b.tags) ? b.tags.filter((t) => typeof t === 'string').slice(0, 20) : [];
    return { type: 'p', text: text(b.text, what + '.text'), tags };
  }
  return fail(what + ' has an unknown type');
}

// The chronicle's inner memory and arcs are only shape-checked: the narrator reads them, and its output is always
// shown as plain text, so a hand-edited value can at worst make a sentence odd, never run code.
// v56: the player's own character. The name is the only text, shown with textContent.
function readMe(me) {
  obj(me, 'me');
  let look;
  try {
    look = checkLook(me.look);
  } catch (e) {
    fail('your character: ' + e.message.replace(/\.$/, ''));
  }
  if (!CAMERAS.includes(me.cam)) fail("your character's camera must be " + CAMERAS.join(' or '));
  return { look, cam: me.cam };
}

function readStory(story) {
  obj(story, 'story');
  const ch = obj(story.chronicle, 'story.chronicle');
  const book = obj(story.book, 'story.book');
  if (!Array.isArray(book.pages) || book.pages.length > MAX_PAGES)
    fail('story pages must be a list of up to ' + MAX_PAGES);
  if (!Array.isArray(ch.beats) || ch.beats.length > MAX_STORY_BEATS)
    fail('story beats must be a list of up to ' + MAX_STORY_BEATS);
  ch.beats.forEach((b, i) => obj(b, 'story beat ' + i));
  obj(ch.memory, 'story.chronicle.memory');
  obj(ch.threads, 'story.chronicle.threads');
  if (ch.narration !== undefined) obj(ch.narration, 'story.chronicle.narration');
  const seq = int(ch.seq, 0, 1e9, 'story.chronicle.seq');
  const chronicle = {
    ...JSON.parse(JSON.stringify(ch)),
    tick: int(ch.tick, 0, 1e9, 'story.chronicle.tick'),
    seq,
    chapter: int(ch.chapter, 1, 1e6, 'story.chronicle.chapter'),
    tension: finite(ch.tension, 0, 100, 'story.chronicle.tension'),
  };
  return {
    chronicle,
    book: { pages: book.pages.map(readPage), told: int(book.told, 0, seq, 'story.book.told') },
  };
}

// Throws before touching anything, so a bad file never half-loads.
export function restore(data) {
  obj(data, 'save');
  if (!Number.isInteger(data.version) || data.version < 1 || data.version > SAVE_VERSION)
    fail('unknown save version ' + data.version);
  tierOf = tierReader(data);
  const v3 = data.version >= 3;
  const multiverses = v3 ? readMultiverses(data.multiverses) : [ORIGINAL];
  const cosmoses = data.version >= 52 ? readCosmoses(data.cosmoses, multiverses) : {};
  const root = v3 ? data.root : ORIGINAL;
  if (typeof root !== 'string' || !isKnownRoot(root, multiverses, cosmoses))
    fail('root must be one of the multiverses');
  const realms = v3 ? readRealms(data.realms, multiverses, cosmoses) : {};
  const world = { root, multiverses, cosmoses, realms, views: {} };
  const isWide = data.version >= 34; // streets in street tiles
  let path = readPath(data.path, world);
  const onStreetNow = path.length === MAX_DEPTH && !isBeyondRoot(root);
  const at = readPlace(data, world, path);
  const sizeOf = (p) => (isWide && p.length === MAX_DEPTH ? STREET : MAP);
  let hero = readBody(obj(data.hero, 'hero'), 'hero', sizeOf(at.path));
  if (onStreetNow && !isWide) hero = onStreet(hero, cornerOf(path.at(-1)));
  const eye = data.version < 35 ? { x: hero.x, y: hero.y } : cell(data.eye, 'eye', sizeOf(path));
  if (onStreetNow && isWide) {
    const { x, y, n } = path.at(-1);
    path = path.slice(0, -1).concat({ n, ...homeStep({ x, y, ...cellAtTile(eye.x, eye.y) }) }); // the cell the player looks at
  }
  const views = world.views;
  // A key's view, and the cell of a street it names (only in saves of v33).
  const getView = (key) => {
    const k = readKey(key, multiverses, cosmoses);
    if (isErased(world, k.root, k.path)) fail('view ' + key + ' is inside an erased realm');
    const id = realmKey(k.root, k.path);
    const make = k.path.length === MAX_DEPTH && !isBeyondRoot(k.root) ? makeStreet : buildView;
    return { v: (views[id] ??= make(world, k.root, k.path)), step: k.path.at(-1) };
  };
  for (const [key, npcs] of Object.entries(obj(data.views, 'views'))) {
    const { v, step } = getView(key);
    const isStreet = v.L === 0;
    if (isStreet && step.i !== undefined) {
      if (isWide) fail('view ' + key + ' is not a realm');
      continue;
    }
    // before v10 streets had six people, before v34 ten: they keep their saved state, the others start fresh
    const count =
      !isStreet || isWide ? v.npcs.length : data.version < 10 && npcs?.length === NPCS ? NPCS : npcCount(0);
    if (!Array.isArray(npcs) || npcs.length !== count)
      fail('view ' + key + ' must list ' + count + ' characters');
    const size = isStreet && isWide ? STREET : MAP;
    npcs.forEach((n, i) => {
      const what = 'view ' + key + ' character ' + i;
      obj(n, what);
      const read = { ...readBody(n, what, size), ...readMoves(n, what, size) };
      Object.assign(v.npcs[i], isStreet && !isWide ? onStreet(read, cornerOf({})) : read);
    });
    if (isStreet) continue; // they get a place to stand when someone looks (street.js wake)
    for (const c of v.npcs) Object.assign(c, placed(v, c, data.version));
  }
  if (data.version > 1)
    for (const [key, list] of Object.entries(obj(data.custom, 'custom'))) {
      const { v, step } = getView(key);
      const isStreet = v.L === 0;
      if (!Array.isArray(list) || list.length > MAX_CUSTOM)
        fail('custom characters in ' + key + ' must be a list of up to ' + MAX_CUSTOM);
      for (const [i, c] of list.entries()) {
        const n = v.npcs.filter((o) => o.custom).length;
        const id = `${v.key ?? key}#c${n}`;
        const read = readCustom(
          c,
          `custom character ${i} in ${key}`,
          v.name,
          id,
          isStreet && isWide ? STREET : MAP,
        );
        if (n < MAX_CUSTOM) v.npcs.push(isStreet && !isWide ? onStreet(read, cornerOf(step)) : read);
      }
    }
  const here = views[realmKey(root, path)];
  if (here && !onStreetNow && data.version < 35) Object.assign(hero, placed(here, hero, data.version));
  const story = data.version >= 4 && data.story !== null ? readStory(data.story) : null; // older saves: new story
  const me = data.version >= 56 ? readMe(data.me) : newMe();
  return { path, eye, hero: { ...hero, at }, views, root, multiverses, cosmoses, realms, story, me };
}
