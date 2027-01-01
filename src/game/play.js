// Playing as your own character (Rex, 2027-01-01): walking on the ground with gravity, a jump and a step it can climb,
// flying as fast as the height allows, where a flight leaves a realm or comes down into one, and where the camera sits
// in first or third person. Plain numbers, no Three.js: ui/three/play.js feeds in the keys and the ground and draws
// the answer. Distances are the layer's world units (on a street one block, 3 m), times in seconds.

import { METRES_PER_BLOCK } from './figure.js';
import { STRIDE, idleMove } from './moves.js';

// `p` (the character): { x, y, z (the feet), yaw (where the player looks: 0 faces −z, turning left is +), pitch (up is
// +), facing (where the body faces), vx, vz (its speed over the ground), vy (up speed), onGround, flying, swimming,
// phase (along the stride), stamina (0…1), tired, still (seconds standing), land ({ kind, t } after a fall),
// bump ({ what, t }), emote ({ name, t }) }. `keys`: { forward (−1…1), side (−1 left … 1 right), up, down (0/1),
// jump (pressed now), run, sprint, faceLook (first person: the body faces where the player looks) }.

export const METRES = METRES_PER_BLOCK; // a street's world unit
const M = 1 / METRES; // a metre, in blocks
// On foot, as people really move (metres and seconds, as blocks): walking, running and sprinting speeds, how fast
// they get going and stop, how fast the body turns, a jump half a metre high, the step they climb without thinking,
// the drop they step down without falling, and falling no faster than a skydiver.
export const WALK = {
  speed: 1.5 * M,
  run: 4.5 * M,
  sprint: 7.5 * M,
  swim: 1.1 * M,
  swimFast: 1.9 * M,
  accel: 8 * M,
  stop: 11 * M,
  air: 1.5, // share of the way to the wanted speed a second, in the air: hardly any
  turn: 10, // radians a second
  jump: 3.3 * M,
  gravity: 9.8 * M,
  step: 0.45, // blocks: a kerb, a stair, a low wall (the grid's steps come as whole tiles)
  drop: 0.6,
  fall: 55 * M,
  radius: 0.28 * M, // how near the body comes to a wall
  bump: 2.6 * M, // at this speed or more, running into something stops you short
  landSoft: 2.8 * M, // falling this fast or more: bend the knees
  landHard: 6.5 * M, // …or go down on one hand
  sprintFor: 8, // seconds of sprinting on a full breath
  breathBack: 4, // seconds to get it all back
};
export const FLY = { speed: 5, perHeight: 0.7, boost: 3.5, max: 3000 };
export const STREET_SKY = 900; // blocks over the ground where a street's sky ends and the planet's space begins
export const SPACE_PACE = 1 / 9; // of a space map's furthest view, a second
export const TURN_RATE = 2.2; // radians a second with the arrow keys
export const DRAG_LOOK = 0.0045; // radians per pixel of drag
export const PITCH_MAX = 1.45;
export const DOUBLE_TAP = 0.3; // seconds between two presses of Space (flying) or of W (sprinting)
export const THIRD = { near: 1.5, far: 14, start: 3.2 }; // the third-person camera's distance, in figure heights

export const forwardOf = (yaw, pitch = 0) => ({
  x: -Math.sin(yaw) * Math.cos(pitch),
  y: Math.sin(pitch),
  z: -Math.cos(yaw) * Math.cos(pitch),
});
export const rightOf = (yaw) => ({ x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) });

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const clampPitch = (pitch) => clamp(pitch, -PITCH_MAX, PITCH_MAX);

export const LAND_TIME = { land: 0.3, landHard: 0.75 };
export const BUMP_TIME = 0.6;

// The wanted speed for the keys: swimming, sprinting (while there is breath), running or walking.
export function gaitSpeed(p, keys) {
  if (p.swimming) return keys.run || keys.sprint ? WALK.swimFast : WALK.swim;
  if (keys.sprint && !p.tired) return WALK.sprint;
  return keys.run ? WALK.run : WALK.speed;
}

// The gait a speed over the ground shows, or null standing still.
export function gaitOf(speed) {
  if (speed < 0.08 * M) return null;
  if (speed < (WALK.speed + WALK.run) / 2) return 'walk';
  return speed < (WALK.run + WALK.sprint) / 2 ? 'run' : 'sprint';
}

const angleTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
// `from` turned toward `to` by at most `most`.
export const turnToward = (from, to, most) => from + clamp(angleTo(from, to), -most, most);

// The way along the ground the keys push, at most 1 long.
function groundPush(yaw, { forward = 0, side = 0 }) {
  const [f, r] = [forwardOf(yaw), rightOf(yaw)];
  let [x, z] = [f.x * forward + r.x * side, f.z * forward + r.z * side];
  const len = Math.hypot(x, z);
  if (len > 1) [x, z] = [x / len, z / len];
  return { x, z, len: Math.min(1, len) };
}

// What stops a move from (x, z) by (dx, dz), or null: `world.blocked` (a tree, a fence, traffic, someone) or a rise
// higher than a step (a wall). The body's front (`radius` ahead) must get through too.
function stopper(world, x, z, y, dx, dz, climb) {
  const len = Math.hypot(dx, dz);
  if (!len) return null;
  const [tx, tz] = [x + dx + (dx / len) * WALK.radius, z + dz + (dz / len) * WALK.radius];
  const what = world.blocked?.(x, z, tx, tz, y) ?? null;
  if (what) return what;
  return world.groundAt(tx, tz) - y > climb ? 'wall' : null;
}

// One step on foot (or swimming). `world`: { groundAt(x, z) (how high the ground, a roof, a kerb stands there),
// blocked(fromX, fromZ, toX, toZ, y) (what stands in the way of the body's front at (toX, toZ), the feet at y, or null), waterAt(x, z) (the water's surface where one
// must swim, or null), height (the body's, in world units) }. The body speeds up and slows down as people do, turns
// toward where it goes (or where the player looks, `faceLook`), slides along what it cannot pass and bumps into it
// when running. A jump goes half a metre up; a long fall ends bent-kneed or on one hand.
export function walkStep(p, keys, dt, world) {
  const push = groundPush(p.yaw, keys);
  let { x, z, y, vy, onGround, facing = p.yaw, vx = 0, vz = 0, stamina = 1, tired = false } = p;
  let { land = null, bump = null, emote = null, still = 0, phase = 0 } = p;
  if (push.len || keys.jump) emote = null; // moving ends an emote
  const floatAt = (px, pz) => {
    const surface = world.waterAt?.(px, pz) ?? null;
    return surface === null ? null : surface - world.height * 0.55; // the feet, with the head out of the water
  };
  const inWater = (float) => float !== null && y <= float + world.height * 0.3;
  let swimming = inWater(floatAt(x, z));
  const wanted = gaitSpeed({ ...p, swimming, tired }, keys) * push.len;
  const slowed = land?.kind === 'landHard' ? 0.25 : bump ? 0.2 : 1;
  const [wx, wz] = push.len
    ? [(push.x / push.len) * wanted * slowed, (push.z / push.len) * wanted * slowed]
    : [0, 0];
  if (onGround || swimming) {
    // speed up, or slow down a little harder
    const [ex, ez] = [wx - vx, wz - vz];
    const gap = Math.hypot(ex, ez);
    const most = (wanted > Math.hypot(vx, vz) ? WALK.accel : WALK.stop) * dt;
    if (gap <= most) [vx, vz] = [wx, wz];
    else [vx, vz] = [vx + (ex / gap) * most, vz + (ez / gap) * most];
  } else {
    const k = Math.min(1, WALK.air * dt);
    [vx, vz] = [vx + (wx - vx) * k, vz + (wz - vz) * k];
  }

  // where the body faces
  if (keys.faceLook) facing = p.yaw;
  else if (Math.hypot(vx, vz) > 0.2 * M) facing = turnToward(facing, Math.atan2(-vx, -vz), WALK.turn * dt);

  // along the ground, round what is in the way
  const climb = swimming ? world.height * 0.55 + WALK.step : WALK.step; // out of the water onto the side
  const [dx, dz] = [vx * dt, vz * dt];
  const speedBefore = Math.hypot(vx, vz);
  const hit = stopper(world, x, z, y, dx, dz, climb);
  let fresh = false; // a bump this very step
  if (!hit) [x, z] = [x + dx, z + dz];
  else if (dx && !stopper(world, x, z, y, dx, 0, climb)) [x, vz] = [x + dx, 0];
  else if (dz && !stopper(world, x, z, y, 0, dz, climb)) [z, vx] = [z + dz, 0];
  else [vx, vz] = [0, 0];
  if (hit && speedBefore >= WALK.bump && Math.hypot(vx, vz) < speedBefore * 0.5 && !bump) {
    // head first into it: stopped short
    [bump, fresh] = [{ what: hit, t: 0 }, true];
    [vx, vz] = [0, 0];
  }

  // up and down
  const ground = world.groundAt(x, z);
  const float = floatAt(x, z);
  let landed = null;
  swimming = inWater(float);
  if (swimming) {
    y += (float - y) * Math.min(1, dt * 4);
    y = Math.max(y, ground);
    [vy, onGround] = [0, false];
  } else {
    if (onGround && keys.jump) [vy, onGround] = [WALK.jump, false];
    else if (onGround && y - ground <= WALK.drop)
      [y, vy] = [ground, 0]; // up a kerb, down a step or a slope
    else onGround = false;
    if (!onGround) {
      vy = Math.max(-WALK.fall, vy - WALK.gravity * dt);
      y += vy * dt;
      if (y <= ground) {
        if (-vy >= WALK.landHard) landed = 'landHard';
        else if (-vy >= WALK.landSoft) landed = 'land';
        [y, vy, onGround] = [ground, 0, true];
      }
    }
  }
  if (landed) land = { kind: landed, t: 0 };

  // breath for sprinting
  const speed = Math.hypot(vx, vz);
  const sprinting = speed > (WALK.run + WALK.sprint) / 2 && onGround;
  stamina = clamp(stamina + (sprinting ? -1 / WALK.sprintFor : 1 / WALK.breathBack) * dt, 0, 1);
  if (stamina <= 0) tired = true;
  else if (stamina >= 0.35) tired = false;

  // timers
  if (land) land = land.t + dt >= LAND_TIME[land.kind] ? null : { ...land, t: land.t + dt };
  if (bump && !fresh) bump = bump.t + dt >= BUMP_TIME ? null : { ...bump, t: bump.t + dt };
  if (emote) emote = { ...emote, t: emote.t + dt };
  still = speed < 0.05 * M && onGround && !emote && !land && !bump ? still + dt : 0;
  const gait = gaitOf(speed);
  if (gait) phase = (phase + (speed * dt) / (STRIDE[gait] * world.height)) % 1;

  return {
    ...p,
    x,
    y,
    z,
    vx,
    vz,
    vy,
    facing,
    onGround,
    flying: false,
    swimming,
    stamina,
    tired,
    land,
    bump,
    emote,
    still,
    phase,
    pace: speed / WALK.speed,
    clock: (p.clock ?? 0) + dt,
    airborne: onGround || swimming ? 0 : (p.airborne ?? 0) + dt,
  };
}

