import { TIERS, tierLabel, LAYERS, BASE, W, H, NAMES, MIDDLE } from './world.js';
import { clearSpot, standingAt } from './obstacles.js';
import { CLIFF } from './paths.js';
import { cellAtTile } from './street.js';
import { checkCustom, decorate, MAX_CUSTOM } from './custom.js';
import {
  state,
  hero,
  currentView,
  characters,
  characterAt,
  factionName,
  fullName,
  tell,
  tileTaken,
  tileOf,
  lookAt,
  gaze,
  here,
} from './state.js';
import { groundOf, originOf } from './ground.js';
import { fight, pick, clamp, stepTo, takePlaces, takeOver, sendTo } from './sim.js';
import { settleHero, letHeroGo, leaveErased } from './wanderer.js';
import { stepMotion } from './behaviour.js';
import * as realms from './realms.js';
import { PACE } from './motion.js';
import { civLevel, civLabel, civAbout } from './civilization.js';
import { novelLevel, novelKind } from './beyond.js';
import { LORE, TOP_LAYER } from './lore.js';
import { isBeyondRoot, beyondRoot, stackOfRoot, cosmosId, isHomeChain } from './beyondMap.js';
import { oceanTileMode } from './planetTypes.js';
import { stepAt, stepBy, randomIndex, readPlace, grouped, sayCount } from './subRealms.js';

const CENTRE = { x: 20, y: 13 };
const TALK_TOPICS = ['old wars', 'the stars above', 'debts owed', 'a shared enemy', 'the price of power'];

export function enter(x, y) {
  settleIn(x, y);
  return arrive();
}

// The arrival in the current realm, for the log; the story tells it only when Aren comes along.
export function arrive() {
  const v = state.view;
  if (state.controlled !== hero)
    return `You look in on ${v.name}, a realm on the scale of a ${LAYERS[v.L].toLowerCase()}.`;
  tell('arrive', hero, null, { layer: v.L });
  return `${hero.name} arrives in ${v.name}, a realm on the scale of a ${LAYERS[v.L].toLowerCase()}. The ${v.fac[0].n}, the ${v.fac[1].n} and the ${v.fac[2].n} all hold claims here, and none trust the others.`;
}

const placeOf = (view) => view?.street ?? view; // a street's cells are all one place
// Shows the realm at the current path, looking at tile (x, y). Aren comes along only while he is possessed; anyone else
// the player possessed stays behind.
function settleIn(x, y) {
  const before = placeOf(state.view);
  const v = (state.view = currentView());
  const [ox, oy] = originOf(v);
  if (state.controlled === hero) bringHero(v, x, y);
  else {
    state.controlled = null;
    if (placeOf(v) !== before) hero.awake = false; // he may have a tree in his place by now
    settleHero();
  }
  state.eye = { x: x + ox, y: y + oy };
  takePlaces();
  state.selected = null;
  state.picked = null;
}

function bringHero(v, x, y) {
  // never arrive inside a tree or a fountain, or on top of someone: the nearest tile beside it instead
  const [ox, oy] = originOf(v);
  const spot = clearSpot(
    v,
    x + ox,
    y + oy,
    standingAt(
      v.npcs.filter((c) => !c.away),
      v,
    ),
  );
  hero.x = spot.x;
  hero.y = spot.y;
  hero.step = hero.act = null; // arriving in a new realm is a jump, not a walk; a fight stays behind
  hero.at = here();
}

export const canEnter = realms.canEnter;

// Dives into the hovered tile, or the one the view is about when nothing is hovered.
export function zoomIn() {
  const { x, y } = gaze();
  return stepInto(state.hover || { x, y }) ?? enter(CENTRE.x, CENTRE.y);
}

// Steps the path into tile `p`; returns why not when it cannot be entered, else null.
function stepInto(p) {
  const v = state.view;
  if (v.L === 0) return 'Street is the finest layer in this prototype.';
  const cell = v.g[p.y * W + p.x];
  if (cell.erased) return 'That realm was erased; there is nothing left to enter.';
  if (cell.closed) return closedNote(cell);
  if (!canEnter(cell)) return 'That is a sun. Nothing can live inside it, so there is nothing to enter.';
  if (v.L === TOP_LAYER + 1 && isBeyondRoot(state.root)) return intoCosmos(p, cell);
  if (v.L === 1 && cell.n === NAMES.ocean) {
    const civ = civLevel(state.root, state.path, state.realms);
    const key = realms.realmKey(state.root, state.path);
    if (oceanTileMode(v.g, p.x, p.y, key, civ) === 'abyss') {
      return 'That is the deep ocean abyss. Uncharted waters with no settlement to enter.';
    }
  }
  state.path.push({ x: p.x, y: p.y, n: v.g[p.y * W + p.x].n });
  return null;
}

