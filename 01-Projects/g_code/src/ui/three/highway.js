// Elevated highways in 3D: decks, parapets and pylons of the main roads and the interchange ramps
// (game/highways.js boxes, drawn through rails.js), and the vehicles on them, tilted up and down the ramps,
// from the shared live highway traffic (ui/traffic.js).
import * as THREE from 'three';
import { W } from '../../game/world.js';
import { VEHICLE_PARTS, PART_COLOURS } from '../../game/traffic.js';
import { highwayBoxes } from '../../game/highways.js';
import { highwaySpot } from '../../game/highwayTraffic.js';
import { liveTraffic } from '../traffic.js';
import { boxMeshes } from './rails.js';

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

// One InstancedMesh per vehicle part and type, as in three/traffic.js.
function vehicleMeshes(group, vehicles) {
  const meshes = [];
  for (const [type, parts] of Object.entries(VEHICLE_PARTS)) {
    const mine = vehicles.filter((v) => v.type === type);
    if (!mine.length) continue;
    for (const [forward, up, len, h, width, look] of parts) {
      const body = look === 'body';
      const mesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshLambertMaterial({ color: body ? '#ffffff' : PART_COLOURS[look] }),
        mine.length,
      );
      mesh.frustumCulled = false; // the instances move; the mesh's first bounds would soon be wrong
      if (body) mine.forEach((v, i) => mesh.setColorAt(i, new THREE.Color(v.colour)));
      const part = new THREE.Matrix4().makeScale(len, h, width).setPosition(forward, up + h / 2, 0);
      meshes.push({ mesh, vehicles: mine, part });
      group.add(mesh);
    }
  }
  return meshes;
}

export function highwayGroup(view, rows, ground) {
  const group = new THREE.Group();
  const live = liveTraffic();
  const hw = live?.highway.hw;
  if (!hw || (!hw.lanes.length && !hw.ramps.length)) return group;
  boxMeshes(group, highwayBoxes(hw, view.g, view.seed, ground), rows);
  const meshes = vehicleMeshes(group, live.highway.vehicles);
  const place = new THREE.Matrix4(),
    turn = new THREE.Matrix4(),
    tilt = new THREE.Matrix4(),
    m = new THREE.Matrix4();
  const update = () => {
    liveTraffic(); // moves the shared traffic on
    for (const { mesh, vehicles, part } of meshes) {
      vehicles.forEach((v, i) => {
        if (v.off) return mesh.setMatrixAt(i, HIDDEN);
        const p = highwaySpot(v);
        place.makeTranslation(p.x - W / 2, ground + p.h, p.y - rows / 2);
        turn.makeRotationY(-p.yaw);
        tilt.makeRotationZ(p.pitch);
        mesh.setMatrixAt(i, m.multiplyMatrices(place, turn).multiply(tilt).multiply(part));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
  update();
  group.userData.tick = update;
  return group;
}
