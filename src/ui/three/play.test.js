import { describe, it, expect, vi, beforeAll } from 'vitest';
import * as THREE from 'three';

const calls = [];
vi.mock('../input.js', () => ({
  act:
    (fn) =>
    (...a) =>
      calls.push([fn.name, ...a]),
}));
vi.mock('../story.js', () => ({ report: (t) => calls.push(['report', t]) }));
vi.mock('../artStyle.js', () => ({ artStyle: () => globalThis.__style ?? 'blocks' }));
vi.mock('../../game/actions.js', () => ({
  zoomIn: function zoomIn() {},
  zoomOut: function zoomOut() {},
  lookFrom: (x, y) => calls.push(['lookFrom', x, y]),
}));

vi.mock('../../game/state.js', async (orig) => ({ ...(await orig()), characterAt: () => null }));
vi.mock('../../game/ground.js', async (orig) => ({
  ...(await orig()),
  groundOf: () => ({
    w: 240,
    h: 156,
    standing: () => 2,
    isBlocked: (x, y) => x === 100 && y === 60, // one tree, a little north of the start…
    touches: (px, pz) => Math.hypot(px - 100.5, pz - 60.5) < 0.35, // …its trunk in the middle of its tile
    isPlanted: () => true,
    cell: () => ({}),
    way: () => ({}),
  }),
  originOf: () => [80, 52],
}));

beforeAll(() => {
  const ctx = new Proxy(
    {},
    { get: (t, k) => (k in t ? t[k] : () => ({ width: 10 })), set: (t, k, v) => ((t[k] = v), true) },
  );
  globalThis.document = { createElement: () => ({ getContext: () => ctx, width: 0, height: 0, style: {} }) };
});