// What the body is doing, for moves.js: { name, t (seconds into it), phase, speed (0…1 of full flight) }.
export function moveOf(p) {
  if (p.flying) return { name: (p.pace ?? 0) > 0.25 ? 'fly' : 'hover', t: p.clock ?? 0, speed: Math.min(1, p.pace ?? 0) }; // prettier-ignore
  const speed = Math.hypot(p.vx ?? 0, p.vz ?? 0);
  if (p.swimming) return { name: speed > 0.2 * M ? 'swim' : 'tread', t: p.clock ?? 0 };
  if (p.bump) return { name: 'bump', t: p.bump.t };
  if (!p.onGround && (p.airborne ?? 1) > 0.12)
    return { name: (p.vy ?? 0) > 0 ? 'rise' : 'fall', t: p.clock ?? 0 }; // not a step down
  if (p.land) return { name: p.land.kind, t: p.land.t };
  const gait = gaitOf(speed);
  if (gait) return { name: gait, phase: p.phase ?? 0 };
  if (p.emote) return { name: p.emote.name, t: p.emote.t };
  return idleMove(p.still ?? 0);
}

// How fast a flight goes over a street: the higher, the faster, so the sky islands and space are a few seconds away.
export const streetFlySpeed = (height) => Math.min(FLY.max, FLY.speed + FLY.perHeight * Math.max(0, height));
// And in space: a share of the map's furthest view a second.
export const spaceFlySpeed = (far) => far * SPACE_PACE;

