// Universe layer in 3D: the cosmic web. Filament tiles are glowing strands joined to their neighbours, cluster
// tiles are bright galaxy clusters, voids stay empty; everything floats at its own height so the web reads as 3D.
import * as THREE from 'three';
import { NAMES, W, H, hs, rng } from '../../game/world.js';
import { UNIVERSE_ROW, discPos, discTile, universeDepth, filamentLinks } from '../../game/space.js';
import { glow, starfield } from './env.js';

const SPACE = 0x020208;
const POINTS_PER_STRAND = 5;
const STRAND_LINE = 0x7d6bc4;
const GALAXIES_PER_CLUSTER = 6;
const UP = new THREE.Vector3(0, 1, 0);

const at = (seed, x, y) => {
  const p = discPos(x, y, UNIVERSE_ROW);
  return new THREE.Vector3(p.x, universeDepth(seed, x, y), p.z);
};

// A few glowing points per filament tile; each point remembers its tile for clicks.
function strands(tiles, seed) {
  const r = rng(hs(seed + ':strands'));
  const positions = [];
  const colours = [];
  const owner = [];
  const c = new THREE.Color();
  for (const t of tiles) {
    const p = at(seed, t.x, t.y);
    c.set(t.c);
    for (let k = 0; k < POINTS_PER_STRAND; k++) {
      positions.push(p.x + r() - 0.5, p.y + (r() - 0.5) * 0.6, p.z + r() - 0.5);
      colours.push(c.r, c.g, c.b);
      owner.push({ x: t.x, y: t.y });
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  const points = new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      size: 0.3,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    }),
  );
  points.userData.pick = (hit) => owner[hit.index];
  return points;
}

function links(view, seed) {
  const ends = filamentLinks(view.g).flatMap(([a, b]) => [at(seed, a.x, a.y), at(seed, b.x, b.y)]);
  return new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(ends),
    new THREE.LineBasicMaterial({ color: STRAND_LINE, transparent: true, opacity: 0.5 }),
  );
}

// A galaxy cluster: a bright heart, a halo and a handful of tiny galaxies around it.
function cluster(cell, x, y, seed) {
  const r = rng(hs(seed + ':cluster:' + x + ',' + y));
  const tile = { x, y };
  const group = new THREE.Group();
  const heart = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.2, 1),
    new THREE.MeshBasicMaterial({ color: cell.c }),
  );
  heart.userData.pick = () => tile;
  const halo = glow(cell.c, 1.4, 0.7); // clusters sit side by side: bigger halos merge into one blob
  halo.userData.pick = () => tile;
  const around = [];
  for (let i = 0; i < GALAXIES_PER_CLUSTER; i++)
    around.push((r() - 0.5) * 1.6, (r() - 0.5) * 0.8, (r() - 0.5) * 1.6);
  const galaxies = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(around, 3)),
    new THREE.PointsMaterial({ color: 0xffffff, size: 0.12 }),
  );
  group.add(heart, halo, galaxies);
  group.position.copy(at(seed, x, y));
  return group;
}

// Invisible floor, so voids and anything between objects can still be clicked and entered.
function pickFloor() {
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W + 2, H * UNIVERSE_ROW + 2),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.userData.pick = (hit) => discTile(hit.point.x, hit.point.z, UNIVERSE_ROW);
  return floor;
}

export function buildUniverse(view, seed) {
  const world = new THREE.Group();
  const filaments = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const cell = view.g[y * W + x];
      if (cell.n === NAMES.fil) filaments.push({ x, y, c: cell.c });
      else if (cell.n === NAMES.clus) world.add(cluster(cell, x, y, seed));
    }
  world.add(strands(filaments, seed), links(view, seed), starfield(seed), pickFloor());
  return {
    world,
    stand(x, y) {
      return { at: at(seed, x, y).add(new THREE.Vector3(0, 0.3, 0)), up: UP };
    },
    size: 0.7,
    look: {
      background: SPACE,
      fog: null,
      camera: [0, 26, 34],
      target: [0, 0, 0],
      distance: [6, 110],
      maxPolar: Math.PI,
      spin: 0.2,
    },
  };
}
