import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CROPS, fieldBoxes } from '../../game/fields.js';
import { featureCubes } from '../../game/structures.js';
import { cropGroup, featureGroup } from './smoothPark.js';

const TILE = { x: 0, y: 0 };
// The room all of a group's first instances take up together
function roomOf(group) {
  const room = new THREE.Box3(),
    m = new THREE.Matrix4();
  for (const mesh of group.children) {
    mesh.getMatrixAt(0, m);
    mesh.geometry.computeBoundingBox();
    room.union(mesh.geometry.boundingBox.clone().applyMatrix4(m));
  }
  return room;
}

describe('crops and park things in the smooth style', () => {
  it('has a shape for every box of every crop, inside that box', () => {
    for (const crop of Object.keys(CROPS))
      for (const b of fieldBoxes(crop, 'x')) {
        const room = roomOf(cropGroup([{ ...b, x: 0, y: 0, z: 0, w: 1, h: 1, d: 1, tile: TILE }], { outlines: false })); // prettier-ignore
        const { min, max } = room;
        for (const [low, high] of [
          [min.x, max.x],
          [min.z, max.z],
        ]) {
          expect(low, `${crop} ${b.shape}`).toBeGreaterThanOrEqual(-0.55);
          expect(high, `${crop} ${b.shape}`).toBeLessThanOrEqual(0.55);
        }
        expect(max.y, `${crop} ${b.shape}`).toBeLessThanOrEqual(1.05);
      }
  });

  it('keeps park things and camps inside the cubes people walk round', () => {
    for (const [kind, turn] of ['lamp', 'bench', 'fountain', 'crate', 'campfire']
      .map((k) => [k, 0])
      .concat(
        [0, 1, 2, 3].flatMap((t) => [
          ['tent', t],
          ['log', t],
        ]),
      )) {
      // prettier-ignore
      const cubes = featureCubes({ x: 0, y: 0, kind, turn });
      const span = (axis, way) =>
        Math[way < 0 ? 'min' : 'max'](...cubes.map((c) => c[axis] + (way * c.s) / 2));
      const { min, max } = roomOf(featureGroup([{ kind, turn, cloth: '#c8a878', x: 0.5, y: 0, z: 0.5, tile: TILE }], { outlines: false, water: '#3668a8' })); // prettier-ignore
      expect(min.x, kind).toBeGreaterThanOrEqual(span('x', -1) - 0.01);
      expect(max.x, kind).toBeLessThanOrEqual(span('x', 1) + 0.01);
      expect(min.z, kind).toBeGreaterThanOrEqual(span('z', -1) - 0.01);
      expect(max.z, kind).toBeLessThanOrEqual(span('z', 1) + 0.01);
      expect(max.y, kind).toBeLessThanOrEqual(Math.max(...cubes.map((c) => c.y + c.s)) + 0.01);
    }
  });
});
