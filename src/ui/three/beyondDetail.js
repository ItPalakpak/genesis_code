// More detail for the layers past the Multiverse (ui/three/beyond.js draws the realms and the medium): what the novel
// says of each level, and the real ideas the levels echo. Each level by its id (lore/infiniteMana.js), as levels that
// share a motif are still different places.
//
// - Reality: Cosmoses afloat in the crimson Ruination Sea, golden blood in its currents; each Cosmos a bubble with
//   its universes inside and smaller bubbles budding off it, and the bruise rings left where two bubbles touched
//   (eternal inflation, bubble collisions). The Main Reality, the biggest, held by nine anchors.
// - Dimensions: nine Dimensions anchoring the Main Reality, each its own kind of place: Dream, Prana, Avalon, Mirror,
//   Niflheim.
// - Havens: each a land wrapped in shells of Boundary Layers; Vitalis Havens bloom, Vacuous ones pull inward; the
//   Barren Lands strewn with rock; Extremity Bridges between Havens.
// - Omniverse: a rain of white gold suns, multicoloured threads to the throne above, dozens of small Omniverses turning.
// - Megalos: Matter shines, Dark Matter is seen only by the light it bends (a lensing ring), Anti-Matter is the
//   negative of Matter and sparks where it meets it; a sea of stellar purple sand below, lines cast across the Beyond.
// - Expanse: a golden sky, the Atlas drawn between the Systems of Existence, the Primordial Mountain and Primaltree,
//   the Sea of Pompeii, the Purgatory Lands.
// - Wheel of Existence: towers growing along its spokes, the silver-white Primal Flame at its hub.
// - Folds: obsidian folds with sharp creases, shattered-mirror gateways, the concentric wheels of the Chronosect.
// - Loom: a frame of warp threads, shuttles weaving across them, the Doorways full of white light.
// - Earliest Folds: grey stone folds with the coils of fossils in them.
// - Ginnungagap: the yawning gap of the old Norse tale, Muspelheim's fire on one side, Niflheim's frost on the other,
//   steam and rime where they meet, golden sands, a hurricane of blue gold fire.
// - Observable Existence: THE Scales as a great balance in the sky, the depths below as sheets of glass.
// - Braneworld: a brane world as in Randall and Sundrum: our brane as a lit sheet, a hidden brane far below, lines of
//   gravity leaking through the bulk between; golden citadels on top.
// - Source Lands: ancient trees with roots far down, lit settlements, strands of broken scales.
// - Infinite Carcosa: a yellow dusk that snows, winding rivers and seas, dead Dimensions on the horizon.
// - Dimensions of Existence: real four-dimensional hypercubes, turning in four dimensions and shown in three, with the
//   four axes.
// - Legacies: bedrock cliffs in strata with fossils, and the obelisks of the Records.
// - THE Mountain: its roads burning gold up the slopes, falling snow, the fields of rest at its foot, the Undersnow's
//   crevasses, the Chrysalis of the First Sundering near the top.
// - Megaverses: Mountains beyond numbering out to the horizon, and the Record joining those that reached Confluence.
import * as THREE from 'three';
import { W, H, hs, rng } from '../../game/world.js';
import { glow } from './env.js';
import { mountainHeight } from './beyond.js';

const ROW = 1.2;
const TURN = Math.PI * 2;
const SPAN = { x: W + 24, z: H * ROW + 24 }; // the ground the details are scattered over
const colourOf = (hue, s = 0.55, l = 0.6) => new THREE.Color().setHSL((((hue % 360) + 360) / 360) % 1, s, l);
const basic = (color, opacity = 1, extra = {}) =>
  new THREE.MeshBasicMaterial({
    color,
    transparent: opacity < 1,
    opacity,
    depthWrite: opacity >= 1,
    ...extra,
  });
const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
const glowing = (color, opacity = 0.8) =>
  basic(color, opacity, { blending: THREE.AdditiveBlending, side: THREE.DoubleSide });

function points(xyz, color, size, opacity = 1, colours = null) {
  const geometry = new THREE.BufferGeometry().setAttribute(
    'position',
    new THREE.Float32BufferAttribute(xyz, 3),
  );
  if (colours) geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  return new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      color: colours ? 0xffffff : color,
      vertexColors: Boolean(colours),
      size,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
}

// Points that drift: `step(i, arr, t, dt)` moves point i in place.
function drifting(cloud, step) {
  const pos = cloud.geometry.attributes.position;
  let t = 0;
  cloud.userData.tick = (dt) => {
    t += dt;
    for (let i = 0; i < pos.count; i++) step(i, pos.array, t, dt);
    pos.needsUpdate = true;
  };
  return cloud;
}

// Many copies of one shape, each placed by `place(m, k)` (a Matrix4 to fill), as one draw.
function many(geometry, material, count, place, colour) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const m = new THREE.Matrix4();
  for (let k = 0; k < count; k++) {
    place(m, k);
    mesh.setMatrixAt(k, m);
    if (colour) mesh.setColorAt(k, colour(k));
  }
  return mesh;
}
const matrix = (m, x, y, z, s = 1, turn = 0, sx = s, sz = s, tilt = 0) =>
  m.compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, turn, 0)),
    new THREE.Vector3(sx, s, sz),
  );
const scatter = (r, spread = 1) => [(r() - 0.5) * SPAN.x * spread, (r() - 0.5) * SPAN.z * spread];
const biggest = (list) => list.reduce((a, b) => (b.r > a.r ? b : a), list[0]);
const tube = (points, radius, material, segments = 64) =>
  new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), segments, radius, 5), material);

