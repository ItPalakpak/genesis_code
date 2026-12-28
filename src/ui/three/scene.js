// The 3D map: one renderer, camera and orbit controls (drag to rotate, wheel to zoom, right-drag to pan).
// It rebuilds the layer's objects whenever the current view changes; the game state itself stays the 2D grid.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { state, keyOf, tileOf } from '../../game/state.js';
import { W } from '../../game/world.js';
import { eachNeighbour } from '../../game/realms.js';
import { runSteps } from '../../game/steps.js';
import { holdTraffic } from '../traffic.js';
import { outerStreets } from '../outerStreets.js';
import { civLevel } from '../../game/civilization.js';
import { streetSteps } from './street.js';
import { buildPlanet } from './planet.js';
import { buildSystem } from './system.js';
import { buildGalaxy } from './galaxy.js';
import { buildUniverse } from './universe.js';
import { buildMultiverse } from './multiverse.js';
import { createCharacters } from './characters.js';
import { fineEdges } from './fineEdges.js';
import { setWindowLight } from './windows.js';
import { undergroundShown } from '../underground.js';
import { takeSightRequest, showSight, setSights } from '../sights.js';
import { artStyle, STYLE_EVENT } from '../artStyle.js';
import { crossing, isSolidMap, thingsOn } from '../../game/zoom.js';
import { closeUp, backOff, arrival, createPicture } from './crossing.js';
import { veilFor, createVeil } from './veil.js';

// One builder per layer (L counts down: 0 = Street … 5 = Multiverse). A builder returns { world, stand(x, y) → { at, up }, size (character scale), look (sky, camera, spin),
// later? (steps that add more once the player is there), update(seconds)?, air()? (the sky's colour now), focus(x, y)? (where a moving thing on the tile is now) } and gives every clickable object `userData.pick(hit) → tile`.
// The street's builder works in steps (game/steps.js); the others are quick enough to build at once.
const BUILDERS = [streetSteps, buildPlanet, buildSystem, buildGalaxy, buildUniverse, buildMultiverse];
const POINT_PICK = 0.35; // how near (world units) a click must be to a glowing point to count as hitting it

// Fallback size before the canvas is laid out. Otherwise it is drawn at the screen's real resolution: the pixel look
// comes from the 16×16 textures with sharp (nearest) filtering, so blurring the whole image would only lose detail.
const WIDTH = 640;
const HEIGHT = 416;

let renderer, scene, camera, controls, layer, cast, edges;
let ticks = []; // userData.tick of every moving decoration in the layer (see bodies.js)
const MAX_STEP = 0.1; // seconds: after a pause (hidden tab) things carry on instead of jumping
let builtFor = null; // the view the current objects were built from
let builtAt = null; // and its place in the world: { root, path }
let seeThroughOn = false; // whether the current layer shows the underground view
const timer = new THREE.Timer(); // seconds between frames, for orbits
let on3D = false; // off until the first set3D(true), after Three.js loads
let onShow = () => {};
const FLY_TIME = 1.2; // seconds the camera takes to fly to an island and back
let sight = -1; // the island on screen in the island viewer (-1 = none, the usual street camera)
let home = null; // where the camera was before the viewer took it
let fly = null; // the camera's flight under way: { from, fromTarget, to, toTarget, t, done, time, ease, round }
const LEAVE_TIME = 0.6; // seconds the camera takes to fly at a tile before the next layer is built
const ARRIVE_TIME = 1.1; // and to settle in the new layer
let leaving = null; // the old layer on its way out: { way, waited } (frames since its picture was taken, or null)
let unveil = 0; // frames of the new layer still to draw before the picture over it fades
let picture;
let veil; // the clouds, glow or bubble skin the player passes through (veil.js)
const calm = matchMedia('(prefers-reduced-motion: reduce)'); // then layers change with a plain cut
const TURN_TIME = 0.6; // seconds the camera takes to swing round to face north
let turn = null; // the camera swinging round its target: { from, to (azimuths, radians), t }

const ZOOM_SPEED = 1.5; // a layer end to end in about 25 notches inwards, 15 outwards
const FAR = 400; // the camera's far limit unless a layer asks for more

