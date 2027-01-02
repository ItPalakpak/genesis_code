import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('../daytime.js', () => ({ clockDays: () => 0.25 }));
const { skylineGroup, shapeGeometry, moverAt, alongPath } = await import('./skyline.js');
const { windowBase } = await import('../../game/world.js');
const { streetLook } = await import('../../game/streetLook.js');

const STREETS = ['p0', 'p5', 'p13'].map(
  (planet) => `${windowBase(planet, { x: 20, y: 13 })}/${20 * 11 + 5},${13 * 11 + 5}`,
);

const sane = (geometry) => {
  const position = geometry.getAttribute('position');
  expect(position.count).toBeGreaterThan(0);
  expect(geometry.getAttribute('normal')).toBeTruthy();
  expect([...position.array].every(Number.isFinite)).toBe(true);
};

describe('skyline shapes', () => {
  it('makes a sound geometry for every kind of shape', () => {
    const shapes = [
      { s: 'box', x: 1, y: 0, z: 2, w: 3, h: 4, d: 5, ry: 0.3 },
      { s: 'cyl', x: 0, y: 0, z: 0, r0: 4, r1: 0, h: 9, sides: 6 },
      { s: 'ball', x: 0, y: 5, z: 0, r: 2, sy: 0.7 },
      { s: 'torus', x: 0, y: 0, z: 0, R: 3200, r: 9, rx: 0.2 },
      { s: 'nose', x: 0, y: 0, z: 0, l: 3, w: 1, h: 1.3 },
      { s: 'hull', x: 0, y: -1, z: 0, l: 120, w: 15, h: 8 },
      { s: 'beam', from: [0, 0, 0], to: [10, 20, 5], r: 1 },
    ];
    for (const s of shapes) sane(shapeGeometry(s));
    const beam = shapeGeometry(shapes.at(-1));
    beam.computeBoundingBox();
    expect(beam.boundingBox.max.y).toBeCloseTo(20, 0);
  });

  it('draws whole skylines in both styles, a few meshes for all their landmarks', () => {
    for (const seed of STREETS)
      for (const isSmooth of [true, false])
        for (const civ of [0, 3]) {
          const { group, top } = skylineGroup(seed, streetLook(seed, 'earthlike'), civ, isSmooth);
          let meshes = 0;
          group.traverse((o) => {
            if (!o.isMesh) return;
            meshes++;
            sane(o.geometry);
            expect(o.material.fog).toBe(true);
          });
          expect(meshes).toBeGreaterThan(3);
          expect(meshes).toBeLessThan(200);
          expect(top).toBeGreaterThan(1000);
        }
  });
});

describe('movers', () => {
  const line = [
    [0, 0, 0],
    [100, 0, 0],
    [100, 0, 100],
  ];
  const route = { points: line, at: [0, 100, 200], centre: [0, 0] };
  it('finds the spot and the way along a path', () => {
    const p = alongPath(line, route.at, 150);
    expect([p.x, p.z]).toEqual([100, 50]);
    expect(p.dz).toBeGreaterThan(0);
  });
  it('runs a line end to end and is out of sight between runs, or to and fro', () => {
    const m = { loop: false, speed: 10, phase: 0, length: 20 };
    expect(moverAt(m, route, 5).shown).toBe(true);
    expect(moverAt(m, route, 25).shown).toBe(false); // past the end, before the next run
    const back = { ...m, back: true };
    const [out, home] = [moverAt(back, route, 5), moverAt(back, route, 25)];
    expect(out.x).toBeCloseTo(50);
    expect(home.z).toBeCloseTo(50);
    expect(home.yaw).toBeCloseTo(Math.PI / 2); // heading north, back the way it came
  });
  it('banks into a turn, toward the middle of its loop', () => {
    const circle = Array.from({ length: 32 }, (_, k) => [Math.cos((k / 32) * 2 * Math.PI) * 100, 50, Math.sin((k / 32) * 2 * Math.PI) * 100]); // prettier-ignore
    const at = [0];
    const path = [...circle, circle[0]];
    for (let i = 1; i < path.length; i++) at.push(at[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][2] - path[i - 1][2])); // prettier-ignore
    const plane = { loop: true, speed: 10, phase: 0, length: 10, bank: 0.3 };
    const now = moverAt(plane, { points: path, at, centre: [0, 0] }, 3);
    // the wing toward the middle dips: the plane's up leans in
    const q = new THREE.Quaternion()
      .setFromAxisAngle(new THREE.Vector3(0, 1, 0), now.yaw)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), now.roll));
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    expect(up.x * -now.x + up.z * -now.z).toBeGreaterThan(0);
  });
});
