// A street's sky islands in the smooth style: rolling land with a rounded rim over a rock that narrows to a point,
// instead of block columns (game/skyIslands.js). Woods are low domes; buildings keep straight edges and get windows.
import * as THREE from 'three';
import { NAMES } from '../../game/world.js';
import { CELL } from '../../game/skyIslands.js';
import { plantLook } from '../../game/space.js';
import { toonBoxes } from './smoothBuilt.js';
import { farTrees } from './smoothFar.js';
import { sheet } from './smoothStreet.js';
import { outlineOf, toon, vivid } from './toon.js';

const LIP = 3; // blocks: how deep the soil hangs at the rim
const EVEN = 3; // rounds of evening out the rim's steps
const ROOTS = 2; // blocks a building goes down into the ground, which may slope under it
const LINE = 0.9; // blocks: seen from hundreds of blocks away
const STOREY = 1;
const TALL = new Set([NAMES.bld, 'glass', 'metal']); // walls with windows
const WINDOWS = { storey: STOREY, lit: true };

// The corners the cells share: { x, z (evened out along the rim), top, bottom, rgb, rim }.
function cornersOf(cells, rgb) {
  const corners = new Map();
  const cornerAt = (i, j) => {
    const k = i + ',' + j;
    if (!corners.has(k)) corners.set(k, { x: (i - 0.5) * CELL, z: (j - 0.5) * CELL, cells: [], beside: [] });
    return corners.get(k);
  };
  const present = new Set(cells.map((c) => c.i + ',' + c.j));
  for (const c of cells) {
    const round = [cornerAt(c.i, c.j), cornerAt(c.i + 1, c.j), cornerAt(c.i + 1, c.j + 1), cornerAt(c.i, c.j + 1)]; // prettier-ignore
    for (const corner of round) corner.cells.push(c);
    c.round = round;
    // the sides with nothing beyond, each from one corner to the next
    c.open = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([di, dj]) => !present.has(c.i + di + ',' + (c.j + dj))); // prettier-ignore
    c.open.forEach((isOpen, side) => {
      if (!isOpen) return;
      const [a, b] = [round[side], round[(side + 1) % 4]];
      a.beside.push(b);
      b.beside.push(a);
    });
  }
  const mean = (list, of) => list.reduce((sum, v) => sum + of(v), 0) / list.length;
  for (const corner of corners.values()) {
    corner.top = mean(corner.cells, (c) => c.top);
    corner.rgb = [0, 1, 2].map((k) => mean(corner.cells, (c) => rgb(c.colour)[k]));
    corner.bottom = corner.beside.length ? corner.top - LIP : mean(corner.cells, (c) => c.bottom);
  }
  const rim = [...corners.values()].filter((c) => c.beside.length);
  for (let n = 0; n < EVEN; n++) {
    const moved = rim.map((c) => [(c.x + mean(c.beside, (b) => b.x)) / 2, (c.z + mean(c.beside, (b) => b.z)) / 2]); // prettier-ignore
    rim.forEach((c, i) => ([c.x, c.z] = moved[i]));
  }
  return corners;
}

// The land on top: each cell a fan of eight triangles round its own middle.
function landMesh(cells, rgb) {
  const land = sheet();
  for (const c of cells) {
    const [nw, ne, se, sw] = c.round;
    const half = (a, b) => ({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, top: (a.top + b.top) / 2, rgb: a.rgb.map((v, k) => (v + b.rgb[k]) / 2) }); // prettier-ignore
    const across = half(half(nw, ne), half(sw, se));
    const middle = { ...across, top: c.top, rgb: rgb(c.colour) };
    const rise = [(nw.top + sw.top - ne.top - se.top) / (2 * CELL), (nw.top + ne.top - sw.top - se.top) / (2 * CELL)]; // prettier-ignore
    const up = new THREE.Vector3(rise[0], 1, rise[1]).normalize().toArray();
    const spots = [nw, half(nw, ne), ne, half(nw, sw), middle, half(ne, se), sw, half(sw, se), se];
    land.grid(spots.map((s) => land.corner(s.x, s.top, s.z, up, s.rgb))[0], 2);
  }
  return new THREE.Mesh(land.geometry('color', 3), toon({ vertexColors: true }));
}

