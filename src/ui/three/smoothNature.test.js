import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { gen } from '../../game/world.js';
import { streetLook } from '../../game/streetLook.js';
import { crownFit, grownPlants, groundHeights, plantStand } from '../../game/solids.js';
import { crownOf, isSmoothTree, treeGroup } from './smoothNature.js';

// Every rounded tree of a few streets, drawn as the street draws it, against the room people need to walk past.
describe('rounded trees on a street', () => {
  const KINDS = ['oak', 'cherry', 'jungle', 'pine', 'snowpine', 'palm', 'cactus'];
  it('has a shape for the seven kinds', () => {
    for (const kind of KINDS) expect(isSmoothTree(kind)).toBe(true);
    expect(isSmoothTree('willow')).toBe(false);
  });

  it('hangs no branch in the way of people and keeps trunks as thin as the ones they walk round', () => {
    const at = new THREE.Vector3(),
      m = new THREE.Matrix4();
    const seen = new Set();
    let low = 0,
      thick = 0;
    for (let n = 0; n < 6; n++) {
      const seed = `p1/planet/${3 + n},${8 + n}`;
      const look = { ...streetLook(seed), trees: KINDS };
      const view = { g: gen(0, seed), seed, look };
      const groundOf = groundHeights(view);
      for (const plant of grownPlants(view, look, new Set()).plants) {
        if (plant.giant || !isSmoothTree(plant.kind)) continue;
        seen.add(plant.kind);
        const key = `${seed}:${plant.x},${plant.y}`;
        const stand = plantStand(plant, key, view.g, groundOf);
        const { s, clearTo } = stand;
        const tree = { kind: plant.kind, seed: key, matrix: new THREE.Matrix4().makeScale(s, s, s), fit: crownFit(stand, crownOf(plant.kind)) }; // prettier-ignore
        treeGroup([tree], { outlines: false }).children.forEach((mesh, part) => {
          mesh.getMatrixAt(0, m);
          const spots = mesh.geometry.getAttribute('position');
          const isTrunk = part === 0 && crownOf(plant.kind).canLift;
          for (let i = 0; i < spots.count; i += 3) {
            at.fromBufferAttribute(spots, i).applyMatrix4(m);
            if (isTrunk) thick += Math.hypot(at.x, at.z) > s / 2 + 1e-6;
            else low += at.y < clearTo(stand.dx + at.x, stand.dz + at.z) - 0.02;
          }
        });
      }
    }
    expect(seen.size).toBe(KINDS.length);
    expect(low).toBe(0);
    expect(thick).toBe(0);
  });
});
