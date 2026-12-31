// Multiverse layer in 3D: one see-through, low-poly bubble per universe of the map (its Voronoi seed), floating at
// its own height with tiny galaxies inside, faint light along the membranes, folds of space and wormholes between
// neighbours, pocket dimensions in the gaps and far bubbles all round. Clicking a bubble enters the tile under that spot.
import * as THREE from 'three';
import { oddityOn, isDrawnOddity } from './oddities.js';
import { W, H, hs, rng } from '../../game/world.js';
import {
  MULTIVERSE_ROW,
  discPos,
  discTile,
  bubbles,
  bubbleLinks,
  MULTIVERSE_POCKETS,
  scatter,
  skyPlaces,
} from '../../game/space.js';
import { glow, starfield } from './env.js';
import { fold, wormhole, pocketDimension, farBubbles, dustCloud } from './bodies.js';
import { multiverseCivGroup } from './spaceCiv.js';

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
  group.position.set(b.x, b.y, b.z);
  // Each bubble bobs and breathes at its own pace.
  let t = (b.hue / 360) * 10;
  group.userData.tick = (dt) => {
    t += dt;
    group.position.y = b.y + Math.sin(t * 0.4) * 0.4;
    skin.material.opacity = 0.16 + Math.sin(t * 0.9) * 0.04;
  };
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

const POCKET_COLOURS = ['#9ff0ff', '#ffb0f0', '#c8ff9f', '#ffe39f'];
const NEBULAE = ['#4f3a7a', '#6a3a5a', '#3a4f7a'];

const centre = (b) => new THREE.Vector3(b.x, b.y, b.z);

// The point on bubble a's skin facing bubble b, so wormholes start at the surface, not the middle.
function facing(a, b) {
  const from = new THREE.Vector3(a.x, a.y, a.z);
  const to = new THREE.Vector3(b.x, b.y, b.z);
  return from.add(to.sub(from).setLength(a.r));
}

const hueHex = (b) => '#' + new THREE.Color().setHSL(b.hue / 360, 0.5, 0.65).getHexString();

// What fills a multiverse besides its universes: folds of space running centre to centre through close neighbours, wormholes
// between the next ones, pocket dimensions in the gaps, and far bubbles and nebulae all round. None can be entered.
function decorations(list, seed) {
  const group = new THREE.Group();
  const { folds, wormholes } = bubbleLinks(list);
  folds.forEach(({ i, j }, k) =>
    group.add(fold(centre(list[i]), centre(list[j]), hueHex(list[i]), seed + ':fold' + k)),
  );
  wormholes.forEach(({ i, j }) =>
    group.add(wormhole(facing(list[i], list[j]), facing(list[j], list[i]), hueHex(list[j]))),
  );
  scatter(seed + ':pockets', MULTIVERSE_POCKETS, { inner: 3, outer: 22, height: 8 }).forEach((p, i) => {
    const pocket = pocketDimension(POCKET_COLOURS[i % POCKET_COLOURS.length], 0.8 + p.k * 0.8);
    pocket.position.set(p.x, p.y, p.z);
    group.add(pocket);
  });
  group.add(farBubbles(skyPlaces(seed + ':far', 30, 120, 170)));
  skyPlaces(seed + ':nebulae', 3, 150, 175, -0.8, 0.3).forEach((p, i) => {
    const cloud = dustCloud(seed + ':mn' + i, NEBULAE[i % NEBULAE.length], 35);
    cloud.position.set(p.x, p.y, p.z);
    group.add(cloud);
  });
  return group;
}

export function buildMultiverse(view, seed, { civ = 0 } = {}) {
  const world = new THREE.Group();
  const list = bubbles(seed);
  for (const b of list) world.add(bubble(b, seed));
  view.g.forEach((cell, i) => {
    if (!isDrawnOddity(cell)) return;
    const [x, y] = [i % W, Math.floor(i / W)];
    const p = discPos(x, y, MULTIVERSE_ROW);
    world.add(oddityOn(cell, { x, y }, new THREE.Vector3(p.x, 0.5, p.z), seed, 1.4));
  });
  world.add(membranes(view), starfield(seed), pickFloor(), decorations(list, seed));
  world.add(multiverseCivGroup(civ, list)); // Type V lattice between the bubbles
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