function setup(canvas) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  edges = fineEdges(renderer);
  scene = new THREE.Scene(); // each layer brings its own lights

  camera = new THREE.PerspectiveCamera(50, WIDTH / HEIGHT, 0.5, FAR); // far enough for the distant sky
  fitToScreen();
  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.zoomSpeed = ZOOM_SPEED;
  controls.zoomToCursor = true; // the wheel zooms toward what you point at, not the map centre
  controls.addEventListener('start', () => (controls.autoRotate = false)); // a spinning planet stops when grabbed
  cast = createCharacters(scene);
  holdTraffic(() => on3D && builtFor !== state.view && !stepping);
  picture = createPicture(canvas);
  veil = createVeil(picture.element);
  document.addEventListener(STYLE_EVENT, restyle);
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
  // `haze`: air that thickens with distance (exponential), for a far horizon; `fog`: a near/far wall
  scene.fog = look.haze
    ? new THREE.FogExp2(look.background, look.haze)
    : look.fog
      ? new THREE.Fog(look.background, ...look.fog)
      : null;
  camera.far = look.far ?? FAR;
  camera.updateProjectionMatrix();
  applyLimits(look);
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

// As the camera pulls back to its limit the haze thins from `haze` to `hazeOut`, as from high up the air is clearer, and
// the lowest it may look from rises from `maxPolar` to `maxPolarOut`.
function pullBack({ haze, hazeOut, maxPolar, maxPolarOut, distance: [near, far] }) {
  if (!hazeOut) return;
  const out = THREE.MathUtils.clamp((controls.getDistance() - near) / (far - near), 0, 1);
  scene.fog.density = THREE.MathUtils.lerp(haze, hazeOut, out);
  if (!fly && sight < 0) controls.maxPolarAngle = THREE.MathUtils.lerp(maxPolar, maxPolarOut, out);
}

// The sky and the haze share one colour, so the far land melts into the sky.
function paintAir(colour) {
  scene.background.set(colour);
  scene.fog?.color.set(colour);
}

const easeInOut = (t) => t * t * (3 - 2 * t);
const easeIn = (t) => t * t;
const easeOut = (t) => t * (2 - t);

// The camera glides from where it is to `to`, looking at `toTarget`; `done` runs on arrival. `round`: it goes round
// the world's centre instead of straight, so it never cuts through a globe.
function flyTo(to, toTarget, done = () => {}, { time = FLY_TIME, ease = easeInOut, round = false } = {}) {
  fly = {
    from: camera.position.clone(),
    fromTarget: controls.target.clone(),
    to,
    toTarget,
    t: 0,
    done,
    time,
    ease,
    round,
  };
}

function flyRound({ from, to }, k) {
  const way = new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize());
  const part = new THREE.Quaternion().slerp(way, k);
  const reach = THREE.MathUtils.lerp(from.length(), to.length(), k);
  camera.position.copy(from).applyQuaternion(part).setLength(reach);
}

function stepFlight(dt) {
  fly.t = Math.min(1, fly.t + dt / fly.time);
  const k = fly.ease(fly.t);
  if (fly.round) flyRound(fly, k);
  else camera.position.lerpVectors(fly.from, fly.to, k);
  controls.target.lerpVectors(fly.fromTarget, fly.toTarget, k);
  if (fly.t === 1) {
    const { done } = fly;
    fly = null;
    done();
  }
}

// Which way the street camera looks, as a ground direction { dx, dz } (east, south), or null when there is no street
// camera to ask: not in 3D, above the street layer, or away in the island viewer. Orbit azimuth θ puts the camera at
// (sin θ, cos θ) from its target, so it looks the other way; that holds even looking straight down.
export function viewHeading() {
  if (!on3D || !layer || state.view.L !== 0 || sight >= 0 || fly || leaving) return null;
  const theta = controls.getAzimuthalAngle();
  return { dx: -Math.sin(theta), dz: -Math.cos(theta) };
}

// Swing the street camera round its target to face north (−z), keeping its height and distance.
export function faceNorth() {
  if (!viewHeading()) return;
  // spend the drag's leftover spin first (one undamped update), or it keeps turning the camera past north
  controls.enableDamping = false;
  controls.update();
  controls.enableDamping = true;
  const from = controls.getAzimuthalAngle();
  const to = from + Math.atan2(Math.sin(-from), Math.cos(-from)); // the short way round to 0
  turn = { from, to, t: 0 };
}

