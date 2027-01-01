// Star System in 3D: a glowing sun, planets moving on round orbits that are each tilted their own way, a tilted
// asteroid belt, and far away other suns and spiral galaxies. Built from the actual tiles, so player-added suns, planets and belts show up where they were put.
// A moving planet keeps its map tile: clicking it enters that tile wherever the planet has got to.
import * as THREE from 'three';
import { NAMES, W, H, hs, rng } from '../../game/world.js';
import {
  SYSTEM_ROW,
  discPos,
  discTile,
  orbitOf,
  orbitSpeed,
  orbitTilt,
  orbitPoint,
  scatter,
  skyPlaces,
  systemBodies,
} from '../../game/space.js';
import { glow, starfield, distantSky } from './env.js';
import { deadPlanet, comet, rockRing, dustCloud, hotStar } from './bodies.js';
import { systemCivGroup } from './spaceCiv.js';
import { oddityOn, isDrawnOddity, sunBand, planetBand, dysonStar } from './oddities.js';

const SPACE = 0x05060f;
const SUN = '#ffd24a';
const SUN_RADIUS = 2.2; // gen() makes every tile within 2.2 of the centre part of the sun
const STAR_RADIUS = 0.7; // a smaller star away from the centre: a companion, or a sun the player added
const ORBIT_LINE = 0x3a4170;
const ROCKS_PER_TILE = 4;
const ROCK_COLOURS = ['#777777', '#5e5e5e', '#8a7f72'];
const UP = new THREE.Vector3(0, 1, 0);

const cellAt = (g, x, y) => g[y * W + x];
const pickDisc = (hit) => discTile(hit.point.x, hit.point.z, SYSTEM_ROW);

function star(radius) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.IcosahedronGeometry(radius, 2),
    new THREE.MeshBasicMaterial({ color: SUN }),
  );
  body.userData.solid = true; // nothing lives in a sun: clicking it does nothing (see canEnter in actions.js)
  group.add(body, glow(SUN, radius * 5));
  return group;
}

// Low-poly and flat-shaded to match the blocky layers below; size and rings vary per planet but stay fixed.
function planet(cell, x, y, seed) {
  const h = hs(seed + ':planet:' + x + ',' + y);
  const radius = 0.55 + (h % 3) * 0.18;
  const tile = { x, y };
  const body = new THREE.Mesh(
    new THREE.IcosahedronGeometry(radius, 1),
    new THREE.MeshLambertMaterial({ color: cell.c, flatShading: true }),
  );
  body.userData.pick = () => tile;
  const group = new THREE.Group();
  group.add(body);
  if (h % 4 === 0) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius * 1.4, radius * 2, 32),
      new THREE.MeshBasicMaterial({
        color: cell.c,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.45,
      }),
    );
    ring.rotation.x = -Math.PI / 2 + 0.4;
    ring.userData.pick = () => tile;
    group.add(ring);
  }
  const strip = h % 4 === 0 ? null : planetBand(seed, x, y, radius); // a band world round its middle
  if (strip) {
    strip.traverse((o) => o.isMesh && (o.userData.pick = () => tile));
    group.add(strip);
  }
  const orbit = orbitOf(x, y);
  return {
    tile,
    group,
    body,
    orbit,
    tilt: orbitTilt(seed, x, y),
    angle: orbit.angle,
    speed: orbitSpeed(orbit.r),
  };
}

function orbitLine(r, tilt) {
  const points = [];
  for (let i = 0; i < 128; i++) {
    const p = orbitPoint(r, (i / 128) * 2 * Math.PI, tilt);
    points.push(new THREE.Vector3(p.x, p.y, p.z));
  }
  return new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color: ORBIT_LINE, transparent: true, opacity: 0.6 }),
  );
}

// A few rocks scattered inside each belt tile, as one InstancedMesh.
function belt(tiles, seed) {
  const r = rng(hs(seed + ':belt'));
  const rocks = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.18, 0),
    new THREE.MeshLambertMaterial({ flatShading: true }),
    tiles.length * ROCKS_PER_TILE,
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const owner = [];
  tiles.forEach((tile) => {
    const p = discPos(tile.x, tile.y, SYSTEM_ROW);
    for (let k = 0; k < ROCKS_PER_TILE; k++) {
      const i = owner.push(tile) - 1;
      q.setFromEuler(new THREE.Euler(r() * 6.3, r() * 6.3, 0));
      const at = new THREE.Vector3(p.x + r() - 0.5, (r() - 0.5) * 1.2, p.z + (r() - 0.5) * 1.3);
      m.compose(at, q, new THREE.Vector3().setScalar(0.6 + r() * 0.7));
      rocks.setMatrixAt(i, m);
      rocks.setColorAt(i, new THREE.Color(ROCK_COLOURS[Math.floor(r() * ROCK_COLOURS.length)]));
    }
  });
  rocks.userData.pick = (hit) => owner[hit.instanceId];
  // A gentle tilt of its own, so the belt doesn't lie in the same plane as the floor.
  const tilt = orbitTilt(seed, 'belt', 0);
  rocks.setRotationFromAxisAngle(
    new THREE.Vector3(Math.cos(tilt.node), 0, Math.sin(tilt.node)),
    tilt.incline / 2,
  );
  return rocks;
}

// Invisible floor under the whole map, so empty space and orbit lanes can be clicked and entered as in 2D.
function pickFloor() {
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W + 2, H * SYSTEM_ROW + 2),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.userData.pick = pickDisc;
  return floor;
}

const CLOUD_COLOURS = ['#6b4fa0', '#4f6ba0', '#a0604f'];

