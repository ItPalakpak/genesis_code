// Flying cars in 3D: one InstancedMesh per part of each flying vehicle type, from the shared live sky traffic
// (ui/traffic.js). The lift field under each hull glows (unlit), and the cars bob a little as they hover.
import * as THREE from 'three';
import { W } from '../../game/world.js';
import { SKY_PARTS, SKY_COLOURS, skyStreetSpot } from '../../game/skyTraffic.js';
import { liveTraffic } from '../traffic.js';

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const BOB = 0.04; // blocks
const BOB_SPEED = 2.2; // radians a second

export function skyGroup(rows, ground) {
  const group = new THREE.Group();
  const live = liveTraffic();
  const sky = live?.sky;
  if (!sky?.vehicles.length) return group;
  const meshes = [];
  for (const [type, parts] of Object.entries(SKY_PARTS)) {
    const mine = sky.vehicles.filter((v) => v.type === type);
    if (!mine.length) continue;
    for (const [forward, up, len, h, width, look] of parts) {
      const material =
        look === 'glow'
          ? new THREE.MeshBasicMaterial({ color: SKY_COLOURS.glow })
          : new THREE.MeshLambertMaterial({ color: look === 'body' ? '#ffffff' : SKY_COLOURS[look] });
      const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, mine.length);
      mesh.frustumCulled = false; // the instances move; the mesh's first bounds would soon be wrong
      if (look === 'body') mine.forEach((v, i) => mesh.setColorAt(i, new THREE.Color(v.colour)));
      const part = new THREE.Matrix4().makeScale(len, h, width).setPosition(forward, up + h / 2, 0);
      meshes.push({ mesh, vehicles: mine, part });
      group.add(mesh);
    }
  }
  const place = new THREE.Matrix4(),
    turn = new THREE.Matrix4(),
    m = new THREE.Matrix4();
  const update = () => {
    const { t } = liveTraffic() ?? live;
    for (const { mesh, vehicles, part } of meshes) {
      vehicles.forEach((v, i) => {
        if (v.off) return mesh.setMatrixAt(i, HIDDEN);
        const p = skyStreetSpot(sky, v);
        const bob = BOB * Math.sin(t * BOB_SPEED + (v.id % 97));
        place.makeTranslation(p.x - W / 2, ground + p.h + bob, p.y - rows / 2);
        turn.makeRotationY(-p.yaw);
        mesh.setMatrixAt(i, m.multiplyMatrices(place, turn).multiply(part));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
  update();
  group.userData.tick = update;
  return group;
}