// Passing through by wheel: like zoomIn / zoomOut, but the story is not told (ui/wheel.js calls arrive() once the
// player rests). They return a refusal, or null when the realm changed.
export function glideIn(tile) {
  const refusal = stepInto(tile);
  if (!refusal) settleIn(CENTRE.x, CENTRE.y);
  return refusal;
}

export function glideOut() {
  const p = stepOut();
  if (typeof p === 'string') return p;
  settleIn(p.x, p.y);
  return null;
}

export function zoomOut() {
  const p = stepOut();
  return typeof p === 'string' ? p : enter(p.x, p.y);
}

// One layer up: the path's last step, or from the top of a multiverse into the Reality round it. Returns the tile to
// look at, or why not.
function stepOut() {
  if (state.path.length) return state.path.pop();
  if (isBeyondRoot(state.root))
    return (
      'Already at the topmost realm: the Megaverses, as far as the novel has gone (chapter ' +
      LORE.upTo +
      ').'
    );
  const { stack, steps } = realms.frameOf(state, state.root);
  if (state.controlled) state.controlled = null; // nobody rises past the Multiverse with you: you watch from here on
  state.root = beyondRoot(stack);
  state.path = steps.slice(0, -1).map(bareStep);
  return steps.at(-1);
}

// From a Reality into one of its Cosmoses, which is a multiverse: the stack's own, or one found there.
function intoCosmos(p, cell) {
  const stack = stackOfRoot(state.root);
  const steps = state.path.map(bareStep).concat({ x: p.x, y: p.y });
  state.root = cosmosAt(stack, steps, cell.secret);
  state.path = [];
  return null;
}
// The multiverse at the end of `steps` from the Megaverses: the stack's own, or a Cosmos found there (kept).
function cosmosAt(stack, steps, secret = false) {
  if (isHomeChain(stack, steps)) return stack;
  const id = cosmosId(stack, steps);
  state.cosmoses[id] ??= { stack, steps, ...(secret && { secret: true }) };
  return id;
}
const bareStep = ({ x, y, k }) => (k ? { x, y, k } : { x, y });

// --- the many realms of one tile (subRealms.js) ---
// The tile the realm on screen lies in: how many realms it holds and which of them this is.
export const manyHere = () => realms.manyHere(state, state.root, state.path);
export const manyInHere = () => realms.manyIn(state, state.root, state.path);
// The next (`by` 1) or previous (-1) realm of the same tile.
export const browse = (by) => goAmong((many) => stepBy({ k: kText(many.index) }, by, many.count));
export const browseRandom = () => goAmong((many) => ({ k: kText(randomIndex(many.count)) }));
// The realm of the tile with the number the player typed (from 1).
export const browseTo = (text) =>
  goAmong((many) => {
    const i = readPlace(text, many.count);
    return i === null ? null : { k: kText(i) };
  });
const kText = (i) => (i > 0n ? i.toString() : undefined);

function goAmong(pick) {
  const many = manyHere();
  if (!many || many.count < 2n) return 'This realm is the only one of its kind where it lies.';
  const to = pick(many);
  if (!to) return `There is no such ${many.word} here: give a number from 1 to ${grouped(many.count)}.`;
  const i = to.k ? BigInt(to.k) : 0n;
  if (i === many.index) return `You are already in ${many.word} No. ${grouped(i + 1n)}.`;
  const left = { root: state.root, path: state.path.slice() };
  if (state.path.length) state.path = state.path.slice(0, -1).concat(stepAt(state.path.at(-1), i));
  else {
    // another multiverse of the same Reality tile: Aren never leaves his own, so whoever you possess stays
    if (state.controlled) state.controlled = null;
    const { stack, steps } = realms.frameOf(state, state.root);
    state.root = cosmosAt(stack, steps.slice(0, -1).concat(stepAt(bareStep(steps.at(-1)), i)));
  }
  realms.forgetLeft(state, left, [hero.at, here()]);
  const line = enter(CENTRE.x, CENTRE.y);
  return `${line} It is ${many.word} No. ${grouped(i + 1n)} of ${sayCount(many.count)} in this part of ${many.where}.`;
}

