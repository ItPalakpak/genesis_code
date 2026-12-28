// The streets at the edge of a street's view (game/viewRange.js), made by a worker while the page goes on: 92 of them
// take some seconds. One set at a time: asking for another street's drops the last.
import { buildView, keepPassing, streetsBeside } from '../game/realms.js';
import { outerOffsets } from '../game/viewRange.js';
import { SPAN, MIDDLE } from '../game/world.js';
import { WAIT } from '../game/steps.js';

let worker = null;
let asked = 0; // which set the worker is on

function listen(id, onView, onError) {
  worker ??= new Worker(new URL('./streetWorker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => data.id === id && onView(data);
  worker.onerror = (event) => {
    event.preventDefault();
    onError(event.message);
  };
}

// The cells of the street at `path` that are neither near nor in `drawn`, and not made yet.
function restOfStreet(world, root, path, drawn) {
  const { i = MIDDLE, j = MIDDLE } = path.at(-1);
  const cells = Array.from({ length: SPAN * SPAN }, (_, n) => ({
    dx: (n % SPAN) - i,
    dy: Math.floor(n / SPAN) - j,
  }));
  const keys = new Set(drawn.map((s) => s.key));
  return streetsBeside(world, root, path, cells).filter((s) => !s.view && !keys.has(s.key));
}

// Starts making the streets round the one at `path`. Returns a run of steps (game/steps.js) that waits for them and
// gives the list, nearest first: [{ dx, dy, key, view }]. Without a worker it makes them itself, one a step.
export function outerStreets(world, root, path) {
  const id = ++asked;
  const streets = streetsBeside(world, root, path, outerOffsets());
  const { realms } = world;
  const missing = new Map(streets.filter((s) => !s.view).map((s) => [s.key, s]));
  let broken = false;
  const take = (key, view) => {
    const drawn = missing.get(key);
    if (drawn) drawn.view = view;
    missing.delete(key);
    if (world.realms === realms) keepPassing(world, key, view);
  };
  const fail = (message) => {
    broken = true;
    console.error('The outer streets are made on the page, as their worker failed:', message);
  };
  const rest = restOfStreet(world, root, path, streets); // not drawn from here, but searched
  const wanted = [...missing.values(), ...rest];
  if (wanted.length)
    try {
      listen(id, ({ key, view }) => take(key, view), fail);
      worker.postMessage({ id, root, realms, streets: wanted.map((s) => ({ key: s.key, path: s.path })) }); // prettier-ignore
    } catch (error) {
      fail(error.message);
    }
  return (function* () {
    while (missing.size && !broken) yield WAIT;
    for (const { key, path: at } of [...missing.values()]) {
      take(key, buildView(world, root, at));
      yield WAIT;
    }
    return streets;
  })();
}
