// The layers past the Multiverse in 3D (Reality … the Megaverses): every realm on the map (beyondCentres) as a body
// of the level's own kind, the medium between them, hidden realms as small shimmering gates and anomalies as dark
// knots that can be seen and not entered. How a level looks follows its motif (lore/infiniteMana.js `look`), drawn
// from what the novel says of it: Cosmoses afloat on the Ruination Sea, Realities as strata, the Havens' Boundary
// rings, forged Omniverses, the three Megalos, the Wheel of Existence, Folds and the Loom's threads, the gap of
// Ginnungagap, the Scales, Source pillars, Carcosa's spires, the axes of the Dimensions of Existence, THE Mountain's
// Essara terraces and the countless Mountains of the Megaverses. Clicks go by the tile under the point.
import * as THREE from 'three';
import { W, H, hs, rng } from '../../game/world.js';
import { discPos, discTile } from '../../game/space.js';
import { beyondCentres, levelOf } from '../../game/beyondMap.js';
import { glow, starfield } from './env.js';
import { dustCloud, pocketDimension } from './bodies.js';
import { detailFor } from './beyondDetail.js';

const ROW = 1.2; // as beyondMap.js and the Multiverse
const UP = new THREE.Vector3(0, 1, 0);
const pickDisc = (hit) => discTile(hit.point.x, hit.point.z, ROW);
const at = (x, y) => discPos(x + 0.5, y + 0.5, ROW);
const colourOf = (hue, s = 0.55, l = 0.6) => new THREE.Color().setHSL(hue / 360, s, l);
const hexOf = (c) => '#' + c.getHexString();

const basic = (color, opacity = 1, extra = {}) =>
  new THREE.MeshBasicMaterial({
    color,
    transparent: opacity < 1,
    opacity,
    depthWrite: opacity >= 1,
    ...extra,
  });
const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
const picked = (mesh) => ((mesh.userData.pick = pickDisc), mesh);

// How far each realm's tiles reach, so a body is as big as its realm on the map.
function realmsOf(view, centres) {
  const tiles = centres.map(() => 0);
  view.g.forEach((cell) => cell.kind === 'realm' && tiles[cell.centre]++);
  return centres.map((p, i) => ({
    ...p,
    ...at(p.x - 0.5, p.y - 0.5),
    tiles: tiles[i],
    r: Math.sqrt(tiles[i] / Math.PI),
  }));
}

// --- bodies: one per realm on the map, by motif ---
const BODIES = {
  sea: (p) => bubble(p, 0.9), // a Cosmos afloat on the Ruination Sea
  strata: (p, seed) => plates(p, seed),
  rings: (p, seed, i) => (i % 2 ? haven(p, true) : haven(p, false)), // Vitalis and Vacuous Havens
  crystal: (p, seed) => crystal(p, seed),
  triad: (p, seed) => cluster(p, seed),
  atlas: (p) => glyphTile(p),
  wheel: (p) => bubble(p, 0.7),
  folds: (p) => knot(p, 0.45),
  threads: (p) => knot(p, 0.35),
  gap: (p) => ember(p),
  scales: (p) => eye(p),
  pillars: (p) => sourceWell(p),
  spires: (p, seed) => tower(p, seed),
  lattice: (p) => tesseract(p),
  mountain: (p) => terraceRealm(p),
  range: (p, seed) => peak(p, seed),
};

function bubble(p, opacity) {
  const c = colourOf(p.hue);
  const r = Math.max(0.8, p.r * 0.75);
  const shape = new THREE.IcosahedronGeometry(r, 2);
  const group = new THREE.Group();
  group.add(
    picked(new THREE.Mesh(shape, basic(c, 0.18 * opacity))),
    new THREE.LineSegments(
      new THREE.EdgesGeometry(shape),
      new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.5 }),
    ),
    glow(hexOf(c), r * 1.8, 0.35),
  );
  group.position.set(p.x, r * 0.6, p.z);
  let t = p.hue;
  group.userData.tick = (dt) => {
    t += dt;
    group.position.y = r * 0.6 + Math.sin(t * 0.5) * 0.3;
  };
  return group;
}

