// Playing as your own character (Rex, 2027-01-01): P puts the character the player made (game/avatar.js) into the 3D
// view. On a street it walks on the ground, the roofs and the sky islands; F (or Space twice) and it flies, faster the
// higher it goes, and past the street's sky it is out over the planet, then past each map's edge in the realm above,
// all the way up the stack. Coming down onto a globe, or E near anything that can be entered, takes it into the realm
// below. V switches first and third person. The game's rules are game/play.js; this draws them and moves the camera.
// scene.js hands it the camera and the layer on screen and skips its own camera work while it plays.
import * as THREE from 'three';
import { state, characterAt } from '../../game/state.js';
import { W, H } from '../../game/world.js';
import { originOf, groundOf } from '../../game/ground.js';
import { zoomIn, zoomOut, lookFrom } from '../../game/actions.js';
import { thingsOn, isSolidMap } from '../../game/zoom.js';
import { globeTile } from '../../game/globeTerrain.js';
import { otherCamera } from '../../game/avatar.js';
import { EMOTES, emoteDone } from '../../game/moves.js';
import {
  walkStep,
  flyStep,
  moveOf,
  gaitOf,
  WALK,
  streetFlySpeed,
  spaceFlySpeed,
  leavesStreet,
  leavesSpace,
  touchesGlobe,
  nearest,
  cameraFor,
  zoomThird,
  lookAt,
  forwardOf,
  clampPitch,
  THIRD,
  TURN_RATE,
  DRAG_LOOK,
  DOUBLE_TAP,
  STREET_SKY,
} from '../../game/play.js';
import { makeAvatar } from './avatar.js';
import { artStyle } from '../artStyle.js';
import { act } from '../input.js';
import { report } from '../story.js';

const STREET_NEAR = 0.08; // the camera's near limit on a street while playing: a wall a step away must not vanish
const ARRIVE_HIGH = 160; // blocks over a street's ground where a flight from the planet comes in
const REFUSED_WAIT = 1.5; // seconds before another try at a way that was refused
const PLACES_EVERY = 0.4; // seconds between looks for the nearest place to enter
const ENTER_REACH = 1.4; // times a space map's nearest view: how near something must be for E
const METRES = 3; // a block
const DEEP = 0.9; // blocks from the water's surface down to the bed, where one must swim
const TOLD_EVERY = 2.5; // seconds between two notes of a bump
const BODY_HALF = 0.1; // blocks: half the body's width from above, for what it touches (solids.js BODY.half is 0.13)
const SOMEONE = 0.42; // blocks from the middle of their tile within which someone, or traffic, is in the way
const ARM_GROW = 3; // heights a second: how fast the third-person camera moves back out after something pushed it in
const SWITCH_TIME = 0.35; // seconds the camera takes to swing between first person, third person and the emote view
const EMOTE_VIEW = 2.3; // heights in front of the character, the camera looking back at them during an emote
const BUMPS = {
  wall: 'You run into a wall.',
  tree: 'You run into a tree.',
  fence: 'You run into a railing.',
  traffic: 'You bump into the traffic. Careful!',
  private: 'Private ground: the fence stops you.',
  something: 'You run into something in the way.',
};

