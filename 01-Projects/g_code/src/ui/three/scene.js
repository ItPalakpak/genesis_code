// The 3D map: one renderer, camera and orbit controls (drag to rotate, wheel to zoom, right-drag to pan).
// It rebuilds the layer's objects whenever the current view changes; the game state itself stays the 2D grid.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { state, keyOf } from '../../game/state.js';
import { neighbourStreets } from '../../game/realms.js';
import { civLevel } from '../../game/civilization.js';
import { buildStreet } from './street.js';
import { buildPlanet } from './planet.js';
import { buildSystem } from './system.js';
import { buildGalaxy } from './galaxy.js';
import { buildUniverse } from './universe.js';
import { buildMultiverse } from './multiverse.js';
import { createCharacters } from './characters.js';
import { undergroundShown } from '../underground.js';

// One builder per layer (L counts down: 0 = Street … 5 = Multiverse). A builder returns { world, stand(x, y) → { at, up }, size (character scale), look (sky, camera, spin),
// update(seconds)? } and gives every clickable object `userData.pick(hit) → tile`.
const BUILDERS = [buildStreet, buildPlanet, buildSystem, buildGalaxy, buildUniverse, buildMultiverse];
const POINT_PICK = 0.35; // how near (world units) a click must be to a glowing point to count as hitting it

// Fallback size before the canvas is laid out. Otherwise it is drawn at the screen's real resolution: the pixel look
// comes from the 16×16 textures with sharp (nearest) filtering, so blurring the whole image would only lose detail.
const WIDTH = 640;
const HEIGHT = 416;

let renderer, scene, camera, controls, layer, cast;
let ticks = []; // userData.tick of every moving decoration in the layer (see bodies.js)
const MAX_STEP = 0.1; // seconds: after a pause (hidden tab) things carry on instead of jumping
let builtFor = null; // the view the current objects were built from
let seeThroughOn = false; // whether the current layer shows the underground view
const timer = new THREE.Timer(); // seconds between frames, for orbits
let on3D = false; // off until the first set3D(true), after Three.js loads
let onShow = () => {};

function setup(canvas) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  scene = new THREE.Scene(); // each layer brings its own lights

  camera = new THREE.PerspectiveCamera(50, WIDTH / HEIGHT, 0.5, 400); // far enough for the distant sky
  fitToScreen();
  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.zoomToCursor = true; // the wheel zooms toward what you point at, not the map centre
  controls.addEventListener('start', () => (controls.autoRotate = false)); // a spinning planet stops when grabbed
  cast = createCharacters(scene);
}

// Match the drawing buffer and the camera to the canvas's size on screen: it fills the window, so both change
// whenever the window does.
function fitToScreen() {
  const canvas = renderer.domElement;
  const w = Math.round(canvas.clientWidth * devicePixelRatio) || WIDTH;
  const h = Math.round(canvas.clientHeight * devicePixelRatio) || HEIGHT;
  if (canvas.width === w && canvas.height === h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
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
  // Context for the builders: the streets round a street, and the realm's civilization level (Kardashev 0–5).
  const ctx = {
    around: (ring) => neighbourStreets(state, state.root, state.path, ring),
    civ: civLevel(state.root, state.path), // null: a natural realm with no civilization
  };
  layer = BUILDERS[state.view.L](state.view, keyOf(state.path.length), ctx);
  scene.add(layer.world);
  ticks = [];
  layer.world.traverse((o) => o.userData.tick && ticks.push(o.userData.tick));
  cast.clear();
  builtFor = state.view;
  seeThroughOn = false;
  applyLook(layer.look);
}

function frame() {
  if (!on3D) return;
  if (builtFor !== state.view) rebuild();
  fitToScreen();
  timer.update();
  const dt = Math.min(timer.getDelta(), MAX_STEP);
  if (layer.underground && undergroundShown() !== seeThroughOn)
    layer.underground((seeThroughOn = undergroundShown()));
  layer.update?.(dt);
  for (const tick of ticks) tick(dt);
  cast.sync(state.view, layer);
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// `show(true)` = put the 3D canvas on screen, `show(false)` = the 2D map.
export function bind3D(canvas, show) {
  onShow = show;
  setup(canvas);
}

export const is3D = () => on3D;

export function set3D(on) {
  if (on === on3D) return;
  on3D = on;
  onShow(on);
  if (on) {
    builtFor = null; // the view may have changed while 3D was off
    frame();
  }
}

const raycaster = new THREE.Raycaster();
raycaster.params.Points.threshold = POINT_PICK;
const pointer = new THREE.Vector2();
// The grid tile under the mouse: a character's own tile if the pointer is on their sprite, else what the
// first clickable object under it says (a block, a planet, a star, a strand, the invisible floor…).
export function tileAt(event) {
  if (!on3D || !layer) return null;
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((event.clientX - r.left) / r.width) * 2 - 1, -((event.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const who = raycaster.intersectObjects(cast.bodies(), false)[0];
  if (who) {
    const c = who.object.userData.character;
    return { x: c.x, y: c.y };
  }
  const hit = raycaster
    .intersectObjects(layer.world.children, true)
    .find((h) => h.object.userData.pick || h.object.userData.solid);
  return hit?.object.userData.pick ? hit.object.userData.pick(hit) : null; // a solid body (a sun…) swallows the click
}
