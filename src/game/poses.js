// How a 3D figure holds itself for what it is doing (game/behaviour.js) and how it is stepping (game/motion.js).
// A pose: `pitch` (lean forward, radians, about the feet), `drop` (down, in figure units: sinking into water,
// crouching), `twist` (turn of the body, radians: looking round), and `arms` / `legs` as [left, right] swings
// about shoulder and hip (negative raises them forward, -π points them straight up). Pure numbers, tested.
import { FIGURE_HEIGHT } from './figure.js';

const SWIM_PITCH = 1.3; // about 75°: flat at the surface
const SWIM_DROP = -0.5; // shoulders at the waterline
const FLY_PITCH = 1.2;
const CROUCH = -0.15;
const bump = (share) => Math.sin(Math.PI * Math.max(0, Math.min(1, share))); // 0 → 1 → 0

const still = () => ({ pitch: 0, drop: 0, twist: 0, arms: [0, 0], legs: [0, 0] });

// A walking or running stride at time t, `amount` 0…1 blending in from standing.
function stride(t, amount, run) {
  const s = Math.sin(t * (run ? 14 : 9)) * (run ? 1.1 : 0.7) * amount;
  return { pitch: run ? 0.25 * amount : 0, drop: 0, twist: 0, arms: [0.8 * s, -0.8 * s], legs: [-s, s] };
}

// `act` is c.act, `motion` the step's motion while a step is under way (else null), `k` how far along the step,
// `share` how far through the current activity phase (0…1), `t` seconds (for strides and strokes), `walk` 0…1.
const WAIST = -0.4; // standing in the shallows, water at the waist
const WADE_EDGE = 0.63; // share of a wading-in step spent on the bank; past it the ground drops (motion.js stepHeight)
const WADE_STAND = 0.75; // …and by here the swimmer is in to the waist, and leans into a swim
const CLIMB_STAND = 0.12; // share of a climbing-out step spent rising from a swim to standing
const CLIMB_EDGE = 0.37; // …and by here they are up on the bank, the water left behind

const ease = (v) => {
  const s = Math.max(0, Math.min(1, v));
  return s * s * (3 - 2 * s);
};

// Into the water: walk to the edge, step down upright, sinking to the waist, then lean forward into a swim with the
// arms reaching out.
function wadeIn(k, t) {
  if (k < WADE_STAND)
    return { ...stride(t, 1, false), drop: WAIST * ease((k - WADE_EDGE) / (WADE_STAND - WADE_EDGE)) };
  const s = ease((k - WADE_STAND) / (1 - WADE_STAND));
  return {
    pitch: SWIM_PITCH * s,
    drop: WAIST + (SWIM_DROP - WAIST) * s,
    twist: 0,
    arms: [-Math.PI * s, -Math.PI * 0.6 * s],
    legs: [0, 0],
  };
}

// Out of the water: rise from the swim until the feet touch, then climb the bank, the water falling away.
function climbOut(k, t) {
  if (k < CLIMB_STAND) {
    const s = ease(k / CLIMB_STAND);
    return {
      pitch: SWIM_PITCH * (1 - s),
      drop: SWIM_DROP + (WAIST - SWIM_DROP) * s,
      twist: 0,
      arms: [-0.6 * (1 - s), -0.6 * (1 - s)],
      legs: [0, 0],
    };
  }
  return { ...stride(t, 1, false), drop: WAIST * (1 - ease((k - CLIMB_STAND) / (CLIMB_EDGE - CLIMB_STAND))) };
}

// A pose turns about the feet, so someone lying flat would reach a whole body length ahead, into the bank or a wall.
// How far back (figure units) to move the body so that, lying flat, its middle is over the spot instead.
export const flatShift = (pitch) => -(FIGURE_HEIGHT / 2) * ease((pitch - 0.6) / 0.6);

// Waiting on the way: looking down at the water before going in, or shaking the water off after coming out.
function holding(why, t) {
  if (why === 'edge') return { ...still(), pitch: 0.15, arms: [-0.2, -0.2] };
  return { ...still(), twist: 0.25 * Math.sin(t * 22), arms: [-0.5, -0.5] }; // a quick shake
}

export function poseFor({ act, motion, k = 1, share = 0, t = 0, walk = 0 }) {
  if (motion === 'wadeIn') return wadeIn(k, t);
  if (motion === 'climbOut') return climbOut(k, t);
  if (!motion && act?.hold) return holding(act.hold.why, t);
  if (motion === 'swim') {
    const a = t * 4;
    return {
      pitch: SWIM_PITCH,
      drop: SWIM_DROP,
      twist: 0,
      arms: [-(a % (2 * Math.PI)), -((a + Math.PI) % (2 * Math.PI))], // freestyle: one arm over, then the other
      legs: [0.3 * Math.sin(t * 8), -0.3 * Math.sin(t * 8)],
    };
  }
  const kind = act?.kind;
  if (kind === 'fly') {
    const up = act.phase === 'takeoff' ? share : act.phase === 'land' ? 1 - share : 1;
    const crouch = act.phase === 'takeoff' ? bump(share * 2) : act.phase === 'land' ? bump(share * 2 - 1) : 0;
    return {
      pitch: FLY_PITCH * up,
      drop: CROUCH * crouch,
      twist: 0,
      arms: [-Math.PI * up, -Math.PI * up],
      legs: [0.4 * crouch, 0.4 * crouch],
    };
  }
  if (kind === 'fight') {
    const p = t * 6;
    return {
      pitch: 0.15 * Math.abs(Math.sin(p)), // a lunge with each blow
      drop: CROUCH * 0.3,
      twist: 0,
      arms: [-1.5 * Math.max(0, Math.sin(p)), -1.5 * Math.max(0, -Math.sin(p))],
      legs: [-0.3, 0.3], // a braced stance
    };
  }
  if (motion === 'walk' || motion === 'run') return stride(t, Math.max(walk, 0.4), motion === 'run');
  if (kind === 'idle') {
    if (act.phase === 'look') return { ...still(), twist: 0.6 * Math.sin(2 * Math.PI * share) }; // left, then right
    if (act.phase === 'stretch')
      return { ...still(), arms: [-Math.PI * bump(share), -Math.PI * bump(share)] };
    // what passers-by stop for (crowd.js): reading a phone held up in front, or talking with one hand, then the other
    if (act.phase === 'phone') return { ...still(), pitch: 0.06, arms: [0, -1.1] };
    if (act.phase === 'chat') {
      const s = Math.sin(t * 2.2);
      return { ...still(), arms: [-0.7 * Math.max(0, s), -0.7 * Math.max(0, -s)] };
    }
    if (act.phase === 'breath') return { ...still(), pitch: 0.5, arms: [-0.6, -0.6], legs: [-0.2, 0.2] };
  }
  return { ...stride(t, walk, false), ...(walk < 0.05 ? still() : {}) };
}
