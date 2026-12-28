// Flying cars in 3D: one fleet (traffic.js) per flying vehicle type, from the shared live sky traffic
// (ui/traffic.js). The lift field under each hull glows (unlit), and the cars bob a little as they hover.
import * as THREE from 'three';
import { SKY_PARTS, SKY_COLOURS, skyStreetSpot } from '../../game/skyTraffic.js';
import { liveTraffic } from '../traffic.js';
import { boxesOf } from './fleet.js';
import { fleets, placer } from './traffic.js';

const BOB = 0.04; // blocks
const BOB_SPEED = 2.2; // radians a second

// In the tiles of the street's middle cell; `origin`: where its corner is on the street. `style`: see fleet.js.
export function skyGroup(origin, style) {
  const group = new THREE.Group();
  const boxesFor = (type) => boxesOf(SKY_PARTS[type], { glass: SKY_COLOURS.glass });
  const cars = fleets(group, boxesFor, style, SKY_COLOURS.glow);
  const put = placer(origin);
  group.userData.tick = () => {
    const live = liveTraffic();
    if (!live) return;
    for (const v of live.sky?.vehicles ?? []) {
      if (v.off) continue;
      const p = skyStreetSpot(live.sky, v);
      const bob = BOB * Math.sin(live.t * BOB_SPEED + (v.id % 97));
      cars.add(v, put(live, p.x, p.h + bob, p.y, p.yaw));
    }
    cars.done();
  };
  return group;
}
