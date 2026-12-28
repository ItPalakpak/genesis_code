// Decorations for the space layers: heavenly bodies that make a realm feel alive but are not realms you can enter.
// None of them has userData.pick, so clicks pass through them to the map's own tiles behind, except the cores of
// bodies nothing could live on (stars, black holes, pulsars, quasars): those are userData.solid and swallow the click.
// Anything that moves sets userData.tick(seconds, camera); scene.js calls every tick once per frame.
import * as THREE from 'three';
import { hs, rng } from '../../game/world.js';
import { galaxyStars, orbitPoint, orbitSpeed } from '../../game/space.js';
import { glow } from './env.js';

const additive = (opts) =>
  new THREE.MeshBasicMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    ...opts,
  });

const pointsOf = (coords, opts) =>
  new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(coords, 3)),
    new THREE.PointsMaterial({ transparent: true, depthWrite: false, ...opts }),
  );

// --- Star System -----------------------------------------------------------------------------------------

const DEAD_COLOURS = ['#6e6a66', '#7d6b5a', '#5b5d63', '#8a7f72', '#6b5246'];

// A dead world: grey or rust, no air, patchy with craters (faces shaded at random). Orbits on its own tilted path.
export function deadPlanet(seed, orbit, tilt) {
  const r = rng(hs(seed + ':dead'));
  const radius = 0.35 + r() * 0.4;
  const shape = new THREE.IcosahedronGeometry(radius, 1); // already one vertex per face corner, so faces can differ
  const base = new THREE.Color(DEAD_COLOURS[Math.floor(r() * DEAD_COLOURS.length)]);
  const colours = [];
  for (let f = 0; f < shape.attributes.position.count / 3; f++) {
    const c = base.clone().multiplyScalar(r() < 0.25 ? 0.55 : 0.85 + r() * 0.3); // dark faces read as craters
    for (let v = 0; v < 3; v++) colours.push(c.r, c.g, c.b);
  }
  shape.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  const body = new THREE.Mesh(
    shape,
    new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
  );
  let angle = r() * 2 * Math.PI;
  const speed = orbitSpeed(orbit);
  const place = () => {
    const p = orbitPoint(orbit, angle, tilt);
    body.position.set(p.x, p.y, p.z);
  };
  place();
  body.userData.tick = (dt) => {
    angle += speed * dt;
    body.rotation.y += dt * 0.3;
    place();
  };
  return body;
}

// A comet on a long, tilted ellipse round the sun; its tail always points away from the sun.
export function comet(seed, tilt) {
  const r = rng(hs(seed + ':comet'));
  const far = 16 + r() * 6;
  const near = 4 + r() * 3;
  const a = (far + near) / 2; // ellipse with the sun at one focus
  const e = (far - near) / (far + near);
  const head = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.16, 1),
    new THREE.MeshBasicMaterial({ color: '#e8f6ff' }),
  );
  const tail = [];
  for (let i = 0; i < 160; i++) {
    const t = r() ** 1.6 * 3.5; // most of the dust stays near the head
    const spread = 0.05 + t * 0.12;
    tail.push((r() - 0.5) * spread, (r() - 0.5) * spread, t);
  }
  const dust = pointsOf(tail, {
    color: '#a8d8ff',
    size: 0.09,
    opacity: 0.7,
    blending: THREE.AdditiveBlending,
  });
  const group = new THREE.Group();
  group.add(head, glow('#cfeaff', 0.9, 0.9), dust);
  let angle = r() * 2 * Math.PI;
  const away = new THREE.Vector3();
  const place = () => {
    const dist = (a * (1 - e * e)) / (1 + e * Math.cos(angle));
    const p = orbitPoint(dist, angle, tilt);
    group.position.set(p.x, p.y, p.z);
    away.copy(group.position).multiplyScalar(2);
    group.lookAt(away); // local +z (the tail) points away from the sun
  };
  place();
  group.userData.tick = (dt) => {
    const dist = group.position.length();
    angle += (dt * 2.2) / Math.max(dist, 2); // faster near the sun
    place();
  };
  return group;
}

