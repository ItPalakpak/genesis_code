// The streets at the edge of a street's view (game/viewRange.js), made by a worker while the page goes on: 92 of them
// take some seconds. One set at a time: asking for another street's drops the last.
import { buildView, keepPassing, streetsBeside } from '../game/realms.js';
import { outerOffsets } from '../game/viewRange.js';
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

// Starts making the streets round the one at `path`. Returns a run of steps (game/steps.js) that waits for them and
// gives the list, nearest first: [{ dx, dy, key, view }]. Without a worker it makes them itself, one a step.
export function outerStreets(world, root, path) {
  const id = ++asked;
  const streets = streetsBeside(world, root, path, outerOffsets());
  const { realms } = world;
  const missing = new Map(streets.filter((s) => !s.view).map((s) => [s.key, s]));
  let broken = false;
  const take = (key, view) => {
    missing.get(key).view = view;
    missing.delete(key);
    if (world.realms === realms) keepPassing(world, key, view);
  };
  const fail = (message) => {
    broken = true;
    console.error('The outer streets are made on the page, as their worker failed:', message);
  };
  if (missing.size)
    try {
      listen(id, ({ key, view }) => take(key, view), fail);
      worker.postMessage({ id, root, realms, streets: [...missing.values()].map((s) => ({ key: s.key, path: s.path })) }); // prettier-ignore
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