function stepTurn(dt) {
  turn.t = Math.min(1, turn.t + dt / TURN_TIME);
  const k = turn.t * turn.t * (3 - 2 * turn.t);
  const offset = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
  offset.theta = turn.from + (turn.to - turn.from) * k;
  camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(offset));
  if (turn.t === 1) turn = null;
}

// The island viewer (ui/sights.js): step +1 / -1 flies to the next / previous sky island, 0 flies back to the
// street, { index } to that island. While it looks at islands the controls may go anywhere; the layer's limits come back once home.
function goToSight(step) {
  const sights = layer.sights;
  if (step === 0) {
    if (sight < 0) return;
    sight = -1;
    flyTo(home.position, home.target, () => applyLimits(layer.look));
    showSight(null, 'Back to the street (I shows the sky islands again).');
    return;
  }
  if (!sights) return showSight(null, 'Sky islands can be viewed from a street.');
  if (!sights.length) return showSight(null, 'No floating islands in this sky.');
  if (sight < 0) home = { position: camera.position.clone(), target: controls.target.clone() };
  if (typeof step === 'object') sight = Math.min(step.index, sights.length - 1);
  else if (sight < 0) sight = step > 0 ? 0 : sights.length - 1;
  else sight = (sight + step + sights.length) % sights.length;
  const isle = sights[sight];
  // look at the island from the city's side, a little above it, far enough back to see it whole; at its ground, so the
  // wheel closes in on the town or field under the pointer
  const target = new THREE.Vector3(isle.x, isle.y, isle.z);
  const away = new THREE.Vector3(isle.x, 0, isle.z).normalize();
  const reach = isle.reach * 1.9; // far enough back to see the whole island in the view
  const to = target.clone().addScaledVector(away, -reach * 0.9);
  to.y += reach * 0.45;
  freeLimits(4);
  flyTo(to, target);
  showSight(isle.label, `${isle.label}. I next, Shift+I back, Esc to the street.`);
}

// The wheel may take the camera down to the streets of the island on screen, not through its ground. Seen from underneath,
// it may go anywhere.
const EYE = 6; // blocks over the ground at the lowest, about as near as on the street below
let isOver = false; // the camera was above that island's ground
function keepOver() {
  if (sight < 0 || fly) return;
  const isle = layer.sights[sight];
  const { position } = camera;
  const under = isle.y + EYE - position.y; // how far too low
  const isInside = Math.hypot(position.x - isle.x, position.z - isle.z) < isle.reach;
  if (isOver && isInside && under > 0) {
    position.y += under;
    controls.target.y += under; // still looking the same way
  }
  isOver = position.y >= isle.y + EYE;
}

// Lets a flight take the camera past the layer's own limits.
function freeLimits(nearest) {
  [controls.minDistance, controls.maxDistance, controls.maxPolarAngle] = [nearest, 3000, Math.PI];
}

function applyLimits(look) {
  [controls.minDistance, controls.maxDistance] = look.distance;
  controls.maxPolarAngle = look.maxPolar;
}

const SLICE_MS = 25; // of each frame, for building a layer behind the picture
let building = null; // the layer being built: { view, steps }
let stepping = false; // inside one of its steps

function startBuild() {
  const { view, root } = state;
  const path = state.path.slice(); // the player may go on while a street is built
  // Context for the builders: the streets round a street, and the realm's civilization level (Kardashev 0–5).
  const ctx = {
    around: (ring) => eachNeighbour(state, root, path, ring),
    outer: () => outerStreets(state, root, path),
    civ: civLevel(root, path, state.realms), // null: a natural realm with no civilization
    artStyle: artStyle(),
  };
  const build = BUILDERS[view.L];
  const key = view.L === 0 ? view.seed : keyOf(path.length); // a street's land has a seed of its own
  building = { view, steps: view.L === 0 ? build(view, key, ctx) : atOnce(() => build(view, key, ctx)) };
}

// eslint-disable-next-line require-yield
function* atOnce(make) {
  return make();
}

// Builds on for about `ms`; returns the layer once it is done, else null.
function buildOn(ms) {
  stepping = true;
  try {
    const { done, value } = runSteps(building.steps, ms);
    if (!done) return null;
    building = null;
    return value;
  } finally {
    stepping = false;
  }
}