function plates(p, seed) {
  const r = rng(hs(seed + ':plates' + p.hue));
  const group = new THREE.Group();
  const c = colourOf(p.hue, 0.5, 0.55);
  for (let k = 0; k < 4; k++) {
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(p.r * (0.9 - k * 0.15), p.r * (0.9 - k * 0.15), 0.12, 6),
      basic(c, 0.35 + k * 0.1),
    );
    plate.position.y = k * 0.6 + r() * 0.2;
    plate.rotation.y = r() * Math.PI;
    group.add(picked(plate));
  }
  group.add(glow(hexOf(c), p.r * 1.5, 0.25));
  group.position.set(p.x, 0.4, p.z);
  group.userData.tick = (dt) => (group.rotation.y += dt * 0.05);
  return group;
}

function haven(p, vacuous) {
  const c = vacuous ? new THREE.Color('#2a2440') : colourOf(p.hue, 0.8, 0.65);
  const group = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(Math.max(0.6, p.r * 0.45), 1),
    lambert(c, { emissive: vacuous ? 0x000000 : c, emissiveIntensity: 0.6 }),
  );
  group.add(picked(core));
  for (let k = 1; k <= 3; k++) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(p.r * (0.4 + k * 0.18), 0.04, 6, 48),
      basic(vacuous ? '#8a7fb0' : '#ffe3a0', 0.6),
    );
    ring.rotation.x = Math.PI / 2 + k * 0.15;
    group.add(ring);
  }
  group.add(glow(vacuous ? '#4a3a70' : '#ffd890', p.r * 2, vacuous ? 0.2 : 0.4));
  group.position.set(p.x, 1, p.z);
  group.userData.tick = (dt) => (group.rotation.y += dt * (vacuous ? -0.1 : 0.1));
  return group;
}

function crystal(p, seed) {
  const r = rng(hs(seed + ':crystal' + p.hue));
  const c = colourOf(p.hue, 0.6, 0.65);
  const size = Math.max(0.7, p.r * 0.55);
  const group = new THREE.Group();
  const main = new THREE.Mesh(
    new THREE.OctahedronGeometry(size, 0),
    lambert(c, { emissive: c, emissiveIntensity: 0.35 }),
  );
  main.scale.y = 1.6;
  group.add(picked(main), glow(hexOf(c), size * 3, 0.3));
  for (let k = 0; k < 3; k++) {
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(size * 0.35, 0), lambert(c));
    shard.position.set((r() - 0.5) * size * 2.5, (r() - 0.3) * size, (r() - 0.5) * size * 2.5);
    group.add(picked(shard));
  }
  group.position.set(p.x, size * 1.2, p.z);
  group.userData.tick = (dt) => (main.rotation.y += dt * 0.3);
  return group;
}

function cluster(p, seed) {
  const r = rng(hs(seed + ':cluster' + p.hue));
  const c = colourOf(p.hue, 0.7, 0.65);
  const pts = [];
  for (let k = 0; k < 160; k++) {
    const v = new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.6, r() - 0.5)
      .normalize()
      .multiplyScalar(p.r * Math.cbrt(r()));
    pts.push(v.x, v.y, v.z);
  }
  const group = new THREE.Group();
  group.add(
    new THREE.Points(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)),
      new THREE.PointsMaterial({ color: c, size: 0.12 }),
    ),
    picked(new THREE.Mesh(new THREE.SphereGeometry(p.r * 0.8, 10, 8), basic(c, 0.06))),
    glow(hexOf(c), p.r * 1.6, 0.3),
  );
  group.position.set(p.x, 1, p.z);
  group.userData.tick = (dt) => (group.rotation.y += dt * 0.08);
  return group;
}