// --- Reality: the Ruination Sea and its Cosmoses ---
function reality(list, seed) {
  const r = rng(hs(seed + ':reality'));
  const group = new THREE.Group();
  for (const p of list) {
    const size = Math.max(0.8, p.r * 0.75);
    const y = size * 0.6;
    // its universes inside: a faint swirl of light
    const inside = [];
    for (let k = 0; k < 90; k++) {
      const a = r() * TURN * 3;
      const d = (k / 90) * size * 0.8;
      inside.push(p.x + Math.cos(a) * d, y + (r() - 0.5) * size * 0.3, p.z + Math.sin(a) * d);
    }
    group.add(points(inside, colourOf(p.hue, 0.6, 0.75), 0.07, 0.8));
    // bubbles budding off it (eternal inflation)
    for (let k = 0, n = 1 + Math.floor(r() * 3); k < n; k++) {
      const a = r() * TURN;
      const s = size * (0.18 + r() * 0.2);
      const bud = new THREE.Mesh(
        new THREE.SphereGeometry(s, 12, 8),
        basic(colourOf(p.hue + 30, 0.5, 0.7), 0.18),
      );
      bud.position.set(
        p.x + Math.cos(a) * (size + s * 0.7),
        y + (r() - 0.3) * size,
        p.z + Math.sin(a) * (size + s * 0.7),
      );
      group.add(bud);
    }
  }
  // where two bubbles came close: the bruise ring of their collision
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const [a, b] = [list[i], list[j]];
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d > (a.r + b.r) * 0.85 || d < 0.1) continue;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(Math.min(a.r, b.r) * 0.35, 0.03, 4, 40),
        glowing('#ffb0a0', 0.6),
      );
      ring.position.set((a.x + b.x) / 2, 0.8, (a.z + b.z) / 2);
      ring.lookAt(b.x, 0.8, b.z);
      group.add(ring);
    }
  // golden blood in the currents
  for (let k = 0; k < 5; k++) {
    const [x, z] = scatter(r);
    const pts = [];
    for (let s = 0; s < 8; s++) pts.push(new THREE.Vector3(x + s * 3 - 10, -0.35, z + Math.sin(s + k) * 3));
    group.add(tube(pts, 0.08, glowing('#ffc840', 0.7)));
  }
  // spray over the sea
  const spray = [];
  for (let k = 0; k < 400; k++) spray.push(...scatter(r).flatMap((v, i) => (i ? [r() * 0.8 - 0.3, v] : [v])));
  group.add(
    drifting(
      points(spray, '#ff8080', 0.06, 0.5),
      (i, a, t) => (a[i * 3 + 1] = -0.3 + ((t * 0.15 + i * 0.37) % 1.2)),
    ),
  );
  // the Main Reality, held by nine anchors: the nine Dimensions
  const main = biggest(list);
  if (main) {
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * TURN;
      const reach = Math.max(1, main.r * 0.75) * 1.6;
      const end = new THREE.Vector3(main.x + Math.cos(a) * reach, -0.6, main.z + Math.sin(a) * reach);
      group.add(
        tube([new THREE.Vector3(main.x, main.r * 0.4, main.z), end], 0.04, glowing('#ffe0d0', 0.5), 4),
      );
      const pin = new THREE.Mesh(new THREE.OctahedronGeometry(0.25, 0), basic('#fff0e0'));
      pin.position.copy(end);
      group.add(pin);
    }
  }
  return group;
}

// --- the nine Dimensions: each realm of its own kind ---
const DIMENSION_KINDS = ['dream', 'prana', 'avalon', 'mirror', 'niflheim'];
function dimensions(list, seed) {
  const r = rng(hs(seed + ':dims'));
  const group = new THREE.Group();
  const main = new THREE.Mesh(new THREE.SphereGeometry(1.4, 24, 16), basic('#ffd8c0'));
  main.position.y = 6;
  group.add(main, glow('#ffc8a0', 8, 0.6)); // the Main Reality the Dimensions anchor
  group.children[1].position.y = 6;
  list.forEach((p, i) => {
    const kind = DIMENSION_KINDS[i % DIMENSION_KINDS.length];
    const top = 0.4 + 1.8 + 0.12;
    if (i < 9)
      group.add(
        tube(
          [new THREE.Vector3(p.x, top, p.z), new THREE.Vector3(0, 6, 0)],
          0.04,
          glowing('#d0e0ff', 0.45),
          8,
        ),
      );
    const size = Math.max(0.7, p.r * 0.6);
    if (kind === 'dream') {
      const fluff = [];
      for (let k = 0; k < 60; k++)
        fluff.push(p.x + (r() - 0.5) * size * 2, top + r() * 1.5, p.z + (r() - 0.5) * size * 2);
      group.add(
        drifting(
          points(fluff, '#f8c8ff', 0.25, 0.5),
          (k, a, t) => (a[k * 3 + 1] = top + ((k * 0.13 + t * 0.1) % 1.5)),
        ),
      );
    } else if (kind === 'prana') {
      const life = [];
      for (let k = 0; k < 50; k++)
        life.push(p.x + (r() - 0.5) * size * 2, top + r() * 2, p.z + (r() - 0.5) * size * 2);
      group.add(
        drifting(
          points(life, '#80ff90', 0.12, 0.8),
          (k, a, t) => (a[k * 3 + 1] = top + ((k * 0.17 + t * 0.4) % 2)),
        ),
      );
    } else if (kind === 'avalon') {
      const isle = new THREE.Mesh(new THREE.ConeGeometry(size * 0.6, size * 0.8, 7), lambert('#5a7a4a'));
      isle.rotation.x = Math.PI;
      isle.position.set(p.x, top + 0.8, p.z);
      const tree = new THREE.Mesh(new THREE.IcosahedronGeometry(size * 0.3, 1), lambert('#8fcf6a'));
      tree.position.set(p.x, top + 1.5, p.z);
      group.add(isle, tree);
    } else if (kind === 'mirror') {
      const mirror = new THREE.Mesh(
        new THREE.CircleGeometry(size * 0.8, 32),
        new THREE.MeshStandardMaterial({
          color: '#d8e8ff',
          metalness: 1,
          roughness: 0.05,
          side: THREE.DoubleSide,
        }),
      );
      mirror.position.set(p.x, top + 1.2, p.z);
      mirror.userData.tick = (dt) => (mirror.rotation.y += dt * 0.3);
      group.add(mirror);
    } else {
      group.add(
        many(new THREE.ConeGeometry(0.12, 1, 5), lambert('#cfefff', { emissive: '#204060' }), 14, (m) =>
          matrix(m, p.x + (r() - 0.5) * size * 1.6, top + 0.4, p.z + (r() - 0.5) * size * 1.6, 0.5 + r()),
        ),
      );
    }
  });
  return group;
}

