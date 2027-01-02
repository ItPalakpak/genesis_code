// Advanced civilizations in space (placements from game/spaceCiv.js), drawn as scenery: nothing here has a pick,
// so clicks still reach the map. Star System: a Dyson swarm circling the sun, a partial Dyson sphere, stations and
// ships flying between the planets. Galaxy: a ringworld, stars caged in Dyson spheres and fleets crossing between stars.
import * as THREE from 'three';
import { systemCiv, galaxyCiv, universeCiv, multiverseCiv } from '../../game/spaceCiv.js';
import { hs, rng } from '../../game/world.js';

const PANEL = 0x3a5a9a;
const METAL = 0xb4bcc4;
const LATTICE = 0x8a7a5a;
const ENGINE = 0x7fe0ff;

// A small craft: a hull and a glowing engine, pointing along +x.
function craft(size) {
  const g = new THREE.Group();
  g.add(
    new THREE.Mesh(
      new THREE.BoxGeometry(size, size * 0.25, size * 0.35),
      new THREE.MeshLambertMaterial({ color: METAL }),
    ),
  );
  const engine = new THREE.Mesh(
    new THREE.SphereGeometry(size * 0.14, 8, 6),
    new THREE.MeshBasicMaterial({ color: ENGINE }),
  );
  engine.position.x = -size * 0.5;
  g.add(engine);
  return g;
}

// Collectors on tilted orbits round the sun, as one instanced mesh turning as a whole (inner ones faster would cost
// a matrix per panel per frame; one slow turn reads as the same swarm).
function swarm(seed, { count, inner, outer }) {
  const r = rng(hs(seed + ':swarm'));
  const panels = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.18, 0.02, 0.12),
    new THREE.MeshLambertMaterial({ color: PANEL, emissive: PANEL, emissiveIntensity: 0.3 }),
    count,
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  for (let i = 0; i < count; i++) {
    const radius = inner + r() * (outer - inner);
    const a = r() * 2 * Math.PI,
      tilt = (r() - 0.5) * 1.2;
    const at = new THREE.Vector3(
      Math.cos(a) * radius,
      Math.sin(a) * radius * Math.sin(tilt),
      Math.sin(a) * radius * Math.cos(tilt),
    );
    q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), at.clone().normalize()); // each panel faces the sun
    panels.setMatrixAt(i, m.compose(at, q, new THREE.Vector3(1, 1, 1)));
  }
  panels.userData.tick = (dt) => (panels.rotation.y += dt * 0.08);
  return panels;
}

// A shell of lattice round the sun, part built: a wireframe sphere with a share of its faces.
function dysonSphere({ radius, cover }) {
  const full = new THREE.IcosahedronGeometry(radius, 3);
  const position = full.getAttribute('position');
  const faces = position.count / 3;
  const keep = Math.floor(faces * cover);
  const partial = new THREE.BufferGeometry();
  partial.setAttribute('position', new THREE.BufferAttribute(position.array.slice(0, keep * 9), 3));
  full.dispose();
  const shell = new THREE.Mesh(
    partial,
    new THREE.MeshBasicMaterial({ color: LATTICE, wireframe: true, transparent: true, opacity: 0.55 }),
  );
  shell.userData.tick = (dt) => (shell.rotation.y += dt * 0.02);
  return shell;
}

function stationAt({ radius, angle, tilt }) {
  const g = new THREE.Group();
  g.add(
    new THREE.Mesh(
      new THREE.TorusGeometry(0.35, 0.05, 8, 24),
      new THREE.MeshLambertMaterial({ color: METAL }),
    ),
  );
  g.add(
    new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), new THREE.MeshLambertMaterial({ color: METAL })),
  );
  g.position.set(Math.cos(angle) * radius, Math.sin(tilt) * radius * 0.3, Math.sin(angle) * radius);
  g.userData.tick = (dt) => (g.rotation.z += dt * 0.5);
  return g;
}

// Ships flying from one planet to another, following the planets as they move. `planets` = planet groups.
function traffic(seed, count, planets) {
  const g = new THREE.Group();
  if (planets.length < 2) return g;
  const r = rng(hs(seed + ':traffic'));
  const ships = Array.from({ length: count }, () => {
    const ship = craft(0.35);
    g.add(ship);
    const a = Math.floor(r() * planets.length);
    const b = (a + 1 + Math.floor(r() * (planets.length - 1))) % planets.length;
    return { ship, a, b, t: r(), speed: 0.08 + r() * 0.08 };
  });
  const from = new THREE.Vector3(),
    to = new THREE.Vector3();
  g.userData.tick = (dt) => {
    for (const s of ships) {
      s.t += s.speed * dt;
      if (s.t >= 1) {
        // arrived: on to another planet
        const next = Math.floor(r() * planets.length);
        [s.t, s.a, s.b] = [0, s.b, next === s.b ? (next + 1) % planets.length : next];
      }
      planets[s.a].getWorldPosition(from);
      planets[s.b].getWorldPosition(to);
      s.ship.position.lerpVectors(from, to, s.t);
      s.ship.lookAt(to);
      s.ship.rotateY(-Math.PI / 2); // the craft points along +x
    }
  };
  return g;
}

// The ring habitat: a band of land on the inside of a spinning ring round the sun, a wall along each edge.
function ringHabitat({ radius, width, tilt }) {
  const g = new THREE.Group();
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, 160, 1, true),
    new THREE.MeshLambertMaterial({ color: 0x6f9a5a, side: THREE.DoubleSide }),
  );
  g.add(band);
  for (const y of [-width / 2, width / 2]) {
    const wall = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.03, 6, 160),
      new THREE.MeshLambertMaterial({ color: METAL }),
    );
    wall.rotation.x = Math.PI / 2;
    wall.position.y = y;
    g.add(wall);
  }
  g.rotation.x = tilt;
  g.userData.tick = (dt) => (g.rotation.y += dt * 0.05);
  return g;
}

