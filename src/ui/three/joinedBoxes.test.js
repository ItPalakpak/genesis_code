import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { W, H, NAMES, P } from '../../game/world.js';
import { LAMP_GLASS } from '../../game/pixelPatterns.js';
import { joinedBoxes } from './joinedBoxes.js';
import { boxMeshes } from './rails.js';

const at = (x, y, z) => new THREE.Vector3(x - W / 2, y, z - H / 2);
const put = (set, name, colour, [x, y, z], [w, h, d], tile = {}, turn = 0) =>
  set.add(name, colour, 0, new THREE.Matrix4().makeRotationY(turn).scale(new THREE.Vector3(w, h, d)).setPosition(at(x, y, z)), tile); // prettier-ignore
const drawn = (group) => group.children.filter((o) => !o.userData.outline);
const lines = (group) => group.children.filter((o) => o.userData.outline).reduce((n, o) => n + o.count, 0);

describe('joinedBoxes', () => {
  it('draws a road of many tiles, in any of its greys, as one box, and still picks each tile', () => {
    const set = joinedBoxes();
    for (let x = 0; x < 10; x++) put(set, NAMES.road, P.road[x % 2], [x + 0.5, 1.5, 3.5], [1, 1, 1]);
    const group = set.build();
    expect(group.children.map((m) => m.count)).toEqual([1]);
    group.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(at(7.3, 9, 3.2), new THREE.Vector3(0, -1, 0));
    const [hit] = ray.intersectObject(group, true);
    expect(hit.object.userData.pick(hit)).toEqual({ x: 7, y: 3 });
  });

  it('lines what has some body, not paint, posts, roads or the turned pieces of a curve', () => {
    const lined = (name, size, turn = 0) => {
      const set = joinedBoxes();
      put(set, name, '#888888', [5, 1, 5], size, {}, turn);
      return lines(set.build());
    };
    expect(lined('stone', [2, 1, 3])).toBe(1);
    expect(lined('stone', [2, 1, 3], 0.4)).toBe(0);
    expect(lined('plain', [2, 0.01, 0.1])).toBe(0);
    expect(lined('metal', [0.05, 2.5, 0.05])).toBe(0);
    expect(lined(NAMES.road, [1, 1, 1])).toBe(0);
  });

  it('lets a click through what has no tile, and keeps lamps apart', () => {
    const set = joinedBoxes({ outlines: false });
    put(set, 'plain', '#ffffff', [1, 1, 1], [1, 1, 1], null);
    put(set, 'glass', LAMP_GLASS, [5, 1, 5], [1, 1, 1]);
    const [plain, lamp] = drawn(set.build());
    expect(plain.userData.pick).toBeUndefined();
    expect(lamp.material.customProgramCacheKey()).toBe('lamp');
  });
});

describe('railway and highway boxes in the smooth style', () => {
  it('keeps glass see-through, lights glowing and marks roofs for the underground view', () => {
    const box = (kind, x) => ({ kind, c: '#9ad0e6', x, y: 2, z: 5, w: 1, h: 1, d: 1 });
    const group = new THREE.Group();
    boxMeshes(group, ['glass', 'light', 'roof', 'concrete'].map((kind, i) => box(kind, i * 3)), H, { smooth: true, outlines: true }); // prettier-ignore
    const meshes = [];
    group.traverse((o) => o.isInstancedMesh && meshes.push(o));
    expect(meshes.filter((m) => m.material.transparent)).toHaveLength(1);
    expect(meshes.filter((m) => m.material.isMeshBasicMaterial && !m.userData.outline)).toHaveLength(1);
    expect(meshes.filter((m) => m.userData.roof)).toHaveLength(2); // the roof and its line
  });
});