// --- the Havens of Extremity ---
function havens(list, seed) {
  const r = rng(hs(seed + ':havens'));
  const group = new THREE.Group();
  list.forEach((p, i) => {
    const vacuous = i % 2 === 1;
    // shells of Boundary Layers round the Haven, up to nine
    for (let k = 1, n = 3 + Math.floor(r() * 6); k <= n; k++) {
      const shell = new THREE.Mesh(
        new THREE.IcosahedronGeometry(Math.max(0.6, p.r * 0.45) * (1 + k * 0.22), 1),
        basic(vacuous ? '#6a5a9a' : '#ffe3a0', 0.05 + 0.02 * (n - k)),
      );
      shell.material.wireframe = k % 3 === 0;
      shell.position.set(p.x, 1, p.z);
      group.add(shell);
    }
    // Vitalis blooms outward, Vacuous pulls inward
    const motes = [];
    for (let k = 0; k < 50; k++) motes.push(p.x, 1, p.z);
    const seedAngles = Array.from({ length: 50 }, () => [r() * TURN, (r() - 0.5) * 1.4]);
    const reach = Math.max(1, p.r * 0.9);
    group.add(
      drifting(points(motes, vacuous ? '#a090ff' : '#fff0a0', 0.12, 0.8), (k, a, t) => {
        const s = (t * 0.25 + k / 50) % 1;
        const d = (vacuous ? 1 - s : s) * reach;
        a[k * 3] = p.x + Math.cos(seedAngles[k][0] + t * 0.2) * d;
        a[k * 3 + 1] = 1 + seedAngles[k][1] * d * 0.5;
        a[k * 3 + 2] = p.z + Math.sin(seedAngles[k][0] + t * 0.2) * d;
      }),
    );
  });
  // Extremity Bridges between neighbouring Havens
  for (let i = 0; i + 1 < list.length && i < 8; i++) {
    const [a, b] = [list[i], list[i + 1]];
    const mid = new THREE.Vector3((a.x + b.x) / 2, 3 + r() * 2, (a.z + b.z) / 2);
    group.add(
      tube(
        [new THREE.Vector3(a.x, 1, a.z), mid, new THREE.Vector3(b.x, 1, b.z)],
        0.05,
        glowing('#ffd890', 0.4),
        24,
      ),
    );
  }
  // the Barren Lands: rock strewn over the plain
  group.add(
    many(new THREE.DodecahedronGeometry(0.35, 0), lambert('#5a4a30'), 160, (m) => {
      const [x, z] = scatter(r);
      return matrix(m, x, -0.3, z, 0.3 + r() * 1.2, r() * TURN);
    }),
  );
  return group;
}

// --- the Omniverse: forged, under a rain of suns ---
function omniverse(list, seed) {
  const r = rng(hs(seed + ':omni'));
  const group = new THREE.Group();
  const throne = new THREE.Vector3(0, 16, 0);
  const crown = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), basic('#fff6d0'));
  crown.position.copy(throne);
  group.add(crown, glow('#ffe8a0', 10, 0.5));
  group.children[1].position.copy(throne);
  list.forEach((p) => {
    const size = Math.max(0.7, p.r * 0.55);
    group.add(
      tube(
        [new THREE.Vector3(p.x, size * 2, p.z), new THREE.Vector3(p.x * 0.5, 10, p.z * 0.5), throne],
        0.025,
        glowing(colourOf(p.hue, 0.9, 0.7), 0.55),
        24,
      ),
    );
    // small Omniverses turning round it
    const ring = new THREE.Group();
    for (let k = 0, n = 3 + Math.floor(r() * 4); k < n; k++) {
      const small = new THREE.Mesh(
        new THREE.OctahedronGeometry(size * 0.15, 0),
        lambert(colourOf(p.hue + k * 40, 0.6, 0.65)),
      );
      const a = (k / n) * TURN;
      small.position.set(Math.cos(a) * size * 1.6, (r() - 0.5) * size, Math.sin(a) * size * 1.6);
      ring.add(small);
    }
    ring.position.set(p.x, size * 1.2, p.z);
    ring.userData.tick = (dt) => (ring.rotation.y += dt * 0.4);
    group.add(ring);
  });
  // the rain of white gold suns
  const rain = [];
  for (let k = 0; k < 600; k++) rain.push(...[scatter(r, 0.8)].flatMap(([x, z]) => [x, r() * 20, z]));
  group.add(
    drifting(
      points(rain, '#fff2c0', 0.1, 0.9),
      (k, a, t, dt) => (a[k * 3 + 1] = a[k * 3 + 1] < 0 ? 20 : a[k * 3 + 1] - dt * (1.5 + (k % 5) * 0.3)),
    ),
  );
  return group;
}

// --- the three Megalos ---
function megalos(list, seed) {
  const r = rng(hs(seed + ':megalos'));
  const group = new THREE.Group();
  const centres = [0, 1, 2].map((k) => ({
    x: Math.cos((k / 3) * TURN) * 12,
    z: Math.sin((k / 3) * TURN) * 7.5 * ROW,
  }));
  // Matter: a bright cloud of galaxies
  const matter = [];
  for (let k = 0; k < 700; k++) {
    const [a, d] = [r() * TURN, Math.pow(r(), 0.6) * 9];
    matter.push(centres[0].x + Math.cos(a) * d, 2 + (r() - 0.5) * 3, centres[0].z + Math.sin(a) * d);
  }
  group.add(points(matter, '#ffd8a0', 0.1, 0.9));
  // Dark Matter: seen only by the light it bends: an Einstein ring and a faint web
  const lens = new THREE.Mesh(new THREE.TorusGeometry(4, 0.08, 6, 96), glowing('#9a8cff', 0.6));
  lens.position.set(centres[1].x, 3, centres[1].z);
  lens.userData.tick = (dt, camera) => camera?.quaternion && lens.quaternion.copy(camera.quaternion);
  group.add(lens);
  for (let k = 0; k < 12; k++) {
    const a = r() * TURN;
    group.add(
      tube(
        [
          new THREE.Vector3(centres[1].x, 2, centres[1].z),
          new THREE.Vector3(centres[1].x + Math.cos(a) * 5, 2 + r() * 3, centres[1].z + Math.sin(a) * 5),
          new THREE.Vector3(centres[1].x + Math.cos(a + 0.4) * 10, 1, centres[1].z + Math.sin(a + 0.4) * 10),
        ],
        0.02,
        glowing('#4a3a8a', 0.35),
        16,
      ),
    );
  }
  // Anti-Matter: Matter's negative, sparking where they meet
  const anti = [];
  for (let k = 0; k < 500; k++) {
    const [a, d] = [r() * TURN, Math.pow(r(), 0.6) * 8];
    anti.push(centres[2].x + Math.cos(a) * d, 2 + (r() - 0.5) * 3, centres[2].z + Math.sin(a) * d);
  }
  group.add(points(anti, '#40e8ff', 0.1, 0.8));
  const sparks = [];
  for (let k = 0; k < 80; k++) {
    const s = r();
    sparks.push(
      centres[0].x + (centres[2].x - centres[0].x) * (0.45 + s * 0.1),
      2 + (r() - 0.5) * 4,
      centres[0].z + (centres[2].z - centres[0].z) * 0.5 + (r() - 0.5) * 6,
    );
  }
  const flash = points(sparks, '#ffffff', 0.2, 1);
  flash.userData.tick = () => (flash.material.opacity = 0.4 + Math.random() * 0.6);
  group.add(flash);
  // a sea of stellar purple sand under them, and lines cast across the Beyond
  const sand = [];
  for (let k = 0; k < 900; k++) sand.push(...[scatter(r)].flatMap(([x, z]) => [x, -1.2 + r() * 0.3, z]));
  group.add(points(sand, '#a060ff', 0.08, 0.6));
  for (let k = 0; k < 6; k++) {
    const [x, z] = scatter(r);
    group.add(
      tube(
        [
          new THREE.Vector3(x, 12, z),
          new THREE.Vector3(x * 0.6, 5, z * 0.6),
          new THREE.Vector3(x * 0.2, 0.5, z * 0.2),
        ],
        0.015,
        glowing('#e0d0ff', 0.5),
        16,
      ),
    );
  }
  void list;
  return group;
}