function rebuild() {
  startBuild();
  show(buildOn(Infinity));
}

function listTicks() {
  ticks = [];
  layer.world.traverse((o) => o.userData.tick && ticks.push(o.userData.tick));
}

const LATER_SHARE = 0.35; // of the time, for what a layer adds once it is on screen: 6 ms of a frame at 60 a second
function addLater(dt) {
  if (!layer.later || seeThroughOn || fly || unveil) return;
  try {
    if (!runSteps(layer.later, Math.min(SLICE_MS, dt * 1000 * LATER_SHARE)).done) return;
  } catch (error) {
    console.error('The rest of this street could not be drawn:', error); // what is on screen stays
  }
  layer.later = null;
  listTicks();
}

// Puts a layer just built on screen in place of the last one.
function show(made) {
  if (layer) {
    scene.remove(layer.world);
    layer.world.traverse((o) => {
      o.geometry?.dispose();
      [].concat(o.material ?? []).forEach((mat) => mat.dispose()); // textures are cached and stay
    });
  }
  setWindowLight(0, 0); // only a street has nights; its layer sets this each frame
  layer = made;
  scene.add(layer.world);
  listTicks();
  cast.clear();
  builtFor = state.view;
  builtAt = { root: state.root, path: state.path.slice() };
  seeThroughOn = false;
  fly = null;
  turn = null;
  setSights(layer.sights ?? []);
  if (sight >= 0) showSight(null, null); // a new layer starts on its usual camera
  sight = -1;
  if (!layer.look.edges) edges.release();
  applyLook(layer.look);
}

// The view changed. When one realm lies inside the other, the old layer stays a moment while the camera flies at the
// tile between them (or back from it); otherwise the new layer is simply built. The game itself has already moved on.
function leave() {
  const plan = builtFor && !calm.matches ? crossing(builtAt, state) : null;
  if (!plan) return rebuild();
  const { position } = camera;
  const { target } = controls;
  const spot =
    plan.way === 'in'
      ? closeUp(layer, plan.tile, position.clone().sub(target))
      : backOff(layer, position, target.clone());
  const inward = plan.way === 'in';
  const [outer, inner] = inward ? [builtFor, state.path] : [state.view, builtAt.path];
  veil.rise(
    plan.way,
    veilFor(state.root, inner, outer.g[plan.tile.y * W + plan.tile.x].c),
    LEAVE_TIME * 1000,
  );
  turn = null;
  leaving = { way: plan.way, waited: null };
  controls.enabled = controls.autoRotate = false;
  freeLimits(0);
  const round = Boolean(layer.look.globe) && plan.way === 'in';
  flyTo(spot.at, spot.target, () => (leaving.waited = 0), { time: LEAVE_TIME, ease: easeIn, round });
}

// One frame of leaving. The old layer stands still, since its people and cars are no longer the game's. The picture
// gets a frame on screen before the build, which holds everything else up.
function leaveFrame(dt) {
  if (leaving.waited === null) {
    stepFlight(dt);
    controls.update();
    draw();
    if (leaving.waited === 0) picture.take(leaving.way);
  } else if (++leaving.waited > 2) {
    if (building?.view !== state.view) startBuild(); // or start over: the player has gone further
    const made = buildOn(SLICE_MS);
    if (made) arrive(made);
  }
}

function arrive(made) {
  const plan = crossing(builtAt, state); // asked again: the player may have gone further meanwhile
  leaving = null;
  controls.enabled = true;
  show(made);
  unveil = 2; // the first frame also prepares the new layer's materials, which takes a while
  if (!plan) return;
  const { from, to } = arrival(layer, plan);
  freeLimits(0);
  camera.position.copy(from.at);
  controls.target.copy(from.target);
  const ease = plan.way === 'in' ? easeOut : easeInOut; // inwards it carries the speed on; outwards it lingers a moment
  flyTo(to.at, to.target, () => applyLimits(layer.look), { time: ARRIVE_TIME, ease });
}

