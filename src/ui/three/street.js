// Street layer in 3D: every tile is a column of unit blocks with pixel-art faces.
// Blocks that share a look (kind, colour, variant) are one InstancedMesh, so ~3,000 blocks are a few dozen draw calls.
import * as THREE from 'three';
import { NAMES } from '../../game/world.js';
import { streetColumns, tileToWorld } from '../../game/space.js';
import { SOIL, tileVariant } from '../../game/pixelPatterns.js';
import { tileCanvas } from '../pixelArt.js';

const textures = new Map(); // kept across views: the same few dozen textures come back on every street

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

// What each block in the columns looks like: the top block is the tile itself; under ground tiles is soil.
function blocks(view, seed) {
  const groups = new Map();
  const add = (name, colour, variant, x, y, z) => {
    const key = `${name}|${colour}|${variant}`;
    if (!groups.has(key)) groups.set(key, { name, colour, variant, at: [] });
    groups.get(key).at.push([x, y, z]);
  };
  for (const col of streetColumns(view.g, seed)) {
    const p = tileToWorld(col.x, col.y);
    const variant = tileVariant(col.x, col.y);
    for (let level = 0; level < col.h; level++) {
      const isTile = level === col.h - 1 || col.n === NAMES.bld; // every floor of a building has windows
      if (isTile) add(col.n, col.c, variant, p.x, level + 0.5, p.z);
      else add(SOIL, '', variant, p.x, level + 0.5, p.z);
    }
  }
  return groups.values();
}

export function buildStreet(view, seed) {
  const group = new THREE.Group();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const m = new THREE.Matrix4();
  for (const b of blocks(view, seed)) {
    const mesh = new THREE.InstancedMesh(box, materials(b.name, b.colour, b.variant), b.at.length);
    b.at.forEach(([x, y, z], i) => mesh.setMatrixAt(i, m.makeTranslation(x, y, z)));
    group.add(mesh);
  }
  return group;
}
