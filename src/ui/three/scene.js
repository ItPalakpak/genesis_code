// The 3D map: one renderer, camera and controls that move as on Google Earth (earthControls.js: drag pans, Shift/Ctrl +
// drag or the middle button tilts and turns, right-drag zooms; the wheel zooms to the pointer and on into the next layer).
// It rebuilds the layer's objects whenever another place comes on screen; the game state itself stays the 2D grid.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { state, keyOf, tileOf } from '../../game/state.js';
import { W, NAMES } from '../../game/world.js';
import { groundOf } from '../../game/ground.js';
import { runSteps } from '../../game/steps.js';
import { holdTraffic } from '../traffic.js';
import { streetLand } from '../outerStreets.js';
import { civLevel } from '../../game/civilization.js';
import { streetSteps } from './wideStreet.js';
import { buildPlanet } from './planet.js';
import { buildSystem } from './system.js';
import { buildGalaxy } from './galaxy.js';
import { buildUniverse } from './universe.js';
import { buildMultiverse } from './multiverse.js';
import { buildBeyond } from './beyond.js';
import { createCharacters } from './characters.js';
import { fineEdges } from './fineEdges.js';
import { setWindowLight } from './windows.js';
import { undergroundShown } from '../underground.js';
import { takeSightRequest, showSight, setSights } from '../sights.js';
import { artStyle, STYLE_EVENT } from '../artStyle.js';
import { crossing, isSolidMap, thingsOn } from '../../game/zoom.js';
import { discard } from './discard.js';
import { closeUp, backOff, arrival, createPicture } from './crossing.js';
import { veilFor, createVeil } from './veil.js';
import { earthControls } from './earthControls.js';
import { createPlay } from './play.js';
import { lookFrom } from '../../game/actions.js';
import { KEY_ZOOM, KEY_TURN, KEY_TILT, CLICK_ZOOM, flatOrTilted } from '../../game/earthControls.js';

// One builder per layer (L counts down: 0 = Street … 5 = Multiverse). A builder returns { world, stand(x, y) → { at, up }, size (character scale), look (sky, camera, spin),
// later? (steps that go on once the player is there), update(seconds, the middle of what is in front of the camera, how far it looks, where it is)?, people? (how characters stand, if not by `stand`), pick(hit, pick)?, air()? (the sky's colour now), focus(x, y)? (where a moving thing on the tile is now) } and gives every clickable object `userData.pick(hit) → tile`.
// The street's builder works in steps (game/steps.js); the others are quick enough to build at once.
const BUILDERS = [streetSteps, buildPlanet, buildSystem, buildGalaxy, buildUniverse, buildMultiverse];
const POINT_PICK = 0.35; // how near (world units) a click must be to a glowing point to count as hitting it

// Fallback size before the canvas is laid out. Otherwise it is drawn at the screen's real resolution: the pixel look
// comes from the 16×16 textures with sharp (nearest) filtering, so blurring the whole image would only lose detail.
const WIDTH = 640;
const HEIGHT = 416;

let renderer, scene, camera, controls, layer, cast, edges, earth, play;
let bounds = null; // where the middle of the view may be dragged: { minX, maxX, minZ, maxZ }, or null (a globe; the island viewer)
let lastTilt = null; // the tilt O goes back to from straight down
let ticks = []; // userData.tick of every moving decoration in the layer (see bodies.js)
const MAX_STEP = 0.1; // seconds: after a pause (hidden tab) things carry on instead of jumping
let builtFor = null; // the place the current objects were built from (sceneOf)
let lastView = null; // the view of the last frame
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
let leaving = null; // the old layer on its way out: { way, waited, view } (frames since its picture was taken, or null; the camera's place from its target, to keep)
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
  earth = earthControls(camera, controls, canvas, {
    canDrag: () => on3D && Boolean(layer) && !leaving && !fly && !turn && !unveil && !play?.on(),
    layer: () => layer,
    bounds: () => (sight >= 0 ? null : bounds),
    pickPoint,
    moved: eyeFromView,
    rightDoubleClick: (e) => zoomAtPointer(e, false) || farOut(),
    get calm() {
      return calm.matches;
    },
  });
  play = createPlay({
    scene,
    camera,
    controls,
    layer: () => layer,
    ready: () => on3D && Boolean(layer) && isBuilt() && !leaving && !fly && !unveil && sight < 0,
    done: stoppedPlaying,
  });
  cast = createCharacters(scene);
  holdTraffic(() => on3D && !isBuilt() && !stepping);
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
let lastZoom = 0; // how far the camera was from what it looks at
function keepOver() {
  if (sight < 0 || fly) return;
  const isle = layer.sights[sight];
  const { position } = camera;
  const lowest = isle.y + isle.groundAt(position.x - isle.x, position.z - isle.z) + EYE;
  const under = lowest - position.y; // how far too low
  const zoom = controls.getDistance();
  // closing in, it must not dip under the ground on its way there either; turning round, it may go below beside the island
  const room = isle.reach * (zoom < lastZoom - 0.001 ? 2 : 1);
  if (isOver && under > 0 && Math.hypot(position.x - isle.x, position.z - isle.z) < room) {
    position.y += under;
    controls.target.y += under; // still looking the same way
  }
  isOver = position.y >= isle.y + EYE - 0.001;
  lastZoom = zoom;
}

