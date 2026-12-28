// Who is out on the street besides its people, in 3D: the passers-by, animals and birds of every cell where the live
// ones are (ui/traffic.js `folk`). They come and go with those, cell by cell, as the player walks about.
import * as THREE from 'three';
import { H } from '../../game/world.js';
import { roadHeightAt } from '../../game/mountainRoutes.js';
import { liveTraffic } from '../traffic.js';
import { crowdGroup } from './crowd.js';
import { wildlifeGroup } from './wildlife.js';
import { discard } from './discard.js';

// `placeOf(view)`: where the middle of a cell is in the scene; `walkAtOf(view)`: walkAt(x, y) of its smooth ground.
export function folkGroup(placeOf, walkAtOf, smooth) {
  const group = new THREE.Group();
  const drawn = new Map(); // folk → { cell (its group), ticks }
  const draw = (folk) => {
    const cell = new THREE.Group();
    cell.position.copy(placeOf(folk.view));
    if (folk.crowd.people.length) cell.add(crowdGroup(folk.crowd, H, roadHeightAt(folk.view.seed), smooth));
    if (folk.wildlife) cell.add(wildlifeGroup(folk, H, walkAtOf(folk.view), smooth));
    group.add(cell);
    return { cell, ticks: cell.children.map((o) => o.userData.tick) };
  };
  return Object.assign(group, {
    update() {
      const live = liveTraffic();
      if (!live) return;
      const out = new Set(live.folk.values());
      for (const [folk, { cell }] of drawn)
        if (!out.has(folk)) {
          discard(cell);
          drawn.delete(folk);
        }
      const next = [...out].find((folk) => !drawn.has(folk));
      if (next) drawn.set(next, draw(next)); // one a frame: each takes some ms
      for (const { ticks } of drawn.values()) for (const tick of ticks) tick();
    },
  });
}
