// The ways between the sky islands and the ground in 3D (game/skyLift.js, game/skyFerry.js): the sky lifts' stations
// and ropes and the sky ports' pads, masts and terminals as fixed boxes, and their cabins and airships going to and fro
// on the street's live clock. Scenery like the islands: skyIslandGroup takes its picks off and its fog away.
import * as THREE from 'three';
import { W, H } from '../../game/world.js';
import { skyLiftBoxes, liftCabinsAt, LIFT_CABIN_PARTS } from '../../game/skyLift.js';
import { skyFerryBoxes, ferryShipsAt, AIRSHIP_PARTS } from '../../game/skyFerry.js';
import { liveTraffic } from '../traffic.js';
import { boxMeshes } from './rails.js';
import { boxesOf, fleet } from './fleet.js';

// `links`: [{ lift } or { ferry }], one for each island that has one. `style`: see fleet.js.
export function skyLinkGroup(links, style) {
  const group = new THREE.Group();
  const lifts = links.map((l) => l.lift).filter(Boolean);
  const ferries = links.map((l) => l.ferry).filter(Boolean);
  if (!lifts.length && !ferries.length) return group;
  // boxMeshes takes the street's tiles, from its middle cell's north-west corner
  const boxes = [...lifts.flatMap(skyLiftBoxes), ...ferries.flatMap(skyFerryBoxes)].map((b) => ({
    ...b,
    x: b.x + W / 2,
    z: b.z + H / 2,
  }));
  boxMeshes(group, boxes, H, style);

  const cabins =
    lifts.length && fleet(group, boxesOf(LIFT_CABIN_PARTS), lifts.length * 2, { own: 'stripe', style });
  lifts.forEach((lift, i) => [0, 1].forEach((k) => cabins.paint(i * 2 + k, lift.colour)));
  const ships =
    ferries.length && fleet(group, boxesOf(AIRSHIP_PARTS), ferries.length * 2, { own: 'stripe', style });
  ferries.forEach((ferry, i) => [0, 1].forEach((k) => ships.paint(i * 2 + k, ferry.colour)));

  const place = new THREE.Matrix4(),
    turn = new THREE.Matrix4();
  const put = (set, i, x, y, z, yaw) => {
    place.makeTranslation(x, y, z).multiply(turn.makeRotationY(-yaw));
    set.place(i, place);
  };
  const update = () => {
    const t = liveTraffic()?.t ?? 0;
    lifts.forEach((lift, i) => {
      const yaw = Math.atan2(lift.dir[1], lift.dir[0]);
      liftCabinsAt(lift, t).forEach((c, k) => put(cabins, i * 2 + k, c.x, c.y, c.z, yaw));
    });
    ferries.forEach((ferry, i) => {
      ferryShipsAt(ferry, t).forEach((s, k) => put(ships, i * 2 + k, s.x, s.y, s.z, s.yaw));
    });
    if (cabins) cabins.moved();
    if (ships) ships.moved();
  };
  update();
  group.userData.tick = update;
  return group;
}
