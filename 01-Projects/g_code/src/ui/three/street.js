// Street layer in 3D: every tile is a column of unit blocks with pixel-art faces. The street's biome decides its
// trees and the land round the city (hills, lakes, mountains, snow), and the colour of the sky.
import * as THREE from 'three';
import { NAMES, W, H } from '../../game/world.js';
import {
  streetColumns,
  streetHeight,
  tileToWorld,
  streetBiome,
  streetPlants,
  streetLandscape,
  BIOMES,
} from '../../game/space.js';
import { SOIL, tileVariant } from '../../game/pixelPatterns.js';
import { blockSet, addPlant } from './blocks.js';
import { daylight } from './env.js';

const UP = new THREE.Vector3(0, 1, 0);

const PLANT_CUBE = 1 / 3; // plant cubes are a third of a tile, so a tree fits on its tile

// Trees, bushes and flowers on the park tiles, standing on top of each tile's column.
function addPlants(blocks, view, seed) {
  for (const plant of streetPlants(view.g, seed)) {
    const p = tileToWorld(plant.x, plant.y);
    const ground = streetHeight(view.g[plant.y * W + plant.x], plant.x, plant.y, seed);
    const place = (x, y, z, m) =>
      m
        .makeScale(PLANT_CUBE, PLANT_CUBE, PLANT_CUBE)
        .setPosition(p.x + x * PLANT_CUBE, ground + (y + 0.5) * PLANT_CUBE, p.z + z * PLANT_CUBE);
    addPlant(blocks, plant.kind, seed + ':' + plant.x + ',' + plant.y, place, { x: plant.x, y: plant.y });
  }
}

// The land round the city: columns outside the map, earth under the top block, rock under mountains.
// It is scenery, not part of the map, so clicking it picks nothing.
function addLandscape(blocks, seed) {
  const m = new THREE.Matrix4();
  for (const cell of streetLandscape(seed)) {
    const x = cell.gx - W / 2 + 0.5;
    const z = cell.gy - H / 2 + 0.5;
    const variant = Math.abs(cell.gx * 7 + cell.gy * 13) % 3;
    for (let level = 0; level < cell.h; level++) {
      const top = level === cell.h - 1;
      const rocky = cell.h >= 6; // mountains are rock inside; hills are earth
      const name = top ? cell.n : rocky ? NAMES.mtn : SOIL;
      const colour = top ? cell.c : rocky ? cell.rock : '';
      blocks.add(name, colour, variant, m.makeTranslation(x, level + 0.5, z), null);
    }
  }
}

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
  addPlants(blocks, view, seed);
  addLandscape(blocks, seed);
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
      background: BIOMES[streetBiome(seed)].sky,
      fog: [55, 110], // far enough to see the mountains, close enough to fade the edge of the world
      camera: [0, 26, 30],
      target: [0, 2, 0],
      distance: [8, 80],
      maxPolar: Math.PI * 0.47, // never look from under the ground
      spin: 0,
    },
  };
}
