// Pixel-art blocks shared by the Street and Planet builders. Blocks that share a look (kind, colour, variant)
// become one InstancedMesh, so thousands of blocks are a few dozen draw calls. Each instance remembers its tile.
import * as THREE from 'three';
import { tileCanvas } from '../pixelArt.js';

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

// BoxGeometry faces in order: +x, -x, +y (top), -y (bottom), +z, -z.
function materials(name, colour, variant) {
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
