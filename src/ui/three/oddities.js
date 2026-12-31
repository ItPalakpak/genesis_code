// The oddities of the space layers in 3D (game/oddities.js): hidden realms, anomalies, Dyson spheres, cylinder
// habitats and band worlds. Hidden realms and Dyson spheres can be clicked and entered; anomalies and megastructures
// give their tile on a click (the hint names them) and hold nothing to enter.
import * as THREE from 'three';
import { hs, rng } from '../../game/world.js';
import { ODD, habitatOf, bandWorldOf, planetBandOf } from '../../game/oddities.js';
import { glow } from './env.js';
import { blackHole } from './bodies.js';

const TURN = Math.PI * 2;
const lit = (color, more = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...more });
const bright = (color, opacity = 1) =>
  new THREE.MeshBasicMaterial({
    color,
    transparent: opacity < 1,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: opacity === 1,
  });
const picks = (group, tile) =>
  group.traverse((o) => {
    if (!o.isMesh) return;
    o.userData.pick = () => tile;
    delete o.userData.solid; // a click names the oddity (the hint), never falls through
  });

// A hidden realm: what it is, but veiled, and with a pale shimmer round it so a careful eye finds it.
function hidden(cell, size, seed) {
  const r = rng(hs(seed + ':hidden'));
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.IcosahedronGeometry(size, 2),
    lit('#b9a6e8', { emissive: '#3a2a66', transparent: true, opacity: 0.8 }),
  );
  const veil = new THREE.Mesh(new THREE.IcosahedronGeometry(size * 1.5, 1), bright('#d8c8ff', 0.15));
  veil.material.wireframe = true;
  group.add(body, veil, glow('#d0b0ff', size * 6, 0.45));
  group.userData.tick = (dt) => {
    veil.rotation.y += dt * 0.3;
    veil.rotation.x += dt * 0.11;
  };
  group.rotation.y = r() * TURN;
  return group;
}

// A wormhole: a turning funnel of light with a dark mouth.
function wormhole(size) {
  const group = new THREE.Group();
  const points = [];
  for (let k = 0; k <= 16; k++)
    points.push(new THREE.Vector2(size * (0.2 + 1.2 / (1 + k * 0.7)), (k / 16) * size * 2 - size));
  const funnel = new THREE.Mesh(new THREE.LatheGeometry(points, 32), bright('#7a5cff', 0.5));
  funnel.material.wireframe = true;
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(size * 0.3, 24), bright('#000000'));
  mouth.rotation.x = -Math.PI / 2;
  mouth.position.y = size;
  group.add(funnel, mouth, glow('#9a7cff', size * 5, 0.5));
  group.userData.tick = (dt) => (funnel.rotation.y += dt * 1.5);
  return group;
}

// A white hole: a black hole's opposite, pouring light out of a point.
function whiteHole(size) {
  const group = new THREE.Group();
  const core = new THREE.Mesh(new THREE.SphereGeometry(size * 0.5, 24, 12), bright('#ffffff'));
  const rays = new THREE.Group();
  for (let k = 0; k < 12; k++) {
    const ray = new THREE.Mesh(
      new THREE.ConeGeometry(size * 0.12, size * 3, 6, 1, true),
      bright('#e0f0ff', 0.4),
    );
    ray.position.y = size * 1.5;
    const arm = new THREE.Group();
    arm.add(ray);
    arm.rotation.set(Math.sin(k * 2.4) * Math.PI, (k / 12) * TURN, 0);
    rays.add(arm);
  }
  group.add(core, rays, glow('#ffffff', size * 8, 0.8));
  group.userData.tick = (dt) => (rays.rotation.y -= dt * 0.4);
  return group;
}

// A magnetar: a tiny, spinning star with two beams and the lines of its field round it.
function magnetar(size) {
  const group = new THREE.Group();
  const spin = new THREE.Group();
  spin.add(new THREE.Mesh(new THREE.SphereGeometry(size * 0.25, 16, 8), bright('#c0e0ff')));
  for (const s of [1, -1]) {
    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(size * 0.25, size * 4, 8, 1, true),
      bright('#80c0ff', 0.35),
    );
    beam.position.y = s * size * 2;
    beam.rotation.z = s > 0 ? Math.PI : 0;
    spin.add(beam);
  }
  for (let k = 0; k < 4; k++) {
    const loop = new THREE.Mesh(
      new THREE.TorusGeometry(size * (0.7 + k * 0.25), 0.02, 4, 48),
      bright('#6aa0ff', 0.5),
    );
    loop.rotation.y = (k / 4) * Math.PI;
    spin.add(loop);
  }
  spin.rotation.z = 0.5;
  group.add(spin, glow('#a0d0ff', size * 5, 0.5));
  group.userData.tick = (dt) => (spin.rotation.y += dt * 6);
  return group;
}