// A ring of loose rocks: a second, outer asteroid belt.
export function rockRing(seed, radius, count, tilt) {
  const r = rng(hs(seed + ':rocks'));
  const rocks = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.14, 0),
    new THREE.MeshLambertMaterial({ color: '#7a7268', flatShading: true }),
    count,
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  for (let i = 0; i < count; i++) {
    const p = orbitPoint(radius + (r() - 0.5) * 1.6, r() * 2 * Math.PI, tilt);
    q.setFromEuler(new THREE.Euler(r() * 6.3, r() * 6.3, 0));
    m.compose(
      new THREE.Vector3(p.x, p.y + (r() - 0.5) * 0.6, p.z),
      q,
      new THREE.Vector3().setScalar(0.5 + r()),
    );
    rocks.setMatrixAt(i, m);
  }
  rocks.userData.tick = (dt) => (rocks.rotation.y += dt * 0.01);
  return rocks;
}

// --- Stars and stellar remnants --------------------------------------------------------------------------

// A dust cloud: overlapping soft glows and a sprinkle of dust grains, turning slowly.
export function dustCloud(seed, colour, size) {
  const r = rng(hs(seed + ':cloud'));
  const group = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const puff = glow(colour, size * (0.5 + r() * 0.6), 0.12 + r() * 0.1);
    puff.position.set((r() - 0.5) * size, (r() - 0.5) * size * 0.4, (r() - 0.5) * size);
    group.add(puff);
  }
  const grains = [];
  for (let i = 0; i < 120; i++) grains.push((r() - 0.5) * size, (r() - 0.5) * size * 0.4, (r() - 0.5) * size);
  group.add(pointsOf(grains, { color: colour, size: 0.08, opacity: 0.6 }));
  group.userData.tick = (dt) => (group.rotation.y += dt * 0.02);
  return group;
}

// A star far too hot for life: a blue-white core with a corona that breathes.
export function hotStar(size, colour = '#9fc4ff') {
  const group = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(size * 0.18, 2),
    new THREE.MeshBasicMaterial({ color: '#f4f8ff' }),
  );
  const corona = glow(colour, size * 1.4, 0.7);
  core.userData.solid = true;
  group.add(core, glow('#ffffff', size * 0.6), corona);
  let t = 0;
  group.userData.tick = (dt) => {
    t += dt;
    corona.scale.setScalar(size * 1.4 * (1 + 0.08 * Math.sin(t * 2.3)));
  };
  return group;
}

// A red giant: a huge, dim, swollen star.
export function redGiant(size) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.IcosahedronGeometry(size * 0.3, 2),
    new THREE.MeshBasicMaterial({ color: '#ff7a4a' }),
  );
  body.userData.solid = true;
  group.add(body, glow('#ff5a3a', size * 1.6, 0.55));
  return group;
}

// A neutron star (pulsar): a tiny bright ball sweeping two beams round its tilted axis.
export function neutronStar(seed) {
  const r = rng(hs(seed + ':pulsar'));
  const group = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.08, 1),
    new THREE.MeshBasicMaterial({ color: '#ffffff' }),
  );
  core.userData.solid = true;
  group.add(core);
  group.add(glow('#bfe0ff', 0.8));
  const beams = new THREE.Group();
  for (const dir of [1, -1]) {
    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 2, 12, 1, true),
      additive({ color: '#9fd0ff', opacity: 0.35 }),
    );
    // A cone's tip is at +y. Flip the upper one so both tips sit on the star and the beams open outward.
    if (dir > 0) beam.rotation.x = Math.PI;
    beam.position.y = dir; // half the beam length: the tip lands on the star
    beams.add(beam);
  }
  beams.rotation.z = 0.5 + r() * 0.6; // beams tilted off the spin axis, so they sweep
  const spinner = new THREE.Group();
  spinner.add(beams);
  spinner.rotation.x = r() * Math.PI;
  group.add(spinner);
  group.userData.tick = (dt) => (spinner.rotation.y += dt * 4);
  return group;
}