// --- the Expanse ---
function expanse(list, seed) {
  const r = rng(hs(seed + ':expanse'));
  const group = new THREE.Group();
  // the Atlas: the Systems of Existence joined in a chart, each with its own ring of runes
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    const next = list[(i + 1) % list.length];
    group.add(
      tube(
        [new THREE.Vector3(p.x, 0.35, p.z), new THREE.Vector3(next.x, 0.35, next.z)],
        0.02,
        glowing('#7fe8ff', 0.5),
        2,
      ),
    );
    const runes = new THREE.Mesh(
      new THREE.TorusGeometry(Math.max(0.6, p.r * 0.5), 0.03, 4, 6),
      glowing('#bff8ff', 0.7),
    );
    runes.position.set(p.x, 1.4 + (i % 3) * 0.3, p.z);
    runes.rotation.x = Math.PI / 2;
    runes.userData.tick = (dt) => (runes.rotation.z += dt * 0.6);
    group.add(runes);
  }
  // the Primordial Mountain and the Primaltree at the middle
  const mountain = new THREE.Mesh(new THREE.ConeGeometry(4, 7, 9), lambert('#4a5a50'));
  mountain.position.set(0, 3.2, 0);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, 4, 7), lambert('#6a4a2a'));
  trunk.position.set(0, 8.5, 0);
  const crown = new THREE.Mesh(
    new THREE.IcosahedronGeometry(2.2, 1),
    lambert('#f0a8d0', { emissive: '#602848' }),
  );
  crown.position.set(0, 11, 0);
  group.add(mountain, trunk, crown, glow('#ffd0e8', 8, 0.35));
  group.children.at(-1).position.set(0, 11, 0);
  // the Sea of Pompeii and the Purgatory Lands at its edges
  const sea = new THREE.Mesh(
    new THREE.CircleGeometry(7, 48),
    basic('#14485a', 0.8, { side: THREE.DoubleSide }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(-SPAN.x / 2 + 6, -0.25, SPAN.z / 2 - 6);
  group.add(sea);
  group.add(
    many(new THREE.CylinderGeometry(0.6, 0.2, 0.3, 8), basic('#ff3a10', 0.8), 24, (m) => {
      const [x, z] = [SPAN.x / 2 - 5 - r() * 8, -SPAN.z / 2 + 4 + r() * 8];
      return matrix(m, x, -0.2, z, 0.5 + r());
    }),
  );
  // a golden sky
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(120, 24, 12),
    basic('#c8a040', 0.18, { side: THREE.BackSide }),
  );
  group.add(sky);
  return group;
}

// --- the Wheel of Existence ---
function wheel(list, seed) {
  const r = rng(hs(seed + ':wheel'));
  const group = new THREE.Group();
  const spin = new THREE.Group();
  // towers growing along the spokes
  const SPOKES = 12;
  spin.add(
    many(
      new THREE.CylinderGeometry(0.12, 0.2, 1, 6),
      lambert('#c8a060', { emissive: '#3a2a08' }),
      SPOKES * 6,
      (m, k) => {
        const [s, along] = [Math.floor(k / 6), (k % 6) + 1];
        const a = (s / SPOKES) * TURN;
        const d = along * 2.2;
        const height = 0.6 + r() * 2.4 * (1 - along / 8);
        return matrix(m, Math.cos(a) * d, height / 2, Math.sin(a) * d * 0.7, 1, 0, 1, 1).scale(
          new THREE.Vector3(1, height, 1),
        );
      },
    ),
  );
  for (let s = 0; s < SPOKES; s++) {
    const a = (s / SPOKES) * TURN;
    spin.add(
      tube(
        [new THREE.Vector3(0, 0.2, 0), new THREE.Vector3(Math.cos(a) * 15, 0.2, Math.sin(a) * 10.5)],
        0.12,
        lambert('#8a6a2a'),
        2,
      ),
    );
  }
  // treads on the rim
  spin.add(
    many(new THREE.BoxGeometry(0.6, 0.4, 0.3), lambert('#a8823a'), 96, (m, k) => {
      const a = (k / 96) * TURN;
      return matrix(m, Math.cos(a) * 15, 0.3, Math.sin(a) * 10.5, 1, -a);
    }),
  );
  spin.userData.tick = (dt) => (spin.rotation.y += dt * 0.03);
  group.add(spin);
  // the Primal Flame at the hub, silver-white, flickering
  const flame = [];
  for (let k = 0; k < 300; k++) flame.push((r() - 0.5) * 1.2, r() * 4, (r() - 0.5) * 1.2);
  group.add(
    drifting(points(flame, '#f0f4ff', 0.15, 0.9), (k, a, t, dt) => {
      a[k * 3 + 1] += dt * (1 + (k % 4));
      if (a[k * 3 + 1] > 5) a[k * 3 + 1] = 0;
      a[k * 3] *= 0.99;
    }),
    glow('#e8f0ff', 7, 0.6),
  );
  void list;
  return group;
}