// The art style changed: draw the planet or street again, seen from the same place.
function restyle() {
  building = null; // one under way starts over in the new style
  if (!on3D || leaving || state.view.L > 1 || builtFor !== state.view) return;
  const [position, target, spinning] = [
    camera.position.clone(),
    controls.target.clone(),
    controls.autoRotate,
  ];
  const away = sight >= 0; // in the island viewer: back to the street
  rebuild();
  if (away) return;
  camera.position.copy(position);
  controls.target.copy(target);
  controls.autoRotate = spinning;
}

function draw() {
  if (layer.look.edges) edges.render(scene, camera, layer.look.edges);
  else renderer.render(scene, camera);
}

function frame() {
  if (!on3D) return;
  if (builtFor !== state.view && !leaving) leave();
  fitToScreen();
  timer.update();
  const dt = Math.min(timer.getDelta(), MAX_STEP);
  if (leaving) {
    leaveFrame(dt);
    requestAnimationFrame(frame);
    return;
  }
  if (layer.underground && undergroundShown() !== seeThroughOn)
    layer.underground((seeThroughOn = undergroundShown()));
  const step = takeSightRequest();
  if (step !== null) goToSight(step);
  if (fly && !unveil) stepFlight(dt); // the flight in starts as the picture fades, not behind it
  if (turn) stepTurn(dt);
  layer.update?.(dt);
  addLater(dt);
  if (layer.air) paintAir(layer.air());
  pullBack(layer.look);
  for (const tick of ticks) tick(dt, camera);
  cast.sync(state.view, layer);
  controls.update();
  keepOver();
  draw();
  if (unveil && --unveil === 0) {
    picture.fade();
    veil.fade();
  }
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
  if (!on3D || !layer || leaving) return null; // the layer on screen is no longer the current one
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((event.clientX - r.left) / r.width) * 2 - 1, -((event.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const who = raycaster.intersectObjects(cast.bodies(), false)[0];
  if (who) {
    const c = who.object.userData.character;
    return tileOf(c);
  }
  const hit = raycaster
    .intersectObjects(layer.world.children, true)
    .find((h) => h.object.userData.pick || h.object.userData.solid);
  return hit?.object.userData.pick ? hit.object.userData.pick(hit) : null; // a solid body (a sun…) swallows the click
}

const AT_LIMIT = 1.02; // within 2% of a limit counts as being there
// Whether the camera is as near or as far as this layer lets the wheel go, or null while the wheel cannot cross:
// a crossing or flight under way, or the island viewer.
export function wheelLimits() {
  if (!on3D || builtFor !== state.view || leaving || unveil || fly || sight >= 0) return null;
  const distance = controls.getDistance();
  return {
    near: distance <= controls.minDistance * AT_LIMIT,
    far: distance >= controls.maxDistance / AT_LIMIT,
  };
}

const placeOf = ({ x, y }) => layer.focus?.(x, y) ?? layer.stand(x, y).at;

// Zooms in on a tile by `travel` pixels of wheel: the whole view shrinks round it, so it stays under the pointer.
// (The controls' own zoom follows the pointer's ray, and slides past things standing further off.)
export function zoomOnto(tile, travel) {
  const wanted = 0.95 ** ((ZOOM_SPEED * travel) / 100); // the same pace as the controls' own
  const k = Math.max(wanted, Math.min(1, controls.minDistance / controls.getDistance()));
  const at = placeOf(tile);
  camera.position.sub(at).multiplyScalar(k).add(at);
  controls.target.sub(at).multiplyScalar(k).add(at);
  controls.autoRotate = false;
}

const REACH = 0.12; // how near the pointer a thing must be, as a share of the view's height
// The tile the wheel would enter: the one under the pointer where the map is solid, else the thing seen nearest to
// the pointer (small stars and moving planets are hard to hit exactly). Null when there is nothing near.
export function thingAt(event) {
  if (isSolidMap(state.view.L)) return tileAt(event);
  const r = renderer.domElement.getBoundingClientRect();
  let best = null;
  let nearest = REACH * r.height;
  for (const tile of thingsOn(state.view)) {
    const p = placeOf(tile).project(camera);
    if (Math.abs(p.z) > 1) continue; // behind the camera
    const x = r.left + ((p.x + 1) / 2) * r.width;
    const y = r.top + ((1 - p.y) / 2) * r.height;
    const away = Math.hypot(x - event.clientX, y - event.clientY);
    if (away < nearest) [best, nearest] = [tile, away];
  }
  return best;
}