// What fills a system besides its map tiles: dead worlds, comets, an outer rock ring (in half the systems),
// dust clouds at the edge, and far off a star too hot for life and a big nebula. None of these can be entered.
function decorations(seed) {
  const group = new THREE.Group();
  const bodies = systemBodies(seed);
  for (let i = 0; i < bodies.dead; i++) {
    const orbit = 3.5 + (hs(seed + ':deadorbit' + i) % 1450) / 100; // 3.5 – 18
    group.add(deadPlanet(seed + ':' + i, orbit, orbitTilt(seed, 'dead' + i, 0)));
  }
  for (let i = 0; i < bodies.comets; i++) group.add(comet(seed + ':' + i, orbitTilt(seed, 'comet' + i, 0)));
  if (bodies.ring) group.add(rockRing(seed, 18.5, 260, orbitTilt(seed, 'ring', 0)));
  scatter(seed + ':clouds', 2, { inner: 17, outer: 24, height: 4 }).forEach((p, i) => {
    const cloud = dustCloud(seed + ':c' + i, CLOUD_COLOURS[i % CLOUD_COLOURS.length], 5 + p.k * 3);
    cloud.position.set(p.x, p.y, p.z);
    group.add(cloud);
  });
  const [hot] = skyPlaces(seed + ':hot', 1, 120, 140, -0.6, 0.2);
  const scorcher = hotStar(10);
  scorcher.position.set(hot.x, hot.y, hot.z);
  const [far] = skyPlaces(seed + ':nebula', 1, 160, 175, -0.7, -0.2);
  const nebula = dustCloud(seed + ':nebula', CLOUD_COLOURS[hs(seed + ':nc') % CLOUD_COLOURS.length], 40);
  nebula.position.set(far.x, far.y, far.z);
  group.add(scorcher, nebula);
  return group;
}

export function buildSystem(view, seed, { civ = 0 } = {}) {
  const world = new THREE.Group();
  const centre = { x: W / 2, y: H / 2 };
  const hasSun = cellAt(view.g, centre.x, centre.y).n === NAMES.sun;
  if (hasSun) world.add(star(SUN_RADIUS));
  if (hasSun && view.from === 'dyson') world.add(dysonStar(SUN_RADIUS * 1.6, seed)); // the shell seen from the galaxy
  const ringWorld = sunBand(seed, pickDisc);
  if (ringWorld) world.add(ringWorld);

  const planets = [];
  const companions = [];
  const beltTiles = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const cell = cellAt(view.g, x, y);
      if (cell.n === NAMES.planet) {
        const p = planet(cell, x, y, seed);
        planets.push(p);
        world.add(p.group, orbitLine(p.orbit.r, p.tilt));
      } else if (cell.n === NAMES.belt) beltTiles.push({ x, y });
      else if (isDrawnOddity(cell)) {
        const p = discPos(x, y, SYSTEM_ROW);
        world.add(oddityOn(cell, { x, y }, new THREE.Vector3(p.x, 0.4, p.z), seed, 0.9));
      } else if (cell.n === NAMES.sun && orbitOf(x, y).r > SUN_RADIUS) {
        // a companion star: it circles the giant sun as the planets do
        const radius = STAR_RADIUS * (0.5 + (hs(seed + ':companion:' + x + ',' + y) % 60) / 100);
        const s = star(radius);
        const orbit = orbitOf(x, y);
        companions.push({
          group: s,
          orbit,
          tilt: orbitTilt(seed, x, y),
          angle: orbit.angle,
          speed: orbitSpeed(orbit.r),
        });
        world.add(s, orbitLine(orbit.r, companions.at(-1).tilt));
      }
    }
  if (beltTiles.length) world.add(belt(beltTiles, seed));

  const light = new THREE.PointLight(0xfff1c0, 3, 0, 0); // no falloff: outer planets stay visible
  world.add(new THREE.AmbientLight(0xffffff, 0.35), light, starfield(seed), distantSky(seed), pickFloor());
  world.add(decorations(seed));
  world.add(
    systemCivGroup(
      seed,
      civ,
      planets.map((p) => p.group),
      hasSun,
    ),
  ); // Type II+ megastructures

  // Planets on their orbits now; called once here so the first frame is right.
  const place = () => {
    for (const p of [...planets, ...companions]) {
      const at = orbitPoint(p.orbit.r, p.angle, p.tilt);
      p.group.position.set(at.x, at.y, at.z);
    }
  };
  place();

  return {
    world,
    update(dt) {
      for (const p of planets) {
        p.angle += p.speed * dt;
        p.body.rotation.y += dt * 0.6;
      }
      for (const c of companions) c.angle += c.speed * dt;
      place();
    },
    // Characters float just above the disc; on the sun's tiles they stand on top of the sun.
    stand(x, y) {
      const p = discPos(x, y, SYSTEM_ROW);
      const r = Math.hypot(p.x, p.z);
      const top = hasSun && r < SUN_RADIUS ? Math.sqrt(SUN_RADIUS ** 2 - r ** 2) : 0.15;
      return { at: new THREE.Vector3(p.x, top, p.z), up: UP };
    },
    // A planet is wherever its orbit has taken it, not on its tile.
    focus: (x, y) => planets.find((p) => p.tile.x === x && p.tile.y === y)?.group.position.clone(),
    size: 0.7,
    look: {
      background: SPACE,
      fog: null,
      camera: [0, 24, 34],
      target: [0, 0, 0],
      distance: [6, 90],
      maxPolar: Math.PI,
      spin: 0,
    },
  };
}
