// Shared game state. Every module imports `state` and reads or writes its fields, so all of them see one world.
import { ORIGINAL, realmKey, realmName, buildView, homeStep, TOP } from './realms.js';
import { makeStreet, lookInto, cellAtTile } from './street.js';
import { originOf } from './ground.js';
import { newChronicle, record } from './story.js';
import { newBook } from './book.js';
import { W, H } from './world.js';
import { powerSystem, UNALIGNED_COLOUR } from './factions.js';
import { isBeyondRoot } from './beyondMap.js';
import { HERO_TIER, LORE } from './lore.js';
import { newMe } from './avatar.js';

export const hero = {
  id: 'hero',
  name: 'Aren the Wanderer',
  hero: 1,
  f: -1,
  t: HERO_TIER, // from the setting (lore/infiniteMana.js)
  race: LORE.hero.race,
  x: 20,
  y: 13,
  rel: 0,
  col: UNALIGNED_COLOUR, // like anyone without a faction: nothing on the maps gives him away
  st: { pow: 60, spd: 55, dur: 50, int: 70, cha: 65 },
  trait: 'Curious',
  goal: 'To see every layer of existence',
  home: 'Unknown',
  at: null, // the realm he is in, { root, path }: he goes his own way (game/wanderer.js)
};

export const state = {
  // Zoom path from the top layer; each step is the tile entered on the layer above.
  // The `n` labels are cosmetic and 3 of 4 don't match their tiles (see CLAUDE.md gotchas).
  path: [
    { x: 12, y: 8, n: 'universe' },
    { x: 25, y: 14, n: 'galaxy cluster' },
    { x: 19, y: 9, n: 'star' },
    { x: 23, y: 12, n: 'planet' },
  ],
  root: ORIGINAL, // the multiverse on screen; past it '^' + the multiverse whose stack it is (beyondMap.js)
  cosmoses: {}, // multiverses found in a Reality: id → { stack, steps, secret } (realms.js frameOf)
  multiverses: [ORIGINAL], // ids, in the order they were made
  realms: {}, // player edits on top of the generated world (game/realms.js)
  views: {}, // every visited view, keyed by realmKey(root, path); of a street the whole one (street.js)
  view: null, // the view on screen; on a street the cell in sight
  controlled: null, // whom the player possesses; null = nobody, they only watch
  eye: { x: 20, y: 13 }, // the tile the player looks at while they possess nobody (on a street in street tiles)
  selected: null,
  hover: null, // hovered tile {x, y}, or null
  picked: null, // last clicked map tile {x, y}: the Realm panel's target (null = the tile of gaze())
  frame: 0,
  busy: new Set(), // street tiles under a vehicle or a passer-by right now (ui/traffic.js keeps it up to date)
  chronicle: newChronicle(), // the story so far, as beats + memory + arcs (game/story.js)
  book: newBook(), // the story as told: chapters and paragraphs (game/book.js)
  me: newMe(), // the player's own character: { look (game/avatar.js), cam 'third' | 'first' }, saved (v56)
  playing: false, // walking or flying as that character in 3D right now (ui/three/play.js); not saved
};

hero.at = here();
export function here() {
  return { root: state.root, path: state.path.slice() };
}
// Whether Aren is in the realm on screen. Whoever the player possesses always is.
export function isHeroHere() {
  if (state.controlled === hero) return true;
  const { root, path } = hero.at;
  return (
    root === state.root &&
    path.length === state.path.length &&
    path.every(
      (step, d) =>
        step.x === state.path[d].x &&
        step.y === state.path[d].y &&
        (step.k ?? '') === (state.path[d].k ?? ''),
    )
  );
}
// What the player's view is about, { x, y }: the character they possess, else the tile they look at.
export const gaze = () => state.controlled ?? state.eye;

export const keyOf = (depth) => realmKey(state.root, state.path.slice(0, depth));
export const placeNameAt = (depth) => realmName(state, state.root, state.path.slice(0, depth));
export const tileRealmName = (tile) => realmName(state, state.root, state.path.concat(tile));