// A black hole: a perfectly dark ball with a bright ring of light bent round it and a hot, turning accretion disc.
export function blackHole(size, seed) {
  const r = rng(hs(seed + ':hole'));
  const group = new THREE.Group();
  const hole = new THREE.Mesh(
    new THREE.SphereGeometry(size, 32, 16),
    new THREE.MeshBasicMaterial({ color: '#000000' }),
  );
  hole.userData.solid = true;
  group.add(hole);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(size * 1.08, size * 0.05, 8, 64),
    additive({ color: '#ffe8c0' }),
  );
  const disc = new THREE.Mesh(
    new THREE.RingGeometry(size * 1.4, size * 3.6, 64, 4),
    additive({ vertexColors: true, opacity: 0.85 }),
  );
  // Hot white at the inner edge, cooling to orange and fading at the outer edge.
  const pos = disc.geometry.attributes.position;
  const colours = [];
  const hot = new THREE.Color('#fff4e0');
  const cool = new THREE.Color('#ff6a20');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const k = (Math.hypot(pos.getX(i), pos.getY(i)) - size * 1.4) / (size * 2.2);
    c.copy(hot)
      .lerp(cool, k)
      .multiplyScalar(1 - k * 0.8);
    colours.push(c.r, c.g, c.b);
  }
  disc.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  const tilt = new THREE.Group();
  tilt.add(disc);
  tilt.rotation.x = -Math.PI / 2 + (r() - 0.5) * 0.8;
  tilt.rotation.z = (r() - 0.5) * 0.6;
  disc.userData.solid = ring.userData.solid = true;
  group.add(tilt, ring, glow('#ffb070', size * 5, 0.25));
  ring.onBeforeRender = (renderer, scene, camera) => ring.quaternion.copy(camera.quaternion); // light bent round it always faces you
  group.userData.tick = (dt) => (disc.rotation.z += dt * 0.6);
  return group;
}

// --- Universe --------------------------------------------------------------------------------------------

// A quasar: a black hole so bright it outshines its galaxy, firing two jets out of its poles.
export function quasar(seed, size) {
  const r = rng(hs(seed + ':quasar'));
  const group = new THREE.Group();
  const heart = glow('#ffffff', size * 0.8);
  heart.userData.solid = true;
  group.add(heart, glow('#c8b8ff', size * 2.6, 0.7));
  const jets = new THREE.Group();
  const beams = [];
  for (const dir of [1, -1]) {
    const jet = new THREE.Mesh(
      new THREE.CylinderGeometry(size * 0.03, size * 0.12, size * 5, 10, 1, true),
      additive({ color: '#9fc8ff', opacity: 0.45 }),
    );
    jet.position.y = dir * size * 2.5;
    beams.push(jet);
    jets.add(jet);
  }
  jets.rotation.set(r() * Math.PI, 0, r() * Math.PI);
  const disc = new THREE.Mesh(
    new THREE.RingGeometry(size * 0.2, size * 0.7, 48),
    additive({ color: '#ffd9a0', opacity: 0.6 }),
  );
  disc.rotation.copy(jets.rotation);
  disc.rotateX(Math.PI / 2);
  group.add(jets, disc);
  let t = r() * 10;
  group.userData.tick = (dt) => {
    t += dt;
    for (const b of beams) b.material.opacity = 0.35 + 0.15 * Math.sin(t * 3);
  };
  return group;
}

// Small galaxies scattered along the web, all in one Points object (one draw call): spirals and fuzzy ellipticals.
export function galaxySwarm(seed, spots) {
  const r = rng(hs(seed + ':swarm'));
  const coords = [];
  const colours = [];
  const c = new THREE.Color();
  const turn = new THREE.Euler();
  const v = new THREE.Vector3();
  spots.forEach((spot, i) => {
    const spiral = r() < 0.6;
    const scale = 0.025 + r() * 0.02;
    turn.set(r() * 6.3, r() * 6.3, r() * 6.3);
    const stars = spiral
      ? galaxyStars(seed + ':g' + i, 140)
      : Array.from({ length: 90 }, () => ({
          x: (r() - 0.5) * 18,
          y: (r() - 0.5) * 10,
          z: (r() - 0.5) * 12,
          heat: 1,
        }));
    for (const s of stars) {
      v.set(s.x, s.y, s.z).multiplyScalar(scale).applyEuler(turn);
      coords.push(spot.x + v.x, spot.y + v.y, spot.z + v.z);
      c.set(spiral ? '#9fb8ff' : '#ffd9a0').lerp(new THREE.Color('#ffe6c0'), s.heat * 0.6);
      colours.push(c.r, c.g, c.b);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  return new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      size: 1.4,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
  );
}

// --- Multiverse ------------------------------------------------------------------------------------------

// A pocket dimension: a small tesseract (a cube inside a cube, corners joined) whose two halves turn against each other.
export function pocketDimension(colour, size) {
  const group = new THREE.Group();
  const line = new THREE.LineBasicMaterial({ color: colour, transparent: true, opacity: 0.85 });
  const outer = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(size, size, size)),
    line,
  );
  const inner = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(size / 2, size / 2, size / 2)),
    line,
  );
  const corners = (s) =>
    [-1, 1].flatMap((x) =>
      [-1, 1].flatMap((y) => [-1, 1].map((z) => new THREE.Vector3(x, y, z).multiplyScalar(s / 2))),
    );
  const struts = new THREE.BufferGeometry().setFromPoints(
    corners(size).flatMap((p, i) => [p, corners(size / 2)[i]]),
  );
  const joins = new THREE.LineSegments(struts, line.clone());
  joins.material.opacity = 0.4;
  group.add(outer, inner, joins, glow(colour, size * 1.2, 0.35));
  group.userData.tick = (dt) => {
    group.rotation.y += dt * 0.4;
    group.rotation.x += dt * 0.15;
    inner.rotation.y -= dt * 0.9; // the inner cube turns the other way: the "fourth dimension" folding through
  };
  return group;
}