// `scene`: { scene, camera, controls, layer() (the one on screen), ready() (built, no crossing or flight under way),
// done(at) (play stopped: the view carries on looking at `at`) }.
export function createPlay({ scene, camera, controls, layer, ready, done }) {
  let on = false;
  let me = null; // the character: see game/play.js `p`
  let avatar = null;
  let avatarKey = '';
  let placedIn = null; // the layer the character was last put in
  let lastL = null; // and its layer index, to tell a way in from a way out
  let crossing = null; // { way, at (seconds) } while a way in or out is asked for
  let refusedAt = -Infinity;
  let clock = 0;
  let share = THIRD.start; // third-person distance, in figure heights
  const near = camera.near; // the usual near limit, back once play stops or leaves the street
  let lastSpace = -Infinity; // when Space was last pressed
  let jump = false;
  let places = { at: -Infinity, best: null }; // the nearest thing E enters
  let lastTile = null;
  let lastW = -Infinity; // when W was last pressed: twice quickly sprints
  let sprinting = false;
  let toldBump = -Infinity;
  const held = new Set();
  const listeners = new Set();
  const tell = () => listeners.forEach((fn) => fn(status()));

  const size = () => layer()?.size ?? 1;
  const isStreet = () => Boolean(layer()?.people);
  const isGlobe = () => Boolean(layer()?.look.globe);

  function ensureAvatar() {
    const look = state.me.look;
    const key = JSON.stringify(look) + artStyle();
    if (avatar && avatarKey === key) return;
    if (avatar) {
      scene.remove(avatar.root);
      avatar.dispose();
    }
    avatar = makeAvatar(look, artStyle() === 'smooth');
    avatarKey = key;
    scene.add(avatar.root);
    lightFor(layer());
  }

  // The layers with no light of their own get the character's.
  function lightFor(made) {
    if (!avatar || !made) return;
    let lit = false;
    made.world.traverse((o) => (lit ||= Boolean(o.isLight)));
    avatar.light.visible = !lit;
  }

  // ---- The ground under the character, per kind of layer

  // A street: the tile's standing height (roof, kerb, water), out past the drawn cells the far land, and a sky island's
  // own ground when the character is over it and not below its land.
  function streetGround(x, z, y = -Infinity) {
    const made = layer();
    const { people } = made;
    const [tx, ty] = [Math.floor(x + W / 2), Math.floor(z + H / 2)];
    let ground = null;
    if (people.solids.standing(tx, ty) !== undefined) {
      const spot = people.stand(tx, ty);
      // the smooth style's ground where it is drawn so, or the ground's steps (roofs too); a kerb lifts the feet
      const smooth = spot.water ? null : (people.walkAt?.(x + W / 2, z + H / 2) ?? null);
      const kerb = people.solids.kerbAt?.(x + W / 2, z + H / 2) ?? 0;
      ground = spot.water ? spot.at.y - DEEP : (smooth ?? spot.at.y) + kerb;
    }
    ground ??= made.terrainAt?.(x, z) ?? 2;
    for (const isle of made.sights ?? []) {
      if (Math.abs(x - isle.x) > isle.reach || Math.abs(z - isle.z) > isle.reach) continue;
      const top = isle.surfaceAt?.(x - isle.x, z - isle.z);
      if (top === null || top === undefined) continue;
      const land = isle.y + top;
      if (y >= land - 1) ground = Math.max(ground, land);
    }
    return ground;
  }

  // A globe: how far from the centre the ground under a point stands.
  function globeGround(p) {
    const tile = globeTile(p);
    return { tile, ground: layer().stand(tile.x, tile.y).at.length() };
  }

  // The street's water where one must swim: its surface, or null.
  function streetWater(x, z) {
    const { people } = layer();
    const [tx, ty] = [Math.floor(x + W / 2), Math.floor(z + H / 2)];
    if (people.solids.standing(tx, ty) === undefined) return null;
    const spot = people.stand(tx, ty);
    return spot.water ? spot.at.y : null;
  }

  // What stands in the way of the body's front at (tx, tz), the feet at y: a trunk, a fountain, a railing or a bench
  // where it really stands (solids.js, not the whole tile), someone (by name) or traffic and passers-by near the
  // middle of their tile, or private ground past its fence. Walls are the rise itself (game/play.js). Before, whole
  // tiles and the walkers' routes counted, so a tree a step to the side stopped the player (Rex, 2027-01-02).
  function streetBlock(fx, fz, tx, tz, y) {
    const { origin } = layer().people;
    const [gx, gz] = [tx + W / 2 + origin[0], tz + H / 2 + origin[1]]; // street tiles, as floats
    const [c, d] = [Math.floor(gx), Math.floor(gz)];
    for (const isle of layer().sights ?? []) {
      // up on a sky island: its trees' trunks (its buildings are walls by their height)
      const [ix, iz] = [tx - isle.x, tz - isle.z];
      if (Math.abs(ix) > isle.reach || Math.abs(iz) > isle.reach || y < isle.y - 2) continue;
      return isle.trunkAt?.(ix, iz, BODY_HALF) ? 'tree' : null;
    }
    const ground = groundOf(state.view);
    if (ground.standing(c, d) === undefined) return null; // not ready yet: out where nothing stands in the way
    const tall = avatar.height(size());
    if (ground.touches?.(gx, gz, y + WALK.step, y + tall, BODY_HALF)) return ground.isPlanted(c, d) ? 'tree' : 'something'; // prettier-ignore
    const moved = c !== Math.floor(fx + W / 2 + origin[0]) || d !== Math.floor(fz + H / 2 + origin[1]);
    if (moved && ground.cell(c, d)?.private) return 'private';
    const near = Math.hypot(gx - c - 0.5, gz - d - 0.5) < SOMEONE; // people and cars stand round their tile's middle
    const [ox, oy] = originOf(state.view);
    const [vx, vy] = [c - ox, d - oy];
    if (near && vx >= 0 && vy >= 0 && vx < W && vy < H) {
      const who = characterAt(vx, vy);
      if (who) return who.name;
      if (state.busy?.has(vy * W + vx)) return 'traffic';
    }
    return null;
  }

  function streetWorld(y) {
    return {
      groundAt: (x, z) => streetGround(x, z, y),
      waterAt: streetWater,
      blocked: streetBlock,
      height: avatar.height(size()),
    };
  }

  // ---- Starting and stopping

  function start() {
    if (on) return stop();
    if (!ready() || !layer()) return report('Wait a moment: the view is still on its way.');
    if (state.controlled) {
      report(`You let go of ${state.controlled.name} to play as yourself.`);
      state.controlled = null;
    }
    on = true;
    state.playing = true;
    ensureAvatar();
    placeAtStart();
    controls.enabled = false;
    controls.autoRotate = false;
    if (isStreet()) setNear(STREET_NEAR);
    report(
      `You step in as ${state.me.look.name}. WASD walk, mouse drag or arrows look, Space jumps, F flies (Space and C up and down, Shift faster), V first or third person, E enters what you are near, P stops.`,
    );
    tell();
  }

  function stop() {
    if (!on) return;
    on = false;
    state.playing = false;
    if (avatar) avatar.root.visible = false;
    setNear(near);
    controls.enabled = true;
    held.clear();
    const at = me ? new THREE.Vector3(me.x, me.y, me.z) : controls.target.clone();
    done(at);
    report('You stop playing; the view is yours again (P plays on).');
    tell();
  }

  function setNear(value) {
    if (camera.near === value) return;
    camera.near = value;
    camera.updateProjectionMatrix();
  }

  // Where play begins: on a street on the tile the player looks at, facing the way the camera does; elsewhere in the
  // air where the camera looks.
  function placeAtStart() {
    const made = layer();
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const yaw = Math.atan2(-dir.x, -dir.z);
    if (made.people) {
      const { origin } = made.people;
      const { x, y } = state.eye;
      const at = made.people.stand(x - origin[0], y - origin[1]).at;
      me = { x: at.x, y: at.y, z: at.z, yaw, pitch: 0, vy: 0, onGround: true, flying: false, pace: 0 };
    } else {
      const at = controls.target.clone().lerp(camera.position, 0.35);
      me = { x: at.x, y: at.y, z: at.z, ...lookAt(at, controls.target), vy: 0, onGround: false, flying: true, pace: 0 }; // prettier-ignore
    }
    placedIn = made;
    lastL = state.view.L;
    lastTile = null;
  }

  // A new layer is on screen (scene.js show): put the character where the way in or out brings it.
  function arrived(made) {
    lightFor(made);
    if (!on) return;
    const L = state.view.L;
    const way = crossing?.way ?? (lastL === null ? null : L > lastL ? 'out' : L < lastL ? 'in' : 'across');
    const wasFlying = me?.flying ?? false;
    crossing = null;
    placedIn = made;
    lastL = L;
    lastTile = null;
    places = { at: -Infinity, best: null };
    setNear(made.people ? STREET_NEAR : near);
    ensureAvatar();
    if (made.people) {
      const { origin } = made.people;
      const { x, y } = state.eye;
      const at = made.people.stand(x - origin[0], y - origin[1]).at;
      const high = way === 'in' && wasFlying ? ARRIVE_HIGH : 0;
      me = { ...me, x: at.x, y: at.y + high, z: at.z, pitch: high ? -0.5 : 0, vy: 0, onGround: !high, flying: Boolean(high) }; // prettier-ignore
      return tell();
    }
    if (way === 'across') return tell(); // the same place drawn again (another art style): it stays where it is
    const { look } = made;
    const target = new THREE.Vector3(...look.target);
    const from = new THREE.Vector3(...look.camera);
    let at;
    let facing;
    if (way === 'out') {
      // over the place just left, looking down at it
      const place = placeOf(state.eye);
      const up = made.look.globe ? place.clone().normalize() : from.clone().sub(target).normalize();
      at = place.clone().addScaledVector(up, look.distance[1] * (made.look.globe ? 0.12 : 0.08));
      facing = place;
    } else {
      at = target.clone().lerp(from, made.look.globe ? 0.8 : 0.6);
      facing = target;
    }
    me = { ...me, x: at.x, y: at.y, z: at.z, ...lookAt(at, facing), vy: 0, onGround: false, flying: true };
    tell();
  }

  const placeOf = ({ x, y }) => (layer().focus?.(x, y) ?? layer().stand(x, y).at).clone();

  // ---- Keys and the mouse (ui/playKeys.js)

  function press(key, down) {
    if (down) held.add(key);
    else held.delete(key);
    if (key === 'w' && !down) sprinting = false;
    if (!down || !on) return;
    if (key === 'w') {
      const now = performance.now() / 1000;
      sprinting = now - lastW < DOUBLE_TAP;
      lastW = now;
    }
    if (key === ' ') {
      const now = performance.now() / 1000;
      if (now - lastSpace < DOUBLE_TAP) flip();
      else if (!me.flying) jump = true;
      lastSpace = now;
    }
  }
  const has = (...keys) => keys.some((k) => held.has(k));
  const keysNow = () => ({
    forward: (has('w') ? 1 : 0) - (has('s') ? 1 : 0),
    side: (has('d') ? 1 : 0) - (has('a') ? 1 : 0),
    up: has(' ') ? 1 : 0,
    down: has('c') ? 1 : 0,
    run: has('shift'),
    sprint: sprinting,
    faceLook: state.me.cam === 'first',
    jump,
  });

  function drag(dx, dy) {
    if (!on || !me) return;
    me.yaw -= dx * DRAG_LOOK;
    me.pitch = clampPitch(me.pitch - dy * DRAG_LOOK);
  }

  function wheel(notches) {
    if (!on) return;
    if (state.me.cam === 'first') return;
    share = zoomThird(share, notches);
  }

  function switchCamera() {
    if (!on) return;
    state.me.cam = otherCamera(state.me.cam);
    report(state.me.cam === 'first' ? 'First person: you see through your own eyes (V).' : 'Third person: you see yourself from behind (V).'); // prettier-ignore
    tell();
  }

  // F, or Space twice: take off, or come down to walk (only where there is ground to stand on).
  function flip() {
    if (!on || !me) return;
    if (!me.flying) {
      me = { ...me, flying: true, onGround: false, vy: 0, y: me.y + (isStreet() ? 0.3 : 0) };
      report('You take off (F or Space twice lands). Space and C go up and down, Shift flies faster.');
    } else if (isStreet()) {
      me = { ...me, flying: false, vy: 0 };
      report('You stop flying and fall to the ground (F flies again).');
    } else return report('Nothing to stand on out here: you keep flying. Fly down onto a planet to land.');
    tell();
  }

  // Keys 1 to 6: an emote, on the ground; the same key again, or moving, ends it.
  function emote(n) {
    if (!on || !me) return;
    const e = EMOTES[n];
    if (!e) return;
    if (me.flying || me.swimming || !me.onGround || !isStreet())
      return report('Stand on the ground first to do that (keys 1 to 6).');
    me = { ...me, emote: me.emote?.name === e.name ? null : { name: e.name, t: 0 }, still: 0 };
    tell();
  }

  // ---- Going in and out of realms

  function goOut() {
    if (crossing || clock - refusedAt < REFUSED_WAIT) return;
    crossing = { way: 'out', at: clock };
    const before = state.view;
    act(zoomOut)();
    if (state.view === before) refused();
  }

  // `asked`: by E, which may try again at once; a landing waits a moment after a refusal.
  function goIn(tile, asked = false) {
    if (crossing || (!asked && clock - refusedAt < REFUSED_WAIT)) return;
    crossing = { way: 'in', at: clock };
    const before = state.view;
    state.hover = tile;
    act(zoomIn)();
    state.hover = null;
    if (state.view === before) refused();
  }

  // The way was refused (a sun, a closed realm, the top of the stack): the character turns back.
  function refused() {
    crossing = null;
    refusedAt = clock;
    const made = layer();
    if (made.people) return;
    const middle = made.look.globe ? new THREE.Vector3() : new THREE.Vector3(...made.look.target);
    const at = new THREE.Vector3(me.x, me.y, me.z);
    const away = at.clone().sub(middle);
    const far = made.look.distance[1];
    const room = made.look.globe
      ? Math.min(away.length() * 1.15, far * 0.9)
      : Math.min(away.length(), far * 0.9);
    away.setLength(Math.max(room, made.look.distance[0]));
    at.copy(middle).add(away);
    Object.assign(me, { x: at.x, y: at.y, z: at.z });
  }

  // E: into the thing nearest the character, if near enough.
  function enter() {
    if (!on || !me) return;
    if (isStreet()) return report('A street is the finest layer: there is nothing inside it to enter. Fly up to leave it.'); // prettier-ignore
    if (isGlobe()) return goIn(globeGround(me).tile, true);
    const best = nearestPlace(true);
    if (!best) return report('Fly nearer to a star, a planet or a realm to enter it (E).');
    goIn(best.tile, true);
  }

  function nearestPlace(now = false) {
    if (!now && clock - places.at < PLACES_EVERY) return places.best;
    const made = layer();
    const view = state.view;
    const tiles = isSolidMap(view.L)
      ? view.g.flatMap((cell, i) => (cell.erased ? [] : [{ x: i % W, y: Math.floor(i / W) }]))
      : thingsOn(view);
    const spots = tiles.map((tile) => ({ tile, at: placeOf(tile) }));
    places = { at: clock, best: nearest(spots, me, made.look.distance[0] * ENTER_REACH) };
    return places.best;
  }

  // ---- Each frame

  function frame(dt) {
    if (!on || !me) return;
    clock += dt;
    const made = layer();
    if (made !== placedIn) return; // a crossing is on its way (scene.js calls arrived())
    turnByKeys(dt);
    const keys = keysNow();
    jump = false;
    if (made.people) streetFrame(keys, dt);
    else if (made.look.globe) globeFrame(keys, dt);
    else spaceFrame(keys, dt);
    draw(dt);
    if (Math.floor(clock * 4) !== Math.floor((clock - dt) * 4)) tell(); // the status a few times a second
  }

  function turnByKeys(dt) {
    const turn = (has('arrowleft') ? 1 : 0) - (has('arrowright') ? 1 : 0);
    const tilt = (has('arrowup') ? 1 : 0) - (has('arrowdown') ? 1 : 0);
    me.yaw += turn * TURN_RATE * dt;
    me.pitch = clampPitch(me.pitch + tilt * TURN_RATE * 0.6 * dt);
  }

  function streetFrame(keys, dt) {
    const y = me.y;
    const groundAt = (x, z) => streetGround(x, z, y);
    if (me.flying) {
      const speed = streetFlySpeed(y - streetGround(me.x, me.z));
      me = flyStep(me, keys, dt, speed, groundAt);
      if (me.landed)
        me = { ...me, land: { kind: -me.vy >= WALK.landHard ? 'landHard' : 'land', t: 0 }, vy: 0 };
    } else me = walkStep(me, keys, dt, streetWorld(y));
    if (me.bump?.t === 0 && clock - toldBump > TOLD_EVERY) {
      toldBump = clock;
      report(BUMPS[me.bump.what] ?? `You bump into ${me.bump.what}. "Sorry!"`);
    }
    if (me.emote && emoteDone(me.emote.name, me.emote.t)) me = { ...me, emote: null };
    followOnMap();
    if (me.flying && leavesStreet(me.y, streetGround(me.x, me.z))) goOut();
  }

  // The tile under the character becomes the one the game looks at, so the streets round it get ready and the map follows.
  function followOnMap() {
    const { origin } = layer().people;
    const [gx, gy] = [Math.floor(me.x + W / 2) + origin[0], Math.floor(me.z + H / 2) + origin[1]];
    const { w, h } = groundOf(state.view);
    if (gx < 0 || gy < 0 || gx >= w || gy >= h) return;
    const key = gx + ',' + gy;
    if (key === lastTile) return;
    lastTile = key;
    const [ox, oy] = originOf(state.view);
    lookFrom(gx - ox, gy - oy);
  }

  function globeFrame(keys, dt) {
    const made = layer();
    const { tile, ground } = globeGround(me);
    const fromCentre = Math.hypot(me.x, me.y, me.z);
    const height = avatar.height(size());
    // slower near the ground, so it can come down gently
    const speed = spaceFlySpeed(made.look.distance[1]) * Math.min(1, Math.max(0.12, (fromCentre - ground) / (ground * 0.4))); // prettier-ignore
    const upward = { x: me.x / fromCentre, y: me.y / fromCentre, z: me.z / fromCentre }; // Space away from the planet, C toward it
    me = flyStep(me, keys, dt, speed, null, upward);
    const now = Math.hypot(me.x, me.y, me.z);
    if (now < ground) {
      // never through the ground
      const k = ground / now;
      Object.assign(me, { x: me.x * k, y: me.y * k, z: me.z * k });
    }
    if (touchesGlobe(Math.min(now, fromCentre), ground, height)) goIn(tile);
    else if (leavesSpace(now, made.look.distance[1])) goOut();
  }

  function spaceFrame(keys, dt) {
    const made = layer();
    const far = made.look.distance[1];
    me = flyStep(me, keys, dt, spaceFlySpeed(far));
    const [tx, ty, tz] = made.look.target;
    if (leavesSpace(Math.hypot(me.x - tx, me.y - ty, me.z - tz), far)) goOut();
    nearestPlace();
  }

  const at = new THREE.Vector3();
  let arm = null; // the third-person camera's distance now, once something has pushed it in
  let mode = null; // the camera the last frame used: 'first', 'third' or 'emote'
  let swing = null; // { from: { eye, at }, t }: the camera swinging from one to the other
  let shown = null; // the last frame's { eye, at }

  // Third person (and the emote view): the camera stays on this side of walls, roofs, trunks and the ground between it and
  // the head, moving in at once when something comes between and back out smoothly, so turning round beside a building
  // never throws it onto the roof (Rex, 2027-01-02).
  function keepClear(head, view, want, dt) {
    if (!isStreet()) return view.eye;
    const { origin } = layer().people;
    const blocked = (p) => {
      if (p.y < streetGround(p.x, p.z, p.y) + 0.06) return true;
      const ground = groundOf(state.view);
      return Boolean(
        ground.touches?.(p.x + W / 2 + origin[0], p.z + H / 2 + origin[1], p.y - 0.05, p.y + 0.05, 0.06),
      );
    };
    const dir = new THREE.Vector3(view.eye.x - head.x, view.eye.y - head.y, view.eye.z - head.z);
    const length = dir.length();
    dir.divideScalar(length || 1);
    let free = length;
    const STEPS = 16;
    for (let i = 1; i <= STEPS; i++) {
      const d = (length * i) / STEPS;
      if (blocked({ x: head.x + dir.x * d, y: head.y + dir.y * d, z: head.z + dir.z * d })) {
        free = Math.max(0, d - length / STEPS);
        break;
      }
    }
    arm = arm === null || free < arm ? free : Math.min(free, arm + ARM_GROW * want * dt);
    return { x: head.x + dir.x * arm, y: head.y + dir.y * arm, z: head.z + dir.z * arm };
  }

  function draw(dt) {
    const s = size();
    const height = avatar.height(s);
    // in first person an emote is seen from in front, or the player would miss it (Rex, 2027-01-02)
    const now = state.me.cam === 'first' ? (me.emote ? 'emote' : 'first') : 'third';
    avatar.firstPerson(now === 'first');
    avatar.root.position.set(me.x, me.y, me.z);
    const facing = state.me.cam === 'first' && !me.emote ? me.yaw : (me.facing ?? me.yaw);
    avatar.root.rotation.set(0, facing + Math.PI, 0); // the figure's front is +z; yaw 0 looks along −z
    avatar.root.scale.setScalar(s);
    avatar.pose(dt, moveOf(me), { lookPitch: me.pitch, speed: me.pace ?? 0 });

    const eyes = avatar.eyes(s);
    const head = { x: me.x, y: me.y + eyes, z: me.z };
    let view;
    if (now === 'first') view = cameraFor(me, 'first', eyes, 0);
    else if (now === 'third') {
      view = cameraFor(me, 'third', eyes, share * height);
      view.eye = keepClear(head, view, share * height, dt);
    } else {
      const f = forwardOf(facing);
      const out = EMOTE_VIEW * height;
      view = { eye: { x: me.x + f.x * out, y: me.y + eyes * 0.85 + out * 0.15, z: me.z + f.z * out }, at: { x: me.x, y: me.y + eyes * 0.7, z: me.z } }; // prettier-ignore
      view.eye = keepClear(head, view, out, dt);
    }
    if (mode !== null && now !== mode && shown) swing = { from: shown, t: 0 };
    if (now !== mode) arm = null;
    mode = now;
    if (swing) {
      swing.t = Math.min(1, swing.t + dt / SWITCH_TIME);
      const k = swing.t * swing.t * (3 - 2 * swing.t);
      const mix = (a, b) => ({
        x: a.x + (b.x - a.x) * k,
        y: a.y + (b.y - a.y) * k,
        z: a.z + (b.z - a.z) * k,
      });
      view = { eye: mix(swing.from.eye, view.eye), at: mix(swing.from.at, view.at) };
      if (swing.t === 1) swing = null;
    }
    shown = { eye: { ...view.eye }, at: { ...view.at } };
    camera.up.set(0, 1, 0);
    camera.position.set(view.eye.x, view.eye.y, view.eye.z);
    at.set(view.at.x, view.at.y, view.at.z);
    camera.lookAt(at);
    controls.target.copy(at);
  }

  // What the play strip shows (ui/playKeys.js).
  function status() {
    if (!on || !me) return null;
    const made = layer();
    const gait = gaitOf(Math.hypot(me.vx ?? 0, me.vz ?? 0));
    const doing = me.emote ? EMOTES.find((e) => e.name === me.emote.name)?.label : null;
    let line = me.flying
      ? 'Flying'
      : me.swimming
        ? 'Swimming'
        : (doing ?? { walk: 'Walking', run: 'Running', sprint: 'Sprinting' }[gait] ?? 'Standing');
    if (!me.flying && (me.stamina ?? 1) < 0.99) line += ` · breath ${Math.round((me.stamina ?? 1) * 100)}%`;
    if (made?.people && me.flying) {
      const up = me.y - streetGround(me.x, me.z);
      line += ` · ${Math.round(up * METRES)} m up (space at ${(STREET_SKY * METRES) / 1000} km)`;
    }
    const best = made && !made.people && !made.look.globe ? places.best : null;
    const cell = best ? state.view.g[best.tile.y * W + best.tile.x] : null;
    return {
      name: state.me.look.name,
      line,
      cam: state.me.cam === 'first' ? 'First person' : 'Third person',
      near: cell ? `E enters the ${cell.n}` : made?.look.globe ? 'Fly down to land, or E' : null,
    };
  }

  return {
    on: () => on,
    start,
    stop,
    arrived,
    press,
    drag,
    wheel,
    switchCamera,
    flip,
    enter,
    emote,
    frame,
    status,
    onStatus: (fn) => listeners.add(fn),
    // The look changed in the character maker: drawn again at once if playing.
    restyle: () => on && ensureAvatar(),
  };
}
