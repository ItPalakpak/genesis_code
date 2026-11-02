// Passers-by in 3D: the same block figure as the characters (game/figure.js), one InstancedMesh per figure part for
// the whole crowd, posed each frame from the shared live crowd (ui/traffic.js). Legs and arms swing while walking.
// Nothing here can be clicked: no userData.pick, so clicks pass through to the street below.
import * as THREE from 'three';
import { W, NAMES } from '../../game/world.js';
import { GROUND } from '../../game/space.js';
import { KERB_H } from '../../game/roads.js';
import { spotOf } from '../../game/crowd.js';
import { FIGURE_PARTS, PIVOT_Y, STREET_FIGURE_SIZE, figureColours, limbSwing } from '../../game/figure.js';
import { lookOf } from '../../game/pixelPatterns.js';
import { liveTraffic } from '../traffic.js';

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

export function crowdGroup(rows, liftOf = null) {
  const group = new THREE.Group();
  group.userData.keepSolid = true; // stays solid in the underground view
  const live = liveTraffic();
  if (!live || !live.crowd.people.length) return group;
  const { people } = live.crowd;
  const colours = people.map((p) => figureColours(lookOf(String(p.id), p.shirt)));
  const parts = FIGURE_PARTS.map((part) => {
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshLambertMaterial(),
      people.length,
    );
    mesh.frustumCulled = false; // the instances move; the mesh's first bounds would soon be wrong
    colours.forEach((c, i) => mesh.setColorAt(i, new THREE.Color(c[part.role])));
    group.add(mesh);
    const local = new THREE.Matrix4().makeScale(...part.size);
    local.setPosition(part.at[0], part.at[1] - (part.pivot ? PIVOT_Y[part.pivot] : 0), part.at[2]);
    return { part, mesh, local };
  });
  const body = new THREE.Matrix4(),
    limb = new THREE.Matrix4(),
    m = new THREE.Matrix4();
  const scale = new THREE.Matrix4().makeScale(STREET_FIGURE_SIZE, STREET_FIGURE_SIZE, STREET_FIGURE_SIZE);

  const update = () => {
    const { crowd, t } = liveTraffic() ?? live;
    crowd.people.forEach((p, i) => {
      if (p.off) {
        for (const { mesh } of parts) mesh.setMatrixAt(i, HIDDEN);
        return;
      }
      const { x, y } = spotOf(crowd, p);
      const cell = crowd.g[Math.floor(y) * W + Math.floor(x)];
      const up = cell?.n === NAMES.road ? 0 : KERB_H; // on the kerb, or down on the road while crossing
      // the figure faces +z; its map heading (x east, y south) is p.face
      body
        .makeRotationY(Math.atan2(Math.cos(p.face), Math.sin(p.face)))
        .setPosition(x - W / 2, GROUND + up + (liftOf?.(x, y) ?? 0), y - rows / 2)
        .multiply(scale);
      for (const { part, mesh, local } of parts) {
        if (!part.pivot) {
          mesh.setMatrixAt(i, m.multiplyMatrices(body, local));
          continue;
        }
        const swing = limbSwing(t + (p.id % 100) / 37, part.side, part.pivot, p.walking ? 1 : 0);
        limb.makeRotationX(swing).setPosition(0, PIVOT_Y[part.pivot], 0);
        mesh.setMatrixAt(i, m.multiplyMatrices(body, limb).multiply(local));
      }
    });
    for (const { mesh } of parts) mesh.instanceMatrix.needsUpdate = true;
  };
  update();
  group.userData.tick = update;
  return group;
}
