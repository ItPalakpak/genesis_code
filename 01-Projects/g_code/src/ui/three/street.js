// Street layer in 3D: every tile is a column of unit blocks, drawn as one InstancedMesh so ~3,000 blocks stay cheap.
import * as THREE from 'three';
import { NAMES } from '../../game/world.js';
import { streetColumns, tileToWorld } from '../../game/space.js';

const SHADE_BELOW_TOP = 0.78; // blocks under the top one are darker, so the ground reads as layers

export function buildStreet(view, seed) {
  const cols = streetColumns(view.g, seed);
  const count = cols.reduce((n, c) => n + c.h, 0);
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshLambertMaterial(),
    count,
  );
  const m = new THREE.Matrix4();
  const colour = new THREE.Color();
  let i = 0;
  for (const col of cols) {
    const p = tileToWorld(col.x, col.y);
    for (let level = 0; level < col.h; level++) {
      m.makeTranslation(p.x, level + 0.5, p.z);
      mesh.setMatrixAt(i, m);
      colour.set(col.c);
      if (level < col.h - 1 && col.n !== NAMES.bld) colour.multiplyScalar(SHADE_BELOW_TOP);
      mesh.setColorAt(i, colour);
      i++;
    }
  }
  const group = new THREE.Group();
  group.add(mesh);
  return group;
}
