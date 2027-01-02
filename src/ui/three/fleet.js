// Many vehicles of one model drawn together, in either art style: one InstancedMesh per box in the block style, or per
// kind of surface in the smooth one (smoothVehicles.js). Used for cars, trains, planes, ships, flying cars and cabins.
import * as THREE from 'three';
import { LAMP_GLASS } from '../../game/pixelPatterns.js';
import { GLOW, LAMP, smoothModel } from './smoothVehicles.js';
import { merged } from './shapes.js';
import { outlineOf, toon, vivid } from './toon.js';
import { lampLight } from './windows.js';
import { paintMaterial } from './detail.js';

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const LINE = 0.01; // outline width, blocks

const blockSurfaces = (boxes, own, glow) =>
  boxes.map((b) => ({
    geometry: new THREE.BoxGeometry(b.l, b.h, b.w).translate(b.x, b.y, b.z),
    material:
      b.c === GLOW
        ? new THREE.MeshBasicMaterial({ color: glow })
        : new THREE.MeshLambertMaterial({ color: b.c === own ? '#ffffff' : b.c }),
    paints: b.c === own,
  }));

const MATERIALS = {
  paint: () => paintMaterial(toon()),
  fixed: () => toon({ vertexColors: true }),
  [LAMP]: () => lampLight(toon({ color: LAMP_GLASS })),
  [GLOW]: (glow) => new THREE.MeshBasicMaterial({ color: glow }),
};
const smoothSurfaces = (boxes, own, glow, far) =>
  Object.entries(smoothModel(boxes, own, far)).map(([kind, geometry]) => ({
    geometry,
    material: MATERIALS[kind](glow),
    paints: kind === 'paint',
    isLined: kind === 'paint' || kind === 'fixed',
  }));

// The whole model in one, for its outline.
function silhouette(surfaces) {
  const shapes = surfaces
    .filter((s) => s.isLined)
    .map(({ geometry }) => {
      const bare = geometry.clone();
      for (const name of Object.keys(bare.attributes))
        if (name !== 'position' && name !== 'normal') bare.deleteAttribute(name);
      return bare;
    });
  return merged(shapes);
}

// `boxes`: { x, y, z (middle), l, h, w, c, shape? } in the model's own frame, x forward; `own` is the colour name each
// vehicle has its own of (see `paint`); `glow` the colour of GLOW boxes. `style`: { smooth, outlines }; without outlines they are far off, and simpler.
export function fleet(group, boxes, room, { own = null, glow = '#ffffff', style = {} } = {}) {
  const { smooth = false, outlines = false } = style;
  const surfaces = (smooth ? smoothSurfaces : blockSurfaces)(boxes, own, glow, !outlines);
  const meshes = surfaces.map(({ geometry, material }) => new THREE.InstancedMesh(geometry, material, room));
  const all = [...meshes];
  if (smooth && outlines) {
    const shape = new THREE.InstancedMesh(silhouette(surfaces), undefined, room);
    shape.instanceMatrix = meshes[0].instanceMatrix;
    all.push(outlineOf(shape, LINE));
  }
  for (const mesh of all) mesh.frustumCulled = false; // the instances move; the first bounds would soon be wrong
  for (const mesh of meshes) for (let i = 0; i < room; i++) mesh.setMatrixAt(i, HIDDEN);
  group.add(...all);
  const colour = new THREE.Color();
  const painted = meshes.filter((_, k) => surfaces[k].paints);
  return {
    // Puts vehicle i where `matrix` says; without one it is hidden.
    place(i, matrix) {
      for (const mesh of meshes) mesh.setMatrixAt(i, matrix ?? HIDDEN);
    },
    paint(i, c) {
      for (const mesh of painted) mesh.setColorAt(i, smooth ? vivid(c) : colour.set(c));
    },
    // Draws only the first n.
    show(n) {
      for (const mesh of all) mesh.count = n;
    },
    // Call after moving or painting any.
    moved() {
      for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
      for (const mesh of painted) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
  };
}

// The game's road, sky and cabin parts, [forward, up from the ground, length, height, width, look, shape?], as boxes.
export const boxesOf = (parts, colours = {}) =>
  parts.map(([x, up, l, h, w, look, shape]) => ({
    x, y: up + h / 2, z: 0, l, h, w, c: colours[look] ?? look, shape,
  })); // prettier-ignore
