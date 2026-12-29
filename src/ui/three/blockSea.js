// The sea, lava and canals of the block style: a flat sheet of water between the block columns, with ripples and foam in the size of
// the blocks' own pixels. It rises and falls with the tide but does not roll. Frozen seas stay blocks.
import * as THREE from 'three';
import { W } from '../../game/world.js';
import { CORNERS_A_STEP, sheet, swellSheet, tilePicked } from './smoothStreet.js';
import { LAVA_EDGE, WATER_EDGE } from './toon.js';
import { BLOCK_WAVES } from './waves.js';

function blockSeaMaterial({ water, liquid }) {
  const material = new THREE.MeshLambertMaterial({ color: water });
  const { foam } = liquid === 'lava' ? LAVA_EDGE : WATER_EDGE;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, BLOCK_WAVES.uniforms, { uFoam: { value: new THREE.Color(foam) } });
    shader.vertexShader =
      BLOCK_WAVES.vertexDeclare +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n  ${BLOCK_WAVES.vertex}`,
      );
    shader.fragmentShader =
      BLOCK_WAVES.fragmentDeclare +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>\n  ${BLOCK_WAVES.fragment}`,
      );
  };
  material.customProgramCacheKey = () => 'block sea';
  return material;
}

const UP = [0, 1, 0];

// `terrain`: game/streetTerrain.js, asked only for its water; the rest as in smoothStreetGround. Made in steps; returns a mesh, or
// null where there is no water.
export function* blockSea(terrain, look, rows, streets) {
  const water = sheet();
  const swell = swellSheet(terrain);
  const tiles = []; // the tile under every two triangles
  for (const t of terrain.softTiles(streets)) {
    if (!t.water) continue;
    const corners = [0, 1, 2, 3].map((k) => [t.x + (k % 2), t.y + (k >> 1)]);
    const place = ([x, y]) => water.corner(x - W / 2, t.top, y - rows / 2, UP, [0, terrain.tidalIn(t, x, y)]);
    water.grid(corners.map(place)[0], 1);
    swell.add(t, corners);
    tiles.push(tilePicked(t, rows));
    if (tiles.length % (CORNERS_A_STEP / 4) === 0) yield;
  }
  if (!tiles.length) return null;
  const geometry = water.geometry('bed', 2);
  swell.dress(geometry);
  const mesh = new THREE.Mesh(geometry, blockSeaMaterial(look));
  mesh.userData.pick = (hit) => tiles[hit.faceIndex >> 1];
  return mesh;
}