const closedNote = (cell) =>
  cell.kind === 'anomaly'
    ? `That is ${cell.label || cell.n}, an anomaly: it can be seen, but there is nothing in it to enter.`
    : `That is ${cell.label || cell.n}: there is no realm in it to enter.`;

// Path bar link: climb straight to `depth` (0 = top), landing on the tile that leads back down, like zooming out.
export function jumpTo(depth) {
  if (depth >= state.path.length) return null;
  const p = state.path[depth];
  state.path = state.path.slice(0, depth);
  return enter(p.x, p.y);
}

// The street `dx`, `dy` cells of land away from the one you are on (the planet wraps east-west; often the same street), or null when there is
// none: not on a street, past a pole, or erased.
export function streetAt(dx, dy) {
  if (state.view.L !== 0) return null;
  const { x, y, i = MIDDLE, j = MIDDLE } = state.path.at(-1);
  const step = realms.homeStep({ x, y, i: i + dx, j: j + dy });
  if (step.y < 0 || step.y >= H) return null;
  const path = state.path.slice(0, -1).concat(step);
  if (realms.isErased(state, state.root, path)) return null;
  return { path, name: realmPathName(path) };
}

// Walks across into a neighbouring street (double-click it in 3D), arriving on its tile (x, y).
export function goToStreet(dx, dy, x, y) {
  const street = streetAt(dx, dy);
  if (!street) return 'There is no street over there to go to.';
  const isSame = realms.realmKey(state.root, street.path) === realms.realmKey(state.root, state.path);
  state.path = street.path;
  if (!isSame) return enter(x, y);
  settleIn(x, y); // another part of the street they are on: no story of an arrival
  return null;
}

// Goes to a tile anywhere on the street, given in the tiles of the cell in sight (a double-click on the 2D map).
export const goOnStreet = ({ x, y }) =>
  goToStreet(Math.floor(x / W), Math.floor(y / H), ((x % W) + W) % W, ((y % H) + H) % H);

// The hero, or the view, goes off the edge of a street into the next one. Returns whether it did.
function walkOn(x, y) {
  const { street, w, h } = state.view.street
    ? { street: state.view.street, ...state.view.street }
    : state.view;
  if (!street || (x >= 0 && y >= 0 && x < w && y < h)) return false;
  const next = streetAt(Math.floor(x / W) - street.sight.i, Math.floor(y / H) - street.sight.j);
  if (!next) return false;
  state.path = next.path;
  settleIn(((x % W) + W) % W, ((y % H) + H) % H); // no story of an arrival: they only walked on
  return true;
}

export const PRIVATE_NOTE = 'Authorized personnel only: the airside and the docks are closed to the public.';
// With nobody possessed the keys move the view.
function moveEye(dx, dy) {
  const [x, y] = [state.eye.x + dx, state.eye.y + dy];
  if (walkOn(x, y)) return;
  const { w, h } = groundOf(state.view);
  state.eye = { x: clamp(x, 0, w - 1), y: clamp(y, 0, h - 1) };
  lookAt(state.eye);
}

// The camera was moved by hand (dragged or glided, as on Google Earth) and now looks at tile (x, y) of the realm in
// sight: with nobody possessed the keys move on from there, and Z goes in there.
export function lookFrom(x, y) {
  if (state.controlled) return;
  const [ox, oy] = originOf(state.view);
  const { w, h } = groundOf(state.view);
  state.eye = { x: clamp(x + ox, 0, w - 1), y: clamp(y + oy, 0, h - 1) };
  lookAt(state.eye);
}

