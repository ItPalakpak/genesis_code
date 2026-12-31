// Universe layer in 3D: the cosmic web, bent onto the universe's own shape (amoeba, twisted strip, warped box,
// ring or saddle; see universeShape). Filament tiles are glowing strands joined to their neighbours, cluster tiles are
// bright galaxy clusters, voids stay empty.
import * as THREE from 'three';
import { oddityOn, isDrawnOddity } from './oddities.js';
import { NAMES, W, H, hs, rng } from '../../game/world.js';
import {
  universeAt,
  universePoint,
  universeDepth,
  filamentLinks,
  webNodes,
  UNIVERSE_BODIES,
} from '../../game/space.js';
import { glow, starfield, distantSky } from './env.js';
import { quasar, blackHole, dustCloud, galaxySwarm } from './bodies.js';
import { universeCivGroup } from './spaceCiv.js';

const SPACE = 0x020208;
const POINTS_PER_STRAND = 5;
const STRAND_LINE = 0x7d6bc4;
const GALAXIES_PER_CLUSTER = 6;
const UP = new THREE.Vector3(0, 1, 0);

const at = (seed, x, y) => {
  const p = universeAt(seed, x, y);
  return new THREE.Vector3(p.x, p.y, p.z);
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

const clampTile = (x, y) => ({ x: Math.min(W - 1, Math.max(0, x)), y: Math.min(H - 1, Math.max(0, y)) });

// Invisible sheet bent onto the same shape, so voids and anything between objects can still be clicked and entered.
// Its texture coordinates are the map position, so a hit's uv names the tile whatever the shape.
function pickFloor(seed) {
  const sheet = new THREE.PlaneGeometry(1, 1, W * 2, H * 2);
  const pos = sheet.attributes.position;
  const uv = sheet.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i);
    const v = 1 - uv.getY(i); // uv's y runs up; map rows run down
    const tile = clampTile(Math.floor(u * W), Math.floor(v * H));
    const p = universePoint(seed, u * 2 - 1, v * 2 - 1, universeDepth(seed, tile.x, tile.y));
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  const floor = new THREE.Mesh(
    sheet,
    new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }),
  );
  floor.userData.pick = (hit) => clampTile(Math.floor(hit.uv.x * W), Math.floor((1 - hit.uv.y) * H));
  return floor;
}

const CLOUD_COLOURS = ['#4f3a7a', '#3a4f7a', '#6a3a5a'];

// What fills a universe besides its map tiles: knots where strands meet, small galaxies strung along the web,
// quasars, supermassive black holes, vast dim dust clouds and other galaxies far off. None of these can be entered.
function decorations(view, seed, filaments) {
  const group = new THREE.Group();
  for (const n of webNodes(view.g)) {
    const knot = glow('#d8ccff', 2.2, 0.6);
    knot.position.copy(at(seed, n.x, n.y));
    group.add(knot);
  }
  const r = rng(hs(seed + ':swarm-spots'));
  const spots = filaments
    .filter(() => r() < 0.5)
    .map((t) => at(seed, t.x, t.y).add(new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.8, r() - 0.5)));
  group.add(galaxySwarm(seed, spots));
  // Somewhere on the shape, a little off its surface, so bodies sit inside the universe whatever its form.
  const place = (name, count, lift, make) => {
    const rr = rng(hs(seed + ':' + name));
    for (let i = 0; i < count; i++) {
      const p = universePoint(seed, rr() * 1.6 - 0.8, rr() * 1.6 - 0.8, 0);
      const body = make(rr(), i);
      body.position.set(p.x + (rr() - 0.5) * lift, p.y + (rr() - 0.5) * lift, p.z + (rr() - 0.5) * lift);
      group.add(body);
    }
  };
  place('quasars', UNIVERSE_BODIES.quasars, 6, (k, i) => quasar(seed + ':q' + i, 1 + k * 0.6));
  place('holes', UNIVERSE_BODIES.holes, 4, (k, i) => blackHole(0.45, seed + ':smbh' + i));
  place('clouds', UNIVERSE_BODIES.clouds, 4, (k, i) =>
    dustCloud(seed + ':uc' + i, CLOUD_COLOURS[i % CLOUD_COLOURS.length], 7 + k * 4),
  );
  group.add(distantSky(seed, { suns: 0, galaxies: 10, low: -1, high: 1 })); // galaxies everywhere you look
  return group;
}

export function buildUniverse(view, seed, { civ = 0 } = {}) {
  const world = new THREE.Group();
  const filaments = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const cell = view.g[y * W + x];
      if (cell.n === NAMES.fil) filaments.push({ x, y, c: cell.c });
      else if (cell.n === NAMES.clus) world.add(cluster(cell, x, y, seed));
      else if (isDrawnOddity(cell)) world.add(oddityOn(cell, { x, y }, at(seed, x, y), seed, 0.8));
    }
  world.add(
    strands(filaments, seed),
    links(view, seed),
    starfield(seed),
    pickFloor(seed),
    decorations(view, seed, filaments),
    universeCivGroup(seed, civ, webNodes(view.g), (x, y) => at(seed, x, y)), // Type IV star-gates
  );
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
