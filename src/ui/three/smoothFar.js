// The smooth style past the detailed streets: the far land as one soft sheet with its coasts, the horizon's mountains,
// and trees so far off that a few flat shapes will do.
import * as THREE from 'three';
import { W, H } from '../../game/world.js';
import { FAR_STREETS } from '../../game/farLand.js';
import { UNDER } from '../../game/mountains.js';
import { plantLook } from '../../game/space.js';
import { crownOf, wears } from './smoothNature.js';
import { liquidMaterial, sheet } from './smoothStreet.js';
import { groundTone, toon, vivid } from './toon.js';

const SEA_TOP = 1;
const BED = 0; // the land's height under water: its edge, half-way up to the ground, is where the water ends
// …and what the water's colour goes by (toon.js waterMaterial `bed`): the same middle, but deep a cell from the shore
const DEPTH = { land: 2.6, water: -0.6 };
const EDGE = 12; // tiles in from the far land's edge where the horizon's mesh starts to dip under it

// `boxes`: farLand.js's ground boxes ('farland', made with farGround.js). Heights and colours blend from the middle of
// each cell to the next, so coasts run at a slant and ice lies in drifts.
export function farSheet(boxes, rows, look) {
  const palette = new Map();
  const rgb = (c) => palette.get(c) ?? palette.set(c, groundTone(c).toArray()).get(c);
  const sand = rgb(look.sand);
  const at = new Map();
  const key = (x, z) => Math.round(x * 2) * 65536 + Math.round(z * 2);
  for (const b of boxes) at.set(key(b.x, b.z), { h: b.water ? BED : b.h, rgb: b.water ? sand : rgb(b.c), water: b.water }); // prettier-ignore
  const [land, water] = [sheet(), sheet()];
  for (const { x, z, w, d } of boxes) {
    const near = [-1, 0, 1].map((j) => [-1, 0, 1].map((i) => at.get(key(x + i * w, z + j * d))));
    const own = near[1][1];
    const isOpenSea = near.flat().every((c) => !c || c.water);
    // the cell's nine corners, edge middles and middle: each the mean of the cells that meet there
    const spots = [-1, 0, 1].flatMap((j) =>
      [-1, 0, 1].map((i) => {
        const met = [near[1][1], near[1][1 + i], near[1 + j][1], near[1 + j][1 + i]].map((c) => c ?? own);
        const mean = (of) => met.reduce((sum, c) => sum + of(c), 0) / 4;
        return {
          x: x + (i * w) / 2 - W / 2,
          z: z + (j * d) / 2 - rows / 2,
          h: mean((c) => c.h),
          bed: mean((c) => (c.water ? DEPTH.water : DEPTH.land)),
          rgb: [0, 1, 2].map((k) => mean((c) => c.rgb[k])),
        };
      }),
    );
    const rise = (a, b, long) => (spots[a].h - spots[b].h) / long;
    const up = new THREE.Vector3(rise(3, 5, w), 1, rise(1, 7, d)).normalize().toArray();
    const isWet = near.flat().some((c) => c?.water);
    if (!isOpenSea) land.grid(spots.map((s) => land.corner(s.x, s.h, s.z, up, s.rgb))[0], 2);
    if (isWet) water.grid(spots.map((s) => water.corner(s.x, SEA_TOP, s.z, [0, 1, 0], [s.bed, 1]))[0], 2);
  }
  const group = new THREE.Group();
  group.add(new THREE.Mesh(land.geometry('color', 3), toon({ vertexColors: true })));
  if (water.index.length) group.add(new THREE.Mesh(water.geometry('bed', 2), liquidMaterial(look)));
  return group;
}

// The land out to the horizon (game/mountains.js horizonTerrain), rounded and in flat light. Its level parts dip under
// the far land's sheet, so only the mountains rise through it.
export function smoothHorizon({ positions, colours, index, rise }) {
  const place = positions.slice();
  const [farX, farZ] = [(FAR_STREETS.x + 0.5) * W - EDGE, (FAR_STREETS.y + 0.5) * H - EDGE];
  const paint = new Float32Array(colours.length);
  const colour = new THREE.Color();
  for (let i = 0; i < rise.length; i++) {
    const [x, z] = [place[i * 3], place[i * 3 + 2]];
    if (rise[i] === 0 && Math.abs(x) < farX && Math.abs(z) < farZ) place[i * 3 + 1] = UNDER;
    colour.setRGB(...colours.subarray(i * 3, i * 3 + 3), THREE.SRGBColorSpace);
    paint.set(groundTone(colour).toArray(), i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(place, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(paint, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, toon({ vertexColors: true }));
}

// Trees from afar: a trunk and one plain crown each. Shapes fill a unit box standing on y = 0, 1 across.
const CROWNS = {
  round: () => new THREE.SphereGeometry(0.5, 7, 5).translate(0, 0.5, 0),
  pointed: () => new THREE.ConeGeometry(0.5, 1, 7, 1, true).translate(0, 0.5, 0),
};
const POINTED = new Set(['pine', 'snowpine', 'cypress', 'crystal']);
const BARE = new Set(['deadtree']); // no crown to speak of
const TRUNK_WIDE = { baobab: 2.4 };

// `trees`: [{ kind, seed, matrix }], `matrix` putting a tree of cube units (smoothNature.js) where it stands. `isSmooth`
// false: for the block style, every part a plain box.
export function farTrees(trees, isSmooth = true) {
  const parts = { trunk: [], round: [], pointed: [] };
  for (const { kind, seed, matrix } of trees) {
    const look = plantLook(kind, seed);
    const { reach, bottom, top, trunk } = crownOf(kind);
    const put = (into, colour, wide, from, to) =>
      into.push({
        colour,
        matrix: matrix.clone().multiply(new THREE.Matrix4().makeScale(wide, to - from, wide).setPosition(0, from, 0)), // prettier-ignore
      });
    if (trunk) put(parts.trunk, wears(kind === 'mushroom' ? 'stalk' : 'bark', look), TRUNK_WIDE[kind] ?? 0.7, 0, trunk); // prettier-ignore
    if (BARE.has(kind)) continue;
    const colour = wears({ cherry: 'blossom', mushroom: 'cap', crystal: 'crystal' }[kind] ?? 'leaf', look);
    put(parts[POINTED.has(kind) ? 'pointed' : 'round'], colour, reach * 1.8, bottom, top);
  }
  const shapes = {
    trunk: () => new THREE.CylinderGeometry(0.4, 0.5, 1, 4, 1, true).translate(0, 0.5, 0),
    ...CROWNS,
  };
  const group = new THREE.Group();
  for (const [name, list] of Object.entries(parts)) {
    if (!list.length) continue;
    const shape = isSmooth ? shapes[name]() : new THREE.BoxGeometry(0.8, 1, 0.8).translate(0, 0.5, 0);
    const mesh = new THREE.InstancedMesh(
      shape,
      isSmooth ? toon() : new THREE.MeshLambertMaterial(),
      list.length,
    );
    list.forEach(({ colour, matrix }, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, isSmooth ? vivid(colour) : new THREE.Color(colour));
    });
    group.add(mesh);
  }
  return group;
}
