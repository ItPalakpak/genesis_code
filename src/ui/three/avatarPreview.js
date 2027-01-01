// The character maker's picture in 3D: the same lifelike body as in play (avatar.js), turning slowly, standing and
// breathing, now and then waving. ui/meDialog.js loads it once Three.js has loaded and falls back to the flat
// picture (mePreview.js) if it cannot.
import * as THREE from 'three';
import { makeAvatar } from './avatar.js';
import { artStyle } from '../artStyle.js';

const TURN = 0.45; // radians a second
const WAVE_EVERY = 6; // seconds

export function createPreview(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(canvas.clientWidth || canvas.width, canvas.clientHeight || canvas.height, false);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6a6a78, 2.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(2, 4, 3);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(28, canvas.width / canvas.height, 0.05, 20);
  let avatar = null;
  let turn = 0;
  let t = 0;
  let last = performance.now();
  let running = false;

  function show(look) {
    if (avatar) {
      scene.remove(avatar.root);
      avatar.dispose();
    }
    avatar = makeAvatar(look, artStyle() === 'smooth');
    scene.add(avatar.root);
    const h = avatar.height(1);
    camera.position.set(0, h * 0.55, h * 3.1);
    camera.lookAt(0, h * 0.5, 0);
  }

  function frame() {
    if (!running) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    t += dt;
    turn += TURN * dt;
    avatar.root.rotation.y = Math.sin(turn) * 0.9; // turns to and fro, mostly facing the player
    const wave = t % WAVE_EVERY;
    avatar.pose(dt, wave < 2.6 && t > 1 ? { name: 'wave', t: wave } : { name: 'idle', t });
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  return {
    show,
    start() {
      if (running) return;
      running = true;
      last = performance.now();
      frame();
    },
    stop: () => (running = false),
  };
}