// Lets a flight take the camera past the layer's own limits.
function freeLimits(nearest) {
  [controls.minDistance, controls.maxDistance, controls.maxPolarAngle] = [nearest, 3000, Math.PI];
}

function applyLimits(look) {
  [controls.minDistance, controls.maxDistance] = look.distance;
  controls.maxPolarAngle = look.maxPolar;
}

// One scene serves a whole street, whichever of its cells is in sight; any other view has its own.
const sceneOf = (view) => view.street ?? view;
const isBuilt = () => builtFor === sceneOf(state.view);

const SLICE_MS = 40; // of each frame, for building a layer behind the picture
let building = null; // the layer being built: { place, steps }
let stepping = false; // inside one of its steps

function startBuild() {
  const { view, root } = state;
  const path = state.path.slice(); // the player may go on while a street is built
  // Context for the builders: a street's land, and the realm's civilization level (Kardashev 0–5).
  const ctx = {
    landOf: (offsets) => streetLand(state, root, path, offsets),
    changed: () => listTicks(),
    civ: civLevel(root, path, state.realms), // null: a natural realm with no civilization
    artStyle: artStyle(),
  };
  const build = BUILDERS[view.L] ?? buildBeyond; // past the Multiverse: one builder, drawn by each level's look
  const key = view.L === 0 ? view.seed : keyOf(path.length); // a street's land has a seed of its own
  building = {
    place: sceneOf(view),
    steps: view.L === 0 ? build(view, key, ctx) : atOnce(() => build(view, key, ctx)),
  };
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
  if (!layer) return; // still being built
  ticks = [];
  layer.world.traverse((o) => o.userData.tick && ticks.push(o.userData.tick));
}

const LATER_SHARE = 0.35; // of the time, for what a layer goes on with once it is on screen: 6 ms of a frame at 60 a second…
const LATER_MS = 10; // …and never more than this, or slow frames would make each other slower
function addLater(dt) {
  if (!layer.later || fly || unveil) return;
  try {
    runSteps(layer.later, Math.min(LATER_MS, dt * 1000 * LATER_SHARE));
  } catch (error) {
    console.error('The rest of this street could not be drawn:', error); // what is on screen stays
    layer.later = null;
  }
}

// Puts a layer just built on screen in place of the last one.
function show(made) {
  if (layer) {
    discard(layer.world);
  }
  setWindowLight(0, 0); // only a street has nights; its layer sets this each frame
  layer = made;
  scene.add(layer.world);
  listTicks();
  cast.clear();
  followed = null;
  builtFor = sceneOf(state.view);
  builtAt = { root: state.root, path: state.path.slice() };
  seeThroughOn = false;
  fly = null;
  turn = null;
  setSights(layer.sights ?? []);
  if (sight >= 0) showSight(null, null); // a new layer starts on its usual camera
  sight = -1;
  if (!layer.look.edges) edges.release();
  applyLook(layer.look);
  bounds = boundsOf(layer);
  earth.stop();
  play.arrived(layer);
}

// Where the middle of the view may be dragged to: a street's ground, a flat map out to about as far as the camera may
// pull back. A globe turns instead.
function boundsOf(made) {
  if (made.look.globe) return null;
  if (made.people) {
    const { origin, stand } = made.people;
    const { w, h } = groundOf(state.view);
    const [a, b] = [stand(-origin[0], -origin[1]).at, stand(w - 1 - origin[0], h - 1 - origin[1]).at];
    return {
      minX: Math.min(a.x, b.x),
      maxX: Math.max(a.x, b.x),
      minZ: Math.min(a.z, b.z),
      maxZ: Math.max(a.z, b.z),
    };
  }
  const [x, , z] = made.look.target;
  const reach = made.look.distance[1] * 0.7;
  return { minX: x - reach, maxX: x + reach, minZ: z - reach, maxZ: z + reach };
}

