// Multiverse layer in 3D: one see-through, low-poly bubble per universe of the map (its Voronoi seed), with tiny
// galaxies inside, and faint light along the membranes between them. Clicking a bubble enters the tile under that spot.
import * as THREE from 'three';
import { W, H, hs, rng } from '../../game/world.js';
import { MULTIVERSE_ROW, discPos, discTile, bubbles } from '../../game/space.js';
import { glow, starfield } from './env.js';

const SPACE = 0x05030c;
const MEMBRANE = '#cfd0ff';
const GALAXIES_PER_BUBBLE = 40;
const UP = new THREE.Vector3(0, 1, 0);

const pickDisc = (hit) => discTile(hit.point.x, hit.point.z, MULTIVERSE_ROW);

function bubble(b, seed) {
  const colour = new THREE.Color().setHSL(b.hue / 360, 0.45, 0.55);
  const hex = '#' + colour.getHexString();
  const shape = new THREE.IcosahedronGeometry(b.r, 2);
  const skin = new THREE.Mesh(
    shape,
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.16, depthWrite: false }),
  );
  skin.userData.pick = pickDisc;
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(shape),
    new THREE.LineBasicMaterial({ color: colour, transparent: true, opacity: 0.45 }),
  );

  // Galaxies inside: random points within the bubble, fixed per bubble.
  const r = rng(hs(seed + ':bubble:' + b.hue));
  const inside = [];
  while (inside.length < GALAXIES_PER_BUBBLE * 3) {
    const p = new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1);
    if (p.lengthSq() <= 1) inside.push(...p.multiplyScalar(b.r * 0.85).toArray());
  }
  const galaxies = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(inside, 3)),
    new THREE.PointsMaterial({ color: 0xffffff, size: 0.1 }),
  );

  const group = new THREE.Group();
  group.add(skin, edges, galaxies, glow(hex, b.r * 1.6, 0.35));
  group.position.set(b.x, 0, b.z);
  return group;
}

// Faint points on every membrane tile: the borders between universes.
function membranes(view) {
  const positions = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (view.g[y * W + x].n !== 'membrane') continue;
      const p = discPos(x, y, MULTIVERSE_ROW);
      positions.push(p.x, 0, p.z);
    }
  return new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)),
    new THREE.PointsMaterial({
      color: MEMBRANE,
      size: 0.2,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
}

// Invisible floor, so membranes and gaps can still be clicked and entered.
function pickFloor() {
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W + 2, H * MULTIVERSE_ROW + 2),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.userData.pick = pickDisc;
  return floor;
}

export function buildMultiverse(view, seed) {
  const world = new THREE.Group();
  for (const b of bubbles(seed)) world.add(bubble(b, seed));
  world.add(membranes(view), starfield(seed), pickFloor());
  return {
    world,
    stand(x, y) {
      const p = discPos(x, y, MULTIVERSE_ROW);
      return { at: new THREE.Vector3(p.x, 0, p.z), up: UP };
    },
    size: 0.8,
    look: {
      background: SPACE,
      fog: null,
      camera: [0, 28, 36],
      target: [0, 0, 0],
      distance: [6, 110],
      maxPolar: Math.PI,
      spin: 0.2,
    },
  };
}