// --- the Folds ---
function folds(list, seed, grey) {
  const r = rng(hs(seed + ':folds'));
  const group = new THREE.Group();
  const stone = grey ? '#6a7078' : '#120a18';
  // sharp creased folds: zig-zag sheets standing out of the medium
  for (let k = 0; k < 10; k++) {
    const [x, z] = scatter(r, 0.9);
    const shape = new THREE.PlaneGeometry(6 + r() * 6, 3 + r() * 2, 8, 1);
    const pos = shape.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, (Math.floor(i % 9) % 2 ? 0.7 : -0.7) * (1 + r() * 0.3));
    shape.computeVertexNormals();
    const fold = new THREE.Mesh(
      shape,
      lambert(stone, { side: THREE.DoubleSide, emissive: grey ? '#000000' : '#1a0a2a' }),
    );
    fold.position.set(x, 0.5, z);
    fold.rotation.set(-0.3 - r() * 0.8, r() * TURN, 0);
    group.add(fold);
  }
  if (grey) {
    // the coils of fossils in the oldest folds
    group.add(
      many(new THREE.TorusGeometry(0.4, 0.12, 6, 18, TURN * 0.85), lambert('#9a9488'), 40, (m) => {
        const [x, z] = scatter(r);
        return matrix(m, x, 0, z, 0.6 + r() * 1.2, r() * TURN, undefined, undefined, Math.PI / 2);
      }),
    );
    const dust = [];
    for (let k = 0; k < 400; k++) dust.push(...[scatter(r)].flatMap(([x, z]) => [x, r() * 6, z]));
    group.add(points(dust, '#c8c4b8', 0.05, 0.4));
  } else {
    // shattered-mirror gateways, and the Nullvein's dark veins
    for (let k = 0; k < 4; k++) {
      const [x, z] = scatter(r, 0.7);
      const gate = new THREE.Group();
      for (let s = 0; s < 14; s++) {
        const shard = new THREE.Mesh(
          new THREE.CircleGeometry(0.4 + r() * 0.5, 3),
          new THREE.MeshStandardMaterial({
            color: '#d8d0ff',
            metalness: 1,
            roughness: 0.1,
            side: THREE.DoubleSide,
          }),
        );
        shard.position.set((r() - 0.5) * 2.5, (r() - 0.5) * 2.5, (r() - 0.5) * 0.4);
        shard.rotation.z = r() * TURN;
        gate.add(shard);
      }
      gate.position.set(x, 2.5, z);
      gate.userData.tick = (dt) => (gate.rotation.y += dt * 0.15);
      group.add(gate);
    }
    // the Chronosect's concentric wheels, high above
    for (let k = 1; k <= 5; k++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(k * 1.6, 0.06, 4, 64), glowing('#c080ff', 0.5));
      ring.position.set(0, 12, 0);
      ring.rotation.x = Math.PI / 2;
      ring.userData.tick = (dt) => (ring.rotation.z += dt * 0.1 * (k % 2 ? 1 : -1));
      group.add(ring);
    }
    for (let k = 0; k < 8; k++) {
      const pts = [];
      let [x, z] = scatter(r, 0.8);
      for (let s = 0; s < 6; s++)
        pts.push(new THREE.Vector3((x += (r() - 0.5) * 6), -0.4, (z += (r() - 0.5) * 6)));
      group.add(tube(pts, 0.05, glowing('#5a0a8a', 0.7), 24));
    }
  }
  void list;
  return group;
}

// --- the Loom ---
function loom(list, seed) {
  const r = rng(hs(seed + ':loom'));
  const group = new THREE.Group();
  const [wide, high, at] = [SPAN.x * 0.7, 10, -SPAN.z / 2 + 4];
  // the frame and the warp threads
  for (const x of [-wide / 2, wide / 2]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, high, 0.4), lambert('#5a3a2a'));
    post.position.set(x, high / 2, at);
    group.add(post);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(wide, 0.4, 0.4), lambert('#5a3a2a'));
  beam.position.set(0, high, at);
  group.add(beam);
  const warp = [];
  for (let k = 0; k <= 80; k++) {
    const x = -wide / 2 + (k / 80) * wide;
    warp.push(x, high, at, x, 0, at + 8);
  }
  group.add(
    new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(warp, 3)),
      new THREE.LineBasicMaterial({ color: '#e080b0', transparent: true, opacity: 0.45 }),
    ),
  );
  // shuttles weaving across, trailing weft
  for (let k = 0; k < 3; k++) {
    const shuttle = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.8, 4, 8), basic('#fff0f8'));
    shuttle.rotation.z = Math.PI / 2;
    const level = 2 + k * 2.5;
    let t = k * 1.3;
    shuttle.userData.tick = (dt) => {
      t += dt * 0.4;
      shuttle.position.set(Math.sin(t) * wide * 0.48, level, at + (1 - level / high) * 8);
    };
    group.add(shuttle);
  }
  // the Doorways: arches full of white light
  list.forEach((p, i) => {
    if (i % 2) return;
    const arch = new THREE.Mesh(new THREE.TorusGeometry(1, 0.1, 6, 24, Math.PI), lambert('#d0c0c8'));
    arch.position.set(p.x, 0, p.z);
    const light = new THREE.Mesh(new THREE.CircleGeometry(0.95, 24, 0, Math.PI), glowing('#ffffff', 0.7));
    light.position.copy(arch.position);
    group.add(arch, light);
  });
  void r;
  return group;
}