// A cosmic string: a thread of folded space, impossibly thin and long, bending the light round it.
function cosmicString(size, seed) {
  const r = rng(hs(seed + ':string'));
  const points = [];
  for (let k = 0; k <= 40; k++)
    points.push(
      new THREE.Vector3(
        (k / 40 - 0.5) * size * 8,
        Math.sin(k * 0.5 + r() * 6) * size * 0.6,
        Math.cos(k * 0.3) * size,
      ),
    );
  const line = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 80, 0.04, 4),
    bright('#ffe8ff'),
  );
  const group = new THREE.Group();
  group.add(line, glow('#ff9cf0', size * 4, 0.35));
  group.rotation.y = r() * TURN;
  return group;
}

// A tear: a long, jagged rent of light (between universes, in time, or the bubble of a false vacuum).
function tear(size, colour, seed) {
  const r = rng(hs(seed + ':tear'));
  const shape = new THREE.Shape();
  shape.moveTo(0, -size * 1.6);
  for (let k = 1; k < 10; k++)
    shape.lineTo((r() - 0.5) * size * 0.6 + (k % 2 ? 0.25 : -0.25) * size, -size * 1.6 + k * size * 0.32);
  shape.lineTo(0, size * 1.6);
  for (let k = 9; k > 0; k--) shape.lineTo((r() - 0.5) * size * 0.2, -size * 1.6 + k * size * 0.32);
  const rent = new THREE.Mesh(new THREE.ShapeGeometry(shape), bright(colour, 0.85));
  rent.onBeforeRender = (renderer, scene, camera) => rent.quaternion.copy(camera.quaternion);
  const group = new THREE.Group();
  group.add(rent, glow(colour, size * 5, 0.5));
  return group;
}

// A bubble, dark or bright: a great attractor pulls everything to it, a false vacuum spreads, a dark flow drifts.
function bubble(size, colour, inside) {
  const group = new THREE.Group();
  const skin = new THREE.Mesh(new THREE.SphereGeometry(size, 24, 12), bright(colour, 0.2));
  const core = new THREE.Mesh(new THREE.SphereGeometry(size * 0.35, 16, 8), bright(inside));
  group.add(skin, core, glow(colour, size * 4, 0.4));
  group.userData.tick = (dt) => {
    group.userData.t = (group.userData.t ?? 0) + dt;
    skin.scale.setScalar(1 + Math.sin(group.userData.t * 1.4) * 0.06);
  };
  return group;
}

// A dead ark: a long ship nobody steers any more, drifting and slowly turning.
function ark(size) {
  const group = new THREE.Group();
  const hull = new THREE.Mesh(
    new THREE.CylinderGeometry(size * 0.18, size * 0.25, size * 2.4, 8),
    lit('#5a5a60'),
  );
  hull.rotation.z = Math.PI / 2;
  const prow = new THREE.Mesh(new THREE.ConeGeometry(size * 0.18, size * 0.6, 8), lit('#4a4a50'));
  prow.rotation.z = -Math.PI / 2;
  prow.position.x = size * 1.5;
  const breach = new THREE.Mesh(new THREE.SphereGeometry(size * 0.1, 8, 4), bright('#ff6030'));
  breach.position.set(-size * 0.3, size * 0.2, 0);
  group.add(hull, prow, breach);
  group.userData.tick = (dt) => (group.rotation.y += dt * 0.05);
  return group;
}

