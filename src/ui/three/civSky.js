// A planet's civilization in the sky (placements from game/planetCiv.js): satellites and stations on tilted orbits,
// an orbital ring with space elevators, hovering cities above the clouds, warships holding station and a shield.
// All scenery: nothing here has a pick, so clicks go through to the planet. Sizes are in globe radii (r).
import * as THREE from 'three';
import { civOrbiters, orbitalRing, hoverCities, warships } from '../../game/planetCiv.js';
import { hs } from '../../game/world.js';

const METAL = 0xb4bcc4;
const DARK = 0x3a3f48;
const PANEL = 0x2f5a9a;
const GLOW = 0x7fe0ff;
const HULL = 0x6b7480;

const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
const glow = (color) => new THREE.MeshBasicMaterial({ color });
const boxMesh = (w, h, d, material) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);

// A unit direction out of the globe at latitude/longitude (same convention as the planet's clouds).
const outward = (lat, lon) =>
  new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon));

function satellite(r) {
  const g = new THREE.Group();
  g.add(boxMesh(0.03 * r, 0.03 * r, 0.04 * r, lambert(METAL)));
  for (const side of [-1, 1]) {
    const panel = boxMesh(0.09 * r, 0.004 * r, 0.035 * r, lambert(PANEL));
    panel.position.x = side * 0.065 * r;
    g.add(panel);
  }
  return g;
}

function station(r) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.TorusGeometry(0.11 * r, 0.015 * r, 8, 24), lambert(METAL)));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.04 * r, 12, 8), lambert(METAL)));
  for (const a of [0, Math.PI / 2]) {
    const spoke = boxMesh(0.22 * r, 0.01 * r, 0.01 * r, lambert(DARK));
    spoke.rotation.z = a;
    g.add(spoke);
  }
  return g;
}

// A habitat wheel: two rings on a long hub, spokes to each, a mirror at the end lighting their insides.
function habitat(r) {
  const g = new THREE.Group();
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.012 * r, 0.012 * r, 0.32 * r, 10), lambert(METAL));
  g.add(hub);
  for (const y of [-0.1, 0.1]) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.14 * r, 0.022 * r, 10, 40), lambert(0x8fae7a));
    wheel.rotation.x = Math.PI / 2;
    wheel.position.y = y * r;
    g.add(wheel);
    for (let k = 0; k < 4; k++) {
      const spoke = boxMesh(0.28 * r, 0.006 * r, 0.006 * r, lambert(DARK));
      spoke.rotation.y = (k * Math.PI) / 4;
      spoke.position.y = y * r;
      g.add(spoke);
    }
  }
  const mirror = new THREE.Mesh(new THREE.CylinderGeometry(0.09 * r, 0.02 * r, 0.02 * r, 24), lambert(PANEL));
  mirror.position.y = 0.17 * r;
  g.add(mirror);
  return g;
}

// Each orbiter turns on its own tilted plane; stations and habitats also spin slowly about their hub.
function orbiters(seed, civ, r) {
  const g = new THREE.Group();
  const spinning = [];
  for (const o of civOrbiters(seed, civ)) {
    const plane = new THREE.Group();
    plane.rotation.set(o.tilt, o.node, 0);
    const spin = new THREE.Group();
    spin.rotation.y = o.phase;
    const body = o.kind === 'station' ? station(r) : o.kind === 'habitat' ? habitat(r) : satellite(r);
    body.position.x = o.radius * r;
    spin.add(body);
    plane.add(spin);
    g.add(plane);
    spinning.push({ spin, speed: o.speed, body, station: o.kind !== 'satellite' });
  }
  g.userData.tick = (dt) => {
    for (const s of spinning) {
      s.spin.rotation.y += s.speed * dt;
      if (s.station) s.body.rotation.y += dt * 0.4;
    }
  };
  return g;
}

// The equatorial ring and the elevators that climb to it from the ground.
function ring(seed, civ, r, ground) {
  const info = orbitalRing(seed, civ);
  if (!info) return null;
  const g = new THREE.Group();
  const band = new THREE.Mesh(new THREE.TorusGeometry(info.radius * r, 0.025 * r, 8, 96), lambert(METAL));
  band.rotation.x = Math.PI / 2;
  const lights = new THREE.Mesh(new THREE.TorusGeometry(info.radius * r, 0.006 * r, 4, 96), glow(GLOW));
  lights.rotation.x = Math.PI / 2;
  lights.position.y = 0.028 * r;
  g.add(band, lights);
  for (const lon of info.elevators) {
    const dir = outward(0, lon);
    const length = info.radius * r - ground;
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.008 * r, 0.008 * r, length, 6), lambert(DARK));
    cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    cable.position.copy(dir).multiplyScalar(ground + length / 2);
    g.add(cable);
  }
  return g;
}

