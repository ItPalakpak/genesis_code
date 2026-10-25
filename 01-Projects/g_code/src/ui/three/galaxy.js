// Galaxy layer in 3D: a round, warped spiral disc of thousands of star points (same spiral as the map) with a
// bulging core, a halo of old stars and globular clusters around it, other galaxies far off, the map's star tiles
// as bright clickable stars and nebula haze on the dust tiles. The camera circles slowly.
import * as THREE from 'three';
import { NAMES, W, H, hs } from '../../game/world.js';
import { GALAXY_ROW, discPos, discTile, galaxyStars, galaxyHalo, galaxyWarp } from '../../game/space.js';
import { glow, starfield, distantSky } from './env.js';

const SPACE = 0x03030a;
const CLOUD_STARS = 9000;
const HALO_STARS = 900;
const HALO = 0xffcf9a; // old, orange-ish stars
const CORE = new THREE.Color('#ffd9a0'); // warm, old stars in the middle
const RIM = new THREE.Color('#9fb8ff'); // young blue stars out in the arms
const NEBULAE = ['#6b4fa0', '#a04f8a', '#4f6ba0'];
const UP = new THREE.Vector3(0, 1, 0);

const pickDisc = (hit) => discTile(hit.point.x, hit.point.z, GALAXY_ROW);

function cloud(seed) {
  const stars = galaxyStars(seed, CLOUD_STARS);
  const positions = new Float32Array(stars.length * 3);
  const colours = new Float32Array(stars.length * 3);
  const c = new THREE.Color();
  stars.forEach((s, i) => {
    positions.set([s.x, s.y, s.z], i * 3);
    c.copy(RIM).lerp(CORE, s.heat);
    colours.set([c.r, c.g, c.b], i * 3);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      size: 0.18,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    }),
  );
}

// Where a tile sits on the warped disc.
function onDisc(seed, x, y) {
  const p = discPos(x, y, GALAXY_ROW);
  return new THREE.Vector3(p.x, galaxyWarp(seed, p.x, p.z), p.z);
}

function halo(seed) {
  const points = galaxyHalo(seed, HALO_STARS).flatMap((p) => [p.x, p.y, p.z]);
  return new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)),
    new THREE.PointsMaterial({ color: HALO, size: 0.16, transparent: true, opacity: 0.85 }),
  );
}

// A map star tile: a small bright ball with a halo, a little above or below the disc.
function star(cell, x, y, seed) {
  const at = onDisc(seed, x, y);
  const lift = ((hs(seed + ':lift:' + x + ',' + y) % 100) / 100 - 0.5) * 0.8;
  const tile = { x, y };
  const body = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.22, 1),
    new THREE.MeshBasicMaterial({ color: cell.c }),
  );
  body.userData.pick = () => tile;
  const group = new THREE.Group();
  group.add(body, glow(cell.c, 1.6));
  group.position.set(at.x, at.y + lift, at.z);
  return group;
}

function haze(x, y, seed) {
  const h = glow(NEBULAE[hs(seed + ':neb:' + x + ',' + y) % NEBULAE.length], 3.5, 0.18);
  h.position.copy(onDisc(seed, x, y));
  return h;
}

// Invisible floor that bends with the disc, so any tile can be clicked and entered where it is drawn.
function pickFloor(seed) {
  const shape = new THREE.PlaneGeometry(W + 2, H * GALAXY_ROW + 2, 40, 40).rotateX(-Math.PI / 2);
  const pos = shape.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, galaxyWarp(seed, pos.getX(i), pos.getZ(i)));
  const floor = new THREE.Mesh(
    shape,
    new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }),
  );
  floor.userData.pick = pickDisc;
  return floor;
}

export function buildGalaxy(view, seed) {
  const world = new THREE.Group();
  world.add(
    cloud(seed),
    halo(seed),
    glow('#ffe2b0', 14, 0.9),
    glow('#ffffff', 4),
    starfield(seed),
    distantSky(seed, { suns: 0 }), // other galaxies; single far suns would sit inside this one
    pickFloor(seed),
  );
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const cell = view.g[y * W + x];
      if (cell.n === NAMES.star) world.add(star(cell, x, y, seed));
      else if (cell.n === NAMES.dust) world.add(haze(x, y, seed));
    }
  return {
    world,
    // Characters hover just above the warped disc.
    stand(x, y) {
      return { at: onDisc(seed, x, y).add(new THREE.Vector3(0, 0.4, 0)), up: UP };
    },
    size: 0.7,
    look: {
      background: SPACE,
      fog: null,
      camera: [0, 17, 44], // low enough to see the warp, far enough to see the whole round edge
      target: [0, 0, 0],
      distance: [6, 110],
      maxPolar: Math.PI,
      spin: 0.25, // circles slowly until you grab it
    },
  };
}