// The rock underneath, from the soil at the rim down to the point.
function rockMesh(cells, corners, rock) {
  const number = new Map();
  const positions = [];
  const put = (corner, y) => positions.push(corner.x, y, corner.z);
  let count = 0;
  for (const corner of corners.values()) {
    number.set(corner, count);
    put(corner, corner.bottom);
    put(corner, corner.top);
    count += 2; // its foot, then its top edge (used at the rim only)
  }
  const index = [];
  for (const c of cells) {
    const [nw, ne, se, sw] = c.round.map((corner) => number.get(corner));
    index.push(nw, ne, sw, ne, se, sw);
    c.open.forEach((isOpen, side) => {
      if (!isOpen) return;
      const [a, b] = [number.get(c.round[side]), number.get(c.round[(side + 1) % 4])];
      index.push(a + 1, b + 1, a, b + 1, b, a);
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, toon({ color: vivid(rock) }));
}

// Draws `boxes` as one rounded shape each: its foot where the box's is.
function rounded(boxes, shape, [wide, high]) {
  const mesh = new THREE.InstancedMesh(shape, toon(), boxes.length);
  const m = new THREE.Matrix4();
  boxes.forEach((b, i) => {
    m.makeScale(b.sx * wide, b.sy * high, b.sz * wide).setPosition(b.x, b.y - b.sy / 2 - (high - 1), b.z);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, vivid(b.colour));
  });
  return mesh;
}

// `isle`, `dressed`: game/skyIslands.js; `cube`: the size of a street tree's cubes.
export function smoothSkyIsland(isle, dressed, look, cube) {
  const palette = new Map();
  const rgb = (c) => palette.get(c) ?? palette.set(c, vivid(c).toArray()).get(c);
  const cells = dressed.ground.map((c) => ({ ...c }));
  const corners = cornersOf(cells, rgb);
  const rock = rockMesh(cells, corners, look.rock);
  const group = new THREE.Group();
  group.add(landMesh(cells, rgb), rock, outlineOf(rock, LINE));

  const by = Map.groupBy(dressed.boxes, (b) => b.part);
  if (by.has('woods')) {
    const dome = new THREE.SphereGeometry(0.5, 6, 3, 0, 2 * Math.PI, 0, Math.PI / 2).scale(1, 2, 1);
    group.add(rounded(by.get('woods'), dome, [1.25, 1.3]));
  }
  if (by.has('fall'))
    group.add(rounded(by.get('fall'), new THREE.CylinderGeometry(0.5, 0.8, 1, 8).translate(0, 0.5, 0), [1.4, 1])); // prettier-ignore
  const built = toonBoxes({
    windows: (name) => (TALL.has(name) ? WINDOWS : null),
    outlines: false,
    lit: true,
  });
  const m = new THREE.Matrix4();
  for (const b of [...(by.get('building') ?? []), ...(by.get(null) ?? [])]) {
    const roots = b.part ? ROOTS : 0;
    m.makeScale(b.sx, b.sy + roots, b.sz).setPosition(b.x, b.y - roots / 2, b.z);
    built.add(b.name, b.colour, 0, m, null);
  }
  group.add(built.build());
  group.add(
    farTrees(
      dressed.plants.map(({ kind, seed, x, y, z, size }) => {
        const s = cube * plantLook(kind, seed).scale * size;
        return { kind, seed, matrix: new THREE.Matrix4().makeScale(s, s, s).setPosition(x, y - 0.3, z) };
      }),
    ),
  );
  group.position.set(isle.x, isle.y, isle.z);
  return group;
}
