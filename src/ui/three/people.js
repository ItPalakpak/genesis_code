// How a person is drawn in either art style: their parts, materials and colours; and a crowd of them drawn together,
// one InstancedMesh per part.
import * as THREE from 'three';
import { FIGURE_PARTS, PIVOT_Y } from '../../game/figure.js';
import { FIGURE_LINE, figureMaterial, figureShapes } from './smoothFigure.js';
import { outlineOf, vivid } from './toon.js';

// { name, role, pivot, side, hair, geometry, lined }: each shape sits where it belongs from its joint, or from the feet.
let boxes = null;
export const personParts = (smooth) =>
  smooth
    ? figureShapes()
    : (boxes ??= FIGURE_PARTS.map(({ size, at: [x, y, z], ...part }) => ({
        ...part,
        geometry: new THREE.BoxGeometry(...size).translate(x, y - (part.pivot ? PIVOT_Y[part.pivot] : 0), z),
      })));

export const personMaterial = (smooth, role) =>
  smooth ? figureMaterial(role) : new THREE.MeshLambertMaterial();

export const personColour = (smooth, colour) => (smooth ? vivid(colour) : new THREE.Color(colour));

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const limb = new THREE.Matrix4(),
  placed = new THREE.Matrix4();

// `people`: { colours, hair } each. `place(i, body, swingOf)` puts one of them where `body` says, each arm and leg
// turned by swingOf(pivot, side); a null body hides them. Call `placed()` after moving anyone. `pickOf(i)` (optional):
// what a click on them gives.
export function peopleMeshes(people, { smooth, outlines = false, pickOf = null }) {
  const group = new THREE.Group();
  const everyone = people.map((_, i) => i);
  const drawn = personParts(smooth).map((part) => {
    const wearers = part.hair ? everyone.filter((i) => people[i].hair === part.hair) : everyone;
    const mesh = new THREE.InstancedMesh(part.geometry, personMaterial(smooth, part.role), wearers.length);
    wearers.forEach((i, at) => mesh.setColorAt(at, personColour(smooth, people[i].colours[part.role])));
    if (pickOf) mesh.userData.pick = (hit) => pickOf(wearers[hit.instanceId]);
    group.add(mesh);
    if (smooth && outlines && part.lined) group.add(outlineOf(mesh, FIGURE_LINE));
    return { part, mesh, slotOf: new Map(wearers.map((i, at) => [i, at])) };
  });
  return {
    group,
    place(i, body, swingOf) {
      for (const { part, mesh, slotOf } of drawn) {
        const slot = slotOf.get(i);
        if (slot === undefined) continue; // another hairstyle
        if (!body) mesh.setMatrixAt(slot, HIDDEN);
        else if (!part.pivot) mesh.setMatrixAt(slot, body);
        else {
          limb.makeRotationX(swingOf(part.pivot, part.side)).setPosition(0, PIVOT_Y[part.pivot], 0);
          mesh.setMatrixAt(slot, placed.multiplyMatrices(body, limb));
        }
      }
    },
    placed() {
      for (const { mesh } of drawn) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