// --- Ginnungagap: fire and frost ---
function ginnungagap(list, seed) {
  const r = rng(hs(seed + ':gap'));
  const group = new THREE.Group();
  const side = SPAN.x / 2;
  // Muspelheim: embers rising from the east
  const embers = [];
  for (let k = 0; k < 500; k++) embers.push(side - r() * 14, r() * 8, (r() - 0.5) * SPAN.z);
  group.add(
    drifting(
      points(embers, '#ff8a2a', 0.12, 0.9),
      (k, a, t, dt) => (a[k * 3 + 1] += dt * (0.6 + (k % 3) * 0.4)) > 9 && (a[k * 3 + 1] = 0),
    ),
  );
  // Niflheim: frost falling in the west, and spikes of ice
  const frost = [];
  for (let k = 0; k < 500; k++) frost.push(-side + r() * 14, r() * 9, (r() - 0.5) * SPAN.z);
  group.add(
    drifting(
      points(frost, '#c8f0ff', 0.1, 0.8),
      (k, a, t, dt) => (a[k * 3 + 1] -= dt * 0.5) < 0 && (a[k * 3 + 1] = 9),
    ),
  );
  group.add(
    many(new THREE.ConeGeometry(0.3, 2.5, 5), lambert('#aee8ff', { emissive: '#103048' }), 40, (m) =>
      matrix(m, -side + r() * 10, 1, (r() - 0.5) * SPAN.z, 0.5 + r(), r() * TURN),
    ),
  );
  // the gap itself: steam and rime where they meet, golden sands at the bottom
  const steam = [];
  for (let k = 0; k < 300; k++) steam.push((r() - 0.5) * 6, r() * 6, (r() - 0.5) * SPAN.z);
  group.add(
    drifting(
      points(steam, '#d8d8e0', 0.35, 0.25),
      (k, a, t, dt) => (a[k * 3 + 1] += dt * 0.3) > 7 && (a[k * 3 + 1] = 0),
    ),
  );
  const sand = [];
  for (let k = 0; k < 600; k++) sand.push((r() - 0.5) * 10, -1 + r() * 0.2, (r() - 0.5) * SPAN.z);
  group.add(points(sand, '#e8c060', 0.07, 0.7));
  // a hurricane of blue gold fire
  const storm = [];
  for (let k = 0; k < 400; k++) storm.push(0, 0, 0);
  const swirl = Array.from({ length: 400 }, () => [r() * TURN, r() * 7, r()]);
  group.add(
    drifting(points(storm, '#80c0ff', 0.12, 0.9), (k, a, t) => {
      const [phase, height, gold] = swirl[k];
      const rad = 0.5 + height * 0.35;
      a[k * 3] = Math.cos(phase + t * (2 - height * 0.15)) * rad;
      a[k * 3 + 1] = height;
      a[k * 3 + 2] = Math.sin(phase + t * (2 - height * 0.15)) * rad + (gold > 0.5 ? 0.05 : 0);
    }),
  );
  void list;
  return group;
}

// --- Observable Existence: THE Scales ---
function scales(list, seed) {
  const r = rng(hs(seed + ':scales'));
  const group = new THREE.Group();
  const gold = lambert('#c8a040', { emissive: '#3a2a00' });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.6, 14, 8), gold);
  post.position.y = 7;
  const arm = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.BoxGeometry(22, 0.3, 0.3), gold);
  arm.add(bar);
  for (const x of [-11, 11]) {
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 4, 4), gold);
    chain.position.set(x, -2, 0);
    const pan = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 1.4, 0.3, 24), gold);
    pan.position.set(x, -4, 0);
    arm.add(chain, pan);
  }
  arm.position.y = 14;
  let t = 0;
  arm.userData.tick = (dt) => (arm.rotation.z = Math.sin((t += dt) * 0.25) * 0.05);
  group.add(post, arm);
  // the depths below, sheet under sheet of glass
  for (let k = 1; k <= 5; k++) {
    const sheet = new THREE.Mesh(
      new THREE.PlaneGeometry(SPAN.x, SPAN.z),
      basic('#6a90c0', 0.06 + k * 0.01, { side: THREE.DoubleSide }),
    );
    sheet.rotation.x = -Math.PI / 2;
    sheet.position.y = -k * 1.4;
    group.add(sheet);
  }
  // the ash of the Wastes of the Fallout
  const ash = [];
  for (let k = 0; k < 500; k++) ash.push(...[scatter(r)].flatMap(([x, z]) => [x, r() * 5, z]));
  group.add(
    drifting(
      points(ash, '#a0a0a0', 0.06, 0.5),
      (k, a, t, dt) => (a[k * 3 + 1] -= dt * 0.2) < 0 && (a[k * 3 + 1] = 5),
    ),
  );
  void list;
  return group;
}

// --- the Braneworld ---
function braneworld(list, seed) {
  const r = rng(hs(seed + ':brane'));
  const group = new THREE.Group();
  const brane = new THREE.Mesh(
    new THREE.PlaneGeometry(SPAN.x, SPAN.z, 40, 30),
    basic('#ffd860', 0.15, { side: THREE.DoubleSide, wireframe: true }),
  );
  brane.rotation.x = -Math.PI / 2;
  brane.position.y = 0.1;
  const hidden = brane.clone();
  hidden.material = basic('#8040c0', 0.15, { side: THREE.DoubleSide, wireframe: true });
  hidden.position.y = -12;
  group.add(brane, hidden);
  // gravity leaking into the bulk between them
  const lines = [];
  for (let k = 0; k < 120; k++) {
    const [x, z] = scatter(r, 0.9);
    lines.push(x, 0, z, x + (r() - 0.5) * 2, -12, z + (r() - 0.5) * 2);
  }
  group.add(
    new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines, 3)),
      new THREE.LineBasicMaterial({ color: '#ffe8b0', transparent: true, opacity: 0.18 }),
    ),
  );
  // golden citadels of the Gilded Ones on the brane
  group.add(
    many(
      new THREE.CylinderGeometry(0.2, 0.35, 1, 6),
      lambert('#e8c048', { emissive: '#4a3600' }),
      60,
      (m) => {
        const [x, z] = scatter(r, 0.8);
        const height = 1 + r() * 5;
        return matrix(m, x, height / 2, z).scale(new THREE.Vector3(1, height, 1));
      },
    ),
  );
  const mount = new THREE.Mesh(new THREE.ConeGeometry(3, 8, 8), lambert('#d8b040', { emissive: '#4a3000' }));
  mount.position.set(0, 4, -SPAN.z / 3);
  group.add(mount); // all that is left of the Gilded Ones: a single golden mountain
  void list;
  return group;
}

// --- the Source Lands ---
function sourceLands(list, seed) {
  const r = rng(hs(seed + ':source'));
  const group = new THREE.Group();
  for (let k = 0; k < 5; k++) {
    const [x, z] = scatter(r, 0.85);
    const height = 4 + r() * 4;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.7, height, 7), lambert('#4a3a2a'));
    trunk.position.set(x, height / 2, z);
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(2 + r() * 1.5, 1), lambert('#2a6a4a'));
    crown.position.set(x, height + 1, z);
    group.add(trunk, crown);
    for (let s = 0; s < 6; s++) {
      const a = (s / 6) * TURN;
      group.add(
        tube(
          [
            new THREE.Vector3(x, 0, z),
            new THREE.Vector3(x + Math.cos(a) * 2, -1, z + Math.sin(a) * 2),
            new THREE.Vector3(x + Math.cos(a) * 3, -4, z + Math.sin(a) * 3),
          ],
          0.12,
          lambert('#3a2a1a'),
          12,
        ),
      );
    }
  }
  // lit settlements and strands of broken scales
  group.add(
    many(new THREE.BoxGeometry(0.4, 0.4, 0.4), basic('#ffd890'), 60, (m) => {
      const [x, z] = scatter(r, 0.9);
      return matrix(m, x, 0.2, z, 0.6 + r());
    }),
    many(new THREE.CircleGeometry(0.4, 6), basic('#a0e8d0', 0.6, { side: THREE.DoubleSide }), 80, (m) => {
      const s = r();
      return matrix(
        m,
        -SPAN.x / 2 + s * SPAN.x,
        0.6 + Math.sin(s * 9) * 0.5,
        Math.sin(s * 5) * 6,
        1,
        r() * TURN,
        1,
        1,
        r(),
      );
    }),
  );
  void list;
  return group;
}

