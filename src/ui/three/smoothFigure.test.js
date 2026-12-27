import { afterAll, beforeAll, describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { FIGURE_HEIGHT, FIGURE_PARTS, HAIRSTYLES, BOAT_PARTS, PIVOT_Y, SEAT, STREET_FIGURE_SIZE, hairstyleOf } from '../../game/figure.js'; // prettier-ignore
import { BODY } from '../../game/solids.js';
import { boatShapes, figureShapes } from './smoothFigure.js';
import { peopleMeshes } from './people.js';

// A shape's room, measured from the feet
function roomOf({ geometry, pivot }) {
  geometry.computeBoundingBox();
  return geometry.boundingBox.clone().translate(new THREE.Vector3(0, pivot ? PIVOT_Y[pivot] : 0, 0));
}
const blockRoom = (name) => {
  const { size, at } = FIGURE_PARTS.find((p) => p.name === name);
  return new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(...at), new THREE.Vector3(...size));
};
const partNamed = (name) => figureShapes().find((p) => p.name === name);

describe('people in the smooth style', () => {
  it('stands on the ground, as tall as the block figure', () => {
    const room = new THREE.Box3();
    for (const part of figureShapes()) room.union(roomOf(part));
    expect(room.min.y).toBeCloseTo(0, 2);
    expect(room.max.y).toBeGreaterThan(FIGURE_HEIGHT - 0.05);
    expect(room.max.y).toBeLessThan(FIGURE_HEIGHT + 0.12);
  });

  it('keeps front, back and head within the room people walk with, and is no wider than the block figure', () => {
    const half = BODY.half / STREET_FIGURE_SIZE;
    const widest = blockRoom('armR').max.x + 0.01;
    for (const part of figureShapes()) {
      const { min, max } = roomOf(part);
      const where = part.name + (part.hair ?? '');
      expect(Math.max(-min.z, max.z), where).toBeLessThanOrEqual(half + 0.02);
      expect(Math.max(-min.x, max.x), where).toBeLessThanOrEqual(widest);
    }
  });

  it('swings and sits like the block figure: same joints, sides and roles', () => {
    for (const { name, role, pivot, side } of FIGURE_PARTS.filter((p) => p.pivot))
      expect(partNamed(name), name).toMatchObject({ role, pivot, side });
    for (const name of ['armL', 'legL', 'handL', 'bootL'])
      expect(roomOf(partNamed(name)).max.x, name).toBeLessThanOrEqual(0.02); // its own side
  });

  it('has its face on the front, just off the skin', () => {
    const face = roomOf(partNamed('face'));
    expect(face.min.z).toBeGreaterThan(0);
    expect(face.max.z).toBeGreaterThan(roomOf(partNamed('head')).max.z);
  });

  it('gives each name one steady hairstyle, and every hairstyle a shape', () => {
    expect(hairstyleOf('Aren')).toBe(hairstyleOf('Aren'));
    const worn = new Set(Array.from({ length: 60 }, (_, i) => hairstyleOf('p' + i)));
    expect([...worn].sort()).toEqual([...HAIRSTYLES].sort());
    for (const hair of HAIRSTYLES) expect(figureShapes().filter((p) => p.hair === hair)).toHaveLength(1);
  });

  it('floats in a boat no longer or wider than the block one, the bench under the hips', () => {
    const block = new THREE.Box3();
    for (const { size, at } of BOAT_PARTS)
      block.union(
        new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(...at), new THREE.Vector3(...size)),
      );
    for (const shape of boatShapes()) {
      const { min, max } = roomOf(shape);
      for (const axis of ['x', 'z']) {
        expect(min[axis], shape.name).toBeGreaterThanOrEqual(block.min[axis] - 0.06);
        expect(max[axis], shape.name).toBeLessThanOrEqual(block.max[axis] + 0.06);
      }
    }
    const hull = roomOf(boatShapes().find((s) => s.name === 'hull'));
    expect(hull.min.y).toBeLessThan(0); // it sits in the water
    expect(hull.max.y).toBeGreaterThan(SEAT.y);
  });
});

// Faces are painted on a canvas, which tests don't have: this one takes every stroke and draws nothing.
const brush = new Proxy({}, { get: () => () => {}, set: () => true });
const fakeCanvas = { createElement: () => ({ getContext: () => brush }) };

describe('a crowd drawn together', () => {
  beforeAll(() => vi.stubGlobal('document', fakeCanvas));
  afterAll(() => vi.unstubAllGlobals());
  const colours = { cloth: '#ff0000', skin: '#ffffff', hair: '#000000', pants: '#000000', boots: '#000000', eyes: '#000000', face: '#ffffff' }; // prettier-ignore
  const hits = (group, x) => {
    group.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 0.85, 5), new THREE.Vector3(0, 0, -1));
    return ray.intersectObject(group, true).map((h) => h.object.userData.pick(h));
  };

  it.each([false, true])('places, picks and hides each person (smooth: %s)', (smooth) => {
    const people = [{ colours, hair: 'short' }, { colours, hair: 'bob' }]; // prettier-ignore
    const crowd = peopleMeshes(people, { smooth, pickOf: (i) => i });
    crowd.place(0, new THREE.Matrix4(), () => 0);
    crowd.place(1, new THREE.Matrix4().makeTranslation(3, 0, 0), () => 0);
    expect(new Set(hits(crowd.group, 0))).toEqual(new Set([0]));
    expect(new Set(hits(crowd.group, 3))).toEqual(new Set([1]));
    crowd.place(1, null);
    expect(hits(crowd.group, 3)).toEqual([]);
  });
});
