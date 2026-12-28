// What lies flat on a sky island: fields, pavements, asphalt and road paint (game/skyIslands.js `flats`), one mesh per
// level. Islands are seen from hundreds of blocks away, where the depth buffer cannot tell a painted line from the
// road under it, so each level is pushed a little nearer to the camera than the one below instead of being raised.
import * as THREE from 'three';
import { sheet } from './smoothStreet.js';
import { toon, vivid } from './toon.js';

const UP = [0, 1, 0];

export function flatsGroup(flats, isSmooth) {
  const group = new THREE.Group();
  const palette = new Map();
  const paint = (c) => (isSmooth ? vivid(c) : new THREE.Color(c)).toArray();
  const rgb = (c) => palette.get(c) ?? palette.set(c, paint(c)).get(c);
  for (const [level, list] of Map.groupBy(flats, (f) => f.level)) {
    const top = sheet();
    for (const { x, z, sx, sz, y, colour } of list) {
      const c = rgb(colour);
      const first = top.corner(x - sx / 2, y, z - sz / 2, UP, c);
      top.corner(x + sx / 2, y, z - sz / 2, UP, c);
      top.corner(x - sx / 2, y, z + sz / 2, UP, c);
      top.corner(x + sx / 2, y, z + sz / 2, UP, c);
      top.grid(first, 1);
    }
    const look = { vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1 - level, polygonOffsetUnits: -4 * (level + 1) }; // prettier-ignore
    const material = isSmooth ? toon(look) : new THREE.MeshLambertMaterial(look);
    const mesh = new THREE.Mesh(top.geometry('color', 3), material);
    mesh.renderOrder = level + 1;
    group.add(mesh);
  }
  return group;
}
