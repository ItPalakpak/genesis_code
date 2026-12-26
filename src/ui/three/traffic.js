// Street traffic in 3D: every vehicle part of a type is one InstancedMesh (a few dozen draw calls for the whole
// street), moved each frame from the shared live traffic (ui/traffic.js). Traffic light bulbs are one more
// InstancedMesh: the bulb a signal shows glows in its colour, the others are dark glass.
// Nothing here can be clicked: no userData.pick, so clicks pass through to the road below.
import * as THREE from 'three';
import { W } from '../../game/world.js';
import { GROUND } from '../../game/space.js';
import { VEHICLE_PARTS, PART_COLOURS, signalAt, streetSpot } from '../../game/traffic.js';
import { SIGNALS } from '../../game/roads.js';
import { liveTraffic } from '../traffic.js';

const UNLIT = new THREE.Color('#2a2a2e');
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const LIT = SIGNALS.map((c) => new THREE.Color(c));
const SHOWN = { red: 0, amber: 1, green: 2 }; // which bulb (top to bottom) each signal lights

// One InstancedMesh per part of each vehicle type, as many instances as there are vehicles of that type.
function vehicleMeshes(group, traffic) {
  const meshes = [];
  for (const [type, parts] of Object.entries(VEHICLE_PARTS)) {
    const vehicles = traffic.vehicles.filter((v) => v.type === type);
    if (!vehicles.length) continue;
    for (const [forward, up, len, h, width, look] of parts) {
      const body = look === 'body';
      const mesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshLambertMaterial({ color: body ? '#ffffff' : PART_COLOURS[look] }),
        vehicles.length,
      );
      mesh.frustumCulled = false; // the instances move; the mesh's first bounds would soon be wrong
      if (body) vehicles.forEach((v, i) => mesh.setColorAt(i, new THREE.Color(v.colour)));
      const part = new THREE.Matrix4().makeScale(len, h, width).setPosition(forward, up + h / 2, 0);
      meshes.push({ mesh, vehicles, part });
      group.add(mesh);
    }
  }
  return meshes;
}

function bulbMesh(group, lights, rows) {
  const count = lights.length * 3;
  if (!count) return null;
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), count);
  const m = new THREE.Matrix4();
  lights.forEach((light, i) =>
    light.bulbs.forEach((b, k) => {
      m.makeScale(light.s, light.s, light.s).setPosition(b.x - W / 2, GROUND + b.y, b.z - rows / 2);
      mesh.setMatrixAt(i * 3 + k, m);
      mesh.setColorAt(i * 3 + k, UNLIT);
    }),
  );
  group.add(mesh);
  return mesh;
}

// `lights` are the street's live traffic lights (game/roads.js with { live: true }); rows = the map's height;
// `liftOf(x, y)` = how high the road rides at a street point (game/mountainRoutes.js roadHeightAt), or null.
export function trafficGroup(lights, rows, liftOf = null) {
  const group = new THREE.Group();
  group.userData.keepSolid = true; // stays solid in the underground view
  const live = liveTraffic();
  if (!live) return group;
  const meshes = vehicleMeshes(group, live.traffic);
  const bulbs = bulbMesh(group, lights, rows);
  const place = new THREE.Matrix4(),
    turn = new THREE.Matrix4(),
    m = new THREE.Matrix4();

  const update = () => {
    const { traffic, t } = liveTraffic() ?? live;
    for (const { mesh, vehicles, part } of meshes) {
      vehicles.forEach((v, i) => {
        if (v.off) {
          mesh.setMatrixAt(i, HIDDEN); // driven off the street for now
          return;
        }
        const { x, y } = streetSpot(traffic, v); // in a neighbouring street too
        place.makeTranslation(x - W / 2, GROUND + (liftOf?.(x, y) ?? 0), y - rows / 2); // up a mountain's terraces
        turn.makeRotationY(-v.face); // map heading (x east, y south) → turn about the up axis
        mesh.setMatrixAt(i, m.multiplyMatrices(place, turn).multiply(part));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (bulbs) {
      lights.forEach((light, i) => {
        const on = SHOWN[signalAt(light.offset, t)[light.axis]];
        for (let k = 0; k < 3; k++) bulbs.setColorAt(i * 3 + k, k === on ? LIT[k] : UNLIT);
      });
      bulbs.instanceColor.needsUpdate = true;
    }
  };
  update();
  group.userData.tick = update;
  return group;
}