export function currentView() {
  const key = keyOf(state.path.length);
  if (state.path.length < TOP || state.small || isBeyondRoot(state.root))
    return (state.views[key] ??= buildView(state, state.root, state.path));
  const street = (state.views[key] ??= makeStreet(state, state.root, state.path));
  for (const other of Object.values(state.views)) if (other !== street && other.sight) leave(other);
  return lookInto(street, state.path.at(-1));
}
function leave(street) {
  street.sight = null;
  street.forget();
}

// Turns the view to the cell of the street that `c` is in, when it is another one than the cell in sight.
export function lookAt(c) {
  const { street } = state.view;
  if (!street) return;
  const { i, j } = cellAtTile(c.x, c.y);
  if (i === street.sight.i && j === street.sight.j) return;
  const { x, y, n } = state.path.at(-1);
  state.path = state.path.slice(0, -1).concat({ n, ...homeStep({ x, y, i, j }) });
  state.view = lookInto(street, { i, j });
  state.hover = state.picked = null; // tiles of the cell that was in sight
  state.busy = new Set();
}

// Everyone in the realm on screen. `away`: obstacles.js settle
export const characters = () => {
  const people = state.view.npcs.filter((c) => !c.away);
  return isHeroHere() ? [...people, hero] : people;
};
// Whether `c` has a real place to stand; on a street those on land not worked out yet have none (street.js wake).
export const isUp = (c) => !state.view.street || c === state.controlled || Boolean(c.awake);
// Who stands on tile (x, y) of the view in sight.
export function characterAt(x, y) {
  const [ox, oy] = originOf(state.view);
  return characters().find((c) => c.x === x + ox && c.y === y + oy);
}
// The tile of the view in sight that `c` stands on.
export function tileOf(c) {
  const [ox, oy] = originOf(state.view);
  return { x: c.x - ox, y: c.y - oy };
}
// Whether a vehicle or a passer-by is on tile (x, y) of the ground: they only move about the cell in sight.
export function isBusy(x, y) {
  const [lx, ly] = [x - originOf(state.view)[0], y - originOf(state.view)[1]];
  return state.view.L === 0 && lx >= 0 && lx < W && ly >= 0 && ly < H && state.busy.has(ly * W + lx);
}
// Whether `c` may step onto tile (x, y): nobody else stands there or is stepping into it (a step sets x, y to where
// it goes), and no vehicle or passer-by is on it. Flyers cruising overhead pass over everyone and nobody minds them;
// one taking off or landing is near the ground and keeps its tile.
const cruising = (c) => c.act?.kind === 'fly' && c.act.phase === 'cruise';
export function tileTaken(c, x, y) {
  if (cruising(c)) return false;
  if (characters().some((o) => o !== c && o.x === x && o.y === y && !cruising(o))) return true;
  return isBusy(x, y);
}
export const colourOf = (c) => c.col || state.view.fac[c.f].c;
export const factionName = (c) => (c.hero ? 'Wanderer' : c.f < 0 ? 'Independent' : state.view.fac[c.f].n);
// The power system a character trains: their own, else their faction's. The hero and unaligned custom characters have none.
export const powerOf = (c, view = state.view) =>
  powerSystem(c.ps || (c.f >= 0 && !c.hero ? view.fac[c.f].ps : null));
export const fullName = (c) => (c.f < 0 ? c.name : `${c.name} of the ${factionName(c)}`);

// Records a story beat for an event in the current realm. `a`/`b` are characters; names are kept for the narrator,
// since characters move and realms can be renamed later.
export function tell(kind, a, b, extra = {}) {
  return record(state.chronicle, {
    kind,
    place: keyOf(state.path.length),
    placeName: state.view?.name,
    ...(a ? { a: a.id, aName: a.name } : {}),
    ...(b ? { b: b.id, bName: b.name } : {}),
    ...extra,
  });
}
