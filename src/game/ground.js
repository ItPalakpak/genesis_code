// The ground people move on, whatever it is made of: one map (a planet, a galaxy, a small street in a test), or a street
// of 11 × 11 cells (street.js) whose cells are worked out when someone needs them. The rules (sim.js, paths.js,
// actions.js) ask here, in the tiles people stand on: x, y over the whole street.
import { W, H, NAMES } from './world.js';
import { obstacles } from './obstacles.js';
import { stepRise, tileCost, isCrossing, isLane, laneOf } from './paths.js';
import { solidsOf, solidsWithin, streetSolids, BODY, CLIFF } from './solids.js';

// The corner of the cell in sight, in street tiles; [0, 0] on any other map.
export const originOf = (view) => view.origin ?? [0, 0];

const BENDS = [0, 0.18, -0.18, 0.36, -0.36]; // tiles to either side of the middle
const STEPS = 14; // places looked at along each part of a way over a cell's edge
const between = (a, b) =>
  Array.from({ length: STEPS }, (_, n) => a.map((v, k) => v + ((b[k] - v) * (n + 0.5)) / STEPS));

const single = new WeakMap(); // map → its ground
export function groundOf(view) {
  if (view.street) return view.street.ground;
  const known = single.get(view);
  if (known?.g === view.g) return known;
  const ground = oneMap(view);
  single.set(view, ground);
  return ground;
}

function oneMap(view) {
  const { g } = view;
  const at = (x, y) => y * W + x;
  const solids = () => solidsOf(view); // asked each time: a street's are only known once it is on screen
  return {
    g,
    w: W,
    h: g.length / W,
    isReady: () => true,
    cell: (x, y) => g[at(x, y)],
    cost: (x, y, mode) => tileCost(view, at(x, y), mode),
    rise: (x, y, nx, ny) => stepRise(view, at(x, y), at(nx, ny)),
    isBlocked: (x, y) => obstacles(view).has(at(x, y)),
    crosses: (x, y) => isCrossing(view, at(x, y)),
    isLane: (x, y) => isLane(view, at(x, y)),
    laneOf: (x, y) => laneOf(view, at(x, y)),
    isPlanted: (x, y) => Boolean(solids()?.isPlanted(at(x, y))),
    canPass: (x, y, nx, ny) => solids()?.canPass(at(x, y), at(nx, ny)) ?? true,
    place: (x, y) => solids()?.place(at(x, y)),
    openSky: (x, y) => solids()?.openSky(at(x, y)) ?? true,
    // The way to the next tile (solids.js route): null when something is between, undefined where nothing ever is.
    way(x, y, nx, ny) {
      const s = solids();
      return s ? s.route(at(x, y), at(nx, ny)) : undefined;
    },
  };
}

