import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { gen } from '../../game/world.js';
import { BIOMES, WALK_THROUGH } from '../../game/space.js';
import { streetLook } from '../../game/streetLook.js';
import { crownFit, grownPlants, groundHeights, plantStand } from '../../game/solids.js';
import { crownOf, isSmoothPlant, plantGroup } from './smoothNature.js';

const all = (list) => [...new Set(Object.values(BIOMES).flatMap((b) => b[list]))];
const [TREES, SMALL] = [all('trees'), [...all('small'), 'reeds']]; // reeds grow by water in every biome
const FAT = { baobab: 1.5 }; // trunks wider than one cube, half their width in cubes

// Calls visit(part mesh, corner) for the corners of one plant, `matrix` placing it.
function eachCorner(plant, visit) {
  const at = new THREE.Vector3(),
    m = new THREE.Matrix4();
  plantGroup([plant], { outlines: false }).children.forEach((mesh, part) => {
    mesh.getMatrixAt(0, m);
    const spots = mesh.geometry.getAttribute('position');
    for (let i = 0; i < spots.count; i++) visit(part, at.fromBufferAttribute(spots, i).applyMatrix4(m));
  });
}

describe('rounded plants on a street', () => {
  it('has a shape for every kind a street grows', () => {
    expect(TREES).toHaveLength(17);
    expect(SMALL).toHaveLength(9);
    for (const kind of [...TREES, ...SMALL]) expect(isSmoothPlant(kind), kind).toBe(true);
  });

  // Every tree of a few streets, drawn as the street draws it, against the room people need to walk past
  it('hangs no branch in the way of people and keeps trunks as thin as the ones they walk round', () => {
    const seen = new Set();
    const wrong = new Set();
    for (let n = 0; n < 8; n++) {
      const seed = `p1/planet/${3 + n},${8 + n}`;
      const look = { ...streetLook(seed), trees: TREES };
      const view = { g: gen(0, seed), seed, look };
      const groundOf = groundHeights(view);
      for (const plant of grownPlants(view, look, new Set()).plants) {
        const { kind } = plant;
        if (plant.giant || !TREES.includes(kind)) continue;
        seen.add(kind);
        const key = `${seed}:${plant.x},${plant.y}`;
        const stand = plantStand(plant, key, view.g, groundOf);
        const { s, clearTo } = stand;
        const crown = crownOf(kind);
        const matrix = new THREE.Matrix4().makeScale(s, s, s);
        eachCorner({ kind, seed: key, matrix, fit: crownFit(stand, crown) }, (part, at) => {
          if (part === 0 && crown.canLift) {
            if (Math.hypot(at.x, at.z) > s * (FAT[kind] ?? 0.5) + 1e-6) wrong.add(kind + ' trunk');
          } else if (at.y < clearTo(stand.dx + at.x, stand.dz + at.z) - 0.02)
            wrong.add(
              `${kind} crown at ${key}: ${at.y.toFixed(3)} high, ${Math.hypot(at.x, at.z).toFixed(3)} out, needs ${clearTo(stand.dx + at.x, stand.dz + at.z).toFixed(3)}`,
            );
        });
      }
    }
    expect([...seen].sort()).toEqual([...TREES].sort());
    expect([...wrong]).toEqual([]);
  });

  it('keeps low plants inside the room their cubes took', () => {
    for (const kind of SMALL) {
      expect(WALK_THROUGH.has(kind) || kind === 'bush').toBe(true);
      const plant = { kind, seed: 'x', matrix: new THREE.Matrix4(), fit: { across: 1, lift: 0 } };
      let [reach, low] = [0, 0];
      eachCorner(plant, (_part, at) => {
        reach = Math.max(reach, Math.hypot(at.x, at.z));
        low = Math.min(low, at.y);
      });
      expect(reach, kind).toBeLessThanOrEqual(1.5); // cubes run 1.5 out from the middle
      expect(low, kind).toBeGreaterThan(-0.15);
    }
  });
});
