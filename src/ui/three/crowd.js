// Passers-by in 3D: the same figure as the characters (people.js), one InstancedMesh per figure part for
// the whole crowd, posed each frame from the shared live crowd (ui/traffic.js). Legs and arms swing while walking.
// Nothing here can be clicked: no userData.pick, so clicks pass through to the street below.
import * as THREE from 'three';
import { W, NAMES } from '../../game/world.js';
import { GROUND } from '../../game/space.js';
import { KERB_H } from '../../game/roads.js';
import { spotOf } from '../../game/crowd.js';
import { STREET_FIGURE_SIZE, figureColours, hairstyleOf, limbSwing } from '../../game/figure.js';
import { lookOf } from '../../game/pixelPatterns.js';
import { liveTraffic } from '../traffic.js';
import { peopleMeshes } from './people.js';

export function crowdGroup(rows, liftOf = null, smooth = false) {
  const live = liveTraffic();
  if (!live || !live.crowd.people.length) return new THREE.Group();
  const looks = live.crowd.people.map((p) => ({
    colours: figureColours(lookOf(String(p.id), p.shirt)),
    hair: hairstyleOf(String(p.id)),
  }));
  const meshes = peopleMeshes(looks, { smooth, outlines: true });
  const { group } = meshes;
  group.userData.keepSolid = true; // stays solid in the underground view
  for (const mesh of group.children) mesh.frustumCulled = false; // the instances move; the first bounds would soon be wrong
  const body = new THREE.Matrix4();
  const scale = new THREE.Matrix4().makeScale(STREET_FIGURE_SIZE, STREET_FIGURE_SIZE, STREET_FIGURE_SIZE);

  const update = () => {
    const { crowd, t } = liveTraffic() ?? live;
    crowd.people.forEach((p, i) => {
      if (p.off) return meshes.place(i, null);
      const { x, y } = spotOf(crowd, p);
      const cell = crowd.g[Math.floor(y) * W + Math.floor(x)];
      const up = cell?.n === NAMES.road ? 0 : KERB_H; // on the kerb, or down on the road while crossing
      // the figure faces +z; its map heading (x east, y south) is p.face
      body
        .makeRotationY(Math.atan2(Math.cos(p.face), Math.sin(p.face)))
        .setPosition(x - W / 2, GROUND + up + (liftOf?.(x, y) ?? 0), y - rows / 2)
        .multiply(scale);
      meshes.place(i, body, (pivot, side) =>
        limbSwing(t + (p.id % 100) / 37, side, pivot, p.walking ? 1 : 0),
      );
    });
    meshes.placed();
  };
  update();
  group.userData.tick = update;
  return group;
}
