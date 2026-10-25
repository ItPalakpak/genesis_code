// The 3D map: one renderer, camera and orbit controls (drag to rotate, wheel to zoom, right-drag to pan).
// It rebuilds the layer's objects whenever the current view changes; the game state itself stays the 2D grid.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { state, keyOf } from '../../game/state.js';
import { buildStreet } from './street.js';
import { buildPlanet } from './planet.js';
import { buildSystem } from './system.js';
import { buildGalaxy } from './galaxy.js';
import { createCharacters } from './characters.js';

// Layers that have a 3D view so far (L counts down: 0 = Street). The others keep the 2D map while 3D is on.
// A builder returns { world, stand(x, y) → { at, up }, size (character scale), look (sky, camera, spin),
// update(seconds)? } and gives every clickable object `userData.pick(hit) → tile`.
const BUILDERS = { 0: buildStreet, 1: buildPlanet, 2: buildSystem, 3: buildGalaxy };

export const has3D = (L) => L in BUILDERS;

// Same shape as the 2D map. Drawn at the screen's real resolution: the pixel look comes from the
// 16×16 textures with sharp (nearest) filtering, so blurring the whole image would only lose detail.
const WIDTH = 640;
const HEIGHT = 416;

let renderer, scene, camera, controls, layer, cast;
let builtFor = null; // the view the current objects were built from
const timer = new THREE.Timer(); // seconds between frames, for orbits
let wanted = false; // the player's 2D/3D choice
let shown = false; // whether the 3D canvas is on screen right now
let onShow = () => {};

function setup(canvas) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  fitToScreen();
  scene = new THREE.Scene(); // each layer brings its own lights

  camera = new THREE.PerspectiveCamera(50, WIDTH / HEIGHT, 0.5, 200);
  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.zoomToCursor = true; // the wheel zooms toward what you point at, not the map centre
  controls.addEventListener('start', () => (controls.autoRotate = false)); // a spinning planet stops when grabbed
  cast = createCharacters(scene);
}

// Match the drawing buffer to the canvas's size on screen (it changes with the window and the 960px layout switch).
function fitToScreen() {
  const canvas = renderer.domElement;
  const w = Math.round(canvas.clientWidth * devicePixelRatio) || WIDTH;
  const h = Math.round((w * HEIGHT) / WIDTH);
  if (canvas.width !== w || canvas.height !== h) renderer.setSize(w, h, false);
}

// Sky, camera and controls for the layer just built.
function applyLook(look) {
  scene.background = new THREE.Color(look.background);
  scene.fog = look.fog ? new THREE.Fog(look.background, ...look.fog) : null;
  [controls.minDistance, controls.maxDistance] = look.distance;
  controls.maxPolarAngle = look.maxPolar;
  controls.autoRotate = look.spin > 0;
  controls.autoRotateSpeed = look.spin;
  // Damping keeps the last layer's spin and zoom going; one undamped update spends it before the camera moves.
  controls.enableDamping = false;
  controls.update();
  controls.enableDamping = true;
  camera.position.set(...look.camera);
  controls.target.set(...look.target);
  controls.update();
}

function rebuild() {
  if (layer) {
    scene.remove(layer.world);
    layer.world.traverse((o) => {
      o.geometry?.dispose();
      [].concat(o.material ?? []).forEach((mat) => mat.dispose()); // textures are cached and stay
    });
  }
  layer = BUILDERS[state.view.L](state.view, keyOf(state.path.length));
  scene.add(layer.world);
  cast.clear();
  builtFor = state.view;
  applyLook(layer.look);
}

function frame() {
  if (!wanted) return;
  const show = has3D(state.view.L);
  if (show !== shown) onShow((shown = show));
  if (show) {
    if (builtFor !== state.view) rebuild();
    fitToScreen();
    timer.update();
    layer.update?.(timer.getDelta());
    cast.sync(state.view, layer);
    controls.update();
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
}

// `show(true)` = put the 3D canvas on screen, `show(false)` = the 2D map. Called when the choice or the layer changes.
export function bind3D(canvas, show) {
  onShow = show;
  setup(canvas);
}

export const is3D = () => wanted;

export function set3D(on) {
  if (on === wanted) return;
  wanted = on;
  if (on) {
    builtFor = null; // the view may have changed while 3D was off
    onShow((shown = has3D(state.view.L)));
    frame();
  } else onShow((shown = false));
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
// The grid tile under the mouse: a character's own tile if the pointer is on their sprite, else the block's tile.
export function tileAt(event) {
  if (!shown) return null;
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((event.clientX - r.left) / r.width) * 2 - 1, -((event.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const who = raycaster.intersectObjects(cast.sprites(), false)[0];
  if (who) {
    const c = who.object.userData.character;
    return { x: c.x, y: c.y };
  }
  const hit = raycaster.intersectObjects(layer.world.children, true).find((h) => h.object.userData.pick);
  return hit ? hit.object.userData.pick(hit) : null;
}
