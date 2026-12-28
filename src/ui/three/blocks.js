// Pixel-art blocks shared by the Street and Planet builders. Blocks that share a look (kind, colour, variant)
// become one InstancedMesh, so thousands of blocks are a few dozen draw calls. Each instance remembers its tile.
import * as THREE from 'three';
import { tileCanvas } from '../pixelArt.js';
import { lightWindows } from './windows.js';
import { NAMES, P, hs } from '../../game/world.js';
import { BARK } from '../../game/pixelPatterns.js';
import { PART_COLOURS, plantVoxels, plantLook, giantVoxels } from '../../game/space.js';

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

// A block's faces in two groups, its sides (and bottom) and its top: BoxGeometry has a group for each of the six, and each
// group is a draw call of its own.
function blockShape() {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const faces = Array.from({ length: 6 }, (_, k) => [...box.index.array.slice(k * 6, k * 6 + 6)]);
  const [top] = faces.splice(2, 1); // in the order +x, -x, +y, -y, +z, -z
  box.setIndex([...faces.flat(), ...top]);
  box.clearGroups();
  box.addGroup(0, 30, 0);
  box.addGroup(30, 6, 1);
  return box;
}

// One for each group of blockShape. Glowing blocks ignore the light.
function materials(name, colour, variant) {
  if (name === 'glow') return new THREE.MeshBasicMaterial({ map: texture(name, 'top', colour, variant) });
  const side = lightWindows(
    new THREE.MeshLambertMaterial({ map: texture(name, 'side', colour, variant) }),
    name,
    colour,
  );
  const top = new THREE.MeshLambertMaterial({ map: texture(name, 'top', colour, variant) });
  return [side, top];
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
      const box = blockShape();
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

// What each part of a plant is made of: [texture kind, colour]. Leaves use the treetop texture in the plant's own
// shade (game/space.js plantLook); crystal trees glow.
const PARTS = {
  trunk: (look) => [BARK, look.bark],
  cactus: (look) => [BARK, look.leaf],
  stem: () => [BARK, PART_COLOURS.stem],
  stalk: () => ['plain', PART_COLOURS.stalk],
  snow: () => [NAMES.ice, P.ice[0]],
  blossom: (look) => [NAMES.forest, look.blossom],
  flower: (look) => [NAMES.forest, look.petal],
  cap: (look) => ['plain', look.cap],
  crystal: (look) => ['glow', look.leaf],
  seedhead: () => ['plain', PART_COLOURS.seedhead],
  reedtop: () => ['plain', PART_COLOURS.reedtop],
};
const material = (part, look) => PARTS[part]?.(look) ?? [NAMES.forest, look.leaf];

// Adds one plant's cubes to a block set. `place(x, y, z, m)` sets m to put a unit cube at that cube position
// (it decides the cube size and which way is up), or returns null to leave the cube out; clicking the plant picks `tile`. A giant (space.js giantVoxels)
// has its own cubes; the caller sizes them with GIANT_CUBE.
export function addPlant(blocks, kind, seed, place, tile, giant = false) {
  const m = new THREE.Matrix4();
  const look = plantLook(kind, seed);
  for (const cube of giant ? giantVoxels(kind, seed) : plantVoxels(kind, seed)) {
    const [name, colour] = material(cube.part, look);
    const at = place(cube.x, cube.y, cube.z, m, cube.part);
    if (at) blocks.add(name, colour, hs(seed) % 3, at, tile);
  }
}
