// The land the 3D view of a street draws (game/viewRange.js), made by a worker while the page goes on: 255 cells take some
// seconds. One street at a time: asking for another's drops the last.
import { buildView, keepPassing, streetsBeside } from '../game/realms.js';

let worker = null;
let asked = 0; // which street the worker is on

// Starts making the cells at `offsets` [{ dx, dy }] from the middle of the street at `path`, in that order. Returns
// { has(id), view(id), need(id) } for ids 'dx,dy': whether there is land, its view if it is made, and its view made now.
export function streetLand(world, root, path, offsets) {
  const id = ++asked;
  const { x, y, n } = path.at(-1);
  const middle = path.slice(0, -1).concat({ x, y, n });
  const { realms } = world;
  const cells = new Map(streetsBeside(world, root, middle, offsets).map((s) => [s.dx + ',' + s.dy, s]));
  const byKey = new Map([...cells.values()].map((s) => [s.key, s]));
  // someone else may have made it meanwhile (the live traffic, the 2D map): then theirs is the one
  const known = (s) => (s.view ??= streetsBeside(world, root, middle, [s])[0]?.view ?? null);
  const land = {
    isBroken: false, // no worker: need() has to make them
    has: (cell) => cells.has(cell),
    view: (cell) => known(cells.get(cell)),
    need(cell) {
      const s = cells.get(cell);
      return known(s) ?? (s.view = keepPassing(world, s.key, buildView(world, root, s.path)));
    },
  };
  const fail = (message) => {
    land.isBroken = true;
    console.error('The land of the street is made on the page, as its worker failed:', message);
  };
  const wanted = [...cells.values()].filter((s) => !s.view);
  if (!wanted.length) return land;
  try {
    worker ??= new Worker(new URL('./streetWorker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      const s = data.id === id && world.realms === realms && byKey.get(data.key);
      if (s && !known(s)) s.view = keepPassing(world, data.key, data.view);
    };
    worker.onerror = (event) => {
      event.preventDefault();
      fail(event.message);
    };
    worker.postMessage({ id, root, realms, streets: wanted.map((s) => ({ key: s.key, path: s.path })) });
  } catch (error) {
    fail(error.message);
  }
  return land;
}
