// How a 3D figure holds itself for what it is doing (game/behaviour.js) and how it is stepping (game/motion.js).
// A pose: `pitch` (lean forward, radians, about the feet), `drop` (down, in figure units: sinking into water,
// crouching), `twist` (turn of the body, radians: looking round), and `arms` / `legs` as [left, right] swings
// about shoulder and hip (negative raises them forward, -π points them straight up). Pure numbers, tested.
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
export function poseFor({ act, motion, k = 1, share = 0, t = 0, walk = 0 }) {
  if (motion === 'wadeIn' || motion === 'climbOut') {
    const into = motion === 'wadeIn' ? k : 1 - k;
    return { ...stride(t, 1 - into, false), pitch: SWIM_PITCH * into, drop: SWIM_DROP * into };
  }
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
    if (act.phase === 'breath') return { ...still(), pitch: 0.5, arms: [-0.6, -0.6], legs: [-0.2, 0.2] };
  }
  return { ...stride(t, walk, false), ...(walk < 0.05 ? still() : {}) };
}