// The view changed. When one realm lies inside the other, the old layer stays a moment while the camera flies at the
// tile between them (or back from it). From one street to another its picture stays while the next one is built; otherwise the
// new layer is simply built. The game itself has already moved on.
function leave() {
  if (builtFor && layer.people && state.view.L === 0) return goAcross();
  const plan = builtFor && !calm.matches ? crossing(builtAt, state) : null;
  if (!plan) return rebuild();
  const { position } = camera;
  const { target } = controls;
  const spot =
    plan.way === 'in'
      ? closeUp(layer, plan.tile, position.clone().sub(target))
      : backOff(layer, position, target.clone());
  const inward = plan.way === 'in';
  const [outer, inner] = inward ? [lastView, state.path] : [state.view, builtAt.path];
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

function goAcross() {
  turn = null;
  leaving = { way: 'across', waited: 0, view: camera.position.clone().sub(controls.target) };
  controls.enabled = false;
  draw();
  picture.take(leaving.way);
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
    if (building?.place !== sceneOf(state.view)) startBuild(); // or start over: the player has gone further
    const made = buildOn(SLICE_MS);
    if (made) arrive(made);
  }
}

function arrive(made) {
  const plan = crossing(builtAt, state); // asked again: the player may have gone further meanwhile
  const { view } = leaving;
  leaving = null;
  controls.enabled = !play.on();
  show(made);
  if (view) camera.position.copy(controls.target).add(view); // the land goes on, so the player looks on the same way
  unveil = 2; // the first frame also prepares the new layer's materials, which takes a while
  if (!plan || play.on()) return; // playing, the camera is the character's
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
  if (!on3D || leaving || state.view.L > 1 || !isBuilt()) return;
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

const STRIDE = 3; // tiles: further in one frame is no walk
const IN_SIGHT = 25; // tiles from what the camera looks at
let followed = null; // whom the camera goes along with, and where they were: { c, at }
// On a street the camera goes along with the character you control, keeping its angle and distance. When they are somewhere else
// at once (you possess someone, or go to a far tile) it goes there, unless they are in sight already.
function follow() {
  const c = state.controlled;
  if (!c) return followEye();
  const at = cast.placeOf(c);
  if (!at || fly || sight >= 0) return;
  const step = followed?.c === c ? at.clone().sub(followed.at) : null;
  if (!followed || (step && step.length() < STRIDE)) {
    if (step) moveCamera(step);
  } else if (Math.hypot(at.x - controls.target.x, at.z - controls.target.z) > IN_SIGHT)
    moveCamera(at.clone().sub(controls.target));
  followed = { c, at: at.clone() };
}
// With nobody possessed the keys move the view: the camera glides after the tile the player looks at.
const GLIDE = 0.2; // of the way there, a frame
function followEye() {
  if (fly || sight >= 0) return;
  const to = eyePlace();
  const from = followed && !followed.c ? followed.at : null;
  const at = from && from.distanceTo(to) < IN_SIGHT ? from.clone().lerp(to, GLIDE) : to;
  if (at !== to) moveCamera(at.clone().sub(from));
  else if (followed && Math.hypot(to.x - controls.target.x, to.z - controls.target.z) > IN_SIGHT)
    moveCamera(to.clone().sub(controls.target));
  followed = { c: null, at };
}
// Where that tile is. Over buildings the camera keeps its height, or it would go up and down with every roof.
function eyePlace() {
  const { origin, stand } = layer.people;
  const { x, y } = state.eye;
  const { at } = stand(x - origin[0], y - origin[1]);
  const cell = groundOf(state.view).cell(x, y);
  if (followed && (!cell || cell.n === NAMES.bld)) at.y = followed.at.y;
  return at;
}

// Above the streets the camera only moves when the player moves the view (round a globe, else along the map) or goes to
// someone by search: then it flies over to them.
let looked = null; // { eye, view } the camera has followed so far
function lookAlong() {
  const { eye, view, controlled, selected } = state;
  if (fly || (looked?.eye === eye && looked.view === view)) return;
  const from = looked?.view === view ? looked.eye : null;
  looked = { eye, view };
  if (controlled) return;
  const isStep = from && Math.max(Math.abs(eye.x - from.x), Math.abs(eye.y - from.y)) <= 1;
  if (isStep) stepView(from, eye);
  else if (from || selected) flyOver(eye);
}
function stepView(from, eye) {
  const [a, b] = [from, eye].map(({ x, y }) => layer.stand(x, y).at);
  controls.autoRotate = false;
  if (!layer.look.globe) return moveCamera(b.sub(a).setY(0));
  camera.position.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(a.normalize(), b.normalize()));
}
function flyOver({ x, y }) {
  const { at } = layer.stand(x, y);
  controls.autoRotate = false;
  if (layer.look.globe)
    return flyTo(at.setLength(camera.position.length()), controls.target.clone(), undefined, { round: true });
  const by = at.sub(controls.target).setY(0);
  flyTo(camera.position.clone().add(by), controls.target.clone().add(by));
}
function moveCamera(by) {
  camera.position.add(by);
  controls.target.add(by);
}

