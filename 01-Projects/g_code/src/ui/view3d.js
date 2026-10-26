// 2D/3D switch (the "3D view (V)" button and V key) and the mouse on the 3D map.
// The page opens in 3D unless this browser last chose 2D. Three.js loads on the first switch to 3D, so the 2D map
// shows (and the game runs) while it loads.
import { state, characterAt } from '../game/state.js';
import { zoomIn, clickTile, streetAt, goToStreet } from '../game/actions.js';
import { act } from './input.js';
import { showHint, showStreetHint, showTip, clearHover } from './panels.js';
import { $ } from './dom.js';

const ON_LABEL = '3D view (V)';
const FAILED_LABEL = '3D could not load – retry (V)';
const DRAG_PX = 5; // a press that moves further than this rotated the view; it is not a click
const VIEW_KEY = 'g_code-view'; // '2d' when the player last chose the 2D map; 3D otherwise

function rememberView(on3D) {
  try {
    if (on3D) localStorage.removeItem(VIEW_KEY);
    else localStorage.setItem(VIEW_KEY, '2d');
  } catch {
    // storage blocked: the page opens in 3D next time
  }
}
function wants2D() {
  try {
    return localStorage.getItem(VIEW_KEY) === '2d';
  } catch {
    return false;
  }
}

let scene = null; // the ./three/scene.js module once loaded
let pressedAt = null;

function show(on) {
  if (on) state.hover = null; // the hidden 2D map gets no mouseleave, and Z would dive into a stale tile
  $('c3').hidden = !on;
  $('c').hidden = on;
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
  $('v3').textContent = ON_LABEL; // clears a failed-load label after a successful retry
  s.set3D(!s.is3D());
  $('v3').setAttribute('aria-pressed', String(s.is3D()));
  rememberView(s.is3D());
}

const wasDrag = (e) => !pressedAt || Math.hypot(e.clientX - pressedAt.x, e.clientY - pressedAt.y) > DRAG_PX;

// Same behaviour as the 2D map: hover shows the hint and tooltip, click selects, double-click enters. On a
// street, the streets round it (tiles with `street`) only take a double-click, which walks across into them.
function bindMouse(map) {
  map.addEventListener('pointerdown', (e) => {
    pressedAt = { x: e.clientX, y: e.clientY };
  });
  map.addEventListener('mousemove', (e) => {
    const tile = scene.tileAt(e);
    state.hover = tile?.street ? null : tile; // Z dives into the street you are in, never a neighbour's tile
    if (!tile) return clearHover();
    if (tile.street) {
      $('tip').style.display = 'none';
      return showStreetHint(streetAt(tile.street.dx, tile.street.dy));
    }
    showHint(tile);
    showTip(characterAt(tile.x, tile.y), e);
  });
  map.addEventListener('mouseleave', () => {
    state.hover = null;
    clearHover();
  });
  map.addEventListener('click', (e) => {
    const tile = scene.tileAt(e);
    if (wasDrag(e) || !tile || tile.street) return;
    state.picked = tile; // the Realm panel acts on the last clicked tile
    act(clickTile)(tile.x, tile.y);
  });
  map.addEventListener('dblclick', (e) => {
    const tile = scene.tileAt(e);
    if (wasDrag(e) || !tile) return;
    if (tile.street) return act(goToStreet)(tile.street.dx, tile.street.dy, tile.x, tile.y);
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
  if (!wants2D()) toggle3D();
}
