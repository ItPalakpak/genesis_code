// Flying cars in 3D: one fleet (fleet.js) per flying vehicle type, from the shared live sky traffic
// (ui/traffic.js). The lift field under each hull glows (unlit), and the cars bob a little as they hover.
import * as THREE from 'three';
import { W } from '../../game/world.js';
import { SKY_PARTS, SKY_COLOURS, skyStreetSpot } from '../../game/skyTraffic.js';
import { liveTraffic } from '../traffic.js';
import { boxesOf, fleet } from './fleet.js';

const BOB = 0.04; // blocks
const BOB_SPEED = 2.2; // radians a second

// `style`: see fleet.js.
export function skyGroup(rows, ground, style) {
  const group = new THREE.Group();
  const live = liveTraffic();
  const sky = live?.sky;
  if (!sky?.vehicles.length) return group;
  const fleets = Object.entries(SKY_PARTS).flatMap(([type, parts]) => {
    const vehicles = sky.vehicles.filter((v) => v.type === type);
    if (!vehicles.length) return [];
    const boxes = boxesOf(parts, { glass: SKY_COLOURS.glass });
    const drawn = fleet(group, boxes, vehicles.length, { own: 'body', glow: SKY_COLOURS.glow, style });
    vehicles.forEach((v, i) => drawn.paint(i, v.colour));
    return [{ drawn, vehicles }];
  });
  const place = new THREE.Matrix4(),
    turn = new THREE.Matrix4(),
    m = new THREE.Matrix4();
  const update = () => {
    const { t } = liveTraffic() ?? live;
    for (const { drawn, vehicles } of fleets) {
      vehicles.forEach((v, i) => {
        if (v.off) return drawn.place(i, null);
        const p = skyStreetSpot(sky, v);
        const bob = BOB * Math.sin(t * BOB_SPEED + (v.id % 97));
        place.makeTranslation(p.x - W / 2, ground + p.h + bob, p.y - rows / 2);
        turn.makeRotationY(-p.yaw);
        drawn.place(i, m.multiplyMatrices(place, turn));
      });
      drawn.moved();
    }
  };
  update();
  group.userData.tick = update;
  return group;
}
