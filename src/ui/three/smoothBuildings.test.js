import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { W, H, NAMES } from '../../game/world.js';
import { LAMP_GLASS } from '../../game/pixelPatterns.js';
import { buildingGroup } from './smoothBuildings.js';

// A solid tower of 1-block cubes over tiles 4–6 across and 3–4 down.
const tower = (mat, c = '#888888', high = 6) => {
  const cubes = [];
  for (let x = 4; x < 7; x++)
    for (let z = 3; z < 5; z++)
      for (let y = 0; y < high; y++) cubes.push({ x: x + 0.5, y, z: z + 0.5, s: 1, mat, c });
  return cubes;
};
const corner = { x: -W / 2, y: 2, z: -H / 2 };
const drawn = (group) => group.children.filter((o) => !o.userData.outline);
const clicked = (group, from, to) => {
  group.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(from, to.clone().sub(from).normalize());
  const [hit] = ray.intersectObject(group, true);
  return hit?.object.userData.pick(hit);
};

describe('buildings in the smooth style', () => {
  it('draws a tower as one box with one outline, hidden in the underground view', () => {
    const group = buildingGroup([{ cubes: tower(NAMES.bld), ...corner }]);
    expect(drawn(group).map((m) => m.count)).toEqual([1]);
    expect(group.children.filter((o) => o.userData.outline)).toHaveLength(1);
    expect(
      buildingGroup([{ cubes: tower(NAMES.bld), ...corner }], { outlines: false }).children,
    ).toHaveLength(1);
  });

  it('gives a click the tile it falls on, on the roof, on a wall and on the next street', () => {
    const at = (x, y, z) => new THREE.Vector3(x - W / 2, y, z - H / 2);
    const here = buildingGroup([{ cubes: tower(NAMES.bld), ...corner }]);
    expect(clicked(here, at(6.5, 20, 3.5), at(6.5, 0, 3.5))).toEqual({ x: 6, y: 3 });
    expect(clicked(here, at(4.5, 5, 20), at(4.5, 5, 4))).toEqual({ x: 4, y: 4 });
    expect(clicked(here, at(20, 5, 3.5), at(5, 5, 3.5))).toEqual({ x: 6, y: 3 });
    const west = buildingGroup([{ cubes: tower(NAMES.bld), ...corner, x: corner.x - W }]);
    expect(clicked(west, at(5.5 - W, 20, 3.5), at(5.5 - W, 0, 3.5))).toEqual({
      x: 5,
      y: 3,
      street: { dx: -1, dy: 0 },
    });
  });

  it('keeps walls, glass, lamps, neon and plain stone as materials of their own', () => {
    const cubes = ['stone', 'glow', 'glass', NAMES.bld].flatMap((mat, i) =>
      tower(mat).map((q) => ({ ...q, x: q.x + i * 5 })),
    );
    const lamp = tower('glass', LAMP_GLASS).map((q) => ({ ...q, z: q.z + 5 }));
    const group = buildingGroup([{ cubes: [...cubes, ...lamp], ...corner }], { outlines: false });
    expect(group.children).toHaveLength(5);
    expect(
      new Set(group.children.map((m) => m.material.customProgramCacheKey())).size,
    ).toBeGreaterThanOrEqual(4);
  });
});