// The ground of a street. `cellAt(i, j)`: the view of one of its cells, made if need be; `civ`: its civilization.
// A cell is ready once its solids are known and looked over (`prepare`); nobody walks where it is not.
// `peek(i, j)`: that view if it is made already, else null.
export function streetGround({ w, h, civ, cellAt, peek }) {
  const cells = new Map(); // 'i,j' → { view, solids, ready }
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
  const known = (x, y) => (inside(x, y) ? cells.get(Math.floor(x / W) + ',' + Math.floor(y / H)) : undefined);
  const ready = (x, y) => {
    const cell = known(x, y);
    return cell?.ready ? cell : null;
  };
  const index = (x, y) => (y % H) * W + (x % W);
  const shift = (x, y) => [x - (x % W), y - (y % H)];
  const sameCell = (x, y, nx, ny) => Math.floor(x / W) === Math.floor(nx / W) && Math.floor(y / H) === Math.floor(ny / H); // prettier-ignore

  function open(i, j) {
    const key = i + ',' + j;
    if (!cells.has(key)) {
      const view = cellAt(i, j);
      cells.set(key, { view, solids: streetSolids(view, civ), ready: false });
    }
    return cells.get(key);
  }
  const moved = (way, [ox, oy]) => way && { ...way, path: way.path.map(([px, pz]) => [px + ox, pz + oy]) };
  const place = (x, y) => {
    const cell = ready(x, y);
    if (!cell) return undefined;
    const [ox, oy] = shift(x, y);
    const [px, pz] = cell.solids.place(index(x, y));
    return [px + ox, pz + oy];
  };

  // From one cell into the next, straight over the edge between them; each knows what stands on its own side.
  const seams = new Map();
  function overSeam(x, y, nx, ny) {
    if (x !== nx && y !== ny) return null; // never across a corner
    const key = `${x},${y},${nx},${ny}`;
    if (!seams.has(key)) seams.set(key, findSeam(x, y, nx, ny));
    return seams.get(key);
  }
  function findSeam(x, y, nx, ny) {
    const [a, b] = [ready(x, y), ready(nx, ny)];
    const [i, j] = [index(x, y), index(nx, ny)];
    if (!a.solids.spot(i) || !b.solids.spot(j)) return null;
    const [from, to] = [a.solids.standing(i), b.solids.standing(j)];
    const ends = [place(x, y), place(nx, ny)];
    if ([a.view.g[i], b.view.g[j]].some((c) => c.n === NAMES.bld))
      return { path: ends, over: Math.max(from, to) };
    if (Math.abs(from - to) >= CLIFF) return null;
    const [low, high] = [Math.min(from, to), Math.max(from, to) + BODY.tall];
    const isFree = ([px, pz]) => {
      const [tx, ty] = [Math.floor(px), Math.floor(pz)];
      const [ox, oy] = shift(tx, ty);
      return !ready(tx, ty).solids.touches(px - ox, pz - oy, low, high);
    };
    const isClear = (points) => points.slice(1).every((b, n) => between(points[n], b).every(isFree));
    // straight, or bent to one side of what stands at the edge
    const isEast = x !== nx;
    const [ex, ey] = [Math.max(x, nx), Math.max(y, ny)];
    const via = (o) => (isEast ? [ex, y + 0.5 + o] : [x + 0.5 + o, ey]);
    const path = [ends, ...BENDS.map((o) => [ends[0], via(o), ends[1]])].find(isClear);
    if (!path) return null;
    return Math.abs(from - to) < 0.02 ? { path } : { path, edge: [0.35, 0.65] };
  }

  return {
    w,
    h,
    isReady: (x, y) => Boolean(ready(x, y)),
    // Makes a cell ready at once: the one in sight, or one the player steps into.
    need(i, j) {
      const cell = open(i, j);
      cell.ready = true;
      return cell;
    },
    // Gets a cell ready in pieces of about `ms`; returns whether it is.
    prepare(i, j, ms) {
      if (!cells.has(i + ',' + j) && !solidsWithin(cellAt(i, j), civ, ms)) return false;
      const cell = open(i, j);
      if (!cell.ready) cell.ready = cell.solids.warm(ms);
      return cell.ready;
    },
    cell(x, y) {
      const view = known(x, y)?.view ?? (inside(x, y) ? peek(Math.floor(x / W), Math.floor(y / H)) : null);
      return view?.g[index(x, y)];
    },
    cost: (x, y, mode) => {
      const cell = ready(x, y);
      return cell ? tileCost(cell.view, index(x, y), mode) : Infinity;
    },
    rise(x, y, nx, ny) {
      const [a, b] = [ready(x, y), ready(nx, ny)];
      if (!a || !b) return Infinity;
      if (a === b) return stepRise(a.view, index(x, y), index(nx, ny));
      return b.solids.groundOf[index(nx, ny)] - a.solids.groundOf[index(x, y)];
    },
    isBlocked: (x, y) => {
      const cell = ready(x, y);
      return !cell || obstacles(cell.view).has(index(x, y));
    },
    crosses: (x, y) => {
      const cell = ready(x, y);
      return Boolean(cell) && isCrossing(cell.view, index(x, y));
    },
    isLane: (x, y) => {
      const cell = ready(x, y);
      return Boolean(cell) && isLane(cell.view, index(x, y));
    },
    laneOf: (x, y) => {
      const cell = ready(x, y);
      return cell ? laneOf(cell.view, index(x, y)) : null;
    },
    isPlanted: (x, y) => Boolean(ready(x, y)?.solids.isPlanted(index(x, y))),
    canPass(x, y, nx, ny) {
      if (!ready(x, y) || !ready(nx, ny)) return false;
      if (!sameCell(x, y, nx, ny)) return Boolean(overSeam(x, y, nx, ny));
      return ready(x, y).solids.canPass(index(x, y), index(nx, ny));
    },
    place,
    openSky: (x, y) => Boolean(ready(x, y)?.solids.openSky(index(x, y))),
    way(x, y, nx, ny) {
      if (!ready(x, y) || !ready(nx, ny)) return null;
      if (!sameCell(x, y, nx, ny)) return overSeam(x, y, nx, ny);
      return moved(ready(x, y).solids.route(index(x, y), index(nx, ny)), shift(x, y));
    },
    // For drawing people: how high tile (x, y) stands, how high a flyer passes over it, how much a kerb lifts feet.
    standing: (x, y) => ready(x, y)?.solids.standing(index(x, y)),
    skyAt: (x, y) => ready(x, y)?.solids.skyAt(index(x, y)),
    kerbAt(px, pz) {
      const [x, y] = [Math.floor(px), Math.floor(pz)];
      const [ox, oy] = shift(x, y);
      return ready(x, y)?.solids.kerbAt(px - ox, pz - oy) ?? 0;
    },
    // Whether a body of half width `half` at point (px, pz), from height y0 to y1, touches anything solid there: a
    // trunk, a fountain, a railing, a bench (solids.js), exactly where it stands, not the whole tile.
    touches(px, pz, y0, y1, half) {
      const [x, y] = [Math.floor(px), Math.floor(pz)];
      const [ox, oy] = shift(x, y);
      return Boolean(ready(x, y)?.solids.touches(px - ox, pz - oy, y0, y1, false, half));
    },
  };
}

// What drawing the cell in sight needs of the ground, in its own tiles (which run on past its edges).
export function groundInSight(view) {
  const ground = groundOf(view);
  const [ox, oy] = originOf(view);
  return {
    standing: (x, y) => ground.standing(x + ox, y + oy),
    skyAt: (x, y) => ground.skyAt(x + ox, y + oy) ?? 0,
    kerbAt: (px, pz) => ground.kerbAt(px + ox, pz + oy),
    cell: (x, y) => ground.cell(x + ox, y + oy),
  };
}
