// Who is out on the street besides its people, in 3D: the passers-by, animals and birds of every cell where the live
// ones are (ui/traffic.js `folk`). Animals and birds come and go with their cell. Passers-by walk from cell to cell, so a set of
// figures belongs to the crowd they started out in (`home`), and stays while anyone of it is about.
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
  const drawn = new Map(); // a home crowd, or folk with animals → its group
  const lands = new Map(); // crowd that is out → where it is drawn (crowdGroup)
  const drawAnimals = (folk) => {
    const animals = wildlifeGroup(folk, H, walkAtOf(folk.view), smooth);
    animals.position.copy(placeOf(folk.view));
    return animals;
  };
  const isCrowd = (one) => Boolean(one.people);
  const draw = (one) =>
    isCrowd(one) ? crowdGroup(one.natives, (crowd) => lands.get(crowd), smooth) : drawAnimals(one);
  return Object.assign(group, {
    update() {
      const live = liveTraffic();
      if (!live) return;
      const out = new Set();
      const crowds = new Set();
      for (const folk of live.folk.values()) {
        const { view, crowd } = folk;
        crowds.add(crowd);
        if (!lands.has(crowd)) lands.set(crowd, { place: placeOf(view), liftOf: roadHeightAt(view.seed) });
        for (const p of crowd.people) out.add(p.home);
        if (folk.wildlife) out.add(folk);
      }
      for (const crowd of lands.keys()) if (!crowds.has(crowd)) lands.delete(crowd);
      for (const [one, figures] of drawn)
        if (!out.has(one)) {
          discard(figures);
          drawn.delete(one);
        }
      const next = [...out].find((one) => !drawn.has(one));
      if (next) {
        drawn.set(next, draw(next)); // one a frame: each takes some ms
        group.add(drawn.get(next));
      }
      for (const figures of drawn.values()) figures.userData.tick();
    },
  });
}