// A fold: a see-through ribbon of bent space that ripples, hung between two universes.
export function fold(from, to, colour, seed) {
  const r = rng(hs(seed + ':fold'));
  const length = from.distanceTo(to);
  const shape = new THREE.PlaneGeometry(length, 2.4 + r() * 1.6, 48, 6);
  const flat = shape.attributes.position.array.slice();
  const ribbon = new THREE.Mesh(shape, additive({ color: colour, opacity: 0.28 }));
  const group = new THREE.Group();
  group.add(ribbon);
  group.position.copy(from).add(to).multiplyScalar(0.5);
  group.lookAt(to);
  group.rotateY(Math.PI / 2); // the plane's length (local x) now runs from one universe to the other
  group.rotateX(r() * Math.PI); // each fold twists its own way
  const pos = shape.attributes.position;
  let t = r() * 10;
  group.userData.tick = (dt) => {
    t += dt;
    for (let i = 0; i < pos.count; i++) {
      const x = flat[i * 3];
      const y = flat[i * 3 + 1];
      pos.setZ(i, Math.sin(x * 0.9 + t) * 0.6 + Math.sin(y * 1.7 + x * 0.3 + t * 0.7) * 0.25);
    }
    pos.needsUpdate = true;
  };
  return group;
}

// A wormhole: a glowing tube arching from one universe to another, with light flowing along it.
export function wormhole(from, to, colour) {
  const mid = from.clone().add(to).multiplyScalar(0.5);
  mid.y += from.distanceTo(to) * 0.35; // arch over the gap
  const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
  const tube = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 48, 0.18, 8),
    additive({ color: colour, opacity: 0.22 }),
  );
  const sparks = curve.getSpacedPoints(24);
  const flow = pointsOf(
    sparks.flatMap((p) => [p.x, p.y, p.z]),
    { color: '#ffffff', size: 0.18, opacity: 0.9, blending: THREE.AdditiveBlending },
  );
  const group = new THREE.Group();
  group.add(tube, flow);
  let t = 0;
  const pos = flow.geometry.attributes.position;
  group.userData.tick = (dt) => {
    t = (t + dt * 0.15) % 1;
    for (let i = 0; i < pos.count; i++) {
      const p = curve.getPoint((i / pos.count + t) % 1);
      pos.setXYZ(i, p.x, p.y, p.z);
    }
    pos.needsUpdate = true;
  };
  return group;
}

// Far-off bubble universes in every direction, for the Multiverse sky.
export function farBubbles(places) {
  const group = new THREE.Group();
  places.forEach((p, i) => {
    const colour = new THREE.Color().setHSL(p.roll / (2 * Math.PI), 0.45, 0.55); // roll is an angle: use it as a hue
    const size = 2 + (i % 4) * 1.3;
    const ball = new THREE.Mesh(
      new THREE.IcosahedronGeometry(size, 1),
      new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.12, depthWrite: false }),
    );
    const halo = glow('#' + colour.getHexString(), size * 2.5, 0.25);
    ball.position.set(p.x, p.y, p.z);
    halo.position.copy(ball.position);
    group.add(ball, halo);
  });
  return group;
}
