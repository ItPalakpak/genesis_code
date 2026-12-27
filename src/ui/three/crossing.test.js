import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three';
import { mk, W, NAMES } from '../../game/world.js';
import { buildSystem } from './system.js';
import { closeUp, backOff, arrival } from './crossing.js';

const UP = new THREE.Vector3(0, 1, 0);
const flat = {
  stand: (x, y) => ({ at: new THREE.Vector3(x, 0, y), up: UP }),
  look: { camera: [0, 30, 40], target: [0, 0, 0], distance: [6, 90] },
};
const RADIUS = 10;
const globe = {
  // tile (0, 0) is on the far side from the usual camera
  stand: () => ({ at: new THREE.Vector3(0, 0, -RADIUS), up: new THREE.Vector3(0, 0, -1) }),
  look: { camera: [0, 8, 30], target: [0, 0, 0], distance: [11, 60], globe: true },
};
const from = new THREE.Vector3(0, 1, 1);

afterEach(() => vi.unstubAllGlobals());

// Just enough of a page for the sun's glow to be painted: its look does not matter here.
function stubCanvas() {
  const pen = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
}

describe('closeUp', () => {
  it('looks at the tile from nearer than the layer usually allows', () => {
    const { at, target } = closeUp(flat, { x: 3, y: 4 }, from);
    expect(target.toArray()).toEqual([3, 0, 4]);
    expect(at.distanceTo(target)).toBeLessThan(flat.look.distance[0]);
    expect(at.y).toBeGreaterThan(0);
  });

  it('hangs straight above a globe tile, outside the ground', () => {
    const { at } = closeUp(globe, { x: 0, y: 0 }, from);
    expect(at.length()).toBeGreaterThan(RADIUS);
    expect(at.clone().normalize().z).toBeCloseTo(-1);
  });

  it('follows a planet along its orbit', () => {
    stubCanvas();
    const view = mk(2, '1,1/2,2/3,3');
    const i = view.g.findIndex((c) => c.n === NAMES.planet);
    expect(i).toBeGreaterThanOrEqual(0);
    const tile = { x: i % W, y: Math.floor(i / W) };
    const system = buildSystem(view, 'seed');
    const before = closeUp(system, tile, from).target;
    for (let k = 0; k < 600; k++) system.update(0.1);
    const after = closeUp(system, tile, from).target;
    expect(after.distanceTo(before)).toBeGreaterThan(0.1);
    let nearest = Infinity;
    system.world.updateMatrixWorld(true);
    system.world.traverse((o) => {
      const picked =
        o.geometry?.type === 'IcosahedronGeometry' && !o.isInstancedMesh && o.userData.pick?.({});
      if (picked && picked.x === tile.x && picked.y === tile.y)
        nearest = Math.min(nearest, o.getWorldPosition(new THREE.Vector3()).distanceTo(after));
    });
    expect(nearest).toBeLessThan(1e-6);
  });
});

describe('backOff', () => {
  const target = new THREE.Vector3();
  it('moves straight back', () => {
    expect(backOff(flat, new THREE.Vector3(0, 0, 10), target).at.z).toBeCloseTo(18);
  });
  it('stops at the furthest distance the layer allows', () => {
    expect(backOff(flat, new THREE.Vector3(0, 0, 80), target).at.z).toBeCloseTo(90);
  });
  it('never comes closer, even from beyond that distance', () => {
    expect(backOff(flat, new THREE.Vector3(0, 0, 500), target).at.z).toBeCloseTo(500);
  });
});

describe('arrival', () => {
  it('comes in from further off to the usual camera', () => {
    const { from: start, to } = arrival(flat, { way: 'in', tile: { x: 0, y: 0 } });
    expect(to.at.toArray()).toEqual(flat.look.camera);
    expect(start.at.length()).toBeGreaterThan(to.at.length());
  });

  it('comes out from the tile it left', () => {
    const { from: start, to } = arrival(flat, { way: 'out', tile: { x: 7, y: 2 } });
    expect(start.target.toArray()).toEqual([7, 0, 2]);
    expect(to.at.toArray()).toEqual(flat.look.camera);
  });

  it('rises straight up from a globe, whichever side the tile is on', () => {
    const { from: start, to } = arrival(globe, { way: 'out', tile: { x: 0, y: 0 } });
    expect(start.at.angleTo(to.at)).toBeCloseTo(0);
    expect(to.at.length()).toBeCloseTo(Math.hypot(8, 30));
  });
});
