// Aren's own life while the player does not possess him. In the realm on screen he goes about like everyone else (sim.js);
// here is the rest: he stays a while in each realm, then moves on, up or down a layer or to the street next door, also
// while nobody watches. He keeps to the multiverse he is in.
import { W, H, NAMES } from './world.js';
import { state, hero, here, gaze, isHeroHere, tell, tileTaken } from './state.js';
import { CLIFF } from './paths.js';
import { clearSpot, standingAt } from './obstacles.js';
import { STREET, wake } from './street.js';
import { TOP, canEnter, isErased, realmKey, realmMap, realmName } from './realms.js';

const STAY = [200, 500]; // ticks in one realm: 1.5 to 3.75 minutes at the usual tempo
const TILE_TRIES = 20;
const BUSY = new Set(['fight', 'run']);

const between = ([lo, hi]) => lo + Math.floor(Math.random() * (hi - lo + 1));
const anyTile = (w, h) => ({ x: Math.floor(Math.random() * w), y: Math.floor(Math.random() * h) });

// He starts afresh where the player leaves him.
export const letHeroGo = () => Object.assign(hero, { at: here(), awake: true, stay: between(STAY) });

// Gives him a real place in the realm on screen when he has none yet (`awake` false): out of any tree, on nobody's tile.
export function settleHero() {
  if (hero.awake || state.controlled === hero || !isHeroHere()) return;
  const { view } = state;
  hero.step = hero.act = null;
  if (view.street) {
    wake(view.street, [hero]); // on land not worked out yet he strolls until he comes to some
    if (hero.awake) findRoom(view.street.ground);
    return;
  }
  const others = standingAt(
    view.npcs.filter((c) => !c.away),
    view,
  );
  Object.assign(hero, clearSpot(view, hero.x, hero.y, others), { awake: true });
}

const ROOM = 40; // tiles he can walk to from where he settles: steep mountains are full of ledges between cliffs
const SEARCH = 40; // tiles round him he looks for such a place
const BESIDE = [[1, 0], [-1, 0], [0, 1], [0, -1]]; // prettier-ignore

function findRoom(ground) {
  const cramped = new Set(); // tiles of the ledges looked at so far
  const roomAt = (x, y) => {
    const found = new Set([y * ground.w + x]);
    for (const i of found) {
      const [ax, ay] = [i % ground.w, Math.floor(i / ground.w)];
      for (const [dx, dy] of BESIDE) {
        const [bx, by] = [ax + dx, ay + dy];
        if (bx < 0 || by < 0 || bx >= ground.w || by >= ground.h) continue;
        // land not worked out yet costs Infinity too: what lies there, nobody knows
        if (ground.cost(bx, by) === Infinity || Math.abs(ground.rise(ax, ay, bx, by)) >= CLIFF) continue;
        if (ground.canPass(ax, ay, bx, by)) found.add(by * ground.w + bx);
      }
      if (found.size >= ROOM) return ROOM;
    }
    for (const i of found) cramped.add(i);
    return found.size;
  };
  const { x, y } = hero;
  let best = { room: 0 }; // the roomiest place so far, where none has enough
  for (let ring = 0; ring <= SEARCH && best.room < ROOM; ring++)
    for (let dy = -ring; dy <= ring; dy++)
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const [nx, ny] = [x + dx, y + dy];
        if (cramped.has(ny * ground.w + nx) || ground.cost(nx, ny) === Infinity) continue;
        if (tileTaken(hero, nx, ny)) continue;
        const room = roomAt(nx, ny);
        if (room > best.room) best = { room, x: nx, y: ny };
      }
  if (best.room) Object.assign(hero, { x: best.x, y: best.y, spot: ground.place(best.x, best.y) });
}

// Nobody vanishes from a street before the player's eyes: due to move on, he first walks out of sight (sim.js pickGoal).
const IN_SIGHT = 36; // tiles: from anywhere in a cell he can get that far on the cells round it, which are ready to walk on
const isWatched = () => {
  const { x, y } = gaze();
  return (
    Boolean(state.view.street) && isHeroHere() && hero.awake && Math.hypot(hero.x - x, hero.y - y) < IN_SIGHT
  );
};
export const isOnHisWayOut = (c) => c === hero && hero.stay <= 0 && isWatched();

// A tick of his travels.
export function liveOn() {
  if (state.controlled === hero) return;
  hero.stay ??= between(STAY);
  if (--hero.stay > 0 || (isHeroHere() && BUSY.has(hero.act?.kind)) || isWatched()) return;
  hero.stay = between(STAY);
  const ways = [wayUp(), hero.at.path.length < TOP ? wayDown() : wayBeside()].filter(Boolean);
  if (ways.length) travel(ways[Math.floor(Math.random() * ways.length)]);
}

// He walks on land and into anything a realm lies in. `map`: of the realm that holds the tile.
const isOpen = (map, path, { x, y }) => {
  const cell = map[y * W + x];
  return canEnter(cell) && !(path.length === TOP - 1 && cell.n === NAMES.ocean);
};

function wayUp() {
  const { path } = hero.at;
  if (!path.length) return null;
  const { x, y } = path.at(-1);
  return { path: path.slice(0, -1), spot: { x, y } };
}

const somewhereIn = (path) =>
  path.length === TOP && !state.small ? anyTile(STREET.w, STREET.h) : anyTile(W, H);
const into = (path, tile) => ({ path: path.concat(tile), spot: somewhereIn(path.concat(tile)) });

function wayDown() {
  const { root, path } = hero.at;
  const map = realmMap(state, root, path);
  for (let n = 0; n < TILE_TRIES; n++) {
    const tile = anyTile(W, H);
    if (isOpen(map, path, tile)) return into(path, tile);
  }
  return null;
}

function wayBeside() {
  const { root, path } = hero.at;
  const planet = path.slice(0, -1);
  const { x, y } = path.at(-1);
  const map = realmMap(state, root, planet);
  const beside = BESIDE.map(([dx, dy]) => ({ x: (x + dx + W) % W, y: y + dy })) // a planet wraps east-west
    .filter((tile) => tile.y >= 0 && tile.y < H && isOpen(map, planet, tile));
  return beside.length ? into(planet, beside[Math.floor(Math.random() * beside.length)]) : null;
}

function travel({ path, spot }) {
  if (state.selected === hero) state.selected = null; // gone from sight; search finds him again
  moveTo(hero.at.root, path, spot);
  const { root } = hero.at;
  tell('wander', hero, null, {
    layer: TOP - path.length,
    place: realmKey(root, path),
    placeName: realmName(state, root, path),
  });
}

function moveTo(root, path, { x, y }) {
  Object.assign(hero, { at: { root, path }, x, y, awake: false });
  Object.assign(hero, {
    step: null,
    act: null,
    tx: null,
    ty: null,
    far: null,
    way: null,
    shut: null,
    spot: null,
  });
  settleHero();
}

// After an erasure: when the realm he was in is gone, he stands on the map above it, or in the first multiverse left.
export function leaveErased() {
  const { root, path } = hero.at;
  if (!state.multiverses.includes(root)) return moveTo(state.multiverses[0], [], { x: W / 2, y: H / 2 });
  const gone = path.findIndex((_, k) => isErased(state, root, path.slice(0, k + 1)));
  if (gone >= 0) moveTo(root, path.slice(0, gone), path[gone]);
}
