// 2D/3D switch (the "3D view (V)" button and V key) and the mouse on the 3D map.
// Layers without a 3D view yet keep the 2D map while 3D is on. Three.js loads on the first switch to 3D.
import { state, characterAt } from '../game/state.js';
import { zoomIn, clickTile } from '../game/actions.js';
import { act } from './input.js';
import { showHint, showTip, clearHover } from './panels.js';
import { $ } from './dom.js';

const ON_LABEL = '3D view (V)';
const WAITING_LABEL = '3D: Street and Planet only so far (V)';
const FAILED_LABEL = '3D could not load – retry (V)';
const DRAG_PX = 5; // a press that moves further than this rotated the view; it is not a click

let scene = null; // the ./three/scene.js module once loaded
let pressedAt = null;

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

async function toggle3D() {
  let s;
  try {
    s = await loadScene();
  } catch (err) {
    // e.g. offline or the dev server stopped before the 3D code was fetched; pressing again retries
    console.error('3D view failed to load:', err);
    $('v3').textContent = FAILED_LABEL;
    return;
  }
  s.set3D(!s.is3D());
  $('v3').setAttribute('aria-pressed', String(s.is3D()));
}

const wasDrag = (e) => !pressedAt || Math.hypot(e.clientX - pressedAt.x, e.clientY - pressedAt.y) > DRAG_PX;

// Same behaviour as the 2D map: hover shows the hint and tooltip, click selects, double-click enters.
function bindMouse(map) {
  map.addEventListener('pointerdown', (e) => {
    pressedAt = { x: e.clientX, y: e.clientY };
  });
  map.addEventListener('mousemove', (e) => {
    const tile = (state.hover = scene.tileAt(e));
    if (!tile) return clearHover();
    showHint(tile);
    showTip(characterAt(tile.x, tile.y), e);
  });
  map.addEventListener('mouseleave', () => {
    state.hover = null;
    clearHover();
  });
  map.addEventListener('click', (e) => {
    const tile = scene.tileAt(e);
    if (wasDrag(e) || !tile) return;
    state.picked = tile; // the Realm panel acts on the last clicked tile
    act(clickTile)(tile.x, tile.y);
  });
  map.addEventListener('dblclick', (e) => {
    const tile = scene.tileAt(e);
    if (wasDrag(e) || !tile) return;
    state.hover = tile;
    act(zoomIn)();
  });
}

export function bindView3D({ isTyping }) {
  $('v3').onclick = toggle3D;
  bindMouse($('c3'));
  addEventListener('keydown', (e) => {
    if (!isTyping() && e.key.toLowerCase() === 'v') toggle3D();
  });
}
