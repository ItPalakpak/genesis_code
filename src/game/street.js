// A whole street: SPAN × SPAN cells of land (world.js) and the people on it. Its people stand on street tiles, x 0 … 439
// and y 0 … 285; its cells are made when someone looks at them or walks there. The view on screen is one cell
// (`lookInto`), which shares the street's people, factions and ground.
import { W, H, SPAN, MIDDLE, mk, npcCount, hs, rng } from './world.js';
import { cellView, isCellMade, lookBeside, realmKey, realmName, seedKey, homeStep } from './realms.js';
import { factionsFor, joinFactions, linkParents } from './factions.js';
import { civLevel } from './civilization.js';
import { streetGround } from './ground.js';

export const STREET = { w: W * SPAN, h: H * SPAN };
export const PEOPLE = 40;
const AROUND = [-1, 0, 1].flatMap((dj) => [-1, 0, 1].map((di) => [di, dj]));

// The corner of cell (i, j), and the cell that street tile (x, y) is in.
export const cornerOf = ({ i = MIDDLE, j = MIDDLE }) => [i * W, j * H];
export const cellAtTile = (x, y) => ({ i: Math.floor(x / W), j: Math.floor(y / H) });

// The street at `path`, with the people it always has: the first ten are those of its middle cell from when a street was
// that small (their names, places and order are in saves), the rest live all over it.
export function makeStreet(world, root, path) {
  const { x, y } = path.at(-1);
  const at = path.slice(0, -1).concat({ x, y });
  const key = realmKey(root, at);
  const seed = seedKey(world.realms, root, at);
  const upper = factionsFor(1, seedKey(world.realms, root, at.slice(0, -1)));
  const { npcs, fac } = mk(0, seed, { map: false });
  linkParents(fac, upper, 1, seed);
  const [cx, cy] = cornerOf({});
  for (const c of npcs) Object.assign(c, { x: c.x + cx, y: c.y + cy });
  const name = realmName(world, root, at);
  const people = npcs.concat(morePeople(seed, fac));
  people.forEach((c, n) => Object.assign(c, { home: name, id: `${key}#${n}` }));
  const street = { L: 0, key, name, fac, seed, npcs: people, ...STREET, sight: null };
  street.forget = () => layLand(street, world, root, at);
  street.forget();
  return street;
}

// The street's cells, none made yet. Also when it is left behind: its land is made again on the next visit, so a long
// journey does not keep every street it passed; its people stay where they are.
function layLand(street, world, root, path) {
  const { x, y } = path.at(-1);
  const cells = new Map();
  street.cells = cells;
  const pathTo = (i, j) => path.slice(0, -1).concat(homeStep({ x, y, i, j }));
  street.isMade = (i, j) => cells.has(i + ',' + j) || isCellMade(world, root, pathTo(i, j));
  street.cellAt = (i, j) => {
    const id = i + ',' + j;
    if (!cells.has(id)) {
      const view = cellView(world, root, pathTo(i, j));
      const { npcs, fac, name } = street;
      cells.set(id, Object.assign(view, { street, origin: cornerOf({ i, j }), npcs, fac, name }));
    }
    return cells.get(id);
  };
  // the colour of a cell's land seen from afar, before the cell is made
  street.landColour = (i, j) => {
    const look = lookBeside(world, root, pathTo(i, j), 0, 0);
    return look ? (look.sea ? look.water : look.groundColour) : '#2b2723';
  };
  street.ground = streetGround({
    ...STREET,
    civ: civLevel(root, path, world.realms),
    cellAt: street.cellAt,
    peek: (i, j) => (street.isMade(i, j) ? street.cellAt(i, j) : null),
  });
  for (const c of street.npcs) c.awake = false;
}

function morePeople(seed, fac) {
  const more = [];
  for (let n = 1; more.length < PEOPLE - npcCount(0); n++)
    more.push(...mk(0, `${seed}:people${n}`, { map: false }).npcs);
  more.length = PEOPLE - npcCount(0);
  const r = rng(hs(seed + ':places'));
  for (const c of more)
    Object.assign(c, { x: Math.floor(r() * STREET.w), y: Math.floor(r() * STREET.h), col: undefined });
  more.forEach((c, n) => (c.f = n % fac.length));
  return joinFactions(more, fac, 0, seed + ':people');
}

