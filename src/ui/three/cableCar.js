// Cable cars in 3D: their stations, towers and ropes (game/cableCar.js boxes) and the cabins going round on the
// street's live clock. The street round the player draws every cabin near enough to be seen, its neighbours' too.
import * as THREE from 'three';
import { W, streetFrame } from '../../game/world.js';
import { cableCarBoxes, cableCarsNear, cabinsAt, offLine, CABIN, CABIN_PARTS } from '../../game/cableCar.js';
import { liveTraffic } from '../traffic.js';
import { boxMeshes } from './rails.js';

const SEEN = 3; // planet tiles round the street whose cable cars show their cabins

// `style`: see rails.js boxMeshes.
export function cableCarGroup(seed, civ, rows, ground, style) {
  const group = new THREE.Group();
  if (civ === null || civ === undefined) return group;
  const boxes = cableCarBoxes(seed, civ, ground, rows);
  if (boxes.length) boxMeshes(group, boxes, rows, style);
  const lines = cableCarsNear(streetFrame(seed), SEEN);
  const count = lines.reduce((n, line) => n + line.round.cabins, 0);
  if (!count) return group;

  const parts = CABIN_PARTS.map(([forward, up, long, high, wide, colour]) => {
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshLambertMaterial(),
      count,
    );
    mesh.frustumCulled = false; // the instances move; the mesh's first bounds would soon be wrong
    let i = 0;
    for (const line of lines)
      for (let k = 0; k < line.round.cabins; k++)
        mesh.setColorAt(i++, new THREE.Color(colour === 'stripe' ? line.colour : colour));
    group.add(mesh);
    return { mesh, forward, up, size: new THREE.Vector3(long, high, wide) };
  });
  const m = new THREE.Matrix4(),
    turn = new THREE.Matrix4(),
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
        for (const p of parts) {
          m.makeTranslation(p.forward, p.up + p.size.y / 2, 0).premultiply(place);
          p.mesh.setMatrixAt(i, m.scale(p.size));
        }
        i++;
      }
    for (const p of parts) p.mesh.instanceMatrix.needsUpdate = true;
  };
  update();
  group.userData.tick = update;
  return group;
}
