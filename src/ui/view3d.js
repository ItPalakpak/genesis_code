// The 3D map and the 2D minimap. The page always opens in 3D, with the 2D map as an interactive minimap in the
// bottom-right corner (it keeps its own hover, click and double-click). Three.js loads after the page starts, so the
// 2D map fills the screen (and the game runs) while it loads, and stays full-size if 3D cannot load.
import { state, characterAt } from '../game/state.js';
import { zoomIn, streetAt, goToStreet } from '../game/actions.js';
import { act, pickTile } from './input.js';
import { showHud, tapHud, cancelTap } from './hud.js';
import { showHint, showStreetHint, showTip, clearHover } from './panels.js';
import { $ } from './dom.js';
import { bindCompass } from './compass.js';
import { bindWheel } from './wheel.js';
import { bindEarthNav } from './earthNav.js';
import { bindPlayKeys } from './playKeys.js';
import { bindMeScene } from './meDialog.js';

const DRAG_PX = 5; // a press that moves further than this rotated the view; it is not a click

let scene = null; // the ./three/scene.js module once loaded
let pressedAt = null;

// `on` = 3D fills the screen and the 2D map shrinks to the minimap; otherwise the 2D map fills the screen.
function show(on) {
  if (on) state.hover = null; // the 2D map moves from under the mouse, and Z would dive into a stale tile
  $('c3').hidden = !on;
  document.body.toggleAttribute('data-minimap', on);
}

async function loadScene() {
  if (!scene) {
    scene = await import('./three/scene.js');
    scene.bind3D($('c3'), show);
    bindCompass(scene);
    bindPlayKeys(scene); // before the wheel and the Google Earth keys: playing takes them first
    bindWheel($('c3'), scene);
    bindEarthNav(scene);
    bindMeScene(scene); // the maker redraws the character in play
  }
  return scene;
}

async function start3D() {
  let s;
  try {
    s = await loadScene();
  } catch (err) {
    // e.g. offline or the dev server stopped before the 3D code was fetched; the retry button tries again
    console.error('3D view failed to load:', err);
    $('v3').hidden = false;
    showHud(true); // the retry button is in the control bar
    return;
  }
  $('v3').hidden = true;
  s.set3D(true);
}

const wasDrag = (e) => !pressedAt || Math.hypot(e.clientX - pressedAt.x, e.clientY - pressedAt.y) > DRAG_PX;

// As on the 2D map, hover shows the hint and tooltip and click selects. A double-click zooms in on the place, as on
// Google Earth, and once the camera is as near as the layer allows it enters the tile (right double-click: out, and
// at the furthest out of the realm: ui/three/earthControls.js). On a street, the streets round it (tiles with
// `street`) only take a double-click, which walks across into them.
// With a finger, a tap on the stars, the sky or a neighbouring street toggles the HUD (pickTile does the rest).
function bindMouse(map) {
  map.addEventListener('pointerdown', (e) => {
    pressedAt = { x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' };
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
    if (wasDrag(e)) return;
    const tile = scene.tileAt(e);
    if (tile && !tile.street) return pickTile(tile, pressedAt.touch);
    if (pressedAt.touch) tapHud();
  });
  map.addEventListener('dblclick', (e) => {
    cancelTap();
    if (scene.isPlaying()) return; // playing, the character goes in and out (E, or flying)
    const tile = scene.tileAt(e);
    if (wasDrag(e)) return;
    if (tile?.street) return act(goToStreet)(tile.street.dx, tile.street.dy, tile.x, tile.y);
    if (scene.zoomAtPointer(e, true) || !tile || state.view.L === 0) return; // nothing lies below a street
    state.hover = tile;
    act(zoomIn)();
  });
}

export function bindView3D() {
  $('v3').onclick = start3D;
  bindMouse($('c3'));
  start3D();
}