function glyphTile(p) {
  const c = colourOf(p.hue, 0.6, 0.55);
  const group = new THREE.Group();
  const slab = new THREE.Mesh(new THREE.BoxGeometry(p.r * 1.3, 0.25, p.r * 1.3), lambert(c));
  const rune = new THREE.Mesh(
    new THREE.RingGeometry(p.r * 0.3, p.r * 0.42, 6),
    basic('#bff8ff', 0.8, { side: THREE.DoubleSide }),
  );
  rune.rotation.x = -Math.PI / 2;
  rune.position.y = 0.2;
  group.add(picked(slab), rune, glow('#7fe8ff', p.r, 0.25));
  group.position.set(p.x, 0.1, p.z);
  group.userData.tick = (dt) => (rune.rotation.z += dt * 0.4);
  return group;
}

function knot(p, thickness) {
  const c = colourOf(p.hue, 0.6, 0.6);
  const size = Math.max(0.5, p.r * 0.4);
  const group = new THREE.Group();
  const k = new THREE.Mesh(
    new THREE.TorusKnotGeometry(size, size * thickness * 0.5, 64, 8),
    lambert(c, { emissive: c, emissiveIntensity: 0.3 }),
  );
  group.add(picked(k), glow(hexOf(c), size * 3, 0.3));
  group.position.set(p.x, 1.2, p.z);
  group.userData.tick = (dt) => (k.rotation.y += dt * 0.25);
  return group;
}

function ember(p) {
  const hot = p.hue < 100 || p.hue > 300; // Muspelheim's fire or Niflheim's frost
  const c = new THREE.Color(hot ? '#ff7a2a' : '#8fe0ff');
  const size = Math.max(0.4, p.r * 0.3);
  const group = new THREE.Group();
  group.add(
    picked(new THREE.Mesh(new THREE.IcosahedronGeometry(size, 1), basic(c))),
    glow(hexOf(c), size * 5, 0.5),
  );
  group.position.set(p.x, 1 + (p.hue % 3), p.z);
  let t = p.hue;
  group.userData.tick = (dt) => {
    t += dt;
    group.position.y = 1 + (p.hue % 3) + Math.sin(t * 0.7) * 0.5;
  };
  return group;
}

function eye(p) {
  const c = colourOf(p.hue, 0.5, 0.6);
  const group = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(p.r * 0.7, p.r * 0.8, 0.2, 24), lambert(c));
  const iris = new THREE.Mesh(
    new THREE.RingGeometry(p.r * 0.15, p.r * 0.35, 24),
    basic('#ffffff', 0.7, { side: THREE.DoubleSide }),
  );
  iris.rotation.x = -Math.PI / 2;
  iris.position.y = 0.15;
  group.add(picked(disc), iris);
  group.position.set(p.x, 0.3, p.z);
  return group;
}

function sourceWell(p) {
  const c = colourOf(p.hue, 0.7, 0.6);
  const group = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(p.r * 0.5, p.r * 0.7, 0.4, 12), lambert(c));
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25, 0.4, 14, 12, 1, true),
    basic(c, 0.35, { blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
  );
  beam.position.y = 7;
  group.add(picked(base), beam, glow(hexOf(c), 3, 0.5));
  group.position.set(p.x, 0, p.z);
  return group;
}

function tower(p, seed) {
  const r = rng(hs(seed + ':spire' + p.hue));
  const group = new THREE.Group();
  const height = 3 + r() * 5;
  const spire = new THREE.Mesh(
    new THREE.ConeGeometry(Math.max(0.4, p.r * 0.3), height, 5),
    lambert('#3a3214', { emissive: '#4a3a06', emissiveIntensity: 0.4 }),
  );
  spire.position.y = height / 2;
  group.add(picked(spire), glow('#ffe066', 1.5, 0.4));
  group.children[1].position.y = height;
  group.position.set(p.x, 0, p.z);
  return group;
}