const inFront = new THREE.Vector3(); // half-way from what the camera looks at to the camera

function draw() {
  if (layer.look.edges) edges.render(scene, camera, layer.look.edges);
  else renderer.render(scene, camera);
}

function frame() {
  if (!on3D) return;
  if (!isBuilt() && !leaving) leave();
  if (!leaving && lastView !== state.view) {
    lastView = state.view; // on a street the player may have walked onto another cell
    builtAt.path = state.path.slice();
  }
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
  if (step !== null && !play.on()) goToSight(step);
  else if (step !== null)
    showSight(null, 'The island viewer waits while you play: fly over to them instead.');
  if (fly && !unveil) stepFlight(dt); // the flight in starts as the picture fades, not behind it
  if (turn) stepTurn(dt);
  if (!play.on()) earth.step(dt);
  layer.update?.(dt, inFront.lerpVectors(controls.target, camera.position, 0.5), controls.getDistance(), camera.position); // prettier-ignore
  addLater(dt);
  if (layer.air) paintAir(layer.air());
  pullBack(layer.look);
  for (const tick of ticks) tick(dt, camera);
  cast.sync(state.view, layer);
  if (play.on()) play.frame(dt);
  else {
    if (layer.people) follow();
    else lookAlong();
    controls.update();
    keepOver();
  }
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
export const tileAt = (event) => tileAtPoint(ndcOf(event));

function ndcOf(event) {
  const r = renderer.domElement.getBoundingClientRect();
  return pointer.set(
    ((event.clientX - r.left) / r.width) * 2 - 1,
    -((event.clientY - r.top) / r.height) * 2 + 1,
  );
}

// The tile at a point of the view (-1…1 each way, 0 0 the middle).
function tileAtPoint(at) {
  if (!on3D || !layer || leaving) return null; // the layer on screen is no longer the current one
  raycaster.setFromCamera(at, camera);
  const who = raycaster.intersectObjects(cast.bodies(), false)[0];
  if (who) {
    const c = who.object.userData.character;
    return tileOf(c);
  }
  const hit = raycaster
    .intersectObjects(layer.world.children, true)
    .find((h) => h.object.userData.pick || h.object.userData.solid);
  const pick = hit?.object.userData.pick;
  if (!pick) return null; // a solid body (a sun…) swallows the click
  return layer.pick ? layer.pick(hit, pick) : pick(hit);
}

const AT_LIMIT = 1.02; // within 2% of a limit counts as being there
// Whether the camera is as near or as far as this layer lets the wheel go, or null while the wheel cannot cross:
// a crossing or flight under way, or the island viewer.
export function wheelLimits() {
  if (!on3D || !isBuilt() || leaving || unveil || fly || sight >= 0 || play.on()) return null;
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

// ---- Google Earth's controls (earthControls.js does the dragging; these are for the keys, the buttons and the clicks)

// The ground (or whatever can be clicked) at a point of the view, in the world; null in empty space.
function pickPoint(at) {
  if (!layer) return null;
  raycaster.setFromCamera(at, camera);
  const hit = raycaster
    .intersectObjects(layer.world.children, true)
    .find((h) => h.object.userData.pick || h.object.userData.solid);
  return hit ? hit.point.clone() : null;
}

// After a drag or a glide the view looks at another place: the tile in its middle becomes the one the keys move on
// from and Z goes into, without the camera going anywhere for it.
function eyeFromView() {
  if (!on3D || !layer || leaving || state.controlled || sight >= 0 || play.on()) return;
  const tile = tileAtPoint(new THREE.Vector2(0, 0));
  if (!tile || tile.street) return;
  lookFrom(tile.x, tile.y);
  if (layer.people) followed = { c: null, at: eyePlace() };
  else looked = { eye: state.eye, view: state.view };
}

let farOut = () => {}; // what a right double-click does once the camera is as far as it goes: out of the realm
export const onFarOut = (fn) => (farOut = fn);

// Whether the keys and buttons may move the view now.
const canSteer = () => on3D && Boolean(layer) && isBuilt() && !leaving && !fly && !unveil;

// A double-click (`inward`) or right double-click zooms the camera toward or away from the place pointed at. Returns
// false when the camera is already as near (or far) as the layer allows, so the click goes into the tile (or out of
// the realm) instead.
export function zoomAtPointer(event, inward) {
  const at = wheelLimits();
  if (!at) return true; // a flight or crossing is under way: nothing more
  if (inward ? at.near : at.far) return false;
  const tile = state.view.L > 0 && !isSolidMap(state.view.L) ? thingAt(event) : null;
  const place = tile ? placeOf(tile) : pickPoint(ndcOf(event).clone());
  earth.zoomToward(inward ? CLICK_ZOOM : 1 / CLICK_ZOOM, place);
  return true;
}

// Page Up / Page Down, + / − and the buttons: `way` 1 nearer, -1 further. Returns 'in' or 'out' when the camera is
// already at the layer's limit, so the caller goes a layer in or out (as the wheel would), else null.
export function zoomStep(way) {
  if (!canSteer()) return null;
  const at = wheelLimits();
  if (at && (way > 0 ? at.near : at.far)) return way > 0 ? 'in' : 'out';
  earth.nudge({ zoom: way > 0 ? KEY_ZOOM : 1 / KEY_ZOOM });
  return null;
}

// Shift + arrows: turn (-1 / 1) and tilt (1 = toward the horizon).
export function turnStep({ turn = 0, tilt = 0 }) {
  if (!canSteer()) return;
  earth.nudge({ turn: turn * KEY_TURN, tilt: tilt * KEY_TILT });
}

// N and the compass button: face north. A globe always has north up: it only stops turning.
export function turnNorth() {
  if (!canSteer()) return;
  controls.autoRotate = false;
  if (layer.look.globe) return earth.stop();
  earth.aim({ theta: 0 });
}

// R: north up and looking straight down.
export function resetView() {
  if (!canSteer()) return;
  controls.autoRotate = false;
  if (layer.look.globe) return earth.stop();
  earth.aim({ theta: 0, phi: 0 });
}

// O and the 2D / 3D button: straight down, or back to the last tilt. Returns a note when there is nothing to tilt.
export function flipFlat() {
  if (!canSteer()) return null;
  if (layer.look.globe)
    return 'A globe is always seen whole: tilt the view on its streets, or past it in space.';
  const { to, keep } = flatOrTilted(earth.angles().phi, lastTilt, controls.maxPolarAngle);
  lastTilt = keep;
  earth.aim({ phi: to });
  return null;
}

// Space: the slow spin and any glide stop.
export function stopTurning() {
  controls.autoRotate = false;
  earth.stop();
}

// For the buttons: which way the camera faces (degrees from north, clockwise) and whether it looks straight down;
// null when 3D is off.
export function viewAngles() {
  if (!on3D || !layer) return null;
  const { theta, phi } = earth.angles();
  const heading = ((((-theta * 180) / Math.PI) % 360) + 360) % 360;
  return { heading: layer.look.globe ? 0 : heading, flat: phi < 0.05, globe: Boolean(layer.look.globe) };
}

// ---- Playing as your own character (play.js): ui/playKeys.js passes on the keys, the drags and the wheel.

// Play stopped: the usual camera carries on from where it is, looking at where the character was.
function stoppedPlaying(at) {
  if (!layer) return;
  applyLimits(layer.look);
  controls.target.copy(at);
  controls.update();
  followed = null;
  looked = { eye: state.eye, view: state.view };
}

export const isPlaying = () => Boolean(play?.on());
// P: start or stop. Returns a note when 3D is off.
export function togglePlay() {
  if (!on3D) return 'Playing as yourself happens in the 3D view: switch it on first.';
  play.start();
  return null;
}
export const stopPlay = () => play.stop();
export const playKey = (key, down) => play.press(key, down);
export const playDrag = (dx, dy) => play.drag(dx, dy);
export const playWheel = (notches) => play.wheel(notches);
export const playCamera = () => play.switchCamera();
export const playFly = () => play.flip();
export const playEnter = () => play.enter();
export const playEmote = (n) => play.emote(n);
export const onPlayStatus = (fn) => play.onStatus(fn);
export const playLookChanged = () => play.restyle();
