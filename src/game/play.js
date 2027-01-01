// Playing as your own character (Rex, 2027-01-01): walking on the ground with gravity, a jump and a step it can climb,
// flying as fast as the height allows, where a flight leaves a realm or comes down into one, and where the camera sits
// in first or third person. Plain numbers, no Three.js: ui/three/play.js feeds in the keys and the ground and draws
// the answer. Distances are the layer's world units (on a street one block, 3 m), times in seconds.

// `p` (the character): { x, y, z (the feet), yaw (0 faces −z, turning left is +), pitch (up is +), vy (up speed),
// onGround, flying }. `keys`: { forward (−1…1), side (−1 left … 1 right), up, down (0/1), jump (pressed now), run }.

export const WALK = { speed: 1.6, run: 4.2, jump: 3.6, gravity: 11, step: 0.45, drop: 0.6, fall: 60 };
export const FLY = { speed: 5, perHeight: 0.7, boost: 3.5, max: 3000 };
export const STREET_SKY = 900; // blocks over the ground where a street's sky ends and the planet's space begins
export const SPACE_PACE = 1 / 9; // of a space map's furthest view, a second
export const TURN_RATE = 2.2; // radians a second with the arrow keys
export const DRAG_LOOK = 0.0045; // radians per pixel of drag
export const PITCH_MAX = 1.45;
export const DOUBLE_TAP = 0.3; // seconds between two presses of Space that start or stop flying
export const THIRD = { near: 1.5, far: 14, start: 3.2 }; // the third-person camera's distance, in figure heights

export const forwardOf = (yaw, pitch = 0) => ({
  x: -Math.sin(yaw) * Math.cos(pitch),
  y: Math.sin(pitch),
  z: -Math.cos(yaw) * Math.cos(pitch),
});
export const rightOf = (yaw) => ({ x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) });

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const clampPitch = (pitch) => clamp(pitch, -PITCH_MAX, PITCH_MAX);

// The way along the ground the keys push, at most 1 long.
function groundPush(yaw, { forward = 0, side = 0 }) {
  const [f, r] = [forwardOf(yaw), rightOf(yaw)];
  let [x, z] = [f.x * forward + r.x * side, f.z * forward + r.z * side];
  const len = Math.hypot(x, z);
  if (len > 1) [x, z] = [x / len, z / len];
  return { x, z, len: Math.min(1, len) };
}

// One step on foot. `groundAt(x, z)` is how high the ground (a roof, a kerb, the water) stands there. A wall higher
// than a step stops the character, who slides along it; a drop further than `drop` is a fall.
export function walkStep(p, keys, dt, groundAt) {
  const push = groundPush(p.yaw, keys);
  const speed = keys.run ? WALK.run : WALK.speed;
  const [dx, dz] = [push.x * speed * dt, push.z * speed * dt];
  let { x, z, y, vy, onGround } = p;
  const fits = (nx, nz) => groundAt(nx, nz) - y <= WALK.step;
  if (push.len) {
    if (fits(x + dx, z + dz)) [x, z] = [x + dx, z + dz];
    else if (dx && fits(x + dx, z)) x += dx;
    else if (dz && fits(x, z + dz)) z += dz;
  }
  const ground = groundAt(x, z);
  if (onGround && keys.jump) [vy, onGround] = [WALK.jump, false];
  else if (onGround && y - ground <= WALK.drop)
    [y, vy] = [ground, 0]; // down a step or a slope
  else onGround = false;
  if (!onGround) {
    vy = Math.max(-WALK.fall, vy - WALK.gravity * dt); // no faster than a skydiver
    y += vy * dt;
    if (y <= ground) [y, vy, onGround] = [ground, 0, true];
  }
  const moved = Math.hypot(x - p.x, z - p.z);
  return { ...p, x, y, z, vy, onGround, flying: false, pace: dt > 0 ? moved / dt / WALK.speed : 0 };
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
  return { ...p, x, y, z, vy: 0, onGround: landed, flying: !landed, landed, pace: Math.min(1, len) };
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
