// Shared game state. Every module imports `state` and reads or writes its fields, so all of them see one world.
import { ORIGINAL, placeKey, realmKey, realmName, buildView, TOP } from './realms.js';
import { newChronicle, record } from './story.js';
import { newBook } from './book.js';
import { W } from './world.js';
import { powerSystem } from './factions.js';

export const hero = {
  id: 'hero',
  name: 'Aren the Wanderer',
  hero: 1,
  f: -1,
  t: 10,
  x: 20,
  y: 13,
  rel: 0,
  col: '#f4f4f4',
  st: { pow: 60, spd: 55, dur: 50, int: 70, cha: 65 },
  trait: 'Curious',
  goal: 'To see every layer of existence',
  home: 'Unknown',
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
  root: ORIGINAL, // the multiverse on screen
  multiverses: [ORIGINAL], // ids, in the order they were made
  realms: {}, // player edits on top of the generated world (game/realms.js)
  views: {}, // every visited view, keyed by placeKey(root, path)
  view: null, // the view on screen
  controlled: hero,
  selected: null,
  hover: null, // hovered tile {x, y}, or null
  picked: null, // last clicked map tile {x, y}: the Realm panel's target (null = controlled character's tile)
  frame: 0,
  busy: new Set(), // street tiles under a vehicle or a passer-by right now (ui/traffic.js keeps it up to date)
  chronicle: newChronicle(), // the story so far, as beats + memory + arcs (game/story.js)
  book: newBook(), // the story as told: chapters and paragraphs (game/book.js)
};

export const keyOf = (depth) => (depth === TOP ? placeKey : realmKey)(state.root, state.path.slice(0, depth));
export const placeNameAt = (depth) => realmName(state, state.root, state.path.slice(0, depth));
export const tileRealmName = (tile) => realmName(state, state.root, state.path.concat(tile));

export function currentView() {
  const key = keyOf(state.path.length);
  return state.views[key] || (state.views[key] = buildView(state, state.root, state.path));
}

export const characters = () => [...state.view.npcs.filter((c) => !c.away), hero]; // `away`: obstacles.js settle
export const characterAt = (x, y) => characters().find((c) => c.x === x && c.y === y);
// Whether `c` may step onto tile (x, y): nobody else stands there or is stepping into it (a step sets x, y to where
// it goes), and no vehicle or passer-by is on it. Flyers cruising overhead pass over everyone and nobody minds them;
// one taking off or landing is near the ground and keeps its tile.
const cruising = (c) => c.act?.kind === 'fly' && c.act.phase === 'cruise';
export function tileTaken(c, x, y) {
  if (cruising(c)) return false;
  if (characters().some((o) => o !== c && o.x === x && o.y === y && !cruising(o))) return true;
  return state.view.L === 0 && state.busy.has(y * W + x);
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