// The view of cell (i, j), as the one on screen: its ground is made ready at once and everyone on it gets a place.
export function lookInto(street, { i = MIDDLE, j = MIDDLE }) {
  street.sight = { i, j };
  street.ground.need(i, j);
  wake(street);
  return street.cellAt(i, j);
}

// Takes in every cell of the street that has been made meanwhile (ui/outerStreets.js makes them all), for search.
export function gather(street) {
  for (let j = 0; j < SPAN; j++) for (let i = 0; i < SPAN; i++) if (street.isMade(i, j)) street.cellAt(i, j);
}

// The ground round the cell in sight, made ready a little at a time (about `ms` a call): people walk on there. The cell
// nearest to `player` first: they may be about to.
export function readyAround(street, ms, player) {
  const { i, j } = street.sight;
  const away = ([di, dj]) =>
    Math.hypot((i + di + 0.5) * W - player.x - 0.5, (j + dj + 0.5) * H - player.y - 0.5);
  for (const [di, dj] of [...AROUND].sort((a, b) => away(a) - away(b))) {
    const [ci, cj] = [i + di, j + dj];
    if (ci < 0 || cj < 0 || ci >= SPAN || cj >= SPAN) continue;
    if (street.ground.isReady(ci * W, cj * H)) continue;
    if (street.ground.prepare(ci, cj, ms)) wake(street);
    return;
  }
}

// Someone whose land has just become ready stood there only roughly (sim.js strollFar): they get a real place.
export function wake(street, people = street.npcs) {
  const { ground } = street;
  const isUp = (c) => c.awake && ground.isReady(c.x, c.y);
  const taken = new Set(street.npcs.filter(isUp).map((c) => c.y * ground.w + c.x));
  for (const c of people) {
    if (isUp(c) || !ground.isReady(c.x, c.y)) continue;
    const spot = freeSpot(ground, c.x, c.y, taken);
    if (!spot) continue; // no room at all (out at sea on lava, on a runway): they stay out of sight and walk on
    Object.assign(c, spot, { awake: true, away: false, spot: ground.place(spot.x, spot.y) });
    taken.add(c.y * ground.w + c.x);
  }
}
const ROOM = 20; // tiles round someone looked at for a place to stand
const WAY_ON = 60; // tiles someone must be able to walk to from there: among trees by the edge of the ready land are nooks with none
function freeSpot(ground, x, y, taken) {
  let nook = null;
  for (let ring = 0; ring <= ROOM; ring++)
    for (let dy = -ring; dy <= ring; dy++)
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const [nx, ny] = [x + dx, y + dy];
        if (taken.has(ny * ground.w + nx) || ground.cost(nx, ny) === Infinity || ground.isLane(nx, ny))
          continue;
        if (leadsOn(ground, nx, ny)) return { x: nx, y: ny };
        nook ??= { x: nx, y: ny };
      }
  return nook;
}
// Whether someone at (x, y) can walk to WAY_ON tiles.
function leadsOn(ground, x, y) {
  const seen = new Set([y * ground.w + x]);
  for (const i of seen) {
    if (seen.size >= WAY_ON) return true;
    const [cx, cy] = [i % ground.w, Math.floor(i / ground.w)];
    for (const [dx, dy] of AROUND) {
      const [nx, ny] = [cx + dx, cy + dy];
      const isIn = nx >= 0 && ny >= 0 && nx < ground.w && ny < ground.h;
      // not diagonally between two blocked tiles (as paths.js)
      if (dx && dy && ground.cost(nx, cy) === Infinity && ground.cost(cx, ny) === Infinity) continue;
      if (isIn && ground.cost(nx, ny) < Infinity && ground.canPass(cx, cy, nx, ny))
        seen.add(ny * ground.w + nx);
    }
  }
  return false;
}
