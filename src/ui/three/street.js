// Street layer in 3D: every tile is a column of unit blocks with pixel-art faces, under a blue sky.
import * as THREE from 'three';
import { NAMES, W } from '../../game/world.js';
import { streetColumns, streetHeight, tileToWorld } from '../../game/space.js';
import { SOIL, tileVariant } from '../../game/pixelPatterns.js';
import { blockSet } from './blocks.js';
import { daylight } from './env.js';

const SKY = 0x9fc6e8;
const UP = new THREE.Vector3(0, 1, 0);

export function buildStreet(view, seed) {
  const blocks = blockSet();
  const m = new THREE.Matrix4();
  for (const col of streetColumns(view.g, seed)) {
    const p = tileToWorld(col.x, col.y);
    const variant = tileVariant(col.x, col.y);
    const tile = { x: col.x, y: col.y };
    for (let level = 0; level < col.h; level++) {
      const isTile = level === col.h - 1 || col.n === NAMES.bld; // every floor of a building has windows
      m.makeTranslation(p.x, level + 0.5, p.z);
      blocks.add(isTile ? col.n : SOIL, isTile ? col.c : '', variant, m, tile);
    }
  }
  const world = blocks.build();
  world.add(daylight());
  return {
    world,
    // Where a character on tile (x, y) stands, and which way is up there.
    stand(x, y) {
      const p = tileToWorld(x, y);
      return { at: new THREE.Vector3(p.x, streetHeight(view.g[y * W + x], x, y, seed), p.z), up: UP };
    },
    size: 1, // characters are one block wide
    look: {
      background: SKY,
      fog: [45, 90],
      camera: [0, 26, 30],
      target: [0, 2, 0],
      distance: [8, 70],
      maxPolar: Math.PI * 0.47, // never look from under the ground
      spin: 0,
    },
  };
}