export function move(dx, dy) {
  const c = state.controlled;
  if (!c) return moveEye(dx, dy);
  if (c.act?.kind === 'fly' && ['takeoff', 'land'].includes(c.act.phase)) return; // on the way up or down
  const ground = groundOf(state.view);
  const x = clamp(c.x + dx, 0, ground.w - 1),
    y = clamp(c.y + dy, 0, ground.h - 1);
  if (c === hero && walkOn(c.x + dx, c.y + dy)) return;
  if (state.view.street) ground.need(Math.floor(x / W), Math.floor(y / H)); // the land ahead, if it is not ready yet
  // trees, bushes and fountains are solid (rooftops are not: the hero may stand on a building), and so are an
  // airport's airside and a port's premises: walking up to them, you are turned back
  if (state.view.L === 0 && c.act?.kind !== 'fly' && ground.isBlocked(x, y))
    return ground.cell(x, y).private ? PRIVATE_NOTE : undefined;
  if (c.act?.kind !== 'fly' && Math.abs(ground.rise(c.x, c.y, x, y)) >= CLIFF) return; // a cliff
  if (tileTaken(c, x, y)) return; // someone, or a car, is already there
  if (x === c.x && y === c.y) return;
  const { L } = state.view;
  const flies = c.act?.kind === 'fly';
  if (!flies && ground.way(c.x, c.y, x, y) === null) return; // a railing, a fence or a wall is between
  const motion = stepMotion(c, ground.cell(c.x, c.y), ground.cell(x, y), flies ? 'fly' : 'walk');
  stepTo(c, x, y, PACE.player, L === 0 ? motion : 'walk');
  lookAt(c);
}

// Clicking a tile selects the character on it; clicking empty ground sends a trusting selected NPC there.
export function clickTile(x, y) {
  const { selected, controlled } = state;
  const c = characterAt(x, y);
  if (c) {
    state.selected = c;
    return null;
  }
  if (controlled && selected && selected !== controlled && !selected.hero) {
    if (selected.rel >= 2) {
      const [ox, oy] = originOf(state.view);
      if (state.view.street && !state.view.street.ground.isReady(x + ox, y + oy))
        return `${selected.name} shakes their head: that is too far to find the way from here.`;
      sendTo(selected, x + ox, y + oy);
      tell('order', controlled, selected, { obeyed: true, x, y });
      return `${selected.name} nods and strides off, trusting ${controlled.name}’s word.`;
    }
    tell('order', controlled, selected, { obeyed: false, x, y });
    return `${selected.name} studies ${controlled.name} coldly and does not move. Trust has not yet been earned.`;
  }
  state.selected = null;
  return null;
}

const MAX_STAT = 99;

// Actions on the selected character need someone other than the one you control.
const onOther = (act) => () =>
  !state.selected || state.selected === state.controlled
    ? 'Select another character first.'
    : act(state.selected);

// Some need the player to be someone.
const asSomeone = (act) =>
  onOther((sel) =>
    state.controlled ? act(sel) : 'You are only watching. Possess someone first, and act through them.',
  );

export const talk = asSomeone((sel) => {
  sel.rel = Math.min(3, sel.rel + 1);
  tell('talk', state.controlled, sel, { rel: sel.rel });
  return (
    `${state.controlled.name} sat down with ${sel.name} and spoke of ${pick(TALK_TOPICS)}.` +
    (sel.rel >= 2
      ? ` By the end, ${sel.name} called them an ally, and the ${factionName(sel)} would remember it.`
      : ' A thread of trust formed between them.')
  );
});

export const provoke = asSomeone((sel) => {
  sel.rel = Math.max(-3, sel.rel - 1);
  tell('provoke', state.controlled, sel, { rel: sel.rel });
  return (
    `${state.controlled.name} mocked ${sel.name} in front of the whole ${factionName(sel)}.` +
    (sel.rel <= -2
      ? ` ${sel.name} swore revenge and now hunts them across ${state.view.name}.`
      : ' The insult stung, and was not forgotten.')
  );
});

export const challenge = asSomeone((sel) => {
  const line = fight(state.controlled, sel, 'challenge');
  sel.rel = Math.max(-3, sel.rel - 1);
  return line;
});

export const empower = onOther((sel) => {
  if (sel.t === TIERS.length - 1 && Object.values(sel.st).every((v) => v >= MAX_STAT))
    return `${sel.name} already stands at ${tierLabel(sel.t)} with nothing left to raise: there is no higher to go.`;
  sel.t = Math.min(TIERS.length - 1, sel.t + 1);
  for (const k in sel.st) sel.st[k] = Math.min(MAX_STAT, sel.st[k] + 3);
  tell('empower', state.controlled, sel, { tier: sel.t });
  return `Power surged through ${sel.name}. When the light faded, they stood at ${tierLabel(sel.t)}, and the balance of ${state.view.name} shifted.`;
});

export const possess = onOther((sel) => {
  tell('possess', state.controlled, sel);
  if (state.controlled) letGo();
  state.controlled = sel;
  takeOver(sel);
  lookAt(sel);
  return `The story’s gaze turns to ${sel.name}. For now, their will is the one that moves the world.`;
});

