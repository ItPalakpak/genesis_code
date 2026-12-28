// The cabins of the cable cars in 3D, going round on the street's live clock: all those on the land drawn. Their stations,
// towers and ropes are drawn with the other transport (horizon.js).
import * as THREE from 'three';
import { W, streetFrame } from '../../game/world.js';
import { cableCarsNear, cabinsAt, offLine, CABIN, CABIN_PARTS } from '../../game/cableCar.js';
import { OUTER } from '../../game/viewRange.js';
import { liveTraffic } from '../traffic.js';
import { boxesOf, fleet } from './fleet.js';

const SEEN = Math.max(OUTER.x, OUTER.y); // cells out from the middle of the street

// `style`: see fleet.js.
export function cabinGroup(seed, civ, rows, ground, style) {
  const group = new THREE.Group();
  if (civ === null || civ === undefined) return group;
  const lines = cableCarsNear(streetFrame(seed), SEEN);
  const count = lines.reduce((n, line) => n + line.round.cabins, 0);
  if (!count) return group;

  const cabins = fleet(group, boxesOf(CABIN_PARTS), count, { own: 'stripe', style });
  lines
    .flatMap((line) => Array(line.round.cabins).fill(line.colour))
    .forEach((colour, i) => cabins.paint(i, colour));
  const turn = new THREE.Matrix4(),
    place = new THREE.Matrix4();
  const update = () => {
    const t = liveTraffic()?.t ?? 0;
    let i = 0;
    for (const line of lines)
      for (const c of cabinsAt(line, t)) {
        const [x, z] = offLine(line, c.along, c.across);
        // the way the line runs on the map (south or east), turned as the cabin goes round the wheel
        const yaw = line.axis === 'ns' ? Math.PI / 2 - c.turn : c.turn;
        place.makeTranslation(x - W / 2, ground + c.rope - CABIN.hang, z - rows / 2);
        place.multiply(turn.makeRotationY(-yaw));
        cabins.place(i, place);
        i++;
      }
    cabins.moved();
  };
  update();
  group.userData.tick = update;
  return group;
}