// With the game's actions, the story and the DOM stubbed out: the character is built and moves through the layers.
describe('playing as your own character', () => {
  it('builds every look in both styles', async () => {
    const { makeAvatar } = await import('./avatar.js');
    const { randomLook, DEFAULT_LOOK } = await import('../../game/avatar.js');
    for (const style of [false, true])
      for (let s = 1; s < 25; s++) {
        const a = makeAvatar(s === 1 ? DEFAULT_LOOK : randomLook(s), style);
        let meshes = 0;
        a.root.traverse((o) => o.isMesh && meshes++);
        expect(meshes).toBeGreaterThan(10);
        a.pose(0.016, { pace: 1, flying: false, pitch: 0 });
        a.pose(0.5, { pace: 1, flying: true, pitch: 0 });
        a.dispose();
      }
  });

  it('walks past a tree a step to its side without bumping into it', async () => {
    const { state } = await import('../../game/state.js');
    const { createPlay } = await import('./play.js');
    const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 4000);
    const controls = { target: new THREE.Vector3(), enabled: true };
    const street = {
      world: new THREE.Group(),
      size: 0.39,
      people: {
        origin: [80, 52],
        solids: { standing: () => 2 },
        stand: (x, y) => ({ at: new THREE.Vector3(x - 19.5, 2, y - 12.5) }),
      },
      sights: [],
      look: { distance: [8, 300], target: [0, 2, 0], camera: [0, 26, 30] },
    };
    state.eye = { x: 101, y: 65 }; // one tile east of the tree's
    state.view = { L: 0, g: [], street: {} };
    const play = createPlay({ scene: new THREE.Scene(), camera, controls, layer: () => street, ready: () => true, done: () => {} }); // prettier-ignore
    calls.length = 0;
    play.start();
    play.press('shift', true);
    play.press('w', true);
    for (let i = 0; i < 60 * 4; i++) play.frame(1 / 60);
    play.press('w', false);
    play.press('shift', false);
    expect(calls.some(([kind, text]) => kind === 'report' && /run into/.test(text))).toBe(false);
    expect(controls.target.z).toBeLessThan(-5); // past it (its trunk is at −4.5)
    play.stop();
  });

  it('flies up to a sky island, lands on it and walks there', async () => {
    const { state } = await import('../../game/state.js');
    const { createPlay } = await import('./play.js');
    const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 4000);
    const controls = { target: new THREE.Vector3(), enabled: true };
    const isle = {
      x: 0.5,
      y: 40,
      z: 0.5,
      reach: 30,
      surfaceAt: (x, z) => (Math.hypot(x, z) < 25 ? 1 : null),
      trunkAt: (x, z, r) => Math.hypot(x, z + 3) < 0.16 + r, // a tree 3 blocks north of the middle
      detail: () => {},
    };
    const street = {
      world: new THREE.Group(),
      size: 0.39,
      people: {
        origin: [80, 52],
        solids: { standing: () => 2 },
        stand: (x, y) => ({ at: new THREE.Vector3(x - 19.5, 2, y - 12.5) }),
      },
      sights: [isle],
      look: { distance: [8, 300], target: [0, 2, 0], camera: [0, 26, 30] },
    };
    state.eye = { x: 100, y: 65 };
    state.view = { L: 0, g: [], street: {} };
    const play = createPlay({ scene: new THREE.Scene(), camera, controls, layer: () => street, ready: () => true, done: () => {} }); // prettier-ignore
    calls.length = 0;
    play.start();
    play.flip();
    play.press(' ', true);
    for (let i = 0; i < 60 * 20 && controls.target.y < 45; i++) play.frame(1 / 60);
    play.press(' ', false);
    play.press('c', true);
    for (let i = 0; i < 60 * 20 && play.status().line.startsWith('Flying'); i++) play.frame(1 / 60);
    play.press('c', false);
    for (let i = 0; i < 60; i++) play.frame(1 / 60);
    expect(play.status().line).toBe('Standing');
    expect(controls.target.y).toBeGreaterThan(40); // on the island, not fallen through it
    // walking north runs into its tree
    play.press('shift', true);
    play.press('w', true);
    for (let i = 0; i < 60 * 3; i++) play.frame(1 / 60);
    play.press('w', false);
    play.press('shift', false);
    expect(calls.some(([kind, text]) => kind === 'report' && text === 'You run into a tree.')).toBe(true);
    play.stop();
  });

  it('walks, flies out of a street and lands on a globe', async () => {
    const { state } = await import('../../game/state.js');
    const { createPlay } = await import('./play.js');
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 4000);
    camera.position.set(0, 20, 20);
    const controls = { target: new THREE.Vector3(), enabled: true };
    const street = {
      world: new THREE.Group().add(new THREE.AmbientLight()),
      size: 0.39,
      people: {
        origin: [80, 52],
        solids: { standing: () => 2 },
        stand: (x, y) => ({ at: new THREE.Vector3(x - 19.5, 2, y - 12.5), up: new THREE.Vector3(0, 1, 0) }),
      },
      sights: [],
      terrainAt: () => 2,
      look: { distance: [8, 300], target: [0, 2, 0], camera: [0, 26, 30] },
    };
    let layer = street;
    state.eye = { x: 100, y: 65 };
    state.view = { L: 0, g: [], street: {} };
    let stopped = null;
    const play = createPlay({
      scene,
      camera,
      controls,
      layer: () => layer,
      ready: () => true,
      done: (at) => (stopped = at),
    });
    play.start();
    expect(play.on()).toBe(true);
    expect(camera.near).toBeCloseTo(0.08);
    play.press('shift', true);
    play.press('w', true);
    for (let i = 0; i < 60 * 4; i++) play.frame(1 / 60);
    play.press('w', false);
    play.press('shift', false);
    expect(calls.some(([kind, text]) => kind === 'report' && text === 'You run into a tree.')).toBe(true);
    for (let i = 0; i < 60; i++) play.frame(1 / 60);
    // in first person an emote is seen from in front
    play.switchCamera();
    for (let i = 0; i < 30; i++) play.frame(1 / 60);
    expect(camera.position.z).toBeGreaterThan(controls.target.z); // looking ahead, −z
    play.emote(0);
    for (let i = 0; i < 40; i++) play.frame(1 / 60);
    expect(camera.position.z).toBeLessThan(controls.target.z); // in front, looking back
    play.switchCamera();
    for (let i = 0; i < 200; i++) play.frame(1 / 60);
    play.emote(1);
    expect(play.status().line).toBe('Dance');
    play.emote(1);
    const s1 = play.status();
    expect(s1.line).toBe('Standing');
    expect(camera.position.y).toBeGreaterThan(2);
    play.switchCamera();
    expect(state.me.cam).toBe('first');
    play.switchCamera();
    play.flip();
    expect(play.status().line).toMatch(/^Flying/);
    play.press(' ', true);
    for (let i = 0; i < 60 * 30 && !calls.some((c) => c[0] === 'zoomOut'); i++) play.frame(1 / 60);
    expect(calls.some((c) => c[0] === 'zoomOut')).toBe(true);
    play.press(' ', false);
    // now a globe: radius 10
    const globe = {
      world: new THREE.Group(),
      size: 0.45,
      stand: (x) => ({
        at: new THREE.Vector3(0, 0, 10).applyAxisAngle(new THREE.Vector3(0, 1, 0), x * 0.1),
      }),
      look: { globe: true, distance: [11, 60], target: [0, 0, 0], camera: [0, 8, 30] },
    };
    layer = globe;
    state.view = { L: 1, g: [] };
    state.eye = { x: 3, y: 4 };
    play.arrived(globe);
    const st = play.status();
    expect(st.line).toMatch(/^Flying/);
    // dive at the globe
    play.press('c', true);
    calls.length = 0;
    for (let i = 0; i < 60 * 30 && !calls.some((c) => c[0] === 'zoomIn'); i++) play.frame(1 / 60);
    expect(calls.some((c) => c[0] === 'zoomIn')).toBe(true);
    play.press('c', false);
    // a space map: E goes into the nearest thing, flying past the edge goes out
    const space = {
      world: new THREE.Group(),
      size: 0.7,
      stand: (x, y) => ({ at: new THREE.Vector3(x - 20, 0, y - 13) }),
      look: { distance: [6, 90], target: [0, 0, 0], camera: [0, 24, 34] },
    };
    layer = space;
    state.view = { L: 2, g: Array.from({ length: 40 * 26 }, () => ({ n: 'planet' })) };
    play.arrived(space);
    calls.length = 0;
    play.enter();
    expect(calls.find((c) => c[0] === 'zoomIn')).toBeTruthy();
    play.press('s', true);
    calls.length = 0;
    for (let i = 0; i < 60 * 30 && !calls.some((c) => c[0] === 'zoomOut'); i++) play.frame(1 / 60);
    expect(calls.some((c) => c[0] === 'zoomOut')).toBe(true);
    play.press('s', false);
    play.stop();
    expect(play.on()).toBe(false);
    expect(stopped).toBeTruthy();
    expect(camera.near).toBeCloseTo(0.5);
  });
});
