// The 3D map: one renderer, camera and orbit controls (drag to rotate, wheel to zoom, right-drag to pan).
// It rebuilds the layer's objects whenever the current view changes; the game state itself stays the 2D grid.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { state, keyOf } from '../../game/state.js';
import { worldToTile } from '../../game/space.js';
import { buildStreet } from './street.js';
import { createCharacters } from './characters.js';

// Layers that have a 3D view so far (L counts down: 0 = Street). The others keep the 2D map while 3D is on.
const BUILDERS = { 0: buildStreet };
const SKY = 0x9fc6e8;

export const has3D = (L) => L in BUILDERS;

// Same shape as the 2D map. Drawn at the screen's real resolution: the pixel look comes from the
// 16×16 textures with sharp (nearest) filtering, so blurring the whole image would only lose detail.
const WIDTH = 640;
const HEIGHT = 416;

let renderer, scene, camera, controls, world, cast;
let builtFor = null; // the view the current objects were built from
let seed = null; // that view's generation seed (building heights, where characters stand)
let wanted = false; // the player's 2D/3D choice
let shown = false; // whether the 3D canvas is on screen right now
let onShow = () => {};

function setup(canvas) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  fitToScreen();
  scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 45, 90);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x4a4a52, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(-20, 40, 15);
  scene.add(sun);

  camera = new THREE.PerspectiveCamera(50, WIDTH / HEIGHT, 0.5, 200);
  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.zoomToCursor = true; // the wheel zooms toward what you point at, not the map centre
  controls.minDistance = 8;
  controls.maxDistance = 70;
  controls.maxPolarAngle = Math.PI * 0.47; // never look from under the ground
  cast = createCharacters(scene);
}

// Match the drawing buffer to the canvas's size on screen (it changes with the window and the 960px layout switch).
function fitToScreen() {
  const canvas = renderer.domElement;
  const w = Math.round(canvas.clientWidth * devicePixelRatio) || WIDTH;
  const h = Math.round((w * HEIGHT) / WIDTH);
  if (canvas.width !== w || canvas.height !== h) renderer.setSize(w, h, false);
}

function resetCamera() {
  camera.position.set(0, 26, 30);
  controls.target.set(0, 2, 0);
  controls.update();
}

function rebuild() {
  if (world) {
    scene.remove(world);
    world.traverse((o) => {
      o.geometry?.dispose();
      [].concat(o.material ?? []).forEach((mat) => mat.dispose()); // textures are cached and stay
    });
  }
  seed = keyOf(state.path.length);
  world = BUILDERS[state.view.L](state.view, seed);
  scene.add(world);
  cast.clear();
  builtFor = state.view;
  resetCamera();
}

function frame() {
  if (!wanted) return;
  const show = has3D(state.view.L);
  if (show !== shown) onShow((shown = show));
  if (show) {
    if (builtFor !== state.view) rebuild();
    fitToScreen();
    cast.sync(state.view, seed);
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
const blockAt = new THREE.Matrix4();
const blockPos = new THREE.Vector3();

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
  const hit = raycaster.intersectObjects(world.children, false)[0];
  if (!hit) return null;
  hit.object.getMatrixAt(hit.instanceId, blockAt);
  blockPos.setFromMatrixPosition(blockAt);
  return worldToTile(blockPos.x, blockPos.z);
}