function tesseract(p) {
  const c = colourOf(p.hue, 0.6, 0.65);
  const cube = pocketDimension(hexOf(c), Math.max(1, p.r * 0.9));
  const hit = picked(new THREE.Mesh(new THREE.BoxGeometry(p.r, p.r, p.r), basic(c, 0.05)));
  cube.add(hit);
  cube.position.set(p.x, 1.4, p.z);
  return cube;
}

// THE Mountain: one realm on each terrace, the higher the nearer the summit.
function terraceRealm(p) {
  const c = colourOf(p.hue, 0.3, 0.7);
  const shrine = new THREE.Mesh(
    new THREE.BoxGeometry(0.6, 0.6, 0.6),
    lambert(c, { emissive: c, emissiveIntensity: 0.25 }),
  );
  shrine.position.set(p.x, mountainHeight(p.x, p.z) + 0.3, p.z);
  return picked(shrine);
}
const SUMMIT = 14;
const FOOT = 17; // the mountain's foot, from its middle
const ESSARA = 13; // terraces, one for each level of Essara
export const mountainHeight = (x, z) => Math.max(0, SUMMIT * (1 - Math.hypot(x, z / 0.62) / FOOT));

function peak(p, seed) {
  const r = rng(hs(seed + ':peak' + p.hue));
  const height = 3 + r() * 6;
  const group = new THREE.Group();
  const rock = new THREE.Mesh(new THREE.ConeGeometry(Math.max(1, p.r * 0.9), height, 7), lambert('#5a6070'));
  rock.position.y = height / 2;
  const snow = new THREE.Mesh(
    new THREE.ConeGeometry(Math.max(1, p.r * 0.9) * 0.35, height * 0.35, 7),
    lambert('#e8eef5'),
  );
  snow.position.y = height * 0.825;
  group.add(picked(rock), picked(snow));
  group.position.set(p.x, 0, p.z);
  return group;
}

