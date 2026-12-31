// Galaxy layer in 3D: a round, warped spiral disc of thousands of star points (same spiral as the map) with a
// bulging core, a halo of old stars and globular clusters around it, other galaxies far off, the map's star tiles
// as bright clickable stars and nebula haze on the dust tiles. The camera circles slowly.
import * as THREE from 'three';
import { oddityOn, isDrawnOddity } from './oddities.js';
import { NAMES, W, H, hs, rng } from '../../game/world.js';
import {
  GALAXY_ROW,
  discPos,
  discTile,
  galaxyStars,
  galaxyHalo,
  galaxyWarp,
  scatter,
  GALAXY_BODIES,
} from '../../game/space.js';
import { glow, starfield, distantSky } from './env.js';
import { blackHole, neutronStar, hotStar, redGiant, dustCloud } from './bodies.js';
import { galaxyCivGroup } from './spaceCiv.js';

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

const CLOUD_COLOURS = ['#6b4fa0', '#a04f8a', '#4f6ba0', '#a0604f'];

// A ball of young stars that formed together.
function openCluster(seed) {
  const r = rng(hs(seed + ':open'));
  const coords = [];
  for (let i = 0; i < 70; i++) {
    const d = r() ** 2 * 0.9; // packed toward the middle
    const v = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(d);
    coords.push(v.x, v.y, v.z);
  }
  return new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(coords, 3)),
    new THREE.PointsMaterial({ color: 0xdfe8ff, size: 0.1, transparent: true, depthWrite: false }),
  );
}

// What lives in a galaxy besides its map tiles: a supermassive black hole at the heart, pulsars, stars too hot
// for life, red giants, smaller black holes, dust clouds and star clusters, all riding the warped disc.
// None of these can be entered.
function decorations(seed) {
  const group = new THREE.Group();
  const onWarp = (p, lift = 0) => new THREE.Vector3(p.x, galaxyWarp(seed, p.x, p.z) + lift, p.z);
  group.add(blackHole(1.1, seed + ':heart'));
  const place = (name, count, ring, make) =>
    scatter(seed + ':' + name, count, ring).forEach((p, i) => {
      const body = make(p, i);
      body.position.copy(onWarp(p, p.y));
      group.add(body);
    });
  place('pulsars', GALAXY_BODIES.pulsars, { inner: 4, outer: 18, height: 1.5 }, (p, i) =>
    neutronStar(seed + ':ns' + i),
  );
  place('hyper', GALAXY_BODIES.hyper, { inner: 5, outer: 17, height: 1 }, (p) => hotStar(1.4 + p.k));
  place('giants', GALAXY_BODIES.giants, { inner: 6, outer: 19, height: 1 }, (p) => redGiant(1.2 + p.k));
  place('holes', GALAXY_BODIES.holes, { inner: 7, outer: 16, height: 1 }, (p, i) =>
    blackHole(0.22, seed + ':bh' + i),
  );
  place('clouds', GALAXY_BODIES.clouds, { inner: 5, outer: 18, height: 1 }, (p, i) =>
    dustCloud(seed + ':dc' + i, CLOUD_COLOURS[i % CLOUD_COLOURS.length], 4 + p.k * 3),
  );
  place('clusters', GALAXY_BODIES.clusters, { inner: 4, outer: 19, height: 2 }, (p, i) =>
    openCluster(seed + ':oc' + i),
  );
  return group;
}

export function buildGalaxy(view, seed, { civ = 0 } = {}) {
  const world = new THREE.Group();
  world.add(
    cloud(seed),
    halo(seed),
    glow('#ffe2b0', 14, 0.9),
    glow('#ffffff', 4),
    starfield(seed),
    distantSky(seed, { suns: 0 }), // other galaxies; single far suns would sit inside this one
    decorations(seed),
    pickFloor(seed),
  );
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const cell = view.g[y * W + x];
      if (cell.n === NAMES.star) world.add(star(cell, x, y, seed));
      else if (cell.n === NAMES.dust) world.add(haze(x, y, seed));
      else if (isDrawnOddity(cell)) world.add(oddityOn(cell, { x, y }, onDisc(seed, x, y), seed, 0.7));
    }
  const stars = [];
  view.g.forEach((cell, i) => cell.n === NAMES.star && stars.push({ x: i % W, y: Math.floor(i / W) }));
  world.add(galaxyCivGroup(seed, civ, stars, (x, y) => onDisc(seed, x, y))); // Type III+ megastructures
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