const UP = { x: 0, y: 1, z: 0 };

// One step of flight: forward goes where the character looks (up and down too), Space and C straight up and down
// (`upward`: which way is up; round a globe, away from its centre). With `groundAt` it lands when it comes down onto the ground without climbing (`landed`).
export function flyStep(p, keys, dt, speed, groundAt = null, upward = UP) {
  const [f, r] = [forwardOf(p.yaw, p.pitch), rightOf(p.yaw)];
  const [fw, sd, up] = [keys.forward ?? 0, keys.side ?? 0, (keys.up ?? 0) - (keys.down ?? 0)];
  let [mx, my, mz] = [
    f.x * fw + r.x * sd + upward.x * up,
    f.y * fw + upward.y * up,
    f.z * fw + r.z * sd + upward.z * up,
  ];
  const len = Math.hypot(mx, my, mz);
  if (len > 1) [mx, my, mz] = [mx / len, my / len, mz / len];
  const v = speed * (keys.run ? FLY.boost : 1) * dt;
  const [x, z] = [p.x + mx * v, p.z + mz * v];
  let y = p.y + my * v;
  let landed = false;
  if (groundAt) {
    const ground = groundAt(x, z);
    if (y <= ground) {
      y = ground;
      landed = my <= 0;
    }
  }
  return {
    ...p,
    x,
    y,
    z,
    vx: 0,
    vz: 0,
    vy: landed ? -speed * Math.max(0, -my) : 0, // a landing from a dive is a hard one
    onGround: landed,
    flying: !landed,
    landed,
    facing: p.yaw,
    pace: Math.min(1, len),
    clock: (p.clock ?? 0) + dt,
    emote: null,
    still: 0,
  };
}

// Whether a flight has left the realm: over a street past its sky, in space past the map's furthest view (`far`)
// from its middle.
export const leavesStreet = (y, ground) => y - ground > STREET_SKY;
export const leavesSpace = (fromMiddle, far) => fromMiddle > far;
// Whether a flight round a globe has come down to its ground: within a share of the character's height.
export const touchesGlobe = (fromCentre, ground, height) => fromCentre <= ground + height * 0.25;

// The nearest of `places` ({ tile, at: {x,y,z} }) to `p` within `reach`, or null.
export function nearest(places, p, reach) {
  let best = null;
  let bestD = reach;
  for (const place of places) {
    const d = Math.hypot(place.at.x - p.x, place.at.y - p.y, place.at.z - p.z);
    if (d <= bestD) [best, bestD] = [place, d];
  }
  return best;
}

// Where the camera is and what it looks at. `head`: the eyes' height over the feet; `distance`: the third-person
// camera's distance. First person looks out of the eyes; third person sits behind and a little above, looking past
// the head the way the character looks.
export function cameraFor(p, cam, head, distance) {
  const f = forwardOf(p.yaw, p.pitch);
  const eyes = { x: p.x, y: p.y + head, z: p.z };
  if (cam === 'first') {
    const at = { x: eyes.x + f.x, y: eyes.y + f.y, z: eyes.z + f.z };
    return { eye: { x: eyes.x + f.x * head * 0.08, y: eyes.y + f.y * head * 0.08, z: eyes.z + f.z * head * 0.08 }, at }; // prettier-ignore
  }
  const lift = distance * 0.22;
  return {
    eye: { x: eyes.x - f.x * distance, y: eyes.y - f.y * distance + lift, z: eyes.z - f.z * distance },
    at: { x: eyes.x + f.x * head, y: eyes.y + f.y * head, z: eyes.z + f.z * head },
  };
}

// The third-person distance after `notches` of the wheel (out is +), in figure heights.
export const zoomThird = (share, notches) => clamp(share * 1.15 ** notches, THIRD.near, THIRD.far);

// The yaw and pitch that look from `from` at `to`.
export function lookAt(from, to) {
  const [dx, dy, dz] = [to.x - from.x, to.y - from.y, to.z - from.z];
  return { yaw: Math.atan2(-dx, -dz), pitch: clampPitch(Math.atan2(dy, Math.hypot(dx, dz))) };
}

// How far a flying figure leans forward (radians), from how fast it goes (0…1 of its pace) and where it looks.
export const flyLean = (pace, pitch) => clamp(pace, 0, 1) * (1.25 - pitch * 0.5);