// --- the medium between the realms, by motif ---
const plane = (colour, opacity, y = 0, segments = 1) => {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(W + 30, H * ROW + 30, segments, segments),
    basic(colour, opacity, { side: THREE.DoubleSide }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  return mesh;
};

function medium(level, seed, list) {
  const group = new THREE.Group();
  const tone = level.look.medium;
  const motif = level.look.motif;
  const r = rng(hs(seed + ':medium'));
  if (motif === 'sea' || motif === 'folds') {
    // the Ruination Sea, or a Fold: a sheet that heaves slowly
    const sheet = plane(tone, motif === 'sea' ? 0.85 : 0.5, -0.6, 48);
    const pos = sheet.geometry.attributes.position;
    const base = pos.array.slice();
    let t = 0;
    sheet.userData.tick = (dt) => {
      t += dt;
      for (let i = 0; i < pos.count; i++) {
        const [x, y] = [base[i * 3], base[i * 3 + 1]];
        const wave =
          motif === 'sea'
            ? Math.sin(x * 0.3 + t) * 0.25 + Math.cos(y * 0.25 + t * 0.7) * 0.2
            : Math.sin(x * 0.18 + t * 0.2) * 2.2;
        pos.array[i * 3 + 2] = wave;
      }
      pos.needsUpdate = true;
    };
    group.add(sheet);
  } else if (motif === 'strata') {
    for (let k = 0; k < 4; k++) group.add(plane(tone, 0.12, -2 - k * 1.5));
  } else if (motif === 'rings') {
    for (let k = 1; k <= 9; k++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(k * 2.4, 0.05, 6, 96),
        basic(k % 3 === 0 ? '#ffd27a' : tone, 0.6),
      );
      ring.rotation.x = Math.PI / 2;
      ring.scale.y = ROW * 0.55;
      group.add(ring);
    }
  } else if (motif === 'crystal') {
    for (let k = 0; k < 14; k++) {
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 30, 4),
        basic('#cfe0ff', 0.12, { blending: THREE.AdditiveBlending }),
      );
      shaft.position.set((r() - 0.5) * W, 8, (r() - 0.5) * H * ROW);
      shaft.rotation.z = (r() - 0.5) * 0.6;
      group.add(shaft);
    }
  } else if (motif === 'triad') {
    ['#c84040', '#4a2a7a', '#4080d0'].forEach((colour, k) => {
      const cloud = dustCloud(seed + ':megalos' + k, colour, 22);
      const a = (k / 3) * Math.PI * 2;
      cloud.position.set(Math.cos(a) * 12, 0, Math.sin(a) * 9);
      group.add(cloud);
    });
  } else if (motif === 'atlas') {
    const grid = new THREE.GridHelper(W + 20, 30, '#2a7f8a', tone);
    grid.position.y = -0.1;
    group.add(grid);
  } else if (motif === 'wheel') {
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(15, 0.35, 8, 120),
      lambert('#a8823a', { emissive: '#3a2a08' }),
    );
    rim.rotation.x = Math.PI / 2;
    rim.scale.y = 0.7;
    const hub = list[0];
    for (const p of list.slice(1)) {
      const from = new THREE.Vector3(hub.x, 0.5, hub.z);
      const to = new THREE.Vector3(p.x, 0.5, p.z);
      const spoke = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.12, from.distanceTo(to), 6),
        lambert('#8a6a2a'),
      );
      spoke.position.copy(from).add(to).multiplyScalar(0.5);
      spoke.quaternion.setFromUnitVectors(UP, to.clone().sub(from).normalize());
      group.add(spoke);
    }
    group.add(rim);
    group.userData.tick = (dt) => (group.rotation.y += dt * 0.03); // the Wheel turns
  } else if (motif === 'threads') {
    const lines = [];
    for (let k = -20; k <= 20; k += 2)
      lines.push(k, 0.2, -16, k, 0.2, 16, -21, 0.6, k * 0.75, 21, 0.6, k * 0.75);
    group.add(
      new THREE.LineSegments(
        new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines, 3)),
        new THREE.LineBasicMaterial({ color: '#c06090', transparent: true, opacity: 0.45 }),
      ),
    );
  } else if (motif === 'gap') {
    const fire = glow('#ff6a1a', 40, 0.25);
    fire.position.set(-22, 0, 0);
    const frost = glow('#6ad0ff', 40, 0.25);
    frost.position.set(22, 0, 0);
    group.add(fire, frost, dustCloud(seed + ':mist', '#40506a', 30));
  } else if (motif === 'scales') {
    for (let k = 0; k < 7; k++) {
      const tier = new THREE.Mesh(
        new THREE.CylinderGeometry(20 - k * 2.6, 20 - k * 2.6, 0.08, 64, 1, true),
        basic('#8090c0', 0.15, { side: THREE.DoubleSide }),
      );
      tier.position.y = -1 - k * 0.8;
      group.add(tier);
    }
  } else if (motif === 'pillars' || motif === 'spires') {
    group.add(plane(tone, 1, -0.05));
    if (motif === 'spires')
      for (const x of [-8, 6]) {
        const sun = glow('#ffd84a', 6, 0.8);
        sun.position.set(x, 22, -30); // two suns over the lake of Carcosa
        group.add(sun);
      }
  } else if (motif === 'lattice') {
    const lines = [];
    for (let x = -20; x <= 20; x += 5) for (let z = -16; z <= 16; z += 4) lines.push(x, -3, z, x, 6, z);
    group.add(
      new THREE.LineSegments(
        new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines, 3)),
        new THREE.LineBasicMaterial({ color: '#5a5aff', transparent: true, opacity: 0.25 }),
      ),
    );
  } else if (motif === 'mountain') {
    // THE Mountain: thirteen terraces, Essara 1 at the foot to 13 under the summit, snow above
    for (let k = 0; k < ESSARA; k++) {
      const share = k / ESSARA;
      const terrace = new THREE.Mesh(
        new THREE.CylinderGeometry(FOOT * (1 - share - 1 / ESSARA), FOOT * (1 - share), SUMMIT / ESSARA, 32),
        lambert(new THREE.Color('#4a5464').lerp(new THREE.Color('#e8eef5'), share * share)),
      );
      terrace.scale.z = 0.62;
      terrace.position.y = (k + 0.5) * (SUMMIT / ESSARA);
      group.add(picked(terrace));
    }
    const summit = glow('#ffffff', 6, 0.6);
    summit.position.y = SUMMIT + 1;
    group.add(summit);
  } else if (motif === 'range') {
    group.add(plane(tone, 0.6, -0.05), dustCloud(seed + ':haze', '#8090a0', 40));
  }
  return group;
}