export function release() {
  const c = state.controlled;
  if (!c) return 'You are not possessing anyone.';
  tell('release', c);
  letGo();
  return `You let ${c.name} go. From here on they choose their own way.`;
}

// Whoever the player possesses goes back to a life of their own, starting afresh; the view stays where they are.
function letGo() {
  const c = state.controlled;
  takeOver(c);
  if (c === hero) letHeroGo();
  state.eye = { x: c.x, y: c.y };
  state.controlled = null;
}

export const customCount = () => state.view.npcs.filter((c) => c.custom).length;
export const canAddCustom = () => customCount() < MAX_CUSTOM;
export const addCustomRefusal = () =>
  `${state.view.name} already holds ${MAX_CUSTOM} characters of your making.`;

// Throws checkCustom's message when the input is invalid, so the form can show it.
export function addCustom(input) {
  const c = checkCustom(input);
  const { controlled, view } = state;
  const { x, y } = controlled ?? clearSpot(view, state.eye.x, state.eye.y);
  const id = `${realms.realmKey(state.root, state.path)}#c${customCount()}`;
  decorate(Object.assign(c, { id, x, y, rel: 0, tx: null, ty: null, awake: true }), view.name);
  view.npcs.push(c);
  state.selected = c;
  tell('newcomer', c, controlled);
  return `${fullName(c)} steps into ${view.name} at ${tierLabel(c.t)}.`;
}

// How big the controlled character is compared with this layer.
export function scaleNote() {
  if (!state.controlled) return '';
  const d = state.controlled.t - BASE[state.view.L];
  return d < -1 ? 'Tiny at this scale.' : d > 3 ? 'Towers over this layer.' : 'Fits this layer.';
}

// Realm editing (hybrid world: generated realms + player records, see realms.js). Paths are full zoom paths.
const realmPathName = (path) => realms.realmName(state, state.root, path);

export function switchMultiverse(id) {
  if (!state.multiverses.includes(id) && !state.cosmoses[id]) return 'That multiverse does not exist.';
  state.root = id;
  state.path = [];
  return enter(CENTRE.x, CENTRE.y);
}

export function addMultiverse(input) {
  const id = realms.addMultiverse(state, input);
  tell('world', null, null, { action: 'new-multiverse', name: realms.realmName(state, id, []) });
  return `A new multiverse unfolds: ${realms.realmName(state, id, [])}. ` + switchMultiverse(id);
}

export function deleteMultiverse(id) {
  const name = realms.realmName(state, id, []);
  realms.deleteMultiverse(state, id);
  leaveErased();
  tell('world', null, null, { action: 'erase-multiverse', name });
  const gone = `${name} and everything in it are gone.`;
  return state.root === id ? gone + ' ' + switchMultiverse(state.multiverses[0]) : gone;
}

// Adds (or re-makes) the realm on a tile of the current map. Throws the form message on bad input.
export function addRealmOnTile(tile, input) {
  realms.addRealm(state, state.root, state.path, tile, input);
  tell('world', null, null, { action: 'add-realm', name: realmPathName(state.path.concat(tile)) });
  return `${realmPathName(state.path.concat(tile))} now stands on this map.`;
}

export function editRealmAt(path, input) {
  const before = realmPathName(path);
  const rebuilt = realms.editRealm(state, state.root, path, input);
  const inside =
    path.length <= state.path.length &&
    realms.realmKey(state.root, state.path.slice(0, path.length)) === realms.realmKey(state.root, path);
  if (rebuilt && inside) {
    // the realm you stand in was rebuilt for its new civilization: stay where you are, out of any new tree
    state.view = currentView();
    if (state.controlled === hero)
      Object.assign(hero, clearSpot(state.view, hero.x, hero.y), { step: null, act: null });
    else {
      state.controlled = null; // its people are new ones
      hero.awake = false;
      settleHero();
    }
    state.selected = null;
  }
  tell('world', null, null, { action: 'rename-realm', name: realmPathName(path), before });
  const civ = civLabel(civLevel(state.root, path, state.realms));
  return rebuilt
    ? `${realmPathName(path)} now holds: ${civ}. Everything in it is made anew to match.`
    : `The realm is now known as ${realmPathName(path)}.`;
}