// The anomaly named `name` on its tile: each kind looks its own way.
export function anomaly(name, size, seed) {
  if (name === 'black hole' || name === 'rogue black hole') return blackHole(size * 0.35, seed + name);
  if (name === 'wormhole') return wormhole(size);
  if (name === 'white hole') return whiteHole(size);
  if (name === 'magnetar') return magnetar(size);
  if (name === 'cosmic string') return cosmicString(size, seed);
  if (name === 'time rift') return tear(size, '#7ad0ff', seed);
  if (name === 'tear between universes' || name === 'bleeding membrane') return tear(size, '#ff4fd8', seed);
  if (name === 'great attractor') return bubble(size, '#6a3aa8', '#000000');
  if (name === 'false vacuum bubble') return bubble(size, '#3affc8', '#e8fff8');
  if (name === 'dark flow') return bubble(size, '#202838', '#405070');
  if (name === 'derelict ark') return ark(size);
  return bubble(size, '#ff4fd8', '#000000');
}

// A star caged in a Dyson sphere: its light shows only through the gaps of the shell.
export function dysonStar(size, seed) {
  const r = rng(hs(seed + ':dyson'));
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.SphereGeometry(size * 0.45, 16, 8), bright('#ffd890')));
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 1), lit('#8a6a3a'));
  const keep = [];
  const pos = shell.geometry.attributes.position; // an icosahedron's faces come three corners each
  const cover = 0.6 + r() * 0.35; // share of the shell built
  for (let f = 0; f < pos.count / 3; f++)
    if (r() < cover)
      for (let v = 0; v < 3; v++) keep.push(pos.getX(f * 3 + v), pos.getY(f * 3 + v), pos.getZ(f * 3 + v));
  const plates = new THREE.BufferGeometry();
  plates.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
  plates.computeVertexNormals();
  const shellMesh = new THREE.Mesh(plates, lit('#8a6a3a', { side: THREE.DoubleSide }));
  const frame = new THREE.LineSegments(
    new THREE.WireframeGeometry(shell.geometry),
    new THREE.LineBasicMaterial({ color: '#e0b060' }),
  );
  group.add(shellMesh, frame, glow('#ffb050', size * 3, 0.35));
  group.userData.tick = (dt) => (group.rotation.y += dt * 0.1);
  return group;
}

// A cylinder habitat: a hollow world spun round its long axis so its people stand on the inside. A shell of land
// strips and window strips, end caps, sometimes long mirrors folded out along its sides, sometimes a twin.
export function habitat(seed, x, y) {
  const h = habitatOf(seed, x, y);
  const group = new THREE.Group();
  const one = (sign) => {
    const spin = new THREE.Group();
    const strips = 6;
    for (let k = 0; k < strips; k++) {
      const land = k % 2 === 0;
      const strip = new THREE.Mesh(
        new THREE.CylinderGeometry(
          h.radius,
          h.radius,
          h.length,
          6,
          1,
          true,
          (k / strips) * TURN,
          TURN / strips,
        ),
        land
          ? lit(`hsl(${(h.hue % 120) + 80} 45% 40%)`, { side: THREE.DoubleSide })
          : bright('#bfe6ff', 0.55),
      );
      spin.add(strip);
    }
    for (const end of [1, -1]) {
      const cap = new THREE.Mesh(
        new THREE.CircleGeometry(h.radius, 18),
        lit('#8a9098', { side: THREE.DoubleSide }),
      );
      cap.rotation.x = Math.PI / 2;
      cap.position.y = (end * h.length) / 2;
      spin.add(cap);
    }
    for (let k = 1; k <= h.rings; k++) {
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(h.radius * 1.02, h.radius * 0.04, 4, 24),
        bright('#ffe8a0'),
      );
      band.rotation.x = Math.PI / 2;
      band.position.y = (k / (h.rings + 1) - 0.5) * h.length;
      spin.add(band);
    }
    for (let k = 0; k < h.mirrors; k++) {
      const mirror = new THREE.Mesh(
        new THREE.PlaneGeometry(h.radius * 1.6, h.length),
        bright('#d8eeff', 0.35),
      );
      const arm = new THREE.Group();
      mirror.position.x = h.radius * 1.9;
      mirror.rotation.y = 0.5;
      arm.add(mirror);
      arm.rotation.y = (k / h.mirrors) * TURN + 0.5;
      spin.add(arm);
    }
    const holder = new THREE.Group();
    holder.add(spin);
    holder.position.x = sign * (h.twin ? h.radius * 1.3 : 0);
    holder.userData.spin = spin;
    holder.userData.sign = sign;
    return holder;
  };
  const parts = h.twin ? [one(1), one(-1)] : [one(1)];
  group.add(...parts);
  group.rotation.set(Math.PI / 2, h.tilt, 0);
  group.userData.tick = (dt) =>
    parts.forEach((p) => (p.userData.spin.rotation.y += dt * h.spin * p.userData.sign));
  return group;
}