// Cities on floating discs above the clouds, glowing underneath, standing straight out from the planet.
function floatingCities(seed, civ, r) {
  const g = new THREE.Group();
  for (const city of hoverCities(seed, civ)) {
    const up = outward(city.lat, city.lon);
    const platform = new THREE.Group();
    platform.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
    platform.position.copy(up).multiplyScalar(1.42 * r);
    platform.add(
      new THREE.Mesh(new THREE.CylinderGeometry(0.12 * r, 0.08 * r, 0.03 * r, 16), lambert(METAL)),
    );
    const under = new THREE.Mesh(new THREE.CircleGeometry(0.08 * r, 16), glow(GLOW));
    under.rotation.x = Math.PI / 2;
    under.position.y = -0.016 * r;
    platform.add(under);
    for (let k = 0; k < city.towers; k++) {
      const h = (0.04 + (hs(city.seed + k) % 100) / 1000) * r;
      const tower = boxMesh(0.025 * r, h, 0.025 * r, lambert(k % 2 ? 0xd8dde4 : 0x8fb8d8));
      const a = (k / city.towers) * 2 * Math.PI;
      tower.position.set(Math.cos(a) * 0.06 * r, 0.015 * r + h / 2, Math.sin(a) * 0.06 * r);
      platform.add(tower);
    }
    g.add(platform);
  }
  return g;
}

// A warship: long hull, raised bridge, fins and glowing engines at the stern. `length` in globe radii.
function warship(length, r) {
  const L = length * r;
  const g = new THREE.Group();
  g.add(boxMesh(L, 0.09 * L, 0.16 * L, lambert(HULL)));
  const prow = boxMesh(0.25 * L, 0.06 * L, 0.1 * L, lambert(HULL));
  prow.position.x = 0.6 * L;
  const bridge = boxMesh(0.12 * L, 0.08 * L, 0.06 * L, lambert(DARK));
  bridge.position.set(-0.25 * L, 0.08 * L, 0);
  g.add(prow, bridge);
  for (const side of [-1, 1]) {
    const fin = boxMesh(0.3 * L, 0.015 * L, 0.12 * L, lambert(DARK));
    fin.position.set(-0.3 * L, 0, side * 0.13 * L);
    g.add(fin);
    const engine = new THREE.Mesh(new THREE.SphereGeometry(0.035 * L, 12, 8), glow(GLOW));
    engine.position.set(-0.52 * L, 0, side * 0.05 * L);
    g.add(engine);
  }
  return g;
}

function fleet(seed, civ, r) {
  const g = new THREE.Group();
  const ships = [];
  for (const s of warships(seed, civ)) {
    const ship = warship(s.length, r);
    ship.position.set(Math.cos(s.angle) * s.distance * r, s.lift * r, Math.sin(s.angle) * s.distance * r);
    ship.rotation.y = -s.angle; // side on to the planet, as if holding station in orbit
    g.add(ship);
    ships.push({ ship, base: ship.position.y, phase: s.angle });
  }
  let t = 0;
  g.userData.tick = (dt) => {
    t += dt;
    for (const s of ships) s.ship.position.y = s.base + Math.sin(t * 0.5 + s.phase) * 0.02 * r; // a slow drift
  };
  return g;
}

// Everything a civilization has put up round the planet; empty before Type I. `ground` = surface radius.
export function civSky(seed, civ, r, ground) {
  const g = new THREE.Group();
  if (civ < 1) return g;
  g.add(orbiters(seed, civ, r), floatingCities(seed, civ, r));
  const band = ring(seed, civ, r, ground);
  if (band) g.add(band);
  if (civ >= 3) {
    g.add(fleet(seed, civ, r));
    const shield = new THREE.Mesh(
      new THREE.SphereGeometry(1.32 * r, 48, 32),
      new THREE.MeshBasicMaterial({ color: GLOW, transparent: true, opacity: 0.06, depthWrite: false }),
    );
    g.add(shield);
  }
  return g;
}
