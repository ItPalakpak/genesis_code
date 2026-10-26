// Pixel-art blocks shared by the Street and Planet builders. Blocks that share a look (kind, colour, variant)
// become one InstancedMesh, so thousands of blocks are a few dozen draw calls. Each instance remembers its tile.
import * as THREE from 'three';
import { tileCanvas } from '../pixelArt.js';
import { NAMES, P, hs } from '../../game/world.js';
import { BARK } from '../../game/pixelPatterns.js';
import { plantVoxels } from '../../game/space.js';

const textures = new Map(); // kept across views: the same few dozen textures come back on every visit

function texture(name, face, colour, variant) {
  const key = `${name}|${face}|${colour}|${variant}`;
  if (!textures.has(key)) {
    const t = new THREE.CanvasTexture(tileCanvas(name, face, colour, variant));
    t.magFilter = THREE.NearestFilter; // keep the pixels sharp up close
    t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.colorSpace = THREE.SRGBColorSpace;
    textures.set(key, t);
  }
  return textures.get(key);
}

// BoxGeometry faces in order: +x, -x, +y (top), -y (bottom), +z, -z. Glowing blocks ignore the light.
function materials(name, colour, variant) {
  if (name === 'glow') return new THREE.MeshBasicMaterial({ map: texture(name, 'top', colour, variant) });
  const side = new THREE.MeshLambertMaterial({ map: texture(name, 'side', colour, variant) });
  const top = new THREE.MeshLambertMaterial({ map: texture(name, 'top', colour, variant) });
  return [side, side, top, side, side, side];
}

// Collects blocks, then build() turns them into meshes. `matrix` places a unit box; `tile` is its map tile.
export function blockSet() {
  const groups = new Map();
  return {
    add(name, colour, variant, matrix, tile) {
      const key = `${name}|${colour}|${variant}`;
      if (!groups.has(key)) groups.set(key, { name, colour, variant, matrices: [], tiles: [] });
      const g = groups.get(key);
      g.matrices.push(matrix.clone());
      g.tiles.push(tile);
    },
    build() {
      const group = new THREE.Group();
      const box = new THREE.BoxGeometry(1, 1, 1);
      for (const g of groups.values()) {
        const mesh = new THREE.InstancedMesh(box, materials(g.name, g.colour, g.variant), g.matrices.length);
        g.matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
        mesh.userData.pick = (hit) => g.tiles[hit.instanceId]; // see tileAt() in scene.js
        group.add(mesh);
      }
      return group;
    },
  };
}

// What each part of a plant is made of: [texture kind, colour]. Leaves use the treetop texture in the plant's colour.
const LEAF_COLOURS = {
  oak: '#3f8a3c',
  pine: '#2d5a3c',
  snowpine: '#2d5a3c',
  palm: '#4f9a3c',
  jungle: '#2f7a34',
  bush: '#4a8f3a',
};
const FLOWER_COLOURS = ['#e85a5a', '#f4d35e', '#f7f3e8', '#b07ae0'];
function material(part, kind, seed) {
  if (part === 'trunk') return [BARK, '#6b4a2b'];
  if (part === 'cactus') return [BARK, '#3f8a3c'];
  if (part === 'snow') return [NAMES.ice, P.ice[0]];
  if (part === 'blossom') return [NAMES.forest, '#e8a0c0'];
  if (part === 'flower') return [NAMES.forest, FLOWER_COLOURS[hs(seed + ':flower') % FLOWER_COLOURS.length]];
  return [NAMES.forest, LEAF_COLOURS[kind]];
}

// Adds one plant's cubes to a block set. `place(x, y, z, m)` sets m to put a unit cube at that cube position
// (it decides the cube size and which way is up); clicking the plant picks `tile`.
export function addPlant(blocks, kind, seed, place, tile) {
  const m = new THREE.Matrix4();
  for (const cube of plantVoxels(kind, seed)) {
    const [name, colour] = material(cube.part, kind, seed);
    blocks.add(name, colour, hs(seed) % 3, place(cube.x, cube.y, cube.z, m), tile);
  }
}
