// Makes streets away from the page (ui/outerStreets.js): { id, root, realms, streets: [{ key, path }] } in, one
// { id, key, view } out for each. A new set stops the one under way.
import { buildView } from '../game/realms.js';

let current = 0;
const nextMessage = () => new Promise((go) => setTimeout(go));

self.onmessage = async ({ data: { id, root, realms, streets } }) => {
  current = id;
  const world = { root, realms, views: {} };
  for (const { key, path } of streets) {
    self.postMessage({ id, key, view: buildView(world, root, path) });
    await nextMessage(); // lets a newer set in
    if (current !== id) return;
  }
};