// Erases a realm. If you are inside it (or it is the current realm), you are moved up to its parent map.
export function deleteRealmAt(path) {
  if (!path.length) return deleteMultiverse(state.root);
  const name = realmPathName(path);
  const inside =
    path.length <= state.path.length &&
    realms.realmKey(state.root, state.path.slice(0, path.length)) === realms.realmKey(state.root, path);
  realms.deleteRealm(state, state.root, path);
  leaveErased();
  tell('world', null, null, { action: 'erase-realm', name });
  const gone = `${name} was erased, with everything in it.`;
  if (!inside) return gone;
  const landing = state.path[path.length - 1];
  state.path = state.path.slice(0, path.length - 1);
  return gone + ' ' + enter(landing.x, landing.y);
}

// Realm panel target on the current map: the picked tile, or the one the view is about.
export const targetTile = () => state.picked || tileOf(gaze());

export function describeRealm(path) {
  const rec = state.realms[realms.realmKey(state.root, path)];
  return {
    name: realmPathName(path),
    desc: rec?.desc || '',
    L: realms.layerAt(state.root, path),
    layer: LAYERS[realms.layerAt(state.root, path)],
    novel: novelLevel(realms.layerAt(state.root, path)).name, // what the novel calls a realm of that size
    kind: novelKind(realms.layerAt(state.root, path), realms.seedKey(state.realms, state.root, path)),
    civ: civLabel(civLevel(state.root, path, state.realms)),
    civAbout: civAbout(civLevel(state.root, path, state.realms)),
    civSet: rec?.civ ?? 'random',
    erased: realms.isErased(state, state.root, path),
    edited: Boolean(rec),
  };
}

// Goes to something found in the realm on screen and marks its tile on the map: the controlled character stands beside
// it, or the view turns to it.
function standAt({ x, y }) {
  const c = state.controlled;
  if (!c) {
    const [ox, oy] = originOf(state.view);
    watch({ x: x + ox, y: y + oy });
    state.picked = { x, y };
    return `The view turns to tile (${x}, ${y}) of ${state.view.name}.`;
  }
  const others = characters().filter((o) => o !== c);
  const [ox, oy] = originOf(state.view);
  Object.assign(c, clearSpot(state.view, x + ox, y + oy, standingAt(others, state.view)), {
    step: null,
    act: null,
    tx: null,
    ty: null,
  });
  state.picked = { x, y };
  takePlaces();
  return `${c.name} goes to tile (${x}, ${y}) of ${state.view.name}.`;
}

// Turns the view, with nobody possessed, to (x, y).
function watch({ x, y }) {
  state.eye = { x, y };
  lookAt(state.eye);
  settleHero();
}

// Opens a realm anywhere (search results): switches multiverse if needed, enters it (at `tile` when given, e.g. a
// place found by search, else the centre), and optionally selects someone.
export function goTo(root, path, select = null, tile = null) {
  const known =
    state.multiverses.includes(root) ||
    Boolean(state.cosmoses[root]) ||
    (isBeyondRoot(root) && state.multiverses.includes(stackOfRoot(root)));
  if (!known) return 'That multiverse no longer exists.';
  if (realms.isErased(state, root, path)) return 'That realm was erased; there is nothing left to open.';
  if (realms.realmKey(root, path) === realms.realmKey(state.root, state.path)) {
    // already here: nobody has to arrive again, and a possession carries on
    if (tile) {
      if (state.view.street) {
        state.path = realms.withTileNames(state, root, path); // on a street the tile is one of the cell the path is about
        state.view = currentView();
      }
      return standAt(tile);
    }
    if (!select) return `You are already in ${state.view.name}.`;
    if (!state.controlled) watch(select);
    if (select.hero || state.view.npcs.includes(select)) state.selected = select;
    return null;
  }
  state.root = root;
  let near = tile;
  const isStreet = path.length === realms.TOP && !state.small && !isBeyondRoot(root);
  if (isStreet && !tile && select) {
    const { i, j } = cellAtTile(select.x, select.y); // beside them, wherever on the street they are
    const { x, y } = path.at(-1);
    path = path.slice(0, -1).concat({ x, y, i, j });
    near = { x: select.x - i * W, y: select.y - j * H };
  }
  state.path = realms.withTileNames(state, root, path);
  const line = enter(near?.x ?? CENTRE.x, near?.y ?? CENTRE.y);
  if (tile) state.picked = { x: tile.x, y: tile.y }; // marked on the map
  if (select && (select.hero || state.view.npcs.includes(select))) {
    state.selected = select;
    if (!state.controlled) watch(select);
  }
  return line;
}