// Hidden realms: a small gate that shimmers. Anomalies: a dark knot with a ring of light that cannot be entered.
function oddities(view, level) {
  const group = new THREE.Group();
  view.g.forEach((cell, i) => {
    const x = i % W;
    const y = Math.floor(i / W);
    const p = at(x, y);
    const height = level.look.motif === 'mountain' ? mountainHeight(p.x, p.z) : 0;
    if (cell.kind === 'secret') {
      const gate = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.08, 8, 32), basic('#f0e6ff'));
      gate.userData.pick = () => ({ x, y });
      const veil = new THREE.Mesh(
        new THREE.CircleGeometry(0.45, 24),
        basic('#c8a0ff', 0.35, { side: THREE.DoubleSide }),
      );
      veil.userData.pick = () => ({ x, y });
      const g = new THREE.Group();
      g.add(gate, veil, glow('#d0b0ff', 2.2, 0.6));
      g.position.set(p.x, height + 1, p.z);
      g.userData.tick = (dt) => (g.rotation.y += dt * 0.8);
      group.add(g);
    } else if (cell.kind === 'anomaly') {
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 0), basic('#05000a'));
      core.userData.solid = true; // nothing to enter
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.05, 6, 40), basic('#ff4fd8', 0.85));
      const g = new THREE.Group();
      g.add(core, halo, glow('#ff4fd8', 2.5, 0.5));
      g.position.set(p.x, height + 1, p.z);
      g.userData.tick = (dt) => {
        halo.rotation.x += dt * 1.3;
        halo.rotation.y += dt * 0.7;
        core.rotation.z -= dt * 2;
      };
      group.add(g);
    }
  });
  return group;
}

function pickFloor() {
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W + 2, H * ROW + 2),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.userData.pick = pickDisc;
  return floor;
}

function sunlight() {
  const light = new THREE.DirectionalLight(0xffffff, 1.4);
  light.position.set(-20, 40, 15);
  return light;
}

export function buildBeyond(view, seed) {
  const level = levelOf(view.L);
  const motif = level.look.motif;
  const list = realmsOf(view, beyondCentres(view.L, seed)).filter((p) => p.tiles > 0);
  const world = new THREE.Group();
  const body = BODIES[motif];
  list.forEach((p, i) => world.add(body(p, seed, i)));
  world.add(
    medium(level, seed, list),
    detailFor(level, seed, list), // what the novel and the real ideas behind each level add
    oddities(view, level),
    starfield(seed),
    pickFloor(),
    new THREE.AmbientLight(0xffffff, 0.55),
    sunlight(),
  );
  const isMountain = motif === 'mountain';
  return {
    world,
    stand(x, y) {
      const p = at(x, y);
      return { at: new THREE.Vector3(p.x, isMountain ? mountainHeight(p.x, p.z) : 0, p.z), up: UP };
    },
    size: 0.8,
    look: {
      background: new THREE.Color(level.look.sky).getHex(),
      fog: null,
      camera: isMountain ? [0, 30, 40] : [0, 28, 36],
      target: [0, isMountain ? 5 : 0, 0],
      distance: [6, 110],
      maxPolar: Math.PI,
      spin: motif === 'wheel' ? 0 : 0.15,
    },
  };
}