export function systemCivGroup(seed, civ, planets, hasSun) {
  const g = new THREE.Group();
  const info = systemCiv(seed, civ);
  if (!info) return g;
  if (hasSun) g.add(swarm(seed, info.swarm));
  if (hasSun && info.sphere) g.add(dysonSphere(info.sphere));
  if (hasSun && info.habitat) g.add(ringHabitat(info.habitat));
  for (const s of info.stations) g.add(stationAt(s));
  g.add(traffic(seed, info.traffic, planets));
  return g;
}

// `stars` = the galaxy's star tiles; `onDisc(x, y)` = where a tile sits on the warped disc.
export function galaxyCivGroup(seed, civ, stars, onDisc) {
  const g = new THREE.Group();
  const info = galaxyCiv(seed, civ, stars);
  if (!info) return g;
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(info.ringworld.radius, 0.12, 6, 64),
    new THREE.MeshLambertMaterial({ color: 0x7a9a6a, emissive: 0x2a3a2a }),
  );
  ring.rotation.x = Math.PI / 2 + info.ringworld.tilt;
  ring.position.copy(onDisc(info.ringworld.at.x, info.ringworld.at.y));
  ring.userData.tick = (dt) => (ring.rotation.z += dt * 0.15);
  g.add(ring);
  const cage = new THREE.MeshBasicMaterial({
    color: LATTICE,
    wireframe: true,
    transparent: true,
    opacity: 0.7,
  });
  const cageShape = new THREE.IcosahedronGeometry(0.42, 1);
  for (const s of info.dimmed) {
    const shell = new THREE.Mesh(cageShape, cage);
    shell.position.copy(onDisc(s.x, s.y));
    g.add(shell);
  }
  const ships = info.routes.map((route) => {
    const ship = craft(0.3);
    g.add(ship);
    return {
      ship,
      from: onDisc(route.from.x, route.from.y),
      to: onDisc(route.to.x, route.to.y),
      t: 0,
      speed: route.speed,
    };
  });
  g.userData.tick = (dt) => {
    for (const s of ships) {
      s.t = (s.t + s.speed * dt) % 1;
      s.ship.position.lerpVectors(s.from, s.to, s.t);
      s.ship.lookAt(s.to);
      s.ship.rotateY(-Math.PI / 2);
    }
  };
  return g;
}

// A star-gate: a glowing ring standing on its point, turning slowly.
function gate(size) {
  const g = new THREE.Group();
  g.add(
    new THREE.Mesh(
      new THREE.TorusGeometry(size, size * 0.12, 8, 32),
      new THREE.MeshLambertMaterial({ color: METAL }),
    ),
  );
  g.add(
    new THREE.Mesh(
      new THREE.TorusGeometry(size * 0.85, size * 0.05, 6, 32),
      new THREE.MeshBasicMaterial({ color: ENGINE }),
    ),
  );
  return g;
}

// `nodes` = web junction tiles; `pointAt(x, y)` = where a tile sits in the universe's 3D shape.
export function universeCivGroup(seed, civ, nodes, pointAt) {
  const g = new THREE.Group();
  const info = universeCiv(seed, civ, nodes);
  if (!info) return g;
  const spots = info.gates.map((n) => pointAt(n.x, n.y));
  const rings = spots.map((spot) => {
    const ring = gate(0.6);
    ring.position.copy(spot);
    g.add(ring);
    return ring;
  });
  const ships = info.routes.map((route) => {
    const ship = craft(0.3);
    g.add(ship);
    return { ship, from: spots[route.from], to: spots[route.to], t: 0, speed: route.speed };
  });
  g.userData.tick = (dt) => {
    for (const ring of rings) ring.rotation.y += dt * 0.3;
    for (const s of ships) {
      s.t = (s.t + s.speed * dt) % 1;
      s.ship.position.lerpVectors(s.from, s.to, s.t);
      s.ship.lookAt(s.to);
      s.ship.rotateY(-Math.PI / 2);
    }
  };
  return g;
}

// `list` = the bubble universes ({ x, y, z, r }): glowing links between neighbours, a gate where each meets a bubble.
export function multiverseCivGroup(civ, list) {
  const g = new THREE.Group();
  const info = multiverseCiv(civ, list);
  if (!info) return g;
  const beam = new THREE.MeshBasicMaterial({ color: ENGINE, transparent: true, opacity: 0.55 });
  const up = new THREE.Vector3(0, 1, 0);
  for (const [i, j] of info.links) {
    const a = new THREE.Vector3(list[i].x, list[i].y, list[i].z),
      b = new THREE.Vector3(list[j].x, list[j].y, list[j].z);
    const dir = b.clone().sub(a);
    const length = dir.length() - list[i].r - list[j].r;
    if (length <= 0) continue;
    dir.normalize();
    const start = a.clone().addScaledVector(dir, list[i].r);
    const link = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, length, 6), beam);
    link.quaternion.setFromUnitVectors(up, dir);
    link.position.copy(start).addScaledVector(dir, length / 2);
    g.add(link);
    for (const end of [start, start.clone().addScaledVector(dir, length)]) {
      const ring = gate(0.5);
      ring.position.copy(end);
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      g.add(ring);
    }
  }
  return g;
}