// A band of land round a sun or a planet: ground in a strip as wide as `width`, with seas in it, walls along both
// rims, and squares of shade on an inner ring that turn to make its night.
function band(radius, width, look, seed) {
  const r = rng(hs(seed + ':bandlook'));
  const group = new THREE.Group();
  const spin = new THREE.Group();
  const pieces = 96;
  for (let k = 0; k < pieces; k++) {
    const sea = r() < look.sea;
    const land = new THREE.Mesh(
      new THREE.CylinderGeometry(
        radius,
        radius,
        width,
        2,
        1,
        true,
        (k / pieces) * TURN,
        TURN / pieces + 0.002,
      ),
      sea
        ? lit(`hsl(${205 + r() * 15} 55% ${30 + r() * 12}%)`, { side: THREE.DoubleSide })
        : lit(`hsl(${look.hue + r() * 30} 40% ${28 + r() * 16}%)`, { side: THREE.DoubleSide }),
    );
    spin.add(land);
  }
  if (look.walls)
    for (const side of [1, -1]) {
      const wall = new THREE.Mesh(
        new THREE.TorusGeometry(radius - width * 0.06, width * 0.06, 3, 128),
        lit('#9aa0a8'),
      );
      wall.rotation.x = Math.PI / 2;
      wall.position.y = (side * width) / 2;
      spin.add(wall);
    }
  group.add(spin);
  if (look.shades) {
    const shades = new THREE.Group();
    for (let k = 0; k < look.shades; k++) {
      const shade = new THREE.Mesh(
        new THREE.PlaneGeometry(radius * 0.35, width * 0.9),
        bright('#101418', 0.85),
      );
      const arm = new THREE.Group();
      shade.position.z = radius * 0.55;
      arm.add(shade);
      arm.rotation.y = (k / look.shades) * TURN;
      shades.add(arm);
    }
    group.add(shades);
    group.userData.shades = shades;
  }
  group.userData.tick = (dt) => {
    spin.rotation.y += dt * look.spin;
    if (group.userData.shades) group.userData.shades.rotation.y -= dt * look.spin * 2;
  };
  return group;
}

// The band world round a system's sun, if it has one (bandWorldOf), as wide as its orbit; its tiles give clicks.
export function sunBand(seed, tileOfHit) {
  const look = bandWorldOf(seed);
  if (!look) return null;
  const group = band(look.r, look.width, look, seed);
  group.rotation.x = look.tilt;
  group.traverse((o) => o.isMesh && (o.userData.pick = tileOfHit));
  return group;
}

// A band of land round a planet's middle instead of a ring, on about one planet in six.
export function planetBand(seed, x, y, radius) {
  const look = planetBandOf(seed, x, y);
  if (!look) return null;
  const group = band(
    radius * look.reach,
    Math.max(0.08, radius * look.width),
    { ...look, sea: 0.3, walls: true, shades: 0, spin: 0.2 },
    `${seed}:${x},${y}`,
  );
  group.rotation.set(look.tilt, 0, look.tilt / 2);
  return group;
}

// The thing on an oddity's tile in the space layers, placed at `at`, or null for a tile drawn elsewhere (band worlds).
export function oddityOn(cell, tile, at, seed, size = 1) {
  let group = null;
  if (cell.kind === 'secret') group = hidden(cell, size * 0.45, `${seed}:${tile.x},${tile.y}`);
  else if (cell.kind === 'anomaly') group = anomaly(cell.n, size, `${seed}:${tile.x},${tile.y}`);
  else if (cell.kind === 'dyson') group = dysonStar(size * 0.6, `${seed}:${tile.x},${tile.y}`);
  else if (cell.kind === 'habitat') group = habitat(seed, tile.x, tile.y);
  if (!group) return null;
  group.position.copy(at);
  picks(group, tile);
  // anomalies swallow clicks on their dark cores, as a black hole's do; everything else gives its tile
  return group;
}

export const isDrawnOddity = (cell) => cell.kind && cell.n !== ODD.band;
