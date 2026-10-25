// 2D/3D switch: the "3D view (V)" button and V key. Layers without a 3D view yet keep the 2D map while 3D is on.
// Three.js loads on the first switch to 3D, so the 2D game starts without it.
import { state } from '../game/state.js';
import { $ } from './dom.js';

const ON_LABEL = '3D view (V)';
const WAITING_LABEL = '3D: Street only so far (V)';

let scene = null; // the ./three/scene.js module once loaded

function show(on) {
  if (on) state.hover = null; // the hidden 2D map gets no mouseleave, and Z would dive into a stale tile
  $('c3').hidden = !on;
  $('c').hidden = on;
  $('v3').textContent = scene.is3D() && !on ? WAITING_LABEL : ON_LABEL;
}

async function loadScene() {
  if (!scene) {
    scene = await import('./three/scene.js');
    scene.bind3D($('c3'), show);
  }
  return scene;
}

export async function toggle3D() {
  const s = await loadScene();
  s.set3D(!s.is3D());
  $('v3').setAttribute('aria-pressed', String(s.is3D()));
}

export function bindView3D() {
  $('v3').onclick = toggle3D;
}