// --- Infinite Carcosa ---
function carcosa(list, seed) {
  const r = rng(hs(seed + ':carcosa'));
  const group = new THREE.Group();
  const snow = [];
  for (let k = 0; k < 700; k++) snow.push(...[scatter(r)].flatMap(([x, z]) => [x, r() * 12, z]));
  group.add(
    drifting(
      points(snow, '#fff6d0', 0.08, 0.8),
      (k, a, t, dt) => (a[k * 3 + 1] -= dt * 0.6) < 0 && (a[k * 3 + 1] = 12),
    ),
  );
  // winding rivers and seas
  for (let k = 0; k < 4; k++) {
    const pts = [];
    let [x, z] = [-SPAN.x / 2, (r() - 0.5) * SPAN.z];
    for (let s = 0; s < 12; s++)
      pts.push(new THREE.Vector3((x += SPAN.x / 11), -0.25, (z += (r() - 0.5) * 5)));
    group.add(tube(pts, 0.25, basic('#6a90a8', 0.8), 64));
  }
  // dead Dimensions on the horizon, broken open
  for (let k = 0; k < 6; k++) {
    const a = r() * TURN;
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(3 + r() * 4, 12, 8, 0, TURN * (0.5 + r() * 0.3)),
      lambert('#2a2a20', { side: THREE.DoubleSide }),
    );
    shell.position.set(Math.cos(a) * 45, 4, Math.sin(a) * 45);
    shell.rotation.set(r(), r(), r());
    group.add(shell);
  }
  // the Pale Meridian across the sky
  group.add(
    tube(
      [new THREE.Vector3(-60, 20, -30), new THREE.Vector3(0, 28, 0), new THREE.Vector3(60, 20, 30)],
      0.15,
      glowing('#f0f0e0', 0.5),
      32,
    ),
  );
  void list;
  return group;
}

// --- the Dimensions of Existence: hypercubes turning in four dimensions ---
const CORNERS = Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].map((b) => ((i >> b) & 1 ? 1 : -1)));
const EDGES = [];
for (let i = 0; i < 16; i++) for (let b = 0; b < 4; b++) if (!((i >> b) & 1)) EDGES.push([i, i | (1 << b)]);
function hypercube(size, colour) {
  const geometry = new THREE.BufferGeometry().setAttribute(
    'position',
    new THREE.Float32BufferAttribute(new Float32Array(EDGES.length * 6), 3),
  );
  const lines = new THREE.LineSegments(
    geometry,
    new THREE.LineBasicMaterial({ color: colour, transparent: true, opacity: 0.85 }),
  );
  let t = Math.random() * 6;
  const at = new THREE.Vector3();
  const project = (c) => {
    const [x, y, z, w] = c;
    const [a, b] = [Math.cos(t), Math.sin(t)];
    const [x1, w1] = [x * a - w * b, x * b + w * a]; // turned in the x-w plane
    const [y1, z1] = [
      y * Math.cos(t * 0.7) - z * Math.sin(t * 0.7),
      y * Math.sin(t * 0.7) + z * Math.cos(t * 0.7),
    ];
    const k = size / (2.4 - w1); // perspective from the fourth dimension
    return at.set(x1 * k, y1 * k, z1 * k);
  };
  lines.userData.tick = (dt) => {
    t += dt * 0.4;
    const pos = geometry.attributes.position;
    EDGES.forEach(([i, j], e) => {
      const p = project(CORNERS[i]);
      pos.setXYZ(e * 2, p.x, p.y, p.z);
      const q = project(CORNERS[j]);
      pos.setXYZ(e * 2 + 1, q.x, q.y, q.z);
    });
    pos.needsUpdate = true;
  };
  lines.userData.tick(0);
  return lines;
}
function dimensionsOfExistence(list) {
  const group = new THREE.Group();
  list.forEach((p) => {
    const cube = hypercube(Math.max(0.8, p.r * 0.7), colourOf(p.hue, 0.7, 0.7));
    cube.position.set(p.x, 3.2, p.z);
    group.add(cube);
  });
  // the four axes, the fourth drawn at a slant
  const axes = [
    ['#ff6060', [1, 0, 0]],
    ['#60ff60', [0, 1, 0]],
    ['#6080ff', [0, 0, 1]],
    ['#ffd860', [0.6, 0.6, -0.6]],
  ];
  for (const [colour, d] of axes)
    group.add(
      tube(
        [
          new THREE.Vector3(-d[0] * 20, -d[1] * 2 + 6, -d[2] * 14),
          new THREE.Vector3(d[0] * 20, d[1] * 12 + 6, d[2] * 14),
        ],
        0.05,
        glowing(colour, 0.6),
        2,
      ),
    );
  const big = hypercube(8, '#8a8aff');
  big.position.y = 14;
  group.add(big);
  return group;
}

// --- the Legacies: bedrock and Records ---
function legacies(list, seed) {
  const r = rng(hs(seed + ':legacies'));
  const group = new THREE.Group();
  const BANDS = ['#5a3a24', '#7a5634', '#4a3020', '#8a6a44', '#3a2618', '#6a4a2c'];
  for (const side of [-1, 1])
    BANDS.forEach((c, k) => {
      const band = new THREE.Mesh(new THREE.BoxGeometry(SPAN.x, 1, 1.5), lambert(c));
      band.position.set(0, k + 0.5 - 2, side * (SPAN.z / 2 - 1) + side * Math.sin(k) * 0.3);
      group.add(band);
    });
  group.add(
    many(new THREE.TorusGeometry(0.3, 0.1, 5, 14, TURN * 0.8), lambert('#e0d0b0'), 50, (m) =>
      matrix(m, (r() - 0.5) * SPAN.x, -1.5 + r() * 5, (r() < 0.5 ? -1 : 1) * (SPAN.z / 2 - 0.2), 0.6 + r()),
    ),
  );
  list.forEach((p, i) => {
    if (i % 2) return;
    const obelisk = new THREE.Mesh(new THREE.BoxGeometry(0.5, 4, 0.5), lambert('#2a2420'));
    obelisk.position.set(p.x + 1.2, 2, p.z);
    const glyphs = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.1, 0.52), basic('#ffd890'));
    glyphs.position.set(p.x + 1.2, 1 + (i % 3), p.z);
    let t = i;
    glyphs.userData.tick = (dt) => (glyphs.position.y = 0.4 + (((t += dt * 0.3) % 3.2) + 0.2));
    group.add(obelisk, glyphs);
  });
  return group;
}

