// Passers-by in 3D: the same figure as the characters (people.js), one InstancedMesh per figure part for
// those who started out in one cell, wherever they have walked since, posed each frame from the live crowds (ui/traffic.js).
// Nothing here can be clicked: no userData.pick, so clicks pass through to the street below.
import * as THREE from 'three';
import { W, NAMES } from '../../game/world.js';
import { GROUND } from '../../game/space.js';
import { KERB_H } from '../../game/roads.js';
import { spotOf } from '../../game/crowd.js';
import { STREET_FIGURE_SIZE, figureColours, hairstyleOf, limbSwing } from '../../game/figure.js';
import { poseFor } from '../../game/poses.js';
import { lookOf } from '../../game/pixelPatterns.js';
import { liveTraffic } from '../traffic.js';
import { peopleMeshes } from './people.js';

// How someone holds themselves who has stopped for a while (game/crowd.js PAUSES).
const standing = ({ kind, left, length }, t) =>
  poseFor({ act: { kind: 'idle', phase: kind }, share: 1 - left / length, t });

// `people`: who to draw. `landOf(crowd)`: where the crowd someone is in now is drawn, as { place, liftOf }: the middle of its cell in the
// scene and how high its roads ride at (x, y), or null while it is not out.
export function crowdGroup(people, landOf, smooth) {
  const looks = people.map((p) => ({
    colours: figureColours(lookOf(String(p.id), p.shirt)),
    hair: hairstyleOf(String(p.id)),
  }));
  const meshes = peopleMeshes(looks, { smooth, outlines: true });
  const { group } = meshes;
  group.userData.keepSolid = true; // stays solid in the underground view
  // the figures move: where they all are now says whether any is in view
  const room = new THREE.Box3();
  const bounds = new THREE.Sphere();
  const at = new THREE.Vector3();
  for (const mesh of group.children) mesh.boundingSphere = bounds;
  const body = new THREE.Matrix4();
  const lean = new THREE.Matrix4();
  const scale = new THREE.Matrix4().makeScale(STREET_FIGURE_SIZE, STREET_FIGURE_SIZE, STREET_FIGURE_SIZE);

  const update = () => {
    const t = liveTraffic()?.t ?? 0;
    room.makeEmpty();
    people.forEach((p, i) => {
      const { crowd } = p;
      const land = landOf(crowd);
      if (!land) return meshes.place(i, null);
      const { place, liftOf } = land;
      const { x, y, dir } = spotOf(crowd, p);
      const face = p.face ?? Math.atan2(dir[1], dir[0]); // none before their first step
      const cell = crowd.g[Math.floor(y) * W + Math.floor(x)];
      const own = t + (p.id % 100) / 37; // so they don't all move in step
      const pose = p.pause && !p.walking ? standing(p.pause, own) : null;
      const up = cell?.n === NAMES.road ? 0 : KERB_H; // on the kerb, or down on the road while crossing
      // the figure faces +z; its map heading (x east, y south) is `face`
      body
        .makeRotationY(Math.atan2(Math.cos(face), Math.sin(face)) + (pose?.twist ?? 0))
        .setPosition(
          place.x + x - W / 2,
          place.y + GROUND + up + (liftOf?.(x, y) ?? 0),
          place.z + y - crowd.rows / 2,
        )
        .multiply(scale);
      room.expandByPoint(at.setFromMatrixPosition(body));
      if (pose?.pitch) body.multiply(lean.makeRotationX(pose.pitch));
      meshes.place(i, body, (pivot, side) => {
        if (!pose) return limbSwing(own, side, pivot, p.walking ? 1 : 0);
        const [left, right] = pivot === 'arm' ? pose.arms : pose.legs;
        return (pivot === 'arm' ? side > 0 : side < 0) ? left : right; // see FIGURE_PARTS
      });
    });
    room.getBoundingSphere(bounds).radius += 1; // a figure's own size, and more
    meshes.placed();
  };
  update();
  group.userData.tick = update;
  return group;
}
