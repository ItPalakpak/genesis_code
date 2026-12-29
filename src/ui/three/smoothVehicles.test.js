import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { PART_COLOURS, VEHICLE_PARTS } from '../../game/traffic.js';
import { SKY_COLOURS, SKY_PARTS } from '../../game/skyTraffic.js';
import { VEHICLE_KINDS, vehicleParts } from '../../game/airTraffic.js';
import { SHIP_KINDS, shipParts } from '../../game/shipTraffic.js';
import { WORK_KINDS, workParts } from '../../game/portWork.js';
import { CABIN_PARTS } from '../../game/cableCar.js';
import { GLOW, LAMP, SHAPE_NAMES, smoothModel } from './smoothVehicles.js';
import { boxesOf, fleet } from './fleet.js';

const MODELS = [
  ...Object.entries(VEHICLE_PARTS).map(([k, p]) => [k, boxesOf(p, PART_COLOURS), 'body']),
  ...Object.entries(SKY_PARTS).map(([k, p]) => [k, boxesOf(p, { glass: SKY_COLOURS.glass }), 'body']),
  ...VEHICLE_KINDS.map((k) => [k, vehicleParts(k), 'livery']),
  ...SHIP_KINDS.map((k) => ['ship ' + k, shipParts(k), 'hull']),
  ...WORK_KINDS.map((k) => ['port ' + k, workParts(k), 'own']),
  ['cabin', boxesOf(CABIN_PARTS), 'stripe'],
];
const roomOfBoxes = (boxes) => {
  const room = new THREE.Box3();
  for (const { x, y, z, l, h, w } of boxes)
    room.union(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, y, z), new THREE.Vector3(l, h, w)));
  return room;
};
const roomOf = (shapes) => {
  const room = new THREE.Box3();
  for (const shape of shapes) {
    shape.computeBoundingBox();
    room.union(shape.boundingBox);
  }
  return room;
};

describe('vehicles in the smooth style', () => {
  it('knows every shape the game names', () => {
    for (const [name, boxes] of MODELS)
      for (const b of boxes) if (b.shape) expect(SHAPE_NAMES.has(b.shape), `${name} ${b.shape}`).toBe(true);
  });

  it.each(MODELS)('%s takes the room its boxes take, so gaps and lanes stay true', (_name, boxes, own) => {
    const [blocks, smooth] = [roomOfBoxes(boxes), roomOf(Object.values(smoothModel(boxes, own)))];
    const slack = Math.max(0.05, 0.03 * (blocks.max.x - blocks.min.x));
    for (const axis of ['x', 'y', 'z']) {
      expect(smooth.min[axis], axis).toBeGreaterThanOrEqual(blocks.min[axis] - slack);
      expect(smooth.max[axis], axis).toBeLessThanOrEqual(blocks.max[axis] + slack);
    }
    expect(smooth.max.x - smooth.min.x).toBeGreaterThan((blocks.max.x - blocks.min.x) * 0.9);
  });

  it('gives cars lamps that glow and flying cars their lift field', () => {
    expect(Object.keys(smoothModel(boxesOf(VEHICLE_PARTS.car, PART_COLOURS), 'body')).sort()).toEqual(['fixed', LAMP, 'paint'].sort()); // prettier-ignore
    expect(smoothModel(boxesOf(SKY_PARTS.skycar), 'body')[GLOW]).toBeDefined();
  });
});

describe('a fleet', () => {
  it.each([
    ['blocks', {}],
    ['smooth', { smooth: true, outlines: true }],
  ])('places, paints and hides each vehicle (%s)', (_name, style) => {
    const group = new THREE.Group();
    const cars = fleet(group, boxesOf(VEHICLE_PARTS.car, PART_COLOURS), 2, { own: 'body', style });
    cars.place(0, new THREE.Matrix4().makeTranslation(5, 0, 0));
    cars.paint(0, '#ff0000');
    cars.moved();
    const m = new THREE.Matrix4(),
      colour = new THREE.Color();
    const own = group.children.filter((mesh) => mesh.instanceColor);
    expect(own).toHaveLength(1);
    own[0].getColorAt(0, colour);
    expect([colour.r > 0.9, colour.g < 0.2]).toEqual([true, true]);
    for (const mesh of group.children) {
      mesh.getMatrixAt(0, m);
      expect(m.elements[12]).toBe(5);
      mesh.getMatrixAt(1, m);
      expect(m.elements[0]).toBe(0); // hidden until placed
    }
    cars.show(1);
    expect(group.children.every((mesh) => mesh.count === 1)).toBe(true);
    expect(group.children.filter((mesh) => mesh.userData.outline)).toHaveLength(style.outlines ? 1 : 0);
  });

  it('draws a model with fewer meshes than in blocks', () => {
    const boxes = vehicleParts('narrow');
    const [blocks, smooth] = [new THREE.Group(), new THREE.Group()];
    fleet(blocks, boxes, 1, { own: 'livery' });
    fleet(smooth, boxes, 1, { own: 'livery', style: { smooth: true } });
    expect(blocks.children).toHaveLength(boxes.length);
    expect(smooth.children).toHaveLength(2);
  });
});