// --- THE Mountain at the Center of Everything ---
function mountain(list, seed) {
  const r = rng(hs(seed + ':mountain'));
  const group = new THREE.Group();
  // roads burning gold up the slopes: three spirals to the top
  for (let k = 0; k < 3; k++) {
    const pts = [];
    for (let s = 0; s <= 120; s++) {
      const share = s / 120;
      const a = (k / 3) * TURN + share * TURN * 4;
      const d = 16.5 * (1 - share);
      const [x, z] = [Math.cos(a) * d, Math.sin(a) * d * 0.62];
      pts.push(new THREE.Vector3(x, mountainHeight(x, z) + 0.08, z));
    }
    group.add(tube(pts, 0.07, glowing('#ffc848', 0.85), 240));
  }
  // falling snow, and tiny sparks of existences on the lowest slopes
  const snow = [];
  for (let k = 0; k < 600; k++) snow.push(...[scatter(r)].flatMap(([x, z]) => [x, r() * 18, z]));
  group.add(
    drifting(
      points(snow, '#ffffff', 0.08, 0.8),
      (k, a, t, dt) => (a[k * 3 + 1] -= dt * 0.8) < 0 && (a[k * 3 + 1] = 18),
    ),
  );
  const sparks = [];
  for (let k = 0; k < 300; k++) {
    const a = r() * TURN;
    const d = 12 + r() * 4.5;
    const [x, z] = [Math.cos(a) * d, Math.sin(a) * d * 0.62];
    sparks.push(x, mountainHeight(x, z) + 0.1, z);
  }
  group.add(points(sparks, '#ffe8a0', 0.1, 1));
  // the fields of rest round its foot
  const meadow = new THREE.Mesh(
    new THREE.RingGeometry(17, 26, 64),
    lambert('#5a7a4a', { side: THREE.DoubleSide }),
  );
  meadow.rotation.x = -Math.PI / 2;
  meadow.scale.y = 0.62;
  meadow.position.y = -0.05;
  group.add(meadow);
  // the Undersnow's crevasses
  for (let k = 0; k < 8; k++) {
    const a = r() * TURN;
    const d = 5 + r() * 9;
    const [x, z] = [Math.cos(a) * d, Math.sin(a) * d * 0.62];
    const crack = new THREE.Mesh(new THREE.BoxGeometry(2 + r() * 2, 0.05, 0.15), basic('#0a1830'));
    crack.position.set(x, mountainHeight(x, z) + 0.05, z);
    crack.rotation.y = -a;
    group.add(crack);
  }
  // the Chrysalis of the First Sundering, near the top
  const chrysalis = new THREE.Mesh(
    new THREE.SphereGeometry(0.8, 16, 12),
    lambert('#b8a0ff', { emissive: '#3a2060' }),
  );
  chrysalis.scale.set(0.7, 1.4, 0.7);
  chrysalis.position.set(1.5, mountainHeight(1.5, 0) + 1.2, 0);
  group.add(chrysalis, glow('#c0a8ff', 4, 0.4));
  group.children.at(-1).position.copy(chrysalis.position);
  void list;
  return group;
}

// --- THE Infinite Existential Megaverses ---
function megaverses(list, seed) {
  const r = rng(hs(seed + ':megaverses'));
  const group = new THREE.Group();
  // Mountains beyond numbering, out to the horizon
  group.add(
    many(new THREE.ConeGeometry(1, 1, 7), lambert('#4a5060'), 260, (m) => {
      const a = r() * TURN;
      const d = 22 + Math.pow(r(), 0.7) * 70;
      const height = 3 + r() * 12;
      return matrix(m, Math.cos(a) * d, height / 2 - 0.5, Math.sin(a) * d, 1, r() * TURN, 1, 1).scale(
        new THREE.Vector3(height * 0.45, height, height * 0.45),
      );
    }),
  );
  // the Record: a band of light that joins the Mountains that reached Confluence
  const joined = list.filter((_, i) => i % 2 === 0);
  if (joined.length > 1)
    group.add(
      tube(
        joined.map((p) => new THREE.Vector3(p.x, 9, p.z)),
        0.12,
        glowing('#a8c8ff', 0.6),
        joined.length * 12,
      ),
    );
  joined.forEach((p) =>
    group.add(
      tube(
        [new THREE.Vector3(p.x, 9, p.z), new THREE.Vector3(p.x, 5, p.z)],
        0.04,
        glowing('#a8c8ff', 0.4),
        2,
      ),
    ),
  );
  const haze = [];
  for (let k = 0; k < 500; k++) haze.push(...[scatter(r, 2)].flatMap(([x, z]) => [x, r() * 3, z]));
  group.add(points(haze, '#8090b0', 0.4, 0.2));
  return group;
}

const DETAIL = {
  reality,
  dimension: dimensions,
  haven: havens,
  omniverse,
  megalos,
  expanse,
  wheel,
  folds: (list, seed) => folds(list, seed, false),
  loom,
  'earliest-folds': (list, seed) => folds(list, seed, true),
  ginnungagap,
  'observable-existence': scales,
  braneworld,
  'source-lands': sourceLands,
  carcosa,
  'existence-dimensions': dimensionsOfExistence,
  legacies,
  mountain,
  megaverses,
};

// The details of `level` (an entry of BEYOND) round its realms `list`, or an empty group for a level with none yet.
export function detailFor(level, seed, list) {
  const make = DETAIL[level.id];
  const group = make ? make(list, seed) : new THREE.Group();
  group.traverse((o) => o.isMesh && (o.raycast = () => {})); // decoration: clicks go by the tiles underneath
  return group;
}
export const DETAILED = Object.keys(DETAIL);
